import path from 'node:path';
import { Router } from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import {
  createDatabaseBackup,
  exportSqlDump,
  getDb,
} from '../db/database.js';
import { seedDemoData } from '../db/seed.js';
import { requireRole } from '../middleware/auth.js';
import { findPotentialDuplicates } from '../services/duplicateService.js';
import { getHydratedFamilySnapshot } from '../services/familyQueryService.js';
import { resolveMediaUrl } from '../services/imageService.js';
import {
  approveSubmission,
  extractBirthYear,
  insertRelationshipSafe,
} from '../services/submissionService.js';
import type { PersonRecord } from '../types/domain.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { generateToken, hashToken, newId, nowIso } from '../utils/security.js';

export const adminRouter = Router();

adminRouter.use(requireRole('admin'));

adminRouter.get(
  '/dashboard',
  asyncHandler(async (req, res) => {
    const db = getDb();
    const branchIdFilter = typeof req.query.branchId === 'string' ? req.query.branchId : '';
    const [snapshot, statusCounts, recentActivity, users, invitations, memberships] =
      await Promise.all([
        getHydratedFamilySnapshot(db, 'admin'),
        db.query<{ status: string; cnt: number | string }>(
          'SELECT status, COUNT(*) as cnt FROM submissions GROUP BY status'
        ),
        db.query<Record<string, unknown>>(
          'SELECT * FROM activity_logs ORDER BY created_at DESC LIMIT 40'
        ),
        db.query<Record<string, unknown>>(
          'SELECT id, email, display_name, role, family_id, linked_person_id, is_active, created_at FROM users ORDER BY created_at DESC'
        ),
        db.query<Record<string, unknown>>(
          `SELECT i.id, i.code, i.email, i.label, i.role, i.family_id, i.branch_id, i.household_id,
                  i.can_invite, i.expires_at, i.max_uses, i.uses_count, i.revoked_at, i.accepted_at, i.note, i.created_at,
                  b.name as branch_name, h.name as household_name
           FROM invitations i
           LEFT JOIN family_branches b ON b.id = i.branch_id
           LEFT JOIN households h ON h.id = i.household_id
           ORDER BY i.created_at DESC LIMIT 50`
        ),
        db.query<Record<string, unknown>>(
          `SELECT bm.*, u.display_name, u.email, b.name as branch_name, h.name as household_name
           FROM branch_memberships bm
           JOIN users u ON u.id = bm.user_id
           JOIN family_branches b ON b.id = bm.branch_id
           LEFT JOIN households h ON h.id = bm.household_id
           ORDER BY b.name ASC, u.display_name ASC`
        ),
      ]);

    const countsMap: Record<string, number> = {
      pending: 0,
      approved: 0,
      declined: 0,
      clarification_requested: 0,
    };
    for (const r of statusCounts) {
      countsMap[r.status] = Number(r.cnt);
    }

    const activeContributors = users.filter(
      (u) => Number(u.is_active) === 1 && u.role !== 'viewer'
    ).length;

    const filteredActivity = branchIdFilter
      ? recentActivity.filter((a) => a.branch_id === branchIdFilter)
      : recentActivity;

    res.json({
      family: snapshot.family,
      stats: {
        ...snapshot.stats,
        pendingSubmissions: countsMap.pending,
        approvedSubmissions: countsMap.approved,
        declinedSubmissions: countsMap.declined,
        clarificationSubmissions: countsMap.clarification_requested,
        activeContributors,
      },
      branches: snapshot.branches,
      households: snapshot.households,
      memberships,
      recentActivity: filteredActivity.slice(0, 25),
      users,
      invitations,
      settings: snapshot.settings,
    });
  })
);

adminRouter.get(
  '/submissions',
  asyncHandler(async (req, res) => {
    const db = getDb();
    const statusFilter = typeof req.query.status === 'string' ? req.query.status : '';
    const branchFilter = typeof req.query.branchId === 'string' ? req.query.branchId : '';

    const rows = await db.query<Record<string, unknown>>(
      `SELECT s.*, p.full_name as target_person_name, b.name as branch_name, h.name as household_name
       FROM submissions s
       LEFT JOIN persons p ON p.id = s.target_person_id
       LEFT JOIN family_branches b ON b.id = s.branch_id
       LEFT JOIN households h ON h.id = s.household_id
       ORDER BY
         CASE s.status WHEN 'pending' THEN 0 WHEN 'clarification_requested' THEN 1 ELSE 2 END,
         s.created_at DESC`
    );

    const filtered = rows.filter((r) => {
      if (statusFilter && r.status !== statusFilter) return false;
      if (branchFilter && r.branch_id !== branchFilter) return false;
      return true;
    });

    const enriched = await Promise.all(
      filtered.map(async (sub) => {
        const subId = String(sub.id);
        const [changes, history] = await Promise.all([
          db.query('SELECT * FROM submission_changes WHERE submission_id = ?', [subId]),
          db.query('SELECT * FROM approval_history WHERE submission_id = ? ORDER BY created_at ASC', [
            subId,
          ]),
        ]);

        let payload: Record<string, unknown> = {};
        try {
          payload = JSON.parse(String(sub.payload_json || '{}'));
        } catch {
          payload = {};
        }

        let duplicateCandidates: unknown[] = [];
        try {
          if (sub.duplicate_candidates_json) {
            duplicateCandidates = JSON.parse(String(sub.duplicate_candidates_json));
          } else if (
            sub.submission_type === 'new_person' &&
            sub.status === 'pending' &&
            (payload.person as Record<string, unknown> | undefined)?.fullName
          ) {
            const p = payload.person as Record<string, unknown>;
            duplicateCandidates = await findPotentialDuplicates(db, {
              fullName: String(p.fullName),
              otherNames: p.otherNames ? String(p.otherNames) : null,
              birthDate: p.birthDate ? String(p.birthDate) : null,
              birthplace: p.birthplace ? String(p.birthplace) : null,
            });
          }
        } catch {
          duplicateCandidates = [];
        }

        const photoId =
          (payload.photoId as string | undefined) ||
          ((payload.person as Record<string, unknown> | undefined)?.photoId as string | undefined);
        let photo: Record<string, unknown> | null = null;
        if (photoId) {
          const row = await db.queryOne<Record<string, unknown>>(
            'SELECT * FROM photographs WHERE id = ?',
            [photoId]
          );
          if (row) {
            photo = {
              ...row,
              thumbUrl: resolveMediaUrl(String(row.thumb_path || '')),
              profileUrl: resolveMediaUrl(String(row.profile_path || '')),
            };
          }
        }

        return {
          ...sub,
          payload,
          changes,
          history,
          photo,
          duplicateCandidates,
        };
      })
    );

    res.json({ submissions: enriched });
  })
);

