import type { DbAdapter } from '../db/types.js';
import type {
  BranchRecord,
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
  type PersonRelatives,
  type PhotoPathLookup,
} from './treeEngine.js';

export interface HydratedFamilySnapshot {
  persons: PersonDTO[];
  relationships: RelationshipRecord[];
  branches: Array<BranchRecord & { memberCount: number }>;
  relativesByPerson: Record<string, PersonRelatives>;
  generationalSummary: GenerationalSummaryItem[];
  stats: {
    totalMembers: number;
    totalGenerations: number;
    totalBranches: number;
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
  const [personRows, relRows, branchRows, photoRows, storyCountRow, samplePersonRow, settings] =
    await Promise.all([
      db.query<PersonRecord>(
        'SELECT * FROM persons ORDER BY birth_year ASC NULLS LAST, full_name ASC'
      ),
      db.query<RelationshipRecord>('SELECT * FROM relationships ORDER BY created_at ASC'),
      db.query<BranchRecord>('SELECT * FROM family_branches ORDER BY name ASC'),
      db.query<PhotoPathLookup>(
        "SELECT id, profile_path, thumb_path, status FROM photographs WHERE status = 'approved'"
      ),
      db.queryOne<{ cnt: number | string }>(
        "SELECT COUNT(*) as cnt FROM family_stories WHERE status = 'approved'"
      ),
      db.queryOne<{ cnt: number | string }>(
        'SELECT COUNT(*) as cnt FROM persons WHERE is_sample = 1'
      ),
      getAppSettingsMap(db),
    ]);

  const photoLookup = new Map<string, PhotoPathLookup>(photoRows.map((p) => [p.id, p]));
  const branchLookup = new Map<string, BranchLookup>(
    branchRows.map((b) => [b.id, { id: b.id, name: b.name, color: b.color }])
  );

  const generations = computeGenerations(personRows, relRows);
  const relativesMap = buildRelativesIndex(personRows, relRows);

  const persons = personRows.map((row) =>
    mapPersonToDTO(row, generations.get(row.id) || 1, photoLookup, branchLookup, viewerRole)
  );

  const branchCounts = new Map<string, number>();
  for (const p of persons) {
    if (p.branchId) {
      branchCounts.set(p.branchId, (branchCounts.get(p.branchId) || 0) + 1);
    }
  }

  const branches = branchRows.map((b) => ({
    ...b,
    memberCount: branchCounts.get(b.id) || 0,
  }));

  const storyCount = Number(storyCountRow?.cnt ?? 0);
  const samplePersonCount = Number(samplePersonRow?.cnt ?? 0);

  const generationalSummary = buildGenerationalSummary(persons);
  const relativesByPerson: Record<string, PersonRelatives> = {};
  for (const [id, rels] of relativesMap.entries()) {
    relativesByPerson[id] = rels;
  }

  return {
    persons,
    relationships: relRows,
    branches,
    relativesByPerson,
    generationalSummary,
    stats: {
      totalMembers: persons.length,
      totalGenerations: generationalSummary.length,
      totalBranches: branches.length,
      totalStories: storyCount,
      livingMembers: persons.filter((p) => p.isLiving).length,
      sampleDataActive: samplePersonCount > 0 || settings.sample_data_active === 'true',
    },
    settings,
  };
}
