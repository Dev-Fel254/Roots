import type {
  ConfidenceLevel,
  PersonDTO,
  PersonRecord,
  RelationshipRecord,
  UserRole,
} from '../types/domain.js';
import { parseAvatarConfig } from './avatarDefaults.js';
import { resolveMediaUrl } from './imageService.js';

export interface PhotoPathLookup {
  id: string;
  profile_path: string;
  thumb_path: string;
  status: string;
}

export interface BranchLookup {
  id: string;
  name: string;
  color: string;
}

export interface TreeEdge {
  id: string;
  source: string;
  target: string;
  type: 'parent_child' | 'spouse' | 'sibling';
  parentRole: 'father' | 'mother' | 'parent' | null;
  spouseStatus: string | null;
  confidenceLevel: ConfidenceLevel;
  notes: string | null;
}

export interface PersonRelatives {
  parents: Array<{ personId: string; role: 'father' | 'mother' | 'parent'; confidenceLevel: ConfidenceLevel }>;
  children: Array<{ personId: string; confidenceLevel: ConfidenceLevel }>;
  spouses: Array<{ personId: string; status: string | null; confidenceLevel: ConfidenceLevel }>;
  siblings: Array<{ personId: string; derivedFromSharedParent: boolean; confidenceLevel: ConfidenceLevel }>;
}

export interface LineageResult {
  focusPersonId: string;
  ancestorIds: string[];
  descendantIds: string[];
  highlightedRelationshipIds: string[];
  breadcrumbPaths: Array<Array<{ id: string; fullName: string; generation: number }>>;
}

export interface GenerationalSummaryItem {
  generation: number;
  label: string;
  totalMembers: number;
  documentedCount: number;
  oralHistoryCount: number;
  incompleteCount: number;
  livingCount: number;
  earliestBirthYear: number | null;
  latestBirthYear: number | null;
  dominantConfidence: 'documented' | 'oral_history' | 'incomplete';
}

/**
 * Checks whether adding parentId -> childId would introduce a cycle in parent_child ancestry.
 */
export function wouldCreateCycle(
  parentId: string,
  childId: string,
  relationships: RelationshipRecord[]
): boolean {
  if (parentId === childId) return true;

  // Walk upward from parentId: if we ever reach childId as an ancestor of parentId,
  // then making parentId a parent of childId would form a cycle.
  const parentsOf = new Map<string, string[]>();
  for (const rel of relationships) {
    if (rel.relationship_type === 'parent_child') {
      const list = parentsOf.get(rel.person_b_id) || [];
      list.push(rel.person_a_id);
      parentsOf.set(rel.person_b_id, list);
    }
  }

  const visited = new Set<string>();
  const queue: string[] = [parentId];
  while (queue.length > 0) {
    const current = queue.shift()!;
    if (current === childId) return true;
    if (visited.has(current)) continue;
    visited.add(current);
    const parents = parentsOf.get(current) || [];
    for (const p of parents) {
      if (!visited.has(p)) queue.push(p);
    }
  }
  return false;
}

/**
 * Computes consistent generation levels (1 = earliest known ancestor in a component)
 * from parent_child, spouse, and sibling relationships.
 * Handles bidirectional additions (e.g., adding a parent ABOVE an existing root person).
 */