adminRouter.post(
  '/submissions/:id/approve',
  asyncHandler(async (req, res) => {
    try {
      const db = getDb();
      const note = typeof req.body?.note === 'string' ? req.body.note : undefined;
      const mergeIntoPersonId =
        typeof req.body?.mergeIntoPersonId === 'string' && req.body.mergeIntoPersonId
          ? req.body.mergeIntoPersonId
          : null;
      const result = await approveSubmission(
        db,
        String(req.params.id),
        req.user!,
        note,
        mergeIntoPersonId
      );
      res.json({ ok: true, ...result });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to approve this submission.',
      });
    }
  })
);

adminRouter.post(
  '/submissions/:id/decline',
  asyncHandler(async (req, res) => {
    const db = getDb();
    const note = typeof req.body?.note === 'string' ? req.body.note.trim() : '';
    const ts = nowIso();

    const existing = await db.queryOne<{ id: string; contributor_name: string }>(
      'SELECT id, contributor_name FROM submissions WHERE id = ?',
      [req.params.id]
    );
    if (!existing) {
      res.status(404).json({ error: 'Submission not found.' });
      return;
    }

    await db.transaction(async (tx) => {
      await tx.execute(
        `UPDATE submissions
         SET status = 'declined', admin_note = ?, reviewed_by = ?, reviewed_at = ?, updated_at = ?
         WHERE id = ?`,
        [note || 'Declined by administrator.', req.user!.id, ts, ts, req.params.id]
      );

      await tx.execute(
        `INSERT INTO approval_history (id, submission_id, action, actor_user_id, actor_name, note, created_at)
         VALUES (?, ?, 'declined', ?, ?, ?, ?)`,
        [newId('ah'), req.params.id, req.user!.id, req.user!.displayName, note || 'Declined', ts]
      );

      await tx.execute(
        `INSERT INTO activity_logs (id, actor_user_id, actor_name, action_type, entity_type, entity_id, summary, created_at)
         VALUES (?, ?, ?, 'decline_submission', 'submission', ?, ?, ?)`,
        [
          newId('act'),
          req.user!.id,
          req.user!.displayName,
          req.params.id,
          `Declined submission from ${existing.contributor_name}`,
          ts,
        ]
      );
    });

    res.json({ ok: true });
  })
);

adminRouter.post(
  '/submissions/:id/clarify',
  asyncHandler(async (req, res) => {
    const db = getDb();
    const note = typeof req.body?.note === 'string' ? req.body.note.trim() : '';
    if (!note) {
      res.status(400).json({ error: 'Please include a short note explaining what needs clarification.' });
      return;
    }
    const ts = nowIso();

    const existing = await db.queryOne<{ id: string }>('SELECT id FROM submissions WHERE id = ?', [
      req.params.id,
    ]);
    if (!existing) {
      res.status(404).json({ error: 'Submission not found.' });
      return;
    }

    await db.transaction(async (tx) => {
      await tx.execute(
        `UPDATE submissions
         SET status = 'clarification_requested', admin_note = ?, reviewed_by = ?, reviewed_at = ?, updated_at = ?
         WHERE id = ?`,
        [note, req.user!.id, ts, ts, req.params.id]
      );

      await tx.execute(
        `INSERT INTO approval_history (id, submission_id, action, actor_user_id, actor_name, note, created_at)
         VALUES (?, ?, 'clarification_requested', ?, ?, ?, ?)`,
        [newId('ah'), req.params.id, req.user!.id, req.user!.displayName, note, ts]
      );
    });

    res.json({ ok: true });
  })
);

