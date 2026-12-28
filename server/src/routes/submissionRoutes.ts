import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/database.js';
import { canUserAccessBranch, requireAuth, requireRole } from '../middleware/auth.js';
import { submissionLimiter } from '../middleware/rateLimit.js';
import { findPotentialDuplicates } from '../services/duplicateService.js';
import { getAppSettingsMap } from '../services/familyQueryService.js';
import {
  buildFieldDiffs,
  extractBirthYear,
  type SubmissionPayload,
} from '../services/submissionService.js';
import type { PersonRecord } from '../types/domain.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { newId, nowIso } from '../utils/security.js';

export const submissionRouter = Router();

const proposedRelationshipSchema = z.object({
  type: z.enum(['parent_child', 'spouse', 'sibling']),
  existingPersonId: z.string().min(1),
  newPersonRole: z.enum(['parent', 'child']).optional(),
  parentRole: z.enum(['father', 'mother', 'parent']).optional(),
  spouseStatus: z.enum(['married', 'former', 'partner', 'widowed']).optional(),
  notes: z.string().max(300).optional(),
});

const submissionSchema = z.object({
  submissionType: z.enum([
    'new_person',
    'edit_person',
    'add_relationship',
    'new_story',
    'upload_photo',
  ]),
  targetPersonId: z.string().nullable().optional(),
  branchId: z.string().nullable().optional(),
  householdId: z.string().nullable().optional(),
  contributorName: z.string().min(2, 'Please tell us your name.').max(120),
  contributorEmail: z.string().email().optional().or(z.literal('')).nullable(),
  contributorRelation: z.string().max(120).optional().nullable(),
  familyAccessCode: z.string().optional(),
  payload: z.object({
    person: z
      .object({
        fullName: z.string().min(1).max(160),
        otherNames: z.string().max(160).nullable().optional(),
        gender: z.enum(['male', 'female', 'other', 'unknown']).nullable().optional(),
        birthDate: z.string().max(40).nullable().optional(),
        birthYear: z.number().int().min(1400).max(2100).nullable().optional(),
        birthDateApprox: z.boolean().optional(),
        deathDate: z.string().max(40).nullable().optional(),
        deathYear: z.number().int().min(1400).max(2100).nullable().optional(),
        deathDateApprox: z.boolean().optional(),
        isLiving: z.boolean().optional(),
        birthplace: z.string().max(160).nullable().optional(),
        residence: z.string().max(160).nullable().optional(),
        occupation: z.string().max(160).nullable().optional(),
        biography: z.string().max(4000).nullable().optional(),
        branchId: z.string().nullable().optional(),
        householdId: z.string().nullable().optional(),
        confidenceLevel: z
          .enum([
            'verified',
            'documented',
            'corroborated',
            'oral_history',
            'unverified',
            'unknown',
          ])
          .optional(),
        confidenceSource: z.string().max(300).nullable().optional(),
        avatarConfig: z.record(z.unknown()).optional(),
        photoId: z.string().nullable().optional(),
        removePhoto: z.boolean().optional(),
      })
      .optional(),
    relationships: z.array(proposedRelationshipSchema).optional(),
    story: z
      .object({
        title: z.string().max(180),
        content: z.string().max(10000),
        category: z.string().optional(),
        factType: z.enum(['documented_fact', 'oral_recollection']).optional(),
        eventYear: z.number().int().min(1400).max(2100).nullable().optional(),
        generationLabel: z.string().max(80).nullable().optional(),
        personId: z.string().nullable().optional(),
        branchId: z.string().nullable().optional(),
      })
      .optional(),
    photoId: z.string().nullable().optional(),
    targetPersonId: z.string().nullable().optional(),
    note: z.string().max(1000).nullable().optional(),
  }),
});

