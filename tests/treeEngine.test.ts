import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { SqliteAdapter } from '../server/src/db/sqliteAdapter.js';
import { translatePlaceholders } from '../server/src/db/postgresAdapter.js';
import { runMigrations, exportSqlDump } from '../server/src/db/database.js';
import { seedDemoData } from '../server/src/db/seed.js';
import { findPotentialDuplicates } from '../server/src/services/duplicateService.js';
import {
  buildRelativesIndex,
  computeGenerations,
  traceLineage,
  wouldCreateCycle,
} from '../server/src/services/treeEngine.js';
import { approveSubmission, insertRelationshipSafe } from '../server/src/services/submissionService.js';
import { getHydratedFamilySnapshot } from '../server/src/services/familyQueryService.js';
import { resolveMediaUrl } from '../server/src/services/imageService.js';
import { getKinshipProfile, getRelationshipCandidates } from '../src/lib/relationshipFilters.js';
import type { PersonRecord, RelationshipRecord } from '../server/src/types/domain.js';
import { newId, nowIso } from '../server/src/utils/security.js';

function makePerson(id: string, name: string): PersonRecord {
  const ts = nowIso();
  return {
    id,
    full_name: name,
    other_names: null,
    gender: null,
    birth_date: null,
    birth_year: null,
    birth_date_approx: 0,
    death_date: null,
    death_year: null,
    death_date_approx: 0,
    is_living: 1,
    birthplace: null,
    residence: null,
    occupation: null,
    biography: null,
    photo_id: null,
    avatar_config: '{}',
    branch_id: null,
    confidence_level: 'documented',
    confidence_source: null,
    visibility: 'family',
    hide_exact_birth_for_living: 1,
    is_sample: 0,
    created_by: null,
    created_at: ts,
    updated_at: ts,
  };
}

describe('Family Tree Relationship Engine', () => {
  it('supports adding a parent ABOVE an existing first-registered person (Felix -> Father)', () => {
    const felix = makePerson('felix', 'Felix');
    const father = makePerson('father', 'Felix Father');
    const grandfather = makePerson('grandfather', 'Felix Grandfather');

    let gens = computeGenerations([felix], []);
    expect(gens.get('felix')).toBe(1);

    const rels: RelationshipRecord[] = [
      {
        id: 'r1',
        person_a_id: 'father',
        person_b_id: 'felix',
        relationship_type: 'parent_child',
        direction: 'a_is_parent_of_b',
        parent_role: 'father',
        spouse_status: null,
        notes: null,
        confidence_level: 'documented',
        is_sample: 0,
        created_at: nowIso(),
        updated_at: nowIso(),
      },
    ];
    gens = computeGenerations([felix, father], rels);
    expect(gens.get('father')).toBe(1);
    expect(gens.get('felix')).toBe(2);

    rels.push({
      id: 'r2',
      person_a_id: 'grandfather',
      person_b_id: 'father',
      relationship_type: 'parent_child',
      direction: 'a_is_parent_of_b',
      parent_role: 'father',
      spouse_status: null,
      notes: null,
      confidence_level: 'oral_history',
      is_sample: 0,
      created_at: nowIso(),
      updated_at: nowIso(),
    });
    gens = computeGenerations([felix, father, grandfather], rels);
    expect(gens.get('grandfather')).toBe(1);
    expect(gens.get('father')).toBe(2);
    expect(gens.get('felix')).toBe(3);
  });

  it('prevents circular ancestry relationships', () => {
    const rels: RelationshipRecord[] = [
      {
        id: 'r1',
        person_a_id: 'grandparent',
        person_b_id: 'parent',
        relationship_type: 'parent_child',
        direction: 'a_is_parent_of_b',
        parent_role: 'father',
        spouse_status: null,
        notes: null,
        confidence_level: 'documented',
        is_sample: 0,
        created_at: nowIso(),
        updated_at: nowIso(),
      },
      {
        id: 'r2',
        person_a_id: 'parent',
        person_b_id: 'child',
        relationship_type: 'parent_child',
        direction: 'a_is_parent_of_b',
        parent_role: 'father',
        spouse_status: null,
        notes: null,
        confidence_level: 'documented',
        is_sample: 0,
        created_at: nowIso(),
        updated_at: nowIso(),
      },
    ];

    expect(wouldCreateCycle('child', 'grandparent', rels)).toBe(true);
    expect(wouldCreateCycle('child', 'child', rels)).toBe(true);
    expect(wouldCreateCycle('unrelated', 'child', rels)).toBe(false);
  });

  it('derives siblings from shared parents without duplicating explicit links', () => {
    const p = makePerson('parent', 'Parent');
    const c1 = makePerson('c1', 'Child One');
    const c2 = makePerson('c2', 'Child Two');
    const rels: RelationshipRecord[] = [
      {
        id: 'r1',
        person_a_id: 'parent',
        person_b_id: 'c1',
        relationship_type: 'parent_child',
        direction: 'a_is_parent_of_b',
        parent_role: 'mother',
        spouse_status: null,
        notes: null,
        confidence_level: 'documented',
        is_sample: 0,
        created_at: nowIso(),
        updated_at: nowIso(),
      },
      {
        id: 'r2',
        person_a_id: 'parent',
        person_b_id: 'c2',
        relationship_type: 'parent_child',
        direction: 'a_is_parent_of_b',
        parent_role: 'mother',
        spouse_status: null,
        notes: null,
        confidence_level: 'documented',
        is_sample: 0,
        created_at: nowIso(),
        updated_at: nowIso(),
      },
    ];

    const idx = buildRelativesIndex([p, c1, c2], rels);
    expect(idx.get('c1')?.siblings.map((s) => s.personId)).toEqual(['c2']);
    expect(idx.get('c2')?.siblings.map((s) => s.personId)).toEqual(['c1']);
  });
});