const directPersonSchema = z.object({
  fullName: z.string().min(1).max(160),
  otherNames: z.string().max(160).nullable().optional(),
  gender: z.enum(['male', 'female', 'other', 'unknown']).nullable().optional(),
  birthDate: z.string().max(40).nullable().optional(),
  birthYear: z.number().int().min(1400).max(2100).nullable().optional(),
  birthDateApprox: z.boolean().optional(),
  deathDate: z.string().max(40).nullable().optional(),
  deathYear: z.number().int().min(1400).max(2100).nullable().optional(),
  deathDateApprox: z.boolean().optional(),
  isLiving: z.boolean().default(true),
  birthplace: z.string().max(160).nullable().optional(),
  residence: z.string().max(160).nullable().optional(),
  occupation: z.string().max(160).nullable().optional(),
  biography: z.string().max(4000).nullable().optional(),
  photoId: z.string().nullable().optional(),
  avatarConfig: z.record(z.unknown()).optional(),
  branchId: z.string().nullable().optional(),
  householdId: z.string().nullable().optional(),
  confidenceLevel: z
    .enum(['verified', 'documented', 'corroborated', 'oral_history', 'unverified', 'unknown'])
    .default('documented'),
  confidenceSource: z.string().max(300).nullable().optional(),
  visibility: z.enum(['family', 'restricted', 'private']).default('family'),
  hideExactBirthForLiving: z.boolean().default(true),
  relationships: z
    .array(
      z.object({
        type: z.enum(['parent_child', 'spouse', 'sibling']),
        existingPersonId: z.string().min(1),
        newPersonRole: z.enum(['parent', 'child']).optional(),
        parentRole: z.enum(['father', 'mother', 'parent']).optional(),
        spouseStatus: z.enum(['married', 'former', 'partner', 'widowed']).optional(),
        notes: z.string().optional(),
      })
    )
    .optional(),
});

adminRouter.post(
  '/persons',
  asyncHandler(async (req, res) => {
    const parsed = directPersonSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid person details.' });
      return;
    }

    const db = getDb();
    const data = parsed.data;
    const ts = nowIso();
    const personId = newId('person');

    try {
      await db.transaction(async (tx) => {
        const birthYear = extractBirthYear(data.birthDate, data.birthYear);
        const deathYear = extractBirthYear(data.deathDate, data.deathYear);

        await tx.execute(
          `INSERT INTO persons (
            id, full_name, other_names, gender, birth_date, birth_year, birth_date_approx,
            death_date, death_year, death_date_approx, is_living, birthplace, residence,
            occupation, biography, photo_id, avatar_config, branch_id, confidence_level,
            confidence_source, visibility, hide_exact_birth_for_living, is_sample, created_by,
            created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`,
          [
            personId,
            data.fullName.trim(),
            data.otherNames || null,
            data.gender || null,
            data.birthDate || null,
            birthYear,
            data.birthDateApprox ? 1 : 0,
            data.deathDate || null,
            deathYear,
            data.deathDateApprox ? 1 : 0,
            data.isLiving ? 1 : 0,
            data.birthplace || null,
            data.residence || null,
            data.occupation || null,
            data.biography || null,
            data.photoId || null,
            JSON.stringify(data.avatarConfig || {}),
            data.branchId || null,
            data.confidenceLevel,
            data.confidenceSource || null,
            data.visibility,
            data.hideExactBirthForLiving ? 1 : 0,
            req.user!.id,
            ts,
            ts,
          ]
        );

        if (data.photoId) {
          await tx.execute(
            `UPDATE photographs SET person_id = ?, status = 'approved' WHERE id = ?`,
            [personId, data.photoId]
          );
        }

        for (const rel of data.relationships || []) {
          if (rel.type === 'parent_child') {
            if (rel.newPersonRole === 'parent') {
              await insertRelationshipSafe(tx, {
                personAId: personId,
                personBId: rel.existingPersonId,
                type: 'parent_child',
                parentRole: rel.parentRole || 'parent',
                notes: rel.notes,
                confidenceLevel: data.confidenceLevel,
              });
            } else {
              await insertRelationshipSafe(tx, {
                personAId: rel.existingPersonId,
                personBId: personId,
                type: 'parent_child',
                parentRole: rel.parentRole || 'parent',
                notes: rel.notes,
                confidenceLevel: data.confidenceLevel,
              });
            }
          } else {
            await insertRelationshipSafe(tx, {
              personAId: personId,
              personBId: rel.existingPersonId,
              type: rel.type,
              spouseStatus: rel.spouseStatus,
              notes: rel.notes,
              confidenceLevel: data.confidenceLevel,
            });
          }
        }

        await tx.execute(
          `INSERT INTO activity_logs (id, actor_user_id, actor_name, action_type, entity_type, entity_id, summary, created_at)
           VALUES (?, ?, ?, 'create_person', 'person', ?, ?, ?)`,
          [newId('act'), req.user!.id, req.user!.displayName, personId, `Added ${data.fullName}`, ts]
        );
      });

      res.status(201).json({ id: personId });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to add person.' });
    }
  })
);