submissionRouter.post(
  '/',
  submissionLimiter,
  asyncHandler(async (req, res) => {
    if (req.user?.role === 'viewer') {
      res.status(403).json({
        error:
          'Your account is currently set to Viewer only. Ask your family administrator for Contributor access.',
      });
      return;
    }

    const parsed = submissionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error:
          parsed.error.errors[0]?.message || 'Please review your entered details and try again.',
      });
      return;
    }

    const db = getDb();
    const settings = await getAppSettingsMap(db);
    const data = parsed.data;
    const targetPersonId = data.targetPersonId || data.payload.targetPersonId || null;
    const hasExistingRelationships =
      Array.isArray(data.payload.relationships) && data.payload.relationships.length > 0;

    const requiresSignIn =
      data.submissionType === 'edit_person' ||
      data.submissionType === 'add_relationship' ||
      data.submissionType === 'upload_photo' ||
      Boolean(targetPersonId) ||
      hasExistingRelationships;

    if (requiresSignIn && !req.user) {
      res.status(401).json({
        error:
          'Please sign in before editing a record or adding a relative connected to someone on the family tree.',
        code: 'AUTH_REQUIRED',
      });
      return;
    }

    if (!req.user) {
      if (settings.allow_public_submissions === 'false') {
        res.status(401).json({ error: 'Please sign in before sending your family details.' });
        return;
      }
      const providedCode = (data.familyAccessCode || '').trim();
      if (!providedCode || providedCode !== settings.family_access_code) {
        res.status(403).json({
          error:
            'Please enter the family access code or sign in so we know you belong to the family.',
        });
        return;
      }
    }

    // Resolve branch & household scope and enforce branch authorization for branch-scoped members
    const userMemberships = req.user?.branchMemberships || [];
    let resolvedBranchId =
      data.branchId ||
      data.payload.person?.branchId ||
      (userMemberships.length === 1 ? userMemberships[0].branchId : null);
    const resolvedHouseholdId =
      data.householdId ||
      data.payload.person?.householdId ||
      (resolvedBranchId
        ? userMemberships.find((m) => m.branchId === resolvedBranchId)?.householdId || null
        : null);

    if (req.user && req.user.role !== 'admin' && userMemberships.length > 0) {
      if (resolvedBranchId && !canUserAccessBranch(req.user, resolvedBranchId, 'contributor')) {
        res.status(403).json({
          error: 'You can only submit contributions within your assigned family branch.',
          code: 'BRANCH_FORBIDDEN',
        });
        return;
      }
    }

    if (resolvedBranchId) {
      const branch = await db.queryOne<{ id: string; status: string | null }>(
        'SELECT id, status FROM family_branches WHERE id = ?',
        [resolvedBranchId]
      );
      if (branch && branch.status && branch.status !== 'active') {
        res.status(403).json({
          error: 'This family branch is archived or disabled for new submissions.',
        });
        return;
      }
    }

    const ts = nowIso();
    const subId = newId('sub');

    let diffs: Array<{ fieldName: string; oldValue: string | null; newValue: string | null }> = [];
    if (data.submissionType === 'edit_person' && targetPersonId && data.payload.person) {
      const existing = await db.queryOne<PersonRecord>('SELECT * FROM persons WHERE id = ?', [
        targetPersonId,
      ]);
      if (!existing) {
        res.status(404).json({ error: 'The selected family member record was not found.' });
        return;
      }
      if (
        req.user &&
        req.user.role !== 'admin' &&
        userMemberships.length > 0 &&
        existing.branch_id &&
        !canUserAccessBranch(req.user, existing.branch_id, 'contributor')
      ) {
        res.status(403).json({
          error: 'You cannot edit records belonging to another family branch.',
          code: 'BRANCH_FORBIDDEN',
        });
        return;
      }
      if (
        req.user &&
        req.user.role !== 'admin' &&
        data.branchId &&
        existing.branch_id &&
        existing.branch_id !== data.branchId
      ) {
        res.status(403).json({
          error: 'This record belongs to a different family branch.',
          code: 'BRANCH_FORBIDDEN',
        });
        return;
      }
      if (!resolvedBranchId && existing.branch_id) {
        resolvedBranchId = existing.branch_id;
      }
      diffs = buildFieldDiffs(
        existing,
        data.payload.person as NonNullable<SubmissionPayload['person']>
      );
    }

    // Automatic server-side duplicate check for new person submissions
    let duplicateCandidates: Awaited<ReturnType<typeof findPotentialDuplicates>> = [];
    if (data.submissionType === 'new_person' && data.payload.person?.fullName) {
      const parentIds = (data.payload.relationships || [])
        .filter((r) => r.type === 'parent_child' && r.newPersonRole !== 'parent')
        .map((r) => r.existingPersonId);
      duplicateCandidates = await findPotentialDuplicates(db, {
        fullName: data.payload.person.fullName,
        otherNames: data.payload.person.otherNames,
        birthDate: data.payload.person.birthDate,
        birthYear: extractBirthYear(
          data.payload.person.birthDate,
          data.payload.person.birthYear
        ),
        birthplace: data.payload.person.birthplace,
        parentIds,
      });
    }

    const familyId = req.user?.familyId || 'family_default';
    const payloadToStore = {
      ...data.payload,
      person: data.payload.person
        ? {
            ...data.payload.person,
            branchId: resolvedBranchId,
            householdId: resolvedHouseholdId,
          }
        : undefined,
    };

    await db.transaction(async (tx) => {
      await tx.execute(
        `INSERT INTO submissions (
          id, submission_type, target_person_id, submitted_by_user_id,
          contributor_name, contributor_email, contributor_relation,
          family_id, branch_id, household_id, duplicate_candidates_json,
          payload_json, status, admin_note, reviewed_by, reviewed_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', NULL, NULL, NULL, ?, ?)`,
        [
          subId,
          data.submissionType,
          targetPersonId,
          req.user?.id || null,
          data.contributorName.trim(),
          data.contributorEmail || req.user?.email || null,
          data.contributorRelation || null,
          familyId,
          resolvedBranchId,
          resolvedHouseholdId,
          JSON.stringify(duplicateCandidates),
          JSON.stringify(payloadToStore),
          ts,
          ts,
        ]
      );

      for (const d of diffs) {
        await tx.execute(
          `INSERT INTO submission_changes (id, submission_id, field_name, old_value, new_value)
           VALUES (?, ?, ?, ?, ?)`,
          [newId('chg'), subId, d.fieldName, d.oldValue, d.newValue]
        );
      }

      await tx.execute(
        `INSERT INTO approval_history (id, submission_id, action, actor_user_id, actor_name, note, created_at)
         VALUES (?, ?, 'submitted', ?, ?, ?, ?)`,
        [
          newId('ah'),
          subId,
          req.user?.id || null,
          data.contributorName.trim(),
          data.payload.note || 'Submitted via guided family form.',
          ts,
        ]
      );

      await tx.execute(
        `INSERT INTO activity_logs (id, actor_user_id, actor_name, action_type, entity_type, entity_id, summary, family_id, branch_id, created_at)
         VALUES (?, ?, ?, 'submit_contribution', 'submission', ?, ?, ?, ?, ?)`,
        [
          newId('act'),
          req.user?.id || null,
          data.contributorName.trim(),
          subId,
          `${data.contributorName.trim()} submitted ${data.submissionType.replace('_', ' ')}${
            duplicateCandidates.length > 0
              ? ` (${duplicateCandidates.length} potential duplicate match flagged)`
              : ''
          }.`,
          familyId,
          resolvedBranchId,
          ts,
        ]
      );
    });

    res.status(201).json({
      submission: {
        id: subId,
        status: 'pending',
        branchId: resolvedBranchId,
        duplicateMatchesCount: duplicateCandidates.length,
        createdAt: ts,
      },
      message:
        'Thank you! Your details have been sent for family administrator review and will appear on the tree once approved.',
    });
  })
);

