import type { DbAdapter } from '../db/types.js';
import type {
  BranchRecord,
  HouseholdRecord,
  PersonDTO,
  PersonRecord,
  RelationshipRecord,
  UserRole,
} from '../types/domain.js';
import {
  buildGenerationalSummary,
  buildRelativesIndex,
  computeGenerations,
  mapPersonToDTO,
  type BranchLookup,
  type GenerationalSummaryItem,
  type HouseholdLookup,
  type PersonRelatives,
  type PhotoPathLookup,
} from './treeEngine.js';

export interface HydratedFamilySnapshot {
  family: {
    id: string;
    name: string;
    description: string | null;
  };
  persons: PersonDTO[];
  relationships: RelationshipRecord[];
  branches: Array<
    BranchRecord & {
      memberCount: number;
      householdCount: number;
      pendingCount: number;
    }
  >;
  households: Array<
    HouseholdRecord & {
      branch_name: string | null;
      memberCount: number;
    }
  >;
  relativesByPerson: Record<string, PersonRelatives>;
  generationalSummary: GenerationalSummaryItem[];
  stats: {
    totalMembers: number;
    totalGenerations: number;
    totalBranches: number;
    totalHouseholds: number;
    totalStories: number;
    livingMembers: number;
    sampleDataActive: boolean;
  };
  settings: Record<string, string>;
}

export async function getAppSettingsMap(db: DbAdapter): Promise<Record<string, string>> {
  const rows = await db.query<{ key: string; value: string }>(
    'SELECT key, value FROM app_settings'
  );
  const map: Record<string, string> = {};
  for (const r of rows) {
    map[r.key] = r.value;
  }
  return map;
}

export async function getHydratedFamilySnapshot(
  db: DbAdapter,
  viewerRole: UserRole | 'guest'
): Promise<HydratedFamilySnapshot> {
  const [
    personRows,
    relRows,
    branchRows,
    householdRows,
    photoRows,
    storyCountRow,
    samplePersonRow,
    pendingByBranchRows,
    familyRow,
    settings,
  ] = await Promise.all([
    db.query<PersonRecord>(
      'SELECT * FROM persons ORDER BY birth_year ASC NULLS LAST, full_name ASC'
    ),
    db.query<RelationshipRecord>('SELECT * FROM relationships ORDER BY created_at ASC'),
    db.query<BranchRecord>('SELECT * FROM family_branches ORDER BY name ASC'),
    db.query<HouseholdRecord>('SELECT * FROM households ORDER BY name ASC'),
    db.query<PhotoPathLookup>(
      "SELECT id, profile_path, thumb_path, status FROM photographs WHERE status = 'approved'"
    ),
    db.queryOne<{ cnt: number | string }>(
      "SELECT COUNT(*) as cnt FROM family_stories WHERE status = 'approved'"
    ),
    db.queryOne<{ cnt: number | string }>(
      'SELECT COUNT(*) as cnt FROM persons WHERE is_sample = 1'
    ),
    db.query<{ branch_id: string | null; cnt: number | string }>(
      "SELECT branch_id, COUNT(*) as cnt FROM submissions WHERE status IN ('pending', 'clarification_requested') GROUP BY branch_id"
    ),
    db.queryOne<{ id: string; name: string; description: string | null }>(
      "SELECT id, name, description FROM families WHERE id = 'family_default'"
    ),
    getAppSettingsMap(db),
  ]);

  const photoLookup = new Map<string, PhotoPathLookup>(photoRows.map((p) => [p.id, p]));
  const branchLookup = new Map<string, BranchLookup>(
    branchRows.map((b) => [b.id, { id: b.id, name: b.name, color: b.color }])
  );
  const householdLookup = new Map<string, HouseholdLookup>(
    householdRows.map((h) => [h.id, { id: h.id, name: h.name }])
  );

  const generations = computeGenerations(personRows, relRows);
  const relativesMap = buildRelativesIndex(personRows, relRows);

  const persons = personRows.map((row) =>
    mapPersonToDTO(
      row,
      generations.get(row.id) || 1,
      photoLookup,
      branchLookup,
      viewerRole,
      householdLookup
    )
  );

  const branchCounts = new Map<string, number>();
  const householdMemberCounts = new Map<string, number>();
  for (const p of persons) {
    if (p.branchId) {
      branchCounts.set(p.branchId, (branchCounts.get(p.branchId) || 0) + 1);
    }
    if (p.householdId) {
      householdMemberCounts.set(p.householdId, (householdMemberCounts.get(p.householdId) || 0) + 1);
    }
  }

  const branchHouseholdCounts = new Map<string, number>();
  for (const h of householdRows) {
    if (h.branch_id) {
      branchHouseholdCounts.set(h.branch_id, (branchHouseholdCounts.get(h.branch_id) || 0) + 1);
    }
  }

  const pendingCounts = new Map<string, number>();
  for (const r of pendingByBranchRows) {
    if (r.branch_id) {
      pendingCounts.set(r.branch_id, Number(r.cnt));
    }
  }

  const branches = branchRows.map((b) => ({
    ...b,
    memberCount: branchCounts.get(b.id) || 0,
    householdCount: branchHouseholdCounts.get(b.id) || 0,
    pendingCount: pendingCounts.get(b.id) || 0,
  }));

  const households = householdRows.map((h) => ({
    ...h,
    branch_name: h.branch_id ? branchLookup.get(h.branch_id)?.name || null : null,
    memberCount: householdMemberCounts.get(h.id) || 0,
  }));

  const storyCount = Number(storyCountRow?.cnt ?? 0);
  const samplePersonCount = Number(samplePersonRow?.cnt ?? 0);

  const generationalSummary = buildGenerationalSummary(persons);
  const relativesByPerson: Record<string, PersonRelatives> = {};
  for (const [id, rels] of relativesMap.entries()) {
    relativesByPerson[id] = rels;
  }

  return {
    family: familyRow || {
      id: 'family_default',
      name: settings.family_title || 'Our Family Archive',
      description: settings.about_story || null,
    },
    persons,
    relationships: relRows,
    branches,
    households,
    relativesByPerson,
    generationalSummary,
    stats: {
      totalMembers: persons.length,
      totalGenerations: generationalSummary.length,
      totalBranches: branches.length,
      totalHouseholds: households.length,
      totalStories: storyCount,
      livingMembers: persons.filter((p) => p.isLiving).length,
      sampleDataActive: samplePersonCount > 0 || settings.sample_data_active === 'true',
    },
    settings,
  };
}