adminRouter.put(
  '/persons/:id',
  asyncHandler(async (req, res) => {
    const parsed = directPersonSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid updates.' });
      return;
    }

    const db = getDb();
    const existing = await db.queryOne<PersonRecord>('SELECT * FROM persons WHERE id = ?', [
      req.params.id,
    ]);
    if (!existing) {
      res.status(404).json({ error: 'Person record not found.' });
      return;
    }

    const d = parsed.data;
    const ts = nowIso();
    const nextBirthDate = d.birthDate !== undefined ? d.birthDate : existing.birth_date;
    const nextBirthYear =
      d.birthYear !== undefined || d.birthDate !== undefined
        ? extractBirthYear(nextBirthDate, d.birthYear)
        : existing.birth_year;
    const nextDeathDate = d.deathDate !== undefined ? d.deathDate : existing.death_date;
    const nextDeathYear =
      d.deathYear !== undefined || d.deathDate !== undefined
        ? extractBirthYear(nextDeathDate, d.deathYear)
        : existing.death_year;

    await db.transaction(async (tx) => {
      await tx.execute(
          `UPDATE persons SET
            full_name = ?, other_names = ?, gender = ?,
            birth_date = ?, birth_year = ?, birth_date_approx = ?,
            death_date = ?, death_year = ?, death_date_approx = ?,
            is_living = ?, birthplace = ?, residence = ?,
            occupation = ?, biography = ?, photo_id = ?,
            avatar_config = ?, branch_id = ?, household_id = ?, confidence_level = ?,
            confidence_source = ?, visibility = ?, hide_exact_birth_for_living = ?,
            updated_at = ?
           WHERE id = ?`,
        [
          d.fullName?.trim() || existing.full_name,
          d.otherNames !== undefined ? d.otherNames : existing.other_names,
          d.gender !== undefined ? d.gender : existing.gender,
          nextBirthDate,
          nextBirthYear,
          d.birthDateApprox !== undefined ? (d.birthDateApprox ? 1 : 0) : existing.birth_date_approx,
          nextDeathDate,
          nextDeathYear,
          d.deathDateApprox !== undefined ? (d.deathDateApprox ? 1 : 0) : existing.death_date_approx,
          d.isLiving !== undefined ? (d.isLiving ? 1 : 0) : existing.is_living,
          d.birthplace !== undefined ? d.birthplace : existing.birthplace,
          d.residence !== undefined ? d.residence : existing.residence,
          d.occupation !== undefined ? d.occupation : existing.occupation,
          d.biography !== undefined ? d.biography : existing.biography,
          d.photoId !== undefined ? d.photoId : existing.photo_id,
          d.avatarConfig ? JSON.stringify(d.avatarConfig) : existing.avatar_config,
          d.branchId !== undefined ? (d.branchId?.trim() || null) : existing.branch_id,
          d.householdId !== undefined
            ? d.householdId?.trim() || null
            : existing.household_id || null,
          d.confidenceLevel || existing.confidence_level,
          d.confidenceSource !== undefined ? d.confidenceSource : existing.confidence_source,
          d.visibility || existing.visibility,
          d.hideExactBirthForLiving !== undefined
            ? d.hideExactBirthForLiving
              ? 1
              : 0
            : existing.hide_exact_birth_for_living,
          ts,
          req.params.id,
        ]
      );

      if (d.photoId) {
        await tx.execute(
          `UPDATE photographs SET person_id = ?, status = 'approved' WHERE id = ?`,
          [req.params.id, d.photoId]
        );
      }

      await tx.execute(
        `INSERT INTO activity_logs (id, actor_user_id, actor_name, action_type, entity_type, entity_id, summary, created_at)
         VALUES (?, ?, ?, 'update_person', 'person', ?, ?, ?)`,
        [
          newId('act'),
          req.user!.id,
          req.user!.displayName,
          req.params.id,
          `Updated ${d.fullName || existing.full_name}`,
          ts,
        ]
      );
    });

    res.json({ ok: true });
  })
);

adminRouter.delete(
  '/persons/:id',
  asyncHandler(async (req, res) => {
    const db = getDb();
    const existing = await db.queryOne<{ full_name: string }>(
      'SELECT full_name FROM persons WHERE id = ?',
      [req.params.id]
    );
    if (!existing) {
      res.status(404).json({ error: 'Person record not found.' });
      return;
    }

    const ts = nowIso();
    await db.transaction(async (tx) => {
      await tx.execute('DELETE FROM persons WHERE id = ?', [req.params.id]);
      await tx.execute(
        `INSERT INTO activity_logs (id, actor_user_id, actor_name, action_type, entity_type, entity_id, summary, created_at)
         VALUES (?, ?, ?, 'delete_person', 'person', ?, ?, ?)`,
        [
          newId('act'),
          req.user!.id,
          req.user!.displayName,
          req.params.id,
          `Removed record for ${existing.full_name}`,
          ts,
        ]
      );
    });
    res.json({ ok: true });
  })
);

const relationshipInputSchema = z.object({
  personAId: z.string().min(1),
  personBId: z.string().min(1),
  type: z.enum(['parent_child', 'spouse', 'sibling']),
  parentRole: z.enum(['father', 'mother', 'parent']).optional(),
  spouseStatus: z.enum(['married', 'former', 'partner', 'widowed']).optional(),
  notes: z.string().max(400).optional(),
  confidenceLevel: z
    .enum(['verified', 'documented', 'corroborated', 'oral_history', 'unverified', 'unknown'])
    .optional(),
});

adminRouter.post(
  '/relationships',
  asyncHandler(async (req, res) => {
    const parsed = relationshipInputSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid relationship fields.' });
      return;
    }

    try {
      const db = getDb();
      const resRel = await insertRelationshipSafe(db, parsed.data);
      res.status(201).json(resRel);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to create relationship.',
      });
    }
  })
);

adminRouter.delete(
  '/relationships/:id',
  asyncHandler(async (req, res) => {
    const db = getDb();
    await db.execute('DELETE FROM relationships WHERE id = ?', [req.params.id]);
    res.json({ ok: true });
  })
);

const branchSchema = z.object({
  name: z.string().min(2).max(120),
  description: z.string().max(500).nullable().optional(),
  rootPersonId: z.string().nullable().optional(),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).default('#1B3B2B'),
  status: z.enum(['active', 'archived', 'disabled']).default('active'),
  coordinatorUserId: z.string().nullable().optional(),
});

