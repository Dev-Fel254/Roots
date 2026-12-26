import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';
import { submissionLimiter } from '../middleware/rateLimit.js';
import { findPotentialDuplicates } from '../services/duplicateService.js';
import { getAppSettingsMap, getHydratedFamilySnapshot } from '../services/familyQueryService.js';
import { traceLineage } from '../services/treeEngine.js';
import type { StoryRecord } from '../types/domain.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { newId, nowIso } from '../utils/security.js';

export const familyRouter = Router();

familyRouter.get(
  '/overview',
  asyncHandler(async (req, res) => {
    const db = getDb();
    const viewerRole = req.user?.role || 'guest';
    const [snapshot, featuredStories] = await Promise.all([
      getHydratedFamilySnapshot(db, viewerRole),
      db.query(
        `SELECT s.*, p.full_name as person_name, b.name as branch_name
         FROM family_stories s
         LEFT JOIN persons p ON p.id = s.person_id
         LEFT JOIN family_branches b ON b.id = s.branch_id
         WHERE s.status = 'approved'
         ORDER BY s.created_at DESC
         LIMIT 4`
      ),
    ]);

    const featuredMembers = [...snapshot.persons]
      .sort((a, b) => {
        const aHasPhoto = a.thumbUrl || a.photoUrl ? 1 : 0;
        const bHasPhoto = b.thumbUrl || b.photoUrl ? 1 : 0;
        if (aHasPhoto !== bHasPhoto) return bHasPhoto - aHasPhoto;
        return a.generation - b.generation;
      })
      .slice(0, 10)
      .map((p) => ({
        id: p.id,
        fullName: p.fullName,
        photoUrl: p.photoUrl,
        thumbUrl: p.thumbUrl,
        avatarConfig: p.avatarConfig,
        generation: p.generation,
        birthYear: p.birthYear,
      }));

    res.json({
      family: snapshot.family,
      stats: snapshot.stats,
      generationalSummary: snapshot.generationalSummary,
      branches: snapshot.branches,
      households: snapshot.households,
      settings: {
        familyTitle: snapshot.settings.family_title || 'Roots & Branches',
        familySubtitle:
          snapshot.settings.family_subtitle || 'Everyone it took to get us here.',
        aboutStory: snapshot.settings.about_story || '',
        sampleDataActive: snapshot.stats.sampleDataActive,
        allowPublicSubmissions: snapshot.settings.allow_public_submissions !== 'false',
      },
      featuredStories,
      featuredMembers,
    });
  })
);

familyRouter.get(
  '/tree',
  asyncHandler(async (req, res) => {
    const db = getDb();
    const viewerRole = req.user?.role || 'guest';
    const snapshot = await getHydratedFamilySnapshot(db, viewerRole);
    const focusId = typeof req.query.focusId === 'string' ? req.query.focusId : null;

    const lineage = focusId
      ? traceLineage(focusId, snapshot.persons, snapshot.relationships)
      : null;

    res.json({
      ...snapshot,
      lineage,
    });
  })
);

familyRouter.get(
  '/search',
  asyncHandler(async (req, res) => {
    const db = getDb();
    const viewerRole = req.user?.role || 'guest';
    const snapshot = await getHydratedFamilySnapshot(db, viewerRole);

    const q = String(req.query.q || '').trim().toLowerCase();
    const branchId = String(req.query.branchId || '').trim();
    const generation = req.query.generation ? Number(req.query.generation) : null;

    const results = snapshot.persons.filter((p) => {
      if (branchId && p.branchId !== branchId) return false;
      if (generation && p.generation !== generation) return false;
      if (!q) return true;

      const haystacks = [
        p.fullName,
        p.otherNames,
        p.occupation,
        p.residence,
        p.birthplace,
        p.branchName,
      ]
        .filter(Boolean)
        .map((s) => String(s).toLowerCase());

      return haystacks.some((h) => h.includes(q));
    });

    res.json({ results });
  })
);

familyRouter.get(
  '/persons/:id',
  asyncHandler(async (req, res) => {
    const db = getDb();
    const viewerRole = req.user?.role || 'guest';
    const snapshot = await getHydratedFamilySnapshot(db, viewerRole);
    const person = snapshot.persons.find((p) => p.id === req.params.id);

    if (!person) {
      res.status(404).json({ error: 'We could not find that family member record.' });
      return;
    }

    const stories = await db.query<StoryRecord>(
      `SELECT * FROM family_stories
       WHERE person_id = ? AND status = 'approved'
       ORDER BY event_year ASC NULLS LAST, created_at DESC`,
      [person.id]
    );

    const relatives = snapshot.relativesByPerson[person.id] || {
      parents: [],
      children: [],
      spouses: [],
      siblings: [],
    };

    const lineage = traceLineage(person.id, snapshot.persons, snapshot.relationships);

    res.json({
      person,
      relatives,
      stories,
      lineage,
    });
  })
);

familyRouter.get(
  '/lineage/:id',
  asyncHandler(async (req, res) => {
    const db = getDb();
    const viewerRole = req.user?.role || 'guest';
    const snapshot = await getHydratedFamilySnapshot(db, viewerRole);
    const personId = String(req.params.id);
    const exists = snapshot.persons.some((p) => p.id === personId);
    if (!exists) {
      res.status(404).json({ error: 'Family member not found.' });
      return;
    }
    const lineage = traceLineage(personId, snapshot.persons, snapshot.relationships);
    res.json({ lineage });
  })
);