submissionRouter.get(
  '/mine',
  requireAuth,
  asyncHandler(async (req, res) => {
    const db = getDb();
    const rows = await db.query<Record<string, unknown>>(
      `SELECT s.*, p.full_name as target_person_name, b.name as branch_name, h.name as household_name
       FROM submissions s
       LEFT JOIN persons p ON p.id = s.target_person_id
       LEFT JOIN family_branches b ON b.id = s.branch_id
       LEFT JOIN households h ON h.id = s.household_id
       WHERE s.submitted_by_user_id = ?
       ORDER BY s.created_at DESC`,
      [req.user!.id]
    );

    res.json({ submissions: rows });
  })
);

submissionRouter.get(
  '/branch',
  requireRole('admin', 'coordinator'),
  asyncHandler(async (req, res) => {
    const db = getDb();
    const user = req.user!;
    const allowedBranches =
      user.role === 'admin'
        ? null
        : new Set(
            (user.branchMemberships || [])
              .filter((m) => m.role === 'coordinator')
              .map((m) => m.branchId)
          );

    const rows = await db.query<Record<string, unknown>>(
      `SELECT s.*, p.full_name as target_person_name, b.name as branch_name, h.name as household_name
       FROM submissions s
       LEFT JOIN persons p ON p.id = s.target_person_id
       LEFT JOIN family_branches b ON b.id = s.branch_id
       LEFT JOIN households h ON h.id = s.household_id
       ORDER BY s.created_at DESC`
    );

    const filtered = rows.filter(
      (r) =>
        !allowedBranches ||
        (r.branch_id && allowedBranches.has(String(r.branch_id))) ||
        r.submitted_by_user_id === user.id
    );

    res.json({ submissions: filtered });
  })
);