export function computeGenerations(
  persons: PersonRecord[],
  relationships: RelationshipRecord[]
): Map<string, number> {
  const personIds = persons.map((p) => p.id);
  const childrenOf = new Map<string, string[]>();
  const parentsOf = new Map<string, string[]>();
  const sameLevelPeers = new Map<string, string[]>();

  for (const id of personIds) {
    childrenOf.set(id, []);
    parentsOf.set(id, []);
    sameLevelPeers.set(id, []);
  }

  for (const rel of relationships) {
    if (rel.relationship_type === 'parent_child') {
      childrenOf.get(rel.person_a_id)?.push(rel.person_b_id);
      parentsOf.get(rel.person_b_id)?.push(rel.person_a_id);
    } else if (rel.relationship_type === 'spouse' || rel.relationship_type === 'sibling') {
      sameLevelPeers.get(rel.person_a_id)?.push(rel.person_b_id);
      sameLevelPeers.get(rel.person_b_id)?.push(rel.person_a_id);
    }
  }

  // Group into connected components across all relationships
  const visited = new Set<string>();
  const levels = new Map<string, number>();

  for (const startId of personIds) {
    if (visited.has(startId)) continue;

    // BFS to collect component members
    const component: string[] = [];
    const queue: string[] = [startId];
    visited.add(startId);

    while (queue.length > 0) {
      const curr = queue.shift()!;
      component.push(curr);
      const neighbors = [
        ...(childrenOf.get(curr) || []),
        ...(parentsOf.get(curr) || []),
        ...(sameLevelPeers.get(curr) || []),
      ];
      for (const n of neighbors) {
        if (!visited.has(n)) {
          visited.add(n);
          queue.push(n);
        }
      }
    }

    // Initialize component levels at 0 and relax constraints iteratively
    // Child >= Parent + 1; Spouse/Sibling aligned where possible without violating parent->child
    const compLevel = new Map<string, number>();
    for (const id of component) compLevel.set(id, 0);

    const maxIterations = Math.max(component.length * 4, 20);
    for (let iter = 0; iter < maxIterations; iter++) {
      let changed = false;

      // Enforce parent -> child: level(child) >= level(parent) + 1
      for (const id of component) {
        const pLevel = compLevel.get(id)!;
        for (const childId of childrenOf.get(id) || []) {
          const cLevel = compLevel.get(childId)!;
          if (cLevel < pLevel + 1) {
            compLevel.set(childId, pLevel + 1);
            changed = true;
          }
        }
      }

      // Align spouses/siblings upward if their peer is deeper (only if peer isn't an ancestor/descendant)
      for (const id of component) {
        const myLevel = compLevel.get(id)!;
        for (const peerId of sameLevelPeers.get(id) || []) {
          const peerLevel = compLevel.get(peerId)!;
          if (peerLevel > myLevel) {
            compLevel.set(id, peerLevel);
            changed = true;
          }
        }
      }

      // Pull root parents down close to their children if their children were pushed by a spouse's deeper lineage
      for (const id of component) {
        const parents = parentsOf.get(id) || [];
        const children = childrenOf.get(id) || [];
        if (parents.length === 0 && children.length > 0) {
          const minChildLevel = Math.min(...children.map((c) => compLevel.get(c)!));
          const myLevel = compLevel.get(id)!;
          if (myLevel < minChildLevel - 1) {
            // Only pull if no spouse/sibling anchors them higher
            const peers = sameLevelPeers.get(id) || [];
            const maxPeer = peers.length ? Math.max(...peers.map((p) => compLevel.get(p)!)) : myLevel;
            const target = Math.max(myLevel, Math.min(minChildLevel - 1, Math.max(maxPeer, minChildLevel - 1)));
            if (target > myLevel) {
              compLevel.set(id, target);
              changed = true;
            }
          }
        }
      }

      if (!changed) break;
    }

    // Normalize component so minimum generation is 1
    let minLevel = Infinity;
    for (const val of compLevel.values()) {
      if (val < minLevel) minLevel = val;
    }
    for (const [id, val] of compLevel.entries()) {
      levels.set(id, val - minLevel + 1);
    }
  }

  return levels;
}

export interface HouseholdLookup {
  id: string;
  name: string;
}

export function mapPersonToDTO(
  record: PersonRecord,
  generation: number,
  photoLookup: Map<string, PhotoPathLookup>,
  branchLookup: Map<string, BranchLookup>,
  viewerRole: UserRole | 'guest',
  householdLookup?: Map<string, HouseholdLookup>
): PersonDTO {
  const photo = record.photo_id ? photoLookup.get(record.photo_id) : undefined;
  const branch = record.branch_id ? branchLookup.get(record.branch_id) : undefined;
  const household =
    record.household_id && householdLookup ? householdLookup.get(record.household_id) : undefined;
  const isLiving = Boolean(record.is_living);

  // Privacy protection for living relatives viewed by non-admins
  const canSeeSensitive = viewerRole === 'admin';
  const hideExactBirth = isLiving && Boolean(record.hide_exact_birth_for_living) && !canSeeSensitive;

  let visibleBirthDate = record.birth_date;
  if (hideExactBirth && record.birth_year) {
    visibleBirthDate = String(record.birth_year);
  } else if (hideExactBirth) {
    visibleBirthDate = null;
  }

  const isRestrictedProfile = record.visibility === 'private' && !canSeeSensitive;

  return {
    id: record.id,
    fullName: record.full_name,
    otherNames: isRestrictedProfile ? null : record.other_names,
    gender: record.gender,
    birthDate: isRestrictedProfile ? null : visibleBirthDate,
    birthYear: isRestrictedProfile ? null : record.birth_year,
    birthDateApprox: Boolean(record.birth_date_approx),
    deathDate: record.death_date,
    deathYear: record.death_year,
    deathDateApprox: Boolean(record.death_date_approx),
    isLiving,
    birthplace: isRestrictedProfile ? null : record.birthplace,
    residence:
      record.visibility === 'restricted' && viewerRole === 'viewer'
        ? null
        : isRestrictedProfile
          ? null
          : record.residence,
    occupation: isRestrictedProfile ? null : record.occupation,
    biography: isRestrictedProfile
      ? 'Private details are protected by the family administrator.'
      : record.biography,
    photoId: record.photo_id,
    photoUrl: photo ? resolveMediaUrl(photo.profile_path) : null,
    thumbUrl: photo ? resolveMediaUrl(photo.thumb_path) : null,
    avatarConfig: parseAvatarConfig(record.avatar_config, record.gender),
    familyId: record.family_id || 'family_default',
    branchId: record.branch_id,
    branchName: branch?.name || null,
    branchColor: branch?.color || null,
    householdId: record.household_id || null,
    householdName: household?.name || null,
    confidenceLevel: record.confidence_level,
    confidenceSource: record.confidence_source,
    visibility: record.visibility,
    hideExactBirthForLiving: Boolean(record.hide_exact_birth_for_living),
    isSample: Boolean(record.is_sample),
    generation,
    createdAt: record.created_at,
    updatedAt: record.updated_at,
  };
}