familyRouter.get(
  '/stories',
  asyncHandler(async (req, res) => {
    const db = getDb();
    const category = typeof req.query.category === 'string' ? req.query.category : '';
    const branchId = typeof req.query.branchId === 'string' ? req.query.branchId : '';
    const personId = typeof req.query.personId === 'string' ? req.query.personId : '';
    const factType = typeof req.query.factType === 'string' ? req.query.factType : '';

    const rows = await db.query<Record<string, unknown>>(
      `SELECT s.*, p.full_name as person_name, b.name as branch_name, b.color as branch_color,
              ph.profile_path as photo_profile_path, ph.thumb_path as photo_thumb_path
       FROM family_stories s
       LEFT JOIN persons p ON p.id = s.person_id
       LEFT JOIN family_branches b ON b.id = s.branch_id
       LEFT JOIN photographs ph ON ph.id = s.photo_id
       WHERE s.status = 'approved'
       ORDER BY s.event_year ASC NULLS LAST, s.created_at DESC`
    );

    const filtered = rows.filter((r) => {
      if (category && r.category !== category) return false;
      if (branchId && r.branch_id !== branchId) return false;
      if (personId && r.person_id !== personId) return false;
      if (factType && r.fact_type !== factType) return false;
      return true;
    });

    res.json({ stories: filtered });
  })
);

const createStorySchema = z.object({
  title: z.string().min(3, 'Please enter a story title.').max(180),
  content: z.string().min(10, 'Please share a few sentences for the story.').max(10000),
  category: z
    .enum([
      'biography',
      'historical_account',
      'oral_history',
      'family_event',
      'milestone',
      'tradition',
      'early_generation',
    ])
    .default('oral_history'),
  factType: z.enum(['documented_fact', 'oral_recollection']).default('oral_recollection'),
  personId: z.string().nullable().optional(),
  branchId: z.string().nullable().optional(),
  generationLabel: z.string().max(80).nullable().optional(),
  eventYear: z.number().int().min(1500).max(2100).nullable().optional(),
  authorName: z.string().max(120).optional(),
});

familyRouter.post(
  '/stories',
  requireAuth,
  submissionLimiter,
  asyncHandler(async (req, res) => {
    if (req.user?.role === 'viewer') {
      res.status(403).json({
        error: 'Viewers cannot submit stories. Ask an administrator for contributor access.',
      });
      return;
    }

    const parsed = createStorySchema.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json({ error: parsed.error.errors[0]?.message || 'Please check your story details.' });
      return;
    }

    const db = getDb();
    const ts = nowIso();
    const data = parsed.data;

    if (req.user?.role === 'admin') {
      const storyId = newId('story');
      await db.execute(
        `INSERT INTO family_stories (
          id, title, content, category, fact_type, person_id, branch_id,
          generation_label, event_year, photo_id, author_id, author_name, status, is_sample, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, 'approved', 0, ?, ?)`,
        [
          storyId,
          data.title.trim(),
          data.content.trim(),
          data.category,
          data.factType,
          data.personId || null,
          data.branchId || null,
          data.generationLabel || null,
          data.eventYear || null,
          req.user.id,
          data.authorName?.trim() || req.user.displayName,
          ts,
          ts,
        ]
      );

      res.status(201).json({
        published: true,
        storyId,
        message: 'Story published to the family archive.',
      });
      return;
    }

    const subId = newId('sub');
    const payload = {
      story: {
        title: data.title.trim(),
        content: data.content.trim(),
        category: data.category,
        factType: data.factType,
        personId: data.personId || null,
        branchId: data.branchId || null,
        generationLabel: data.generationLabel || null,
        eventYear: data.eventYear || null,
      },
    };

    await db.transaction(async (tx) => {
      await tx.execute(
        `INSERT INTO submissions (
          id, submission_type, target_person_id, submitted_by_user_id,
          contributor_name, contributor_email, contributor_relation,
          payload_json, status, admin_note, reviewed_by, reviewed_at, created_at, updated_at
        ) VALUES (?, 'new_story', ?, ?, ?, ?, 'Family Contributor', ?, 'pending', NULL, NULL, NULL, ?, ?)`,
        [
          subId,
          data.personId || null,
          req.user!.id,
          data.authorName?.trim() || req.user!.displayName,
          req.user!.email,
          JSON.stringify(payload),
          ts,
          ts,
        ]
      );

      await tx.execute(
        `INSERT INTO approval_history (id, submission_id, action, actor_user_id, actor_name, note, created_at)
         VALUES (?, ?, 'submitted', ?, ?, 'Story submitted for family administrator review.', ?)`,
        [newId('ah'), subId, req.user!.id, req.user!.displayName, ts]
      );
    });

    res.status(201).json({
      published: false,
      submissionId: subId,
      message: 'Thank you! Your story has been sent for family administrator review.',
    });
  })
);

familyRouter.get(
  '/check-access-code',
  asyncHandler(async (req, res) => {
    const code = String(req.query.code || '').trim();
    const db = getDb();
    const settings = await getAppSettingsMap(db);
    const valid = Boolean(settings.family_access_code && code === settings.family_access_code);
    res.json({ valid });
  })
);

const duplicateCheckSchema = z.object({
  fullName: z.string().min(2).max(160),
  otherNames: z.string().max(160).nullable().optional(),
  birthDate: z.string().max(40).nullable().optional(),
  birthYear: z.number().int().min(1400).max(2100).nullable().optional(),
  birthplace: z.string().max(160).nullable().optional(),
  parentIds: z.array(z.string()).optional(),
  excludePersonId: z.string().nullable().optional(),
});

familyRouter.post(
  '/check-duplicates',
  asyncHandler(async (req, res) => {
    const parsed = duplicateCheckSchema.safeParse(req.body);
    if (!parsed.success) {
      res.json({ matches: [] });
      return;
    }
    const db = getDb();
    const matches = await findPotentialDuplicates(db, parsed.data);
    res.json({ matches });
  })
);
