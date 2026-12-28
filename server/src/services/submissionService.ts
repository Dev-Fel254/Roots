import type { DbAdapter } from '../db/types.js';
import type {
  ConfidenceLevel,
  ParentRole,
  PersonRecord,
  PublicUser,
  RelationshipRecord,
  SpouseStatus,
} from '../types/domain.js';
import { newId, nowIso } from '../utils/security.js';
import { wouldCreateCycle } from './treeEngine.js';

export interface ProposedRelationshipInput {
  type: 'parent_child' | 'spouse' | 'sibling';
  existingPersonId: string;
  newPersonRole?: 'parent' | 'child';
  parentRole?: ParentRole;
  spouseStatus?: SpouseStatus;
  notes?: string;
}

export interface SubmissionPayload {
  person?: {
    fullName: string;
    otherNames?: string | null;
    gender?: 'male' | 'female' | 'other' | 'unknown' | null;
    birthDate?: string | null;
    birthYear?: number | null;
    birthDateApprox?: boolean;
    deathDate?: string | null;
    deathYear?: number | null;
    deathDateApprox?: boolean;
    isLiving?: boolean;
    birthplace?: string | null;
    residence?: string | null;
    occupation?: string | null;
    biography?: string | null;
    familyId?: string | null;
    branchId?: string | null;
    householdId?: string | null;
    confidenceLevel?: ConfidenceLevel;
    confidenceSource?: string | null;
    avatarConfig?: Record<string, unknown>;
    photoId?: string | null;
    removePhoto?: boolean;
  };
  relationships?: ProposedRelationshipInput[];
  story?: {
    title: string;
    content: string;
    category?: string;
    factType?: 'documented_fact' | 'oral_recollection';
    eventYear?: number | null;
    generationLabel?: string | null;
    personId?: string | null;
    branchId?: string | null;
  };
  photoId?: string | null;
  targetPersonId?: string | null;
  note?: string | null;
}

export function extractBirthYear(dateStr?: string | null, explicitYear?: number | null): number | null {
  if (typeof explicitYear === 'number' && Number.isFinite(explicitYear) && explicitYear > 0) {
    return Math.trunc(explicitYear);
  }
  if (!dateStr) return null;
  const match = String(dateStr).match(/\b(1[0-9]{3}|20[0-9]{2})\b/);
  return match ? Number(match[1]) : null;
}

