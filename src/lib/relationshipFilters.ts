import type { PersonDTO, RelationshipRecord } from '../types/family';

export type AnchorRelationChoice =
  | 'mother'
  | 'father'
  | 'daughter'
  | 'son'
  | 'sister'
  | 'brother'
  | 'spouse';

export function parseBirthYearFromInput(dateStr?: string | null): number | null {
  if (!dateStr) return null;
  const match = String(dateStr).match(/\b(1[0-9]{3}|20[0-9]{2})\b/);
  return match ? Number(match[1]) : null;
}

export function getAncestors(
  personId: string,
  relationships: RelationshipRecord[]
): Set<string> {
  const parentsOf = new Map<string, string[]>();
  for (const rel of relationships) {
    if (rel.relationship_type === 'parent_child') {
      const list = parentsOf.get(rel.person_b_id) || [];
      list.push(rel.person_a_id);
      parentsOf.set(rel.person_b_id, list);
    }
  }

  const visited = new Set<string>();
  const queue = [...(parentsOf.get(personId) || [])];
  while (queue.length > 0) {
    const curr = queue.shift()!;
    if (visited.has(curr)) continue;
    visited.add(curr);
    for (const p of parentsOf.get(curr) || []) {
      if (!visited.has(p)) queue.push(p);
    }
  }
  return visited;
}

export function getDescendants(
  personId: string,
  relationships: RelationshipRecord[]
): Set<string> {
  const childrenOf = new Map<string, string[]>();
  for (const rel of relationships) {
    if (rel.relationship_type === 'parent_child') {
      const list = childrenOf.get(rel.person_a_id) || [];
      list.push(rel.person_b_id);
      childrenOf.set(rel.person_a_id, list);
    }
  }

  const visited = new Set<string>();
  const queue = [...(childrenOf.get(personId) || [])];
  while (queue.length > 0) {
    const curr = queue.shift()!;
    if (visited.has(curr)) continue;
    visited.add(curr);
    for (const c of childrenOf.get(curr) || []) {
      if (!visited.has(c)) queue.push(c);
    }
  }
  return visited;
}

export function getSpouses(
  personId: string,
  relationships: RelationshipRecord[]
): Set<string> {
  const spouses = new Set<string>();
  for (const rel of relationships) {
    if (rel.relationship_type === 'spouse') {
      if (rel.person_a_id === personId) spouses.add(rel.person_b_id);
      else if (rel.person_b_id === personId) spouses.add(rel.person_a_id);
    }
  }
  return spouses;
}

export function getSiblings(
  personId: string,
  relationships: RelationshipRecord[]
): Set<string> {
  const siblings = new Set<string>();
  const myParents: string[] = [];
  const childrenOf = new Map<string, string[]>();

  for (const rel of relationships) {
    if (rel.relationship_type === 'sibling') {
      if (rel.person_a_id === personId) siblings.add(rel.person_b_id);
      else if (rel.person_b_id === personId) siblings.add(rel.person_a_id);
    } else if (rel.relationship_type === 'parent_child') {
      if (rel.person_b_id === personId) myParents.push(rel.person_a_id);
      const list = childrenOf.get(rel.person_a_id) || [];
      list.push(rel.person_b_id);
      childrenOf.set(rel.person_a_id, list);
    }
  }

  for (const parentId of myParents) {
    for (const childId of childrenOf.get(parentId) || []) {
      if (childId !== personId) siblings.add(childId);
    }
  }
  return siblings;
}

export interface CandidateFilterContext {
  persons: PersonDTO[];
  relationships: RelationshipRecord[];
  recordMode: 'new' | 'edit' | 'relative';
  targetPersonId?: string;
  anchorPersonId?: string;
  anchorRelation?: AnchorRelationChoice;
  subjectBirthYear?: number | null;
  selectedFatherId?: string;
  selectedMotherId?: string;
  selectedSpouseId?: string;
  selectedChildIds?: string[];
  selectedSiblingIds?: string[];
}

export interface FilteredCandidates {
  fathers: PersonDTO[];
  mothers: PersonDTO[];
  spouses: PersonDTO[];
  children: PersonDTO[];
  siblings: PersonDTO[];
}