adminRouter.post(
  '/branches',
  asyncHandler(async (req, res) => {
    const parsed = branchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please provide a valid branch name and colour.' });
      return;
    }
    const db = getDb();
    const id = newId('branch');
    const ts = nowIso();
    await db.transaction(async (tx) => {
      await tx.execute(
        `INSERT INTO family_branches (id, family_id, name, description, root_person_id, color, status, coordinator_user_id, is_sample, created_at, updated_at)
         VALUES (?, 'family_default', ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
        [
          id,
          parsed.data.name.trim(),
          parsed.data.description || null,
          parsed.data.rootPersonId || null,
          parsed.data.color,
          parsed.data.status,
          parsed.data.coordinatorUserId || null,
          ts,
          ts,
        ]
      );
      await tx.execute(
        `INSERT INTO activity_logs (id, actor_user_id, actor_name, action_type, entity_type, entity_id, summary, family_id, branch_id, created_at)
         VALUES (?, ?, ?, 'create_branch', 'branch', ?, ?, 'family_default', ?, ?)`,
        [newId('act'), req.user!.id, req.user!.displayName, id, `Created branch ${parsed.data.name.trim()}.`, id, ts]
      );
    });
    res.status(201).json({ id });
  })
);

adminRouter.put(
  '/branches/:id',
  asyncHandler(async (req, res) => {
    const parsed = branchSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid branch details.' });
      return;
    }
    const db = getDb();
    const existing = await db.queryOne<{
      name: string;
      description: string | null;
      root_person_id: string | null;
      color: string;
      status: string | null;
      coordinator_user_id: string | null;
    }>('SELECT * FROM family_branches WHERE id = ?', [req.params.id]);
    if (!existing) {
      res.status(404).json({ error: 'Branch not found.' });
      return;
    }
    const nextStatus = parsed.data.status || existing.status || 'active';
    await db.execute(
      `UPDATE family_branches
       SET name = ?, description = ?, root_person_id = ?, color = ?, status = ?, coordinator_user_id = ?, updated_at = ?
       WHERE id = ?`,
      [
        parsed.data.name?.trim() || existing.name,
        parsed.data.description !== undefined ? parsed.data.description : existing.description,
        parsed.data.rootPersonId !== undefined
          ? parsed.data.rootPersonId
          : existing.root_person_id,
        parsed.data.color || existing.color,
        nextStatus,
        parsed.data.coordinatorUserId !== undefined
          ? parsed.data.coordinatorUserId
          : existing.coordinator_user_id,
        nowIso(),
        req.params.id,
      ]
    );
    res.json({ ok: true });
  })
);

adminRouter.delete(
  '/branches/:id',
  asyncHandler(async (req, res) => {
    const db = getDb();
    await db.transaction(async (tx) => {
      await tx.execute('UPDATE persons SET branch_id = NULL WHERE branch_id = ?', [req.params.id]);
      await tx.execute('DELETE FROM family_branches WHERE id = ?', [req.params.id]);
    });
    res.json({ ok: true });
  })
);

const householdSchema = z.object({
  branchId: z.string().min(1),
  name: z.string().min(2).max(120),
  description: z.string().max(400).nullable().optional(),
  leadPersonId: z.string().nullable().optional(),
  status: z.enum(['active', 'archived']).default('active'),
});

adminRouter.post(
  '/households',
  asyncHandler(async (req, res) => {
    const parsed = householdSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please provide a branch and household name.' });
      return;
    }
    const db = getDb();
    const id = newId('hh');
    const ts = nowIso();
    await db.execute(
      `INSERT INTO households (id, family_id, branch_id, name, description, lead_person_id, status, created_by, created_at, updated_at)
       VALUES (?, 'family_default', ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        parsed.data.branchId,
        parsed.data.name.trim(),
        parsed.data.description || null,
        parsed.data.leadPersonId || null,
        parsed.data.status,
        req.user!.id,
        ts,
        ts,
      ]
    );
    res.status(201).json({ id });
  })
);

adminRouter.delete(
  '/households/:id',
  asyncHandler(async (req, res) => {
    const db = getDb();
    await db.transaction(async (tx) => {
      await tx.execute('UPDATE persons SET household_id = NULL WHERE household_id = ?', [
        req.params.id,
      ]);
      await tx.execute('DELETE FROM households WHERE id = ?', [req.params.id]);
    });
    res.json({ ok: true });
  })
);

const membershipSchema = z.object({
  userId: z.string().min(1),
  branchId: z.string().min(1),
  householdId: z.string().nullable().optional(),
  role: z.enum(['coordinator', 'contributor', 'viewer']).default('contributor'),
  canInvite: z.boolean().default(false),
});

adminRouter.post(
  '/memberships',
  asyncHandler(async (req, res) => {
    const parsed = membershipSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please select a user and branch.' });
      return;
    }
    const db = getDb();
    const ts = nowIso();
    const id = newId('bm');
    const targetUser = await db.queryOne<{ id: string; role: string; display_name: string }>(
      'SELECT id, role, display_name FROM users WHERE id = ?',
      [parsed.data.userId]
    );
    if (!targetUser) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    await db.transaction(async (tx) => {
      await tx.execute(
        `INSERT INTO branch_memberships (
          id, user_id, family_id, branch_id, household_id, role, can_invite, assigned_by, created_at, updated_at
        ) VALUES (?, ?, 'family_default', ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (user_id, branch_id) DO UPDATE SET
          household_id = EXCLUDED.household_id,
          role = EXCLUDED.role,
          can_invite = EXCLUDED.can_invite,
          assigned_by = EXCLUDED.assigned_by,
          updated_at = EXCLUDED.updated_at`,
        [
          id,
          parsed.data.userId,
          parsed.data.branchId,
          parsed.data.householdId || null,
          parsed.data.role,
          parsed.data.canInvite ? 1 : 0,
          req.user!.id,
          ts,
          ts,
        ]
      );

      if (parsed.data.role === 'coordinator' && targetUser.role !== 'admin') {
        await tx.execute("UPDATE users SET role = 'coordinator', updated_at = ? WHERE id = ?", [
          ts,
          parsed.data.userId,
        ]);
        await tx.execute(
          'UPDATE family_branches SET coordinator_user_id = COALESCE(coordinator_user_id, ?), updated_at = ? WHERE id = ?',
          [parsed.data.userId, ts, parsed.data.branchId]
        );
      }

      await tx.execute(
        `INSERT INTO activity_logs (id, actor_user_id, actor_name, action_type, entity_type, entity_id, summary, family_id, branch_id, created_at)
         VALUES (?, ?, ?, 'assign_membership', 'branch_membership', ?, ?, 'family_default', ?, ?)`,
        [
          newId('act'),
          req.user!.id,
          req.user!.displayName,
          parsed.data.userId,
          `Assigned ${targetUser.display_name} as branch ${parsed.data.role}.`,
          parsed.data.branchId,
          ts,
        ]
      );
    });

    res.status(201).json({ ok: true });
  })
);