export function buildRelativesIndex(
  persons: PersonRecord[],
  relationships: RelationshipRecord[]
): Map<string, PersonRelatives> {
  const index = new Map<string, PersonRelatives>();
  for (const p of persons) {
    index.set(p.id, { parents: [], children: [], spouses: [], siblings: [] });
  }

  const parentsByChild = new Map<string, string[]>();
  const childrenByParent = new Map<string, string[]>();

  for (const rel of relationships) {
    if (rel.relationship_type === 'parent_child') {
      index.get(rel.person_b_id)?.parents.push({
        personId: rel.person_a_id,
        role: rel.parent_role || 'parent',
        confidenceLevel: rel.confidence_level,
      });
      index.get(rel.person_a_id)?.children.push({
        personId: rel.person_b_id,
        confidenceLevel: rel.confidence_level,
      });

      const pList = parentsByChild.get(rel.person_b_id) || [];
      pList.push(rel.person_a_id);
      parentsByChild.set(rel.person_b_id, pList);

      const cList = childrenByParent.get(rel.person_a_id) || [];
      cList.push(rel.person_b_id);
      childrenByParent.set(rel.person_a_id, cList);
    } else if (rel.relationship_type === 'spouse') {
      index.get(rel.person_a_id)?.spouses.push({
        personId: rel.person_b_id,
        status: rel.spouse_status,
        confidenceLevel: rel.confidence_level,
      });
      index.get(rel.person_b_id)?.spouses.push({
        personId: rel.person_a_id,
        status: rel.spouse_status,
        confidenceLevel: rel.confidence_level,
      });
    } else if (rel.relationship_type === 'sibling') {
      index.get(rel.person_a_id)?.siblings.push({
        personId: rel.person_b_id,
        derivedFromSharedParent: false,
        confidenceLevel: rel.confidence_level,
      });
      index.get(rel.person_b_id)?.siblings.push({
        personId: rel.person_a_id,
        derivedFromSharedParent: false,
        confidenceLevel: rel.confidence_level,
      });
    }
  }

  // Derive sibling relationships from shared parents without duplicating explicit links
  for (const p of persons) {
    const myParents = parentsByChild.get(p.id) || [];
    const entry = index.get(p.id)!;
    const seenSiblings = new Set(entry.siblings.map((s) => s.personId));

    for (const parentId of myParents) {
      for (const siblingId of childrenByParent.get(parentId) || []) {
        if (siblingId !== p.id && !seenSiblings.has(siblingId)) {
          seenSiblings.add(siblingId);
          entry.siblings.push({
            personId: siblingId,
            derivedFromSharedParent: true,
            confidenceLevel: 'documented',
          });
        }
      }
    }
  }

  return index;
}