export function getRelationshipCandidates(ctx: CandidateFilterContext): FilteredCandidates {
  const {
    persons,
    relationships,
    recordMode,
    targetPersonId,
    anchorPersonId,
    anchorRelation,
    subjectBirthYear,
    selectedFatherId = '',
    selectedMotherId = '',
    selectedSpouseId = '',
    selectedChildIds = [],
    selectedSiblingIds = [],
  } = ctx;

  const subjectId = recordMode === 'edit' ? targetPersonId : undefined;
  const anchorId = recordMode === 'relative' ? anchorPersonId : undefined;
  const anchorPerson = anchorId ? persons.find((p) => p.id === anchorId) : undefined;

  const subjectAncestors = subjectId ? getAncestors(subjectId, relationships) : new Set<string>();
  const subjectDescendants = subjectId
    ? getDescendants(subjectId, relationships)
    : new Set<string>();
  const subjectSiblings = subjectId ? getSiblings(subjectId, relationships) : new Set<string>();
  const subjectSpouses = subjectId ? getSpouses(subjectId, relationships) : new Set<string>();

  const anchorAncestors = anchorId ? getAncestors(anchorId, relationships) : new Set<string>();
  const anchorDescendants = anchorId
    ? getDescendants(anchorId, relationships)
    : new Set<string>();
  const anchorSiblings = anchorId ? getSiblings(anchorId, relationships) : new Set<string>();

  // Any children already chosen on the form (plus their descendants) cannot be parents or spouses
  const formChildSubtree = new Set<string>();
  for (const cid of selectedChildIds) {
    formChildSubtree.add(cid);
    for (const d of getDescendants(cid, relationships)) {
      formChildSubtree.add(d);
    }
  }

  // Any parents already chosen on the form (plus their ancestors) cannot be children or spouses
  const formParentAncestors = new Set<string>();
  for (const pid of [selectedFatherId, selectedMotherId]) {
    if (!pid) continue;
    formParentAncestors.add(pid);
    for (const a of getAncestors(pid, relationships)) {
      formParentAncestors.add(a);
    }
  }

  // Build shared downward exclusion set (people who cannot be Father, Mother, or Spouse)
  const downwardExclusions = new Set<string>([...subjectDescendants, ...formChildSubtree]);
  if (subjectId) downwardExclusions.add(subjectId);

  if (anchorId) {
    if (
      anchorRelation === 'mother' ||
      anchorRelation === 'father' ||
      anchorRelation === 'spouse' ||
      anchorRelation === 'brother' ||
      anchorRelation === 'sister'
    ) {
      // Adding a parent/grandparent, spouse, or sibling of anchorPerson:
      // anchorPerson's children/grandchildren (and anchorPerson for parent/spouse/sibling) cannot be Father, Mother, or Spouse
      downwardExclusions.add(anchorId);
      for (const d of anchorDescendants) downwardExclusions.add(d);
    } else if (anchorRelation === 'son' || anchorRelation === 'daughter') {
      // Adding a child of anchorPerson: anchorPerson's children (siblings of new child) and descendants cannot be Father, Mother, or Spouse
      for (const d of anchorDescendants) downwardExclusions.add(d);
    }
  }

  const isParentCandidate = (p: PersonDTO, role: 'father' | 'mother'): boolean => {
    if (role === 'father' && p.gender === 'female') return false;
    if (role === 'mother' && p.gender === 'male') return false;
    if (downwardExclusions.has(p.id)) return false;
    if (p.id === selectedSpouseId) return false;
    if (selectedSiblingIds.includes(p.id)) return false;
    if (role === 'father' && p.id === selectedMotherId) return false;
    if (role === 'mother' && p.id === selectedFatherId) return false;
    if (subjectSiblings.has(p.id) || subjectSpouses.has(p.id)) return false;

    // If adding a child below anchorPerson, anchorPerson is already a parent; don't let anchorPerson's siblings be confused as other parent unless spouse
    if (anchorId && (anchorRelation === 'son' || anchorRelation === 'daughter')) {
      if (p.id === anchorId) return false; // already connected as parent
    }

    // Age sanity: a parent/grandparent cannot be born after or within 10 years of the child
    if (subjectBirthYear && p.birthYear && p.birthYear >= subjectBirthYear - 10) {
      return false;
    }
    if (
      anchorId &&
      (anchorRelation === 'father' || anchorRelation === 'mother') &&
      anchorPerson?.birthYear &&
      p.birthYear &&
      p.birthYear >= anchorPerson.birthYear - 20
    ) {
      return false;
    }

    return true;
  };

  const fathers = persons.filter((p) => isParentCandidate(p, 'father'));
  const mothers = persons.filter((p) => isParentCandidate(p, 'mother'));

  const spouses = persons.filter((p) => {
    if (downwardExclusions.has(p.id)) return false;
    if (subjectAncestors.has(p.id) || subjectSiblings.has(p.id)) return false;
    if (formParentAncestors.has(p.id)) return false;
    if (selectedSiblingIds.includes(p.id)) return false;

    if (anchorId) {
      if (p.id === anchorId) return false;
      if (anchorRelation === 'spouse') {
        if (anchorAncestors.has(p.id) || anchorSiblings.has(p.id)) return false;
      }
      if (anchorRelation === 'father' || anchorRelation === 'mother') {
        // Grandfather/grandmother cannot be anchorPerson's siblings or descendants;
        // anchorPerson's *other* parent IS allowed as spouse of the new parent, but anchorPerson's grandparents are ancestors of the co-parent so exclude them if >1 hop up
        if (anchorSiblings.has(p.id)) return false;
      }
    }
    return true;
  });

  const children = persons.filter((p) => {
    if (p.id === subjectId || p.id === anchorId) return false;
    if (subjectAncestors.has(p.id) || subjectSiblings.has(p.id) || subjectSpouses.has(p.id)) {
      return false;
    }
    if (formParentAncestors.has(p.id) || p.id === selectedSpouseId || selectedSiblingIds.includes(p.id)) {
      return false;
    }
    if (anchorId && (anchorRelation === 'father' || anchorRelation === 'mother')) {
      if (anchorAncestors.has(p.id)) return false;
    }
    if (anchorId && anchorRelation === 'spouse') {
      if (anchorAncestors.has(p.id) || anchorSiblings.has(p.id)) return false;
    }
    if (subjectBirthYear && p.birthYear && p.birthYear <= subjectBirthYear + 10) {
      return false;
    }
    return true;
  });

  const siblings = persons.filter((p) => {
    if (p.id === subjectId || p.id === anchorId) return false;
    if (subjectAncestors.has(p.id) || subjectDescendants.has(p.id) || subjectSpouses.has(p.id)) {
      return false;
    }
    if (formParentAncestors.has(p.id) || formChildSubtree.has(p.id) || p.id === selectedSpouseId) {
      return false;
    }
    if (anchorId && (anchorRelation === 'father' || anchorRelation === 'mother')) {
      if (anchorDescendants.has(p.id)) return false;
    }
    return true;
  });

  return { fathers, mothers, spouses, children, siblings };
}