adminRouter.delete(
  '/memberships/:id',
  asyncHandler(async (req, res) => {
    const db = getDb();
    await db.execute('DELETE FROM branch_memberships WHERE id = ?', [req.params.id]);
    res.json({ ok: true });
  })
);

adminRouter.delete(
  '/stories/:id',
  asyncHandler(async (req, res) => {
    const db = getDb();
    await db.execute('DELETE FROM family_stories WHERE id = ?', [req.params.id]);
    res.json({ ok: true });
  })
);

const createInviteSchema = z.object({
  role: z.enum(['admin', 'coordinator', 'contributor', 'viewer']).default('contributor'),
  email: z.string().email().nullable().optional().or(z.literal('')),
  branchId: z.string().nullable().optional(),
  householdId: z.string().nullable().optional(),
  canInvite: z.boolean().optional(),
  expiresInDays: z.coerce.number().int().min(1).max(365).default(14),
  maxUses: z.coerce.number().int().min(1).max(100).default(1),
  label: z.string().max(120).nullable().optional(),
  note: z.string().max(300).nullable().optional(),
});

adminRouter.post(
  '/invitations',
  asyncHandler(async (req, res) => {
    const parsed = createInviteSchema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid invitation parameters.' });
      return;
    }

    const d = parsed.data;
    const rawToken = generateToken(24);
    const tokenHash = hashToken(rawToken);
    const id = newId('inv');
    const ts = nowIso();
    const expiresAt = new Date(Date.now() + d.expiresInDays * 24 * 60 * 60 * 1000).toISOString();
    const canInvite = d.canInvite ?? d.role === 'coordinator';
    const label = d.label?.trim() || d.note?.trim() || null;

    const db = getDb();
    await db.transaction(async (tx) => {
      await tx.execute(
        `INSERT INTO invitations (
          id, code, token_hash, email, label, role, family_id, branch_id, household_id,
          can_invite, created_by, used_by, expires_at, max_uses, uses_count,
          revoked_at, revoked_by, accepted_at, note, created_at
        ) VALUES (?, NULL, ?, ?, ?, ?, 'family_default', ?, ?, ?, ?, NULL, ?, ?, 0, NULL, NULL, NULL, ?, ?)`,
        [
          id,
          tokenHash,
          d.email ? d.email.trim().toLowerCase() : null,
          label,
          d.role,
          d.branchId || null,
          d.householdId || null,
          canInvite ? 1 : 0,
          req.user!.id,
          expiresAt,
          d.maxUses,
          label,
          ts,
        ]
      );

      await tx.execute(
        `INSERT INTO activity_logs (id, actor_user_id, actor_name, action_type, entity_type, entity_id, summary, family_id, branch_id, created_at)
         VALUES (?, ?, ?, 'create_invitation', 'invitation', ?, ?, 'family_default', ?, ?)`,
        [
          newId('act'),
          req.user!.id,
          req.user!.displayName,
          id,
          `Created ${d.role} invitation link${label ? ` (${label})` : ''}.`,
          d.branchId || null,
          ts,
        ]
      );
    });

    res.status(201).json({
      id,
      invitePath: `/invite/${rawToken}`,
      role: d.role,
      branchId: d.branchId || null,
      expiresAt,
      maxUses: d.maxUses,
    });
  })
);

adminRouter.post(
  '/invitations/:id/revoke',
  asyncHandler(async (req, res) => {
    const db = getDb();
    const ts = nowIso();
    const inv = await db.queryOne<{ id: string; branch_id: string | null }>(
      'SELECT id, branch_id FROM invitations WHERE id = ?',
      [req.params.id]
    );
    if (!inv) {
      res.status(404).json({ error: 'Invitation not found.' });
      return;
    }
    await db.transaction(async (tx) => {
      await tx.execute('UPDATE invitations SET revoked_at = ?, revoked_by = ? WHERE id = ?', [
        ts,
        req.user!.id,
        inv.id,
      ]);
      await tx.execute(
        `INSERT INTO activity_logs (id, actor_user_id, actor_name, action_type, entity_type, entity_id, summary, family_id, branch_id, created_at)
         VALUES (?, ?, ?, 'revoke_invitation', 'invitation', ?, 'Revoked invitation link.', 'family_default', ?, ?)`,
        [newId('act'), req.user!.id, req.user!.displayName, inv.id, inv.branch_id, ts]
      );
    });
    res.json({ ok: true });
  })
);