export async function insertRelationshipSafe(
  db: DbAdapter,
  params: {
    personAId: string;
    personBId: string;
    type: 'parent_child' | 'spouse' | 'sibling';
    parentRole?: ParentRole | null;
    spouseStatus?: SpouseStatus | null;
    notes?: string | null;
    confidenceLevel?: ConfidenceLevel;
    isSample?: number;
  }
): Promise<{ created: boolean; id: string }> {
  const ts = nowIso();
  let a = params.personAId;
  let b = params.personBId;

  if (a === b) {
    throw new Error('A person cannot be linked to themselves.');
  }

  if (params.type === 'spouse' || params.type === 'sibling') {
    if (a > b) {
      [a, b] = [b, a];
    }
  }

  if (params.type === 'parent_child') {
    const allRels = await db.query<RelationshipRecord>('SELECT * FROM relationships');
    if (wouldCreateCycle(a, b, allRels)) {
      throw new Error('This relationship would create a circular ancestry loop.');
    }
  }

  const existing = await db.queryOne<{ id: string }>(
    `SELECT id FROM relationships
     WHERE person_a_id = ? AND person_b_id = ? AND relationship_type = ?`,
    [a, b, params.type]
  );

  if (existing) {
    return { created: false, id: existing.id };
  }

  const id = newId('rel');
  await db.execute(
    `INSERT INTO relationships (
      id, person_a_id, person_b_id, relationship_type, direction,
      parent_role, spouse_status, notes, confidence_level, is_sample, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      a,
      b,
      params.type,
      params.type === 'parent_child' ? 'a_is_parent_of_b' : 'bidirectional',
      params.type === 'parent_child' ? params.parentRole || 'parent' : null,
      params.type === 'spouse' ? params.spouseStatus || 'married' : null,
      params.notes || null,
      params.confidenceLevel || 'unverified',
      params.isSample ? 1 : 0,
      ts,
      ts,
    ]
  );

  return { created: true, id };
}

export function buildFieldDiffs(
  existing: PersonRecord,
  proposed: NonNullable<SubmissionPayload['person']>
): Array<{ fieldName: string; oldValue: string | null; newValue: string | null }> {
  const mapPairs: Array<[string, unknown, unknown]> = [
    ['fullName', existing.full_name, proposed.fullName],
    ['otherNames', existing.other_names, proposed.otherNames],
    ['gender', existing.gender, proposed.gender],
    ['birthDate', existing.birth_date, proposed.birthDate],
    ['birthYear', existing.birth_year, extractBirthYear(proposed.birthDate, proposed.birthYear)],
    ['isLiving', Boolean(existing.is_living), proposed.isLiving],
    ['deathDate', existing.death_date, proposed.deathDate],
    ['birthplace', existing.birthplace, proposed.birthplace],
    ['residence', existing.residence, proposed.residence],
    ['occupation', existing.occupation, proposed.occupation],
    ['biography', existing.biography, proposed.biography],
  ];

  const diffs: Array<{ fieldName: string; oldValue: string | null; newValue: string | null }> = [];
  for (const [field, oldRaw, newRaw] of mapPairs) {
    if (newRaw === undefined) continue;
    const oldStr = oldRaw === null || oldRaw === undefined ? null : String(oldRaw);
    const newStr = newRaw === null || newRaw === undefined || newRaw === '' ? null : String(newRaw);
    if (oldStr !== newStr) {
      diffs.push({ fieldName: field, oldValue: oldStr, newValue: newStr });
    }
  }
  return diffs;
}

export async function approveSubmission(
  db: DbAdapter,
  submissionId: string,
  admin: PublicUser,
  adminNote?: string,
  mergeIntoPersonId?: string | null
): Promise<{
  createdPersonId?: string;
  updatedPersonId?: string;
  mergedPersonId?: string;
  createdStoryId?: string;
}> {
  const ts = nowIso();

  return db.transaction(async (tx) => {
    const sub = await tx.queryOne<{
      id: string;
      submission_type: string;
      target_person_id: string | null;
      submitted_by_user_id: string | null;
      contributor_name: string;
      family_id: string | null;
      branch_id: string | null;
      household_id: string | null;
      payload_json: string;
      status: string;
    }>('SELECT * FROM submissions WHERE id = ?', [submissionId]);

    if (!sub) {
      throw new Error('Submission not found.');
    }
    if (sub.status === 'approved') {
      throw new Error('This submission has already been approved.');
    }

    const payload = JSON.parse(sub.payload_json) as SubmissionPayload;
    const normOpt = (v?: string | null) => (v && v.trim() ? v.trim() : null);
    const effectiveFamilyId = sub.family_id || payload.person?.familyId || 'family_default';
    const effectiveBranchId = normOpt(sub.branch_id) || normOpt(payload.person?.branchId);
    const effectiveHouseholdId = normOpt(sub.household_id) || normOpt(payload.person?.householdId);

    let subjectPersonId =
      mergeIntoPersonId || sub.target_person_id || payload.targetPersonId || undefined;
    let createdPersonId: string | undefined;
    let updatedPersonId: string | undefined;
    let mergedPersonId: string | undefined;
    let createdStoryId: string | undefined;

    if (mergeIntoPersonId && payload.person) {
      // Merge submission safely into an existing canonical person without duplicating!
      const existing = await tx.queryOne<PersonRecord>('SELECT * FROM persons WHERE id = ?', [
        mergeIntoPersonId,
      ]);
      if (!existing) {
        throw new Error('Selected duplicate target record no longer exists.');
      }

      const p = payload.person;
      const photoId = p.photoId || payload.photoId || null;
      const nextPhotoId = existing.photo_id || photoId;
      if (!existing.photo_id && photoId) {
        await tx.execute(
          `UPDATE photographs SET person_id = ?, status = 'approved' WHERE id = ?`,
          [mergeIntoPersonId, photoId]
        );
      }

      await tx.execute(
        `UPDATE persons SET
          other_names = COALESCE(other_names, ?),
          gender = COALESCE(gender, ?),
          birth_date = COALESCE(birth_date, ?),
          birth_year = COALESCE(birth_year, ?),
          death_date = COALESCE(death_date, ?),
          death_year = COALESCE(death_year, ?),
          birthplace = COALESCE(birthplace, ?),
          residence = COALESCE(residence, ?),
          occupation = COALESCE(occupation, ?),
          biography = COALESCE(biography, ?),
          photo_id = ?,
          branch_id = COALESCE(branch_id, ?),
          household_id = COALESCE(household_id, ?),
          confidence_level = CASE WHEN confidence_level IN ('unverified', 'unknown', 'oral_history') THEN 'corroborated' ELSE confidence_level END,
          updated_at = ?
         WHERE id = ?`,
        [
          p.otherNames || null,
          p.gender || null,
          p.birthDate || null,
          extractBirthYear(p.birthDate, p.birthYear),
          p.deathDate || null,
          extractBirthYear(p.deathDate, p.deathYear),
          p.birthplace || null,
          p.residence || null,
          p.occupation || null,
          p.biography || null,
          nextPhotoId,
          effectiveBranchId,
          effectiveHouseholdId,
          ts,
          mergeIntoPersonId,
        ]
      );

      mergedPersonId = mergeIntoPersonId;
      subjectPersonId = mergeIntoPersonId;
    } else if (sub.submission_type === 'new_person' && payload.person) {
      const p = payload.person;
      const newPersonId = newId('person');
      const birthYear = extractBirthYear(p.birthDate, p.birthYear);
      const deathYear = extractBirthYear(p.deathDate, p.deathYear);
      const photoId = p.photoId || payload.photoId || null;

      await tx.execute(
        `INSERT INTO persons (
          id, full_name, other_names, gender, birth_date, birth_year, birth_date_approx,
          death_date, death_year, death_date_approx, is_living, birthplace, residence,
          occupation, biography, photo_id, avatar_config, family_id, branch_id, household_id,
          confidence_level, confidence_source, visibility, hide_exact_birth_for_living, is_sample, created_by,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'family', 1, 0, ?, ?, ?)`,
        [
          newPersonId,
          p.fullName.trim(),
          p.otherNames || null,
          p.gender || null,
          p.birthDate || null,
          birthYear,
          p.birthDateApprox ? 1 : 0,
          p.deathDate || null,
          deathYear,
          p.deathDateApprox ? 1 : 0,
          p.isLiving === false ? 0 : 1,
          p.birthplace || null,
          p.residence || null,
          p.occupation || null,
          p.biography || null,
          photoId,
          JSON.stringify(p.avatarConfig || {}),
          effectiveFamilyId,
          effectiveBranchId,
          effectiveHouseholdId,
          p.confidenceLevel || 'unverified',
          p.confidenceSource || `Submitted by ${sub.contributor_name}`,
          sub.submitted_by_user_id,
          ts,
          ts,
        ]
      );

      if (photoId) {
        await tx.execute(
          `UPDATE photographs SET person_id = ?, status = 'approved' WHERE id = ?`,
          [newPersonId, photoId]
        );
      }

      if (sub.submitted_by_user_id) {
        await tx.execute(
          `UPDATE users SET linked_person_id = COALESCE(linked_person_id, ?) WHERE id = ?`,
          [newPersonId, sub.submitted_by_user_id]
        );
      }

      subjectPersonId = newPersonId;
      createdPersonId = newPersonId;
    } else if (sub.submission_type === 'edit_person' && subjectPersonId && payload.person) {
      const existing = await tx.queryOne<PersonRecord>('SELECT * FROM persons WHERE id = ?', [
        subjectPersonId,
      ]);
      if (!existing) {
        throw new Error('The target family member record no longer exists.');
      }

      const p = payload.person;
      const nextBirthDate = p.birthDate !== undefined ? p.birthDate : existing.birth_date;
      const nextBirthYear =
        p.birthYear !== undefined || p.birthDate !== undefined
          ? extractBirthYear(nextBirthDate, p.birthYear)
          : existing.birth_year;
      const nextDeathDate = p.deathDate !== undefined ? p.deathDate : existing.death_date;
      const nextDeathYear =
        p.deathYear !== undefined || p.deathDate !== undefined
          ? extractBirthYear(nextDeathDate, p.deathYear)
          : existing.death_year;

      let nextPhotoId = existing.photo_id;
      if (p.removePhoto) {
        nextPhotoId = null;
      } else if (p.photoId || payload.photoId) {
        nextPhotoId = p.photoId || payload.photoId || existing.photo_id;
        if (nextPhotoId) {
          await tx.execute(
            `UPDATE photographs SET person_id = ?, status = 'approved' WHERE id = ?`,
            [subjectPersonId, nextPhotoId]
          );
        }
      }

      await tx.execute(
        `UPDATE persons SET
          full_name = ?, other_names = ?, gender = ?,
          birth_date = ?, birth_year = ?, birth_date_approx = ?,
          death_date = ?, death_year = ?, death_date_approx = ?,
          is_living = ?, birthplace = ?, residence = ?,
          occupation = ?, biography = ?, photo_id = ?,
          avatar_config = ?, branch_id = ?, household_id = ?, updated_at = ?
         WHERE id = ?`,
        [
          p.fullName?.trim() || existing.full_name,
          p.otherNames !== undefined ? p.otherNames : existing.other_names,
          p.gender !== undefined ? p.gender : existing.gender,
          nextBirthDate,
          nextBirthYear,
          p.birthDateApprox !== undefined ? (p.birthDateApprox ? 1 : 0) : existing.birth_date_approx,
          nextDeathDate,
          nextDeathYear,
          p.deathDateApprox !== undefined ? (p.deathDateApprox ? 1 : 0) : existing.death_date_approx,
          p.isLiving !== undefined ? (p.isLiving ? 1 : 0) : existing.is_living,
          p.birthplace !== undefined ? p.birthplace : existing.birthplace,
          p.residence !== undefined ? p.residence : existing.residence,
          p.occupation !== undefined ? p.occupation : existing.occupation,
          p.biography !== undefined ? p.biography : existing.biography,
          nextPhotoId,
          p.avatarConfig ? JSON.stringify(p.avatarConfig) : existing.avatar_config,
          p.branchId !== undefined ? normOpt(p.branchId) : existing.branch_id,
          p.householdId !== undefined ? normOpt(p.householdId) : existing.household_id || null,
          ts,
          subjectPersonId,
        ]
      );

      updatedPersonId = subjectPersonId;
    } else if (sub.submission_type === 'upload_photo' && subjectPersonId && payload.photoId) {
      await tx.execute(
        `UPDATE photographs SET person_id = ?, status = 'approved' WHERE id = ?`,
        [subjectPersonId, payload.photoId]
      );
      await tx.execute(`UPDATE persons SET photo_id = ?, updated_at = ? WHERE id = ?`, [
        payload.photoId,
        ts,
        subjectPersonId,
      ]);
      updatedPersonId = subjectPersonId;
    }

    if (subjectPersonId && Array.isArray(payload.relationships)) {
      for (const rel of payload.relationships) {
        if (!rel.existingPersonId) continue;
        const targetExists = await tx.queryOne<{ id: string }>(
          'SELECT id FROM persons WHERE id = ?',
          [rel.existingPersonId]
        );
        if (!targetExists) continue;

        if (rel.type === 'parent_child') {
          if (rel.newPersonRole === 'parent') {
            await insertRelationshipSafe(tx, {
              personAId: subjectPersonId,
              personBId: rel.existingPersonId,
              type: 'parent_child',
              parentRole: rel.parentRole || 'parent',
              notes: rel.notes,
              confidenceLevel: 'unverified',
            });
          } else {
            await insertRelationshipSafe(tx, {
              personAId: rel.existingPersonId,
              personBId: subjectPersonId,
              type: 'parent_child',
              parentRole: rel.parentRole || 'parent',
              notes: rel.notes,
              confidenceLevel: 'unverified',
            });
          }
        } else if (rel.type === 'spouse') {
          await insertRelationshipSafe(tx, {
            personAId: subjectPersonId,
            personBId: rel.existingPersonId,
            type: 'spouse',
            spouseStatus: rel.spouseStatus || 'married',
            notes: rel.notes,
            confidenceLevel: 'unverified',
          });
        } else if (rel.type === 'sibling') {
          await insertRelationshipSafe(tx, {
            personAId: subjectPersonId,
            personBId: rel.existingPersonId,
            type: 'sibling',
            notes: rel.notes,
            confidenceLevel: 'unverified',
          });
        }
      }
    }

    if (payload.story && payload.story.title?.trim() && payload.story.content?.trim()) {
      const storyId = newId('story');
      await tx.execute(
        `INSERT INTO family_stories (
          id, title, content, category, fact_type, person_id, branch_id,
          generation_label, event_year, photo_id, author_id, author_name, status, is_sample, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'approved', 0, ?, ?)`,
        [
          storyId,
          payload.story.title.trim(),
          payload.story.content.trim(),
          payload.story.category || 'oral_history',
          payload.story.factType || 'oral_recollection',
          payload.story.personId || subjectPersonId || null,
          payload.story.branchId || effectiveBranchId,
          payload.story.generationLabel || null,
          payload.story.eventYear || null,
          payload.photoId || null,
          sub.submitted_by_user_id,
          sub.contributor_name,
          ts,
          ts,
        ]
      );
      createdStoryId = storyId;
    }

    await tx.execute(
      `UPDATE submissions
       SET status = 'approved', admin_note = ?, reviewed_by = ?, reviewed_at = ?, updated_at = ?
       WHERE id = ?`,
      [adminNote || null, admin.id, ts, ts, submissionId]
    );

    await tx.execute(
      `INSERT INTO approval_history (id, submission_id, action, actor_user_id, actor_name, note, created_at)
       VALUES (?, ?, 'approved', ?, ?, ?, ?)`,
      [
        newId('ah'),
        submissionId,
        admin.id,
        admin.displayName,
        mergeIntoPersonId
          ? `${adminNote ? `${adminNote} — ` : ''}Merged into existing person ${mergeIntoPersonId}`
          : adminNote || 'Approved',
        ts,
      ]
    );

    await tx.execute(
      `INSERT INTO activity_logs (id, actor_user_id, actor_name, action_type, entity_type, entity_id, summary, family_id, branch_id, created_at)
       VALUES (?, ?, ?, ?, 'submission', ?, ?, ?, ?, ?)`,
      [
        newId('act'),
        admin.id,
        admin.displayName,
        mergeIntoPersonId ? 'merge_submission' : 'approve_submission',
        submissionId,
        `${mergeIntoPersonId ? 'Merged' : 'Approved'} ${sub.submission_type.replace('_', ' ')} from ${sub.contributor_name}`,
        effectiveFamilyId,
        effectiveBranchId,
        ts,
      ]
    );

    return { createdPersonId, updatedPersonId, mergedPersonId, createdStoryId };
  });
}
