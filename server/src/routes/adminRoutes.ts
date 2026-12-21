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
import { getHydratedFamilySnapshot } from '../services/familyQueryService.js';
import { resolveMediaUrl } from '../services/imageService.js';
import {
  approveSubmission,
  extractBirthYear,
  insertRelationshipSafe,
} from '../services/submissionService.js';
import type { PersonRecord } from '../types/domain.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { generateInviteCode, newId, nowIso } from '../utils/security.js';

export const adminRouter = Router();

adminRouter.use(requireRole('admin'));

adminRouter.get(
  '/dashboard',
  asyncHandler(async (_req, res) => {
    const db = getDb();
    const [snapshot, statusCounts, recentActivity, users, invitations] = await Promise.all([
      getHydratedFamilySnapshot(db, 'admin'),
      db.query<{ status: string; cnt: number | string }>(
        'SELECT status, COUNT(*) as cnt FROM submissions GROUP BY status'
      ),
      db.query('SELECT * FROM activity_logs ORDER BY created_at DESC LIMIT 20'),
      db.query(
        'SELECT id, email, display_name, role, linked_person_id, is_active, created_at FROM users ORDER BY created_at DESC'
      ),
      db.query('SELECT * FROM invitations ORDER BY created_at DESC LIMIT 30'),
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

    res.json({
      stats: {
        ...snapshot.stats,
        pendingSubmissions: countsMap.pending,
        approvedSubmissions: countsMap.approved,
        declinedSubmissions: countsMap.declined,
        clarificationSubmissions: countsMap.clarification_requested,
      },
      branches: snapshot.branches,
      recentActivity,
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

    const rows = await db.query<Record<string, unknown>>(
      `SELECT s.*, p.full_name as target_person_name
       FROM submissions s
       LEFT JOIN persons p ON p.id = s.target_person_id
       ORDER BY
         CASE s.status WHEN 'pending' THEN 0 WHEN 'clarification_requested' THEN 1 ELSE 2 END,
         s.created_at DESC`
    );

    const filtered = statusFilter ? rows.filter((r) => r.status === statusFilter) : rows;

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
      const result = await approveSubmission(db, String(req.params.id), req.user!, note);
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
  confidenceLevel: z
    .enum(['verified', 'documented', 'oral_history', 'unverified', 'unknown'])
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
          avatar_config = ?, branch_id = ?, confidence_level = ?,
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
          d.branchId !== undefined ? d.branchId : existing.branch_id,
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
    .enum(['verified', 'documented', 'oral_history', 'unverified', 'unknown'])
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
    await db.execute(
      `INSERT INTO family_branches (id, name, description, root_person_id, color, is_sample, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 0, ?, ?)`,
      [
        id,
        parsed.data.name.trim(),
        parsed.data.description || null,
        parsed.data.rootPersonId || null,
        parsed.data.color,
        ts,
        ts,
      ]
    );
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
    }>('SELECT * FROM family_branches WHERE id = ?', [req.params.id]);
    if (!existing) {
      res.status(404).json({ error: 'Branch not found.' });
      return;
    }
    await db.execute(
      `UPDATE family_branches SET name = ?, description = ?, root_person_id = ?, color = ?, updated_at = ?
       WHERE id = ?`,
      [
        parsed.data.name?.trim() || existing.name,
        parsed.data.description !== undefined ? parsed.data.description : existing.description,
        parsed.data.rootPersonId !== undefined
          ? parsed.data.rootPersonId
          : existing.root_person_id,
        parsed.data.color || existing.color,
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

adminRouter.delete(
  '/stories/:id',
  asyncHandler(async (req, res) => {
    const db = getDb();
    await db.execute('DELETE FROM family_stories WHERE id = ?', [req.params.id]);
    res.json({ ok: true });
  })
);

adminRouter.post(
  '/invitations',
  asyncHandler(async (req, res) => {
    const role = ['admin', 'contributor', 'viewer'].includes(req.body?.role)
      ? req.body.role
      : 'contributor';
    const email =
      typeof req.body?.email === 'string' && req.body.email.trim()
        ? req.body.email.trim()
        : null;
    const maxUses = Math.min(Math.max(Number(req.body?.maxUses || 1), 1), 100);
    const note = typeof req.body?.note === 'string' ? req.body.note.trim() : null;
    const code = generateInviteCode();
    const id = newId('inv');
    const ts = nowIso();
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();

    const db = getDb();
    await db.execute(
      `INSERT INTO invitations (id, code, email, role, created_by, used_by, expires_at, max_uses, uses_count, note, created_at)
       VALUES (?, ?, ?, ?, ?, NULL, ?, ?, 0, ?, ?)`,
      [id, code, email, role, req.user!.id, expiresAt, maxUses, note, ts]
    );

    res.status(201).json({ id, code, role, expiresAt, maxUses });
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

    const nextRole = ['admin', 'contributor', 'viewer'].includes(req.body?.role)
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