describe('Cloud Compatibility Helpers (PostgreSQL & Vercel Blob)', () => {
  it('translates SQLite positional placeholders safely to PostgreSQL $n parameters', () => {
    expect(
      translatePlaceholders("SELECT * FROM users WHERE email = ? AND note != 'why?' AND role = ?")
    ).toBe("SELECT * FROM users WHERE email = $1 AND note != 'why?' AND role = $2");
  });

  it('resolves both local upload paths and cloud Blob URLs cleanly', () => {
    expect(resolveMediaUrl('profiles/abc.webp')).toBe('/uploads/profiles/abc.webp');
    expect(resolveMediaUrl('https://xyz.public.blob.vercel-storage.com/p.webp')).toBe(
      'https://xyz.public.blob.vercel-storage.com/p.webp'
    );
    expect(resolveMediaUrl(null)).toBeNull();
  });
});

describe('Database Migrations, Approval Workflow & Lineage', () => {
  it('runs migrations, seeds demo data, approves bidirectional parent submission, and exports SQL', async () => {
    const db = new SqliteAdapter(':memory:');
    await runMigrations(db);
    const seedRes = await seedDemoData(db);
    expect(seedRes.seeded).toBe(true);

    const beforeSnapshot = await getHydratedFamilySnapshot(db, 'admin');
    expect(beforeSnapshot.persons.length).toBe(12);
    expect(beforeSnapshot.stats.totalGenerations).toBe(4);
    expect(beforeSnapshot.stats.sampleDataActive).toBe(true);

    const guestSnapshot = await getHydratedFamilySnapshot(db, 'guest');
    const guestElena = guestSnapshot.persons.find((p) => p.id === 'person_elena');
    expect(guestElena?.birthDate).toBe('1994');

    const adminUser = {
      id: 'user_admin_sample',
      email: 'admin@samplefamily.org',
      displayName: 'Elena Alderwood',
      role: 'admin' as const,
      linkedPersonId: 'person_elena',
      isActive: true,
      createdAt: nowIso(),
    };
    const approved = await approveSubmission(db, 'sub_sample_lucas', adminUser, 'Looks great!');
    expect(approved.createdPersonId).toBeTruthy();

    const ts = nowIso();
    const subId = newId('sub');
    await db.execute(
      `INSERT INTO submissions (
        id, submission_type, target_person_id, submitted_by_user_id,
        contributor_name, contributor_email, contributor_relation,
        payload_json, status, created_at, updated_at
      ) VALUES (?, 'new_person', NULL, 'user_contrib_sample', 'Daniel', 'd@example.com', 'Descendant', ?, 'pending', ?, ?)`,
      [
        subId,
        JSON.stringify({
          person: { fullName: 'Elder Alderwood', birthDate: '1870', isLiving: false },
          relationships: [
            {
              type: 'parent_child',
              existingPersonId: 'person_samuel',
              newPersonRole: 'parent',
              parentRole: 'father',
            },
          ],
        }),
        ts,
        ts,
      ]
    );

    const parentApproved = await approveSubmission(
      db,
      subId,
      adminUser,
      'Added ancestor above Samuel'
    );
    const afterSnapshot = await getHydratedFamilySnapshot(db, 'admin');
    const elder = afterSnapshot.persons.find((p) => p.id === parentApproved.createdPersonId);
    const samuel = afterSnapshot.persons.find((p) => p.id === 'person_samuel');
    expect(elder?.generation).toBe(1);
    expect(samuel?.generation).toBe(2);

    const lineage = traceLineage(
      'person_elena',
      afterSnapshot.persons,
      afterSnapshot.relationships
    );
    expect(lineage.ancestorIds).toContain(elder!.id);

    await expect(
      insertRelationshipSafe(db, {
        personAId: 'person_elena',
        personBId: elder!.id,
        type: 'parent_child',
        parentRole: 'parent',
      })
    ).rejects.toThrow(/circular ancestry/i);

    const sqlDump = await exportSqlDump(db);
    expect(sqlDump).toContain('CREATE TABLE');
    expect(sqlDump).toContain('Elder Alderwood');
    expect(sqlDump).not.toContain('INSERT INTO "sessions"');

    await db.close();
  });

  it('excludes children and descendants when selecting a spouse or parent/grandfather', async () => {
    const db = new SqliteAdapter(':memory:');
    await runMigrations(db);
    await seedDemoData(db);
    const snapshot = await getHydratedFamilySnapshot(db, 'admin');

    // Editing Arthur Alderwood (Gen 2 parent of Thomas & Nora, child of Samuel & Hannah):
    // Neither his children (Thomas, Nora) nor grandchildren (Elena, Daniel) may appear in Father, Mother, or Spouse
    const editArthur = getRelationshipCandidates({
      persons: snapshot.persons,
      relationships: snapshot.relationships as any,
      recordMode: 'edit',
      targetPersonId: 'person_arthur',
      subjectBirthYear: 1932,
    });
    const arthurSpouseIds = new Set(editArthur.spouses.map((p) => p.id));
    const arthurFatherIds = new Set(editArthur.fathers.map((p) => p.id));
    expect(arthurSpouseIds.has('person_thomas')).toBe(false);
    expect(arthurSpouseIds.has('person_nora')).toBe(false);
    expect(arthurSpouseIds.has('person_elena')).toBe(false);
    expect(arthurFatherIds.has('person_thomas')).toBe(false);
    expect(arthurFatherIds.has('person_elena')).toBe(false);

    // Adding a father (grandfather of Elena) above Thomas:
    // Thomas's children (Elena, Daniel) and Thomas himself must NOT appear in Father or Spouse lists
    const addGrandfather = getRelationshipCandidates({
      persons: snapshot.persons,
      relationships: snapshot.relationships as any,
      recordMode: 'relative',
      anchorPersonId: 'person_thomas',
      anchorRelation: 'father',
    });
    const gfFatherIds = new Set(addGrandfather.fathers.map((p) => p.id));
    const gfSpouseIds = new Set(addGrandfather.spouses.map((p) => p.id));
    expect(gfFatherIds.has('person_elena')).toBe(false);
    expect(gfFatherIds.has('person_daniel')).toBe(false);
    expect(gfFatherIds.has('person_thomas')).toBe(false);
    expect(gfSpouseIds.has('person_elena')).toBe(false);
    expect(gfSpouseIds.has('person_daniel')).toBe(false);

    await db.close();
  });

  it('preserves existing records during 001 -> 002 migration and detects duplicate candidates', async () => {
    const db = new SqliteAdapter(':memory:');
    const sql001 = fs.readFileSync(
      path.resolve('server/src/db/migrations/001_initial.sql'),
      'utf-8'
    );
    await db.execScript(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version TEXT PRIMARY KEY,
        applied_at TEXT NOT NULL
      );
      ${sql001}
    `);
    const ts = nowIso();
    await db.execute(
      `INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)`,
      ['001_initial.sql', ts]
    );
    await db.execute(
      `INSERT INTO users (id, email, password_hash, display_name, role, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'admin', 1, ?, ?)`,
      ['u_existing', 'felix@example.org', 'hash', 'Felix Odhiambo', ts, ts]
    );
    await db.execute(
      `INSERT INTO persons (id, full_name, birth_year, is_living, confidence_level, created_by, created_at, updated_at)
       VALUES (?, ?, ?, 1, 'documented', 'u_existing', ?, ?)`,
      ['p_felix', 'Felix Odhiambo', 1999, ts, ts]
    );

    const applied = await runMigrations(db);
    expect(applied).toContain('002_extended_family.sql');

    const preservedPerson = await db.queryOne<{ full_name: string; family_id: string }>(
      'SELECT full_name, family_id FROM persons WHERE id = ?',
      ['p_felix']
    );
    expect(preservedPerson?.full_name).toBe('Felix Odhiambo');
    expect(preservedPerson?.family_id).toBe('family_default');

    const dups = await findPotentialDuplicates(db, {
      fullName: 'Felix Odhiambo',
      birthYear: 1998,
    });
    expect(dups.length).toBeGreaterThan(0);
    expect(dups[0].personId).toBe('p_felix');
    expect(dups[0].matchLevel).toBe('high');

    await db.close();
  });

  it('excludes aunts, uncles, cousins, siblings, and already-married relatives from Spouse dropdown and derives kinship', async () => {
    const db = new SqliteAdapter(':memory:');
    await runMigrations(db);
    await seedDemoData(db);
    const snapshot = await getHydratedFamilySnapshot(db, 'admin');

    // Kinship derivation for Elena (daughter of Thomas & Maya, niece of Aunt Nora)
    const elenaKin = getKinshipProfile('person_elena', snapshot.relationships as any);
    expect(elenaKin.grandparents.has('person_arthur')).toBe(true);
    expect(elenaKin.auntsUncles.has('person_nora')).toBe(true);

    // Selecting Aunt Nora's or Cousin's name in Spouse must be blocked for Elena and for someone adding themselves with Father = Thomas
    const elenaCandidates = getRelationshipCandidates({
      persons: snapshot.persons,
      relationships: snapshot.relationships as any,
      recordMode: 'edit',
      targetPersonId: 'person_elena',
      subjectBirthYear: 1995,
      subjectGender: 'female',
    });
    const elenaSpouseIds = new Set(elenaCandidates.spouses.map((p) => p.id));
    expect(elenaSpouseIds.has('person_nora')).toBe(false);
    expect(elenaSpouseIds.has('person_daniel')).toBe(false);
    expect(elenaSpouseIds.has('person_arthur')).toBe(false);
    expect(elenaSpouseIds.has('person_samuel')).toBe(false);

    const newChildOfThomas = getRelationshipCandidates({
      persons: snapshot.persons,
      relationships: snapshot.relationships as any,
      recordMode: 'new',
      selectedFatherId: 'person_thomas',
      subjectGender: 'male',
    });
    const newChildSpouseIds = new Set(newChildOfThomas.spouses.map((p) => p.id));
    // Aunt Nora and Nora's husband/children (cousins) must never show up in Spouse dropdown
    expect(newChildSpouseIds.has('person_nora')).toBe(false);
    expect(newChildSpouseIds.has('person_maya')).toBe(false);
    expect(newChildSpouseIds.has('person_elena')).toBe(false);

    await db.close();
  });
});