adminRouter.delete(
  '/invitations/:id',
  asyncHandler(async (req, res) => {
    const db = getDb();
    await db.execute('DELETE FROM invitations WHERE id = ?', [req.params.id]);
    res.json({ ok: true });
  })
);

adminRouter.patch(
  '/users/:id',
  asyncHandler(async (req, res) => {
    const db = getDb();
    if (req.params.id === req.user!.id && req.body?.role && req.body.role !== 'admin') {
      res.status(400).json({ error: 'You cannot remove your own administrator role.' });
      return;
    }

    const existing = await db.queryOne<{ id: string; role: string; is_active: number }>(
      'SELECT id, role, is_active FROM users WHERE id = ?',
      [req.params.id]
    );
    if (!existing) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    const nextRole = ['admin', 'coordinator', 'contributor', 'viewer'].includes(req.body?.role)
      ? req.body.role
      : existing.role;
    const nextActive =
      typeof req.body?.isActive === 'boolean' ? (req.body.isActive ? 1 : 0) : existing.is_active;

    await db.execute('UPDATE users SET role = ?, is_active = ?, updated_at = ? WHERE id = ?', [
      nextRole,
      nextActive,
      nowIso(),
      req.params.id,
    ]);
    res.json({ ok: true });
  })
);

adminRouter.delete(
  '/users/:id',
  asyncHandler(async (req, res) => {
    const db = getDb();
    const targetUserId = req.params.id;
    if (targetUserId === req.user!.id) {
      res.status(400).json({ error: 'You cannot delete your own administrator account.' });
      return;
    }

    const existing = await db.queryOne<{ id: string; display_name: string; email: string }>(
      'SELECT id, display_name, email FROM users WHERE id = ?',
      [targetUserId]
    );
    if (!existing) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    const deletePending = req.query.deletePending !== 'false';
    const ts = nowIso();

    await db.transaction(async (tx) => {
      if (deletePending) {
        const pendingSubs = await tx.query<{ id: string }>(
          "SELECT id FROM submissions WHERE submitted_by_user_id = ? AND status IN ('pending', 'declined', 'clarification_requested')",
          [targetUserId]
        );
        for (const s of pendingSubs) {
          await tx.execute('DELETE FROM submission_changes WHERE submission_id = ?', [s.id]);
          await tx.execute('DELETE FROM approval_history WHERE submission_id = ?', [s.id]);
          await tx.execute('DELETE FROM submissions WHERE id = ?', [s.id]);
        }
      }

      await tx.execute('DELETE FROM sessions WHERE user_id = ?', [targetUserId]);
      await tx.execute('DELETE FROM branch_memberships WHERE user_id = ?', [targetUserId]);
      await tx.execute('UPDATE branch_memberships SET assigned_by = NULL WHERE assigned_by = ?', [
        targetUserId,
      ]);
      await tx.execute(
        'UPDATE family_branches SET coordinator_user_id = NULL WHERE coordinator_user_id = ?',
        [targetUserId]
      );
      await tx.execute('UPDATE households SET created_by = NULL WHERE created_by = ?', [
        targetUserId,
      ]);
      await tx.execute('UPDATE invitations SET created_by = NULL WHERE created_by = ?', [
        targetUserId,
      ]);
      await tx.execute('UPDATE invitations SET used_by = NULL WHERE used_by = ?', [targetUserId]);
      await tx.execute('UPDATE invitations SET revoked_by = NULL WHERE revoked_by = ?', [
        targetUserId,
      ]);
      await tx.execute('UPDATE photographs SET uploaded_by = NULL WHERE uploaded_by = ?', [
        targetUserId,
      ]);
      await tx.execute('UPDATE persons SET created_by = NULL WHERE created_by = ?', [targetUserId]);
      await tx.execute('UPDATE family_stories SET author_id = NULL WHERE author_id = ?', [
        targetUserId,
      ]);
      await tx.execute(
        'UPDATE submissions SET submitted_by_user_id = NULL WHERE submitted_by_user_id = ?',
        [targetUserId]
      );
      await tx.execute('UPDATE submissions SET reviewed_by = NULL WHERE reviewed_by = ?', [
        targetUserId,
      ]);
      await tx.execute('UPDATE approval_history SET actor_user_id = NULL WHERE actor_user_id = ?', [
        targetUserId,
      ]);
      await tx.execute('UPDATE activity_logs SET actor_user_id = NULL WHERE actor_user_id = ?', [
        targetUserId,
      ]);

      await tx.execute('DELETE FROM users WHERE id = ?', [targetUserId]);

      await tx.execute(
        `INSERT INTO activity_logs (id, actor_user_id, actor_name, action_type, entity_type, entity_id, summary, created_at)
         VALUES (?, ?, ?, 'delete_user', 'user', ?, ?, ?)`,
        [
          newId('act'),
          req.user!.id,
          req.user!.displayName,
          targetUserId,
          `Removed user account ${existing.display_name} (${existing.email}).`,
          ts,
        ]
      );
    });

    res.json({ ok: true });
  })
);