export function traceLineage(
  focusPersonId: string,
  persons: PersonDTO[],
  relationships: RelationshipRecord[]
): LineageResult {
  const personMap = new Map(persons.map((p) => [p.id, p]));
  const parentsOf = new Map<string, Array<{ parentId: string; relId: string }>>();
  const childrenOf = new Map<string, Array<{ childId: string; relId: string }>>();

  for (const rel of relationships) {
    if (rel.relationship_type === 'parent_child') {
      const pList = parentsOf.get(rel.person_b_id) || [];
      pList.push({ parentId: rel.person_a_id, relId: rel.id });
      parentsOf.set(rel.person_b_id, pList);

      const cList = childrenOf.get(rel.person_a_id) || [];
      cList.push({ childId: rel.person_b_id, relId: rel.id });
      childrenOf.set(rel.person_a_id, cList);
    }
  }

  const ancestorIds = new Set<string>();
  const descendantIds = new Set<string>();
  const highlightedRelIds = new Set<string>();

  // Traverse ancestors
  const ancQueue = [focusPersonId];
  const ancVisited = new Set<string>([focusPersonId]);
  while (ancQueue.length > 0) {
    const curr = ancQueue.shift()!;
    for (const { parentId, relId } of parentsOf.get(curr) || []) {
      highlightedRelIds.add(relId);
      ancestorIds.add(parentId);
      if (!ancVisited.has(parentId)) {
        ancVisited.add(parentId);
        ancQueue.push(parentId);
      }
    }
  }

  // Traverse descendants
  const descQueue = [focusPersonId];
  const descVisited = new Set<string>([focusPersonId]);
  while (descQueue.length > 0) {
    const curr = descQueue.shift()!;
    for (const { childId, relId } of childrenOf.get(curr) || []) {
      highlightedRelIds.add(relId);
      descendantIds.add(childId);
      if (!descVisited.has(childId)) {
        descVisited.add(childId);
        descQueue.push(childId);
      }
    }
  }

  // Build up to 4 breadcrumb lineage paths from earliest known ancestors to focusPersonId
  const paths: Array<Array<{ id: string; fullName: string; generation: number }>> = [];
  function dfsAncestors(currId: string, chain: string[], depth: number) {
    if (paths.length >= 6 || depth > 20) return;
    const parents = parentsOf.get(currId) || [];
    if (parents.length === 0) {
      const ordered = [...chain].reverse().map((id) => {
        const p = personMap.get(id);
        return {
          id,
          fullName: p?.fullName || 'Unknown',
          generation: p?.generation || 1,
        };
      });
      paths.push(ordered);
      return;
    }
    for (const { parentId } of parents) {
      if (!chain.includes(parentId)) {
        dfsAncestors(parentId, [...chain, parentId], depth + 1);
      }
    }
  }
  if (personMap.has(focusPersonId)) {
    dfsAncestors(focusPersonId, [focusPersonId], 0);
  }

  return {
    focusPersonId,
    ancestorIds: Array.from(ancestorIds),
    descendantIds: Array.from(descendantIds),
    highlightedRelationshipIds: Array.from(highlightedRelIds),
    breadcrumbPaths: paths,
  };
}

export function buildGenerationalSummary(persons: PersonDTO[]): GenerationalSummaryItem[] {
  const byGen = new Map<number, PersonDTO[]>();
  for (const p of persons) {
    const list = byGen.get(p.generation) || [];
    list.push(p);
    byGen.set(p.generation, list);
  }

  const maxGen = persons.length ? Math.max(...persons.map((p) => p.generation)) : 0;
  const items: GenerationalSummaryItem[] = [];

  for (let gen = 1; gen <= maxGen; gen++) {
    const members = byGen.get(gen) || [];
    if (members.length === 0) continue;

    let documentedCount = 0;
    let oralHistoryCount = 0;
    let incompleteCount = 0;
    let livingCount = 0;
    const years: number[] = [];

    for (const m of members) {
      if (m.isLiving) livingCount++;
      if (m.birthYear) years.push(m.birthYear);
      if (m.confidenceLevel === 'verified' || m.confidenceLevel === 'documented') {
        documentedCount++;
      } else if (m.confidenceLevel === 'oral_history') {
        oralHistoryCount++;
      } else {
        incompleteCount++;
      }
    }

    let dominantConfidence: 'documented' | 'oral_history' | 'incomplete' = 'incomplete';
    if (documentedCount >= oralHistoryCount && documentedCount >= incompleteCount && documentedCount > 0) {
      dominantConfidence = 'documented';
    } else if (oralHistoryCount >= incompleteCount && oralHistoryCount > 0) {
      dominantConfidence = 'oral_history';
    }

    const fromEnd = maxGen - gen;
    let label = `Generation ${gen}`;
    if (gen === 1 && maxGen > 1) label = `Earliest Known Generation (Level ${gen})`;
    else if (fromEnd === 0 && maxGen > 1) label = `Youngest Generation (Level ${gen})`;

    items.push({
      generation: gen,
      label,
      totalMembers: members.length,
      documentedCount,
      oralHistoryCount,
      incompleteCount,
      livingCount,
      earliestBirthYear: years.length ? Math.min(...years) : null,
      latestBirthYear: years.length ? Math.max(...years) : null,
      dominantConfidence,
    });
  }

  return items;
}