adminRouter.patch(
  '/settings',
  asyncHandler(async (req, res) => {
    const allowedKeys = new Set([
      'family_title',
      'family_subtitle',
      'about_story',
      'family_access_code',
      'allow_public_submissions',
      'privacy_hide_living_birthdays',
    ]);
    const db = getDb();
    const ts = nowIso();

    await db.transaction(async (tx) => {
      for (const [key, val] of Object.entries(req.body || {})) {
        if (allowedKeys.has(key) && typeof val === 'string') {
          await tx.execute(
            `INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)
             ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = EXCLUDED.updated_at`,
            [key, val, ts]
          );
        }
      }
    });

    res.json({ ok: true });
  })
);

adminRouter.post(
  '/sample-data/clear',
  asyncHandler(async (req, res) => {
    const db = getDb();
    const ts = nowIso();
    await db.transaction(async (tx) => {
      await tx.execScript(`
        DELETE FROM approval_history WHERE submission_id = 'sub_sample_lucas';
        DELETE FROM submission_changes WHERE submission_id = 'sub_sample_lucas';
        DELETE FROM submissions WHERE id = 'sub_sample_lucas';
        DELETE FROM family_stories WHERE is_sample = 1;
        DELETE FROM relationships WHERE is_sample = 1;
        DELETE FROM persons WHERE is_sample = 1;
        DELETE FROM family_branches WHERE is_sample = 1;
        DELETE FROM photographs WHERE is_sample = 1;
      `);

      await tx.execute(
        `INSERT INTO app_settings (key, value, updated_at) VALUES ('sample_data_active', 'false', ?)
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = EXCLUDED.updated_at`,
        [ts]
      );

      const currentTitle = await tx.queryOne<{ value: string }>(
        "SELECT value FROM app_settings WHERE key = 'family_title'"
      );
      if (currentTitle?.value.includes('SAMPLE DATA')) {
        await tx.execute(
          `INSERT INTO app_settings (key, value, updated_at) VALUES ('family_title', 'Our Family Archive', ?)
           ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = EXCLUDED.updated_at`,
          [ts]
        );
      }

      await tx.execute(
        `INSERT INTO activity_logs (id, actor_user_id, actor_name, action_type, entity_type, entity_id, summary, created_at)
         VALUES (?, ?, ?, 'clear_sample_data', 'system', NULL, 'Removed demonstration sample records for clean family setup.', ?)`,
        [newId('act'), req.user!.id, req.user!.displayName, ts]
      );
    });

    res.json({ ok: true });
  })
);

adminRouter.post(
  '/sample-data/restore',
  asyncHandler(async (_req, res) => {
    const db = getDb();
    await seedDemoData(db, true);
    res.json({ ok: true });
  })
);

adminRouter.get(
  '/export/json',
  asyncHandler(async (_req, res) => {
    const db = getDb();
    const [snapshot, stories, photographs] = await Promise.all([
      getHydratedFamilySnapshot(db, 'admin'),
      db.query('SELECT * FROM family_stories'),
      db.query('SELECT * FROM photographs'),
    ]);
    const payload = {
      exportedAt: nowIso(),
      application: 'Roots & Branches',
      ...snapshot,
      stories,
      photographs,
    };
    res.setHeader('Content-Type', 'application/json');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="roots-and-branches-backup-${Date.now()}.json"`
    );
    res.send(JSON.stringify(payload, null, 2));
  })
);

adminRouter.get(
  '/export/sql',
  asyncHandler(async (_req, res) => {
    const db = getDb();
    const dump = await exportSqlDump(db);
    res.setHeader('Content-Type', 'application/sql; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="roots-and-branches-backup-${Date.now()}.sql"`
    );
    res.send(dump);
  })
);

adminRouter.post(
  '/backup',
  asyncHandler(async (_req, res) => {
    try {
      const db = getDb();
      const filename = `backup-${new Date().toISOString().replace(/[:.]/g, '-')}.db`;
      const destPath = path.join(path.dirname(env.databasePath), 'backups', filename);
      await createDatabaseBackup(db, destPath);
      res.json({ ok: true, filename, path: destPath });
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error
            ? err.message
            : 'Unable to create database backup file.',
      });
    }
  })
);

adminRouter.post(
  '/sql-inspect',
  asyncHandler(async (req, res) => {
    const query = typeof req.body?.sql === 'string' ? req.body.sql.trim() : '';
    if (!query) {
      res.status(400).json({ error: 'Please enter a SELECT query.' });
      return;
    }

    const db = getDb();
    const normalized = query.replace(/^\s*--.*$/gm, '').trim();
    const upper = normalized.toUpperCase();
    const isReadOnlyStart =
      upper.startsWith('SELECT ') ||
      upper.startsWith('WITH ') ||
      (db.dialect === 'sqlite' && upper.startsWith('PRAGMA '));
    const containsWriteKeyword =
      /\b(INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|REPLACE|ATTACH|DETACH|VACUUM|REINDEX|TRUNCATE|GRANT|REVOKE)\b/i.test(
        normalized
      );

    if (!isReadOnlyStart || containsWriteKeyword || normalized.includes(';')) {
      res.status(403).json({
        error:
          'Only single read-only SELECT or WITH statements are allowed in the SQL inspector.',
      });
      return;
    }

    if (/\bSESSIONS\b/i.test(normalized) || /\bPASSWORD_HASH\b/i.test(normalized)) {
      res.status(403).json({ error: 'Sensitive authentication columns cannot be queried here.' });
      return;
    }

    try {
      const rows = await db.query(normalized);
      res.json({ rows: rows.slice(0, 200), count: rows.length });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Query could not be executed.',
      });
    }
  })
);
