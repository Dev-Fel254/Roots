import type { PersonDTO, RelationshipRecord } from '../types/family';

export type AnchorRelationChoice =
  | 'mother'
  | 'father'
  | 'grandfather'
  | 'grandmother'
  | 'daughter'
  | 'son'
  | 'grandchild'
  | 'sister'
  | 'brother'
  | 'aunt'
  | 'uncle'
  | 'cousin'
  | 'spouse';

export function parseBirthYearFromInput(dateStr?: string | null): number | null {
  if (!dateStr) return null;
  const match = String(dateStr).match(/\b(1[0-9]{3}|20[0-9]{2})\b/);
  return match ? Number(match[1]) : null;
}

export function getParents(
  personId: string,
  relationships: RelationshipRecord[]
): Array<{ personId: string; role: 'father' | 'mother' | 'parent' | null }> {
  const result: Array<{ personId: string; role: 'father' | 'mother' | 'parent' | null }> = [];
  const seen = new Set<string>();
  for (const rel of relationships) {
    if (rel.relationship_type === 'parent_child' && rel.person_b_id === personId) {
      if (!seen.has(rel.person_a_id)) {
        seen.add(rel.person_a_id);
        result.push({ personId: rel.person_a_id, role: rel.parent_role });
      }
    }
  }
  return result;
}

export function getChildren(personId: string, relationships: RelationshipRecord[]): Set<string> {
  const children = new Set<string>();
  for (const rel of relationships) {
    if (rel.relationship_type === 'parent_child' && rel.person_a_id === personId) {
      children.add(rel.person_b_id);
    }
  }
  return children;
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

export interface KinshipProfile {
  parents: Set<string>;
  grandparents: Set<string>;
  children: Set<string>;
  grandchildren: Set<string>;
  ancestors: Set<string>;
  descendants: Set<string>;
  siblings: Set<string>;
  spouses: Set<string>;
  auntsUncles: Set<string>;
  niecesNephews: Set<string>;
  cousins: Set<string>;
  forbiddenSpouseIds: Set<string>;
}

/**
 * Derives close & extended blood and marriage kinship sets from parent_child, sibling, and spouse records.
 */
export function getKinshipProfile(
  personId: string,
  relationships: RelationshipRecord[]
): KinshipProfile {
  const directParents = getParents(personId, relationships);
  const parents = new Set(directParents.map((p) => p.personId));
  const grandparents = new Set<string>();
  for (const pid of parents) {
    for (const gp of getParents(pid, relationships)) {
      grandparents.add(gp.personId);
    }
  }

  const children = getChildren(personId, relationships);
  const grandchildren = new Set<string>();
  for (const cid of children) {
    for (const gc of getChildren(cid, relationships)) {
      grandchildren.add(gc);
    }
  }

  const ancestors = getAncestors(personId, relationships);
  const descendants = getDescendants(personId, relationships);
  const siblings = getSiblings(personId, relationships);
  const spouses = getSpouses(personId, relationships);

  // Blood aunts/uncles = siblings of parents (and great-aunts/uncles = siblings of older ancestors)
  // Plus their spouses (aunts/uncles by marriage)
  const auntsUncles = new Set<string>();
  const directAuntsUnclesBlood = new Set<string>();
  for (const pid of parents) {
    for (const sib of getSiblings(pid, relationships)) {
      if (sib !== pid && !parents.has(sib)) {
        directAuntsUnclesBlood.add(sib);
        auntsUncles.add(sib);
        for (const sp of getSpouses(sib, relationships)) {
          auntsUncles.add(sp);
        }
      }
    }
  }

  const ancestorSiblings = new Set<string>();
  for (const anc of ancestors) {
    for (const sib of getSiblings(anc, relationships)) {
      if (!ancestors.has(sib) && sib !== personId) {
        ancestorSiblings.add(sib);
        auntsUncles.add(sib);
        for (const sp of getSpouses(sib, relationships)) {
          auntsUncles.add(sp);
        }
      }
    }
  }

  // Nieces & nephews = descendants of siblings
  const niecesNephews = new Set<string>();
  for (const sib of siblings) {
    for (const desc of getDescendants(sib, relationships)) {
      if (desc !== personId && !descendants.has(desc)) {
        niecesNephews.add(desc);
      }
    }
  }

  // Cousins = children/descendants of aunts/uncles (or older ancestor siblings), excluding direct line & siblings
  const cousins = new Set<string>();
  for (const au of directAuntsUnclesBlood) {
    for (const desc of getDescendants(au, relationships)) {
      if (desc !== personId && !siblings.has(desc) && !ancestors.has(desc) && !descendants.has(desc)) {
        cousins.add(desc);
      }
    }
  }
  for (const ancSib of ancestorSiblings) {
    for (const desc of getDescendants(ancSib, relationships)) {
      if (
        desc !== personId &&
        !siblings.has(desc) &&
        !ancestors.has(desc) &&
        !descendants.has(desc) &&
        !auntsUncles.has(desc)
      ) {
        cousins.add(desc);
      }
    }
  }

  const forbiddenSpouseIds = new Set<string>([
    personId,
    ...ancestors,
    ...descendants,
    ...siblings,
    ...auntsUncles,
    ...niecesNephews,
    ...cousins,
  ]);
  // Also exclude spouses of parents, siblings, children, nieces/nephews, and cousins
  for (const relId of [...parents, ...siblings, ...children, ...niecesNephews, ...cousins]) {
    for (const sp of getSpouses(relId, relationships)) {
      if (!spouses.has(sp)) {
        forbiddenSpouseIds.add(sp);
      }
    }
  }

  return {
    parents,
    grandparents,
    children,
    grandchildren,
    ancestors,
    descendants,
    siblings,
    spouses,
    auntsUncles,
    niecesNephews,
    cousins,
    forbiddenSpouseIds,
  };
}

export interface CandidateFilterContext {
  persons: PersonDTO[];
  relationships: RelationshipRecord[];
  recordMode: 'new' | 'edit' | 'relative';
  targetPersonId?: string;
  anchorPersonId?: string;
  anchorRelation?: AnchorRelationChoice;
  subjectBirthYear?: number | null;
  subjectGender?: 'male' | 'female' | 'other' | 'unknown' | '';
  selectedFatherId?: string;
  selectedMotherId?: string;
  selectedSpouseId?: string;
  selectedChildIds?: string[];
  selectedSiblingIds?: string[];
  includeAlreadyMarriedSpouses?: boolean;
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
    subjectGender = '',
    selectedFatherId = '',
    selectedMotherId = '',
    selectedSpouseId = '',
    selectedChildIds = [],
    selectedSiblingIds = [],
    includeAlreadyMarriedSpouses = false,
  } = ctx;

  const subjectId = recordMode === 'edit' ? targetPersonId : undefined;
  const anchorId = recordMode === 'relative' ? anchorPersonId : undefined;
  const anchorPerson = anchorId ? persons.find((p) => p.id === anchorId) : undefined;

  const subjectKin = subjectId ? getKinshipProfile(subjectId, relationships) : null;
  const anchorKin = anchorId ? getKinshipProfile(anchorId, relationships) : null;

  const subjectAncestors = subjectKin?.ancestors || new Set<string>();
  const subjectDescendants = subjectKin?.descendants || new Set<string>();
  const subjectSiblings = subjectKin?.siblings || new Set<string>();
  const subjectSpouses = subjectKin?.spouses || new Set<string>();

  const anchorAncestors = anchorKin?.ancestors || new Set<string>();
  const anchorDescendants = anchorKin?.descendants || new Set<string>();
  const anchorSiblings = anchorKin?.siblings || new Set<string>();

  // Any children already chosen on the form (plus their descendants) cannot be parents or spouses
  const formChildSubtree = new Set<string>();
  for (const cid of selectedChildIds) {
    formChildSubtree.add(cid);
    for (const d of getDescendants(cid, relationships)) {
      formChildSubtree.add(d);
    }
  }

  // Any parents already chosen on the form (plus their extended kinship) cannot be spouses or children
  const formParentAncestors = new Set<string>();
  const formKinExclusions = new Set<string>();
  for (const pid of [selectedFatherId, selectedMotherId]) {
    if (!pid) continue;
    formParentAncestors.add(pid);
    formKinExclusions.add(pid);
    const pKin = getKinshipProfile(pid, relationships);
    for (const a of pKin.ancestors) {
      formParentAncestors.add(a);
      formKinExclusions.add(a);
    }
    // Selecting Father or Mother means their descendants (Siblings, Nieces, Nephews), siblings (Aunts/Uncles), cousins, and spouses are close relatives -> NEVER spouse candidates!
    for (const desc of pKin.descendants) formKinExclusions.add(desc);
    for (const sib of pKin.siblings) {
      formKinExclusions.add(sib);
      for (const sp of getSpouses(sib, relationships)) formKinExclusions.add(sp);
      for (const desc of getDescendants(sib, relationships)) formKinExclusions.add(desc);
    }
    for (const au of pKin.auntsUncles) formKinExclusions.add(au);
    for (const c of pKin.cousins) formKinExclusions.add(c);
    for (const nn of pKin.niecesNephews) formKinExclusions.add(nn);
  }

  for (const sid of selectedSiblingIds) {
    formKinExclusions.add(sid);
    const sKin = getKinshipProfile(sid, relationships);
    for (const id of [
      ...sKin.ancestors,
      ...sKin.siblings,
      ...sKin.descendants,
      ...sKin.auntsUncles,
      ...sKin.cousins,
    ]) {
      formKinExclusions.add(id);
    }
  }

  // Build shared downward exclusion set (people who cannot be Father, Mother, or Spouse)
  const downwardExclusions = new Set<string>([...subjectDescendants, ...formChildSubtree]);
  if (subjectId) downwardExclusions.add(subjectId);

  if (anchorId) {
    if (
      anchorRelation === 'mother' ||
      anchorRelation === 'father' ||
      anchorRelation === 'grandfather' ||
      anchorRelation === 'grandmother' ||
      anchorRelation === 'aunt' ||
      anchorRelation === 'uncle' ||
      anchorRelation === 'cousin' ||
      anchorRelation === 'spouse' ||
      anchorRelation === 'brother' ||
      anchorRelation === 'sister'
    ) {
      downwardExclusions.add(anchorId);
      for (const d of anchorDescendants) downwardExclusions.add(d);
    } else if (
      anchorRelation === 'son' ||
      anchorRelation === 'daughter' ||
      anchorRelation === 'grandchild'
    ) {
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
    if (subjectKin && (subjectKin.cousins.has(p.id) || subjectKin.niecesNephews.has(p.id))) {
      return false;
    }

    if (
      anchorId &&
      (anchorRelation === 'son' || anchorRelation === 'daughter' || anchorRelation === 'grandchild') &&
      p.id === anchorId
    ) {
      return false;
    }

    if (subjectBirthYear && p.birthYear && p.birthYear >= subjectBirthYear - 10) {
      return false;
    }
    if (
      anchorId &&
      (anchorRelation === 'father' ||
        anchorRelation === 'mother' ||
        anchorRelation === 'grandfather' ||
        anchorRelation === 'grandmother') &&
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

  // Determine effective gender when known so Spouse excludes same-gender records cleanly
  let effectiveGender: 'male' | 'female' | '' =
    subjectGender === 'male' || subjectGender === 'female' ? subjectGender : '';
  if (!effectiveGender && anchorRelation === 'spouse' && anchorPerson?.gender) {
    if (anchorPerson.gender === 'male') effectiveGender = 'female';
    else if (anchorPerson.gender === 'female') effectiveGender = 'male';
  }

  const effectiveBirthYear =
    subjectBirthYear ||
    (anchorRelation === 'spouse' ? anchorPerson?.birthYear ?? null : null);

  const spouses = persons.filter((p) => {
    if (p.id === selectedSpouseId || subjectSpouses.has(p.id)) return true;

    if (downwardExclusions.has(p.id)) return false;
    if (subjectKin?.forbiddenSpouseIds.has(p.id)) return false;
    if (formParentAncestors.has(p.id) || formKinExclusions.has(p.id)) return false;

    if (effectiveGender === 'male' && p.gender === 'male') return false;
    if (effectiveGender === 'female' && p.gender === 'female') return false;

    if (effectiveBirthYear && p.birthYear && Math.abs(effectiveBirthYear - p.birthYear) > 40) {
      return false;
    }

    if (anchorId && anchorKin) {
      if (p.id === anchorId) return false;
      if (anchorRelation === 'spouse') {
        if (anchorKin.forbiddenSpouseIds.has(p.id)) return false;
      } else if (
        anchorRelation === 'father' ||
        anchorRelation === 'mother' ||
        anchorRelation === 'grandfather' ||
        anchorRelation === 'grandmother'
      ) {
        if (anchorSiblings.has(p.id) || anchorKin.auntsUncles.has(p.id) || anchorKin.cousins.has(p.id)) {
          return false;
        }
      } else if (
        anchorRelation === 'brother' ||
        anchorRelation === 'sister' ||
        anchorRelation === 'aunt' ||
        anchorRelation === 'uncle' ||
        anchorRelation === 'cousin'
      ) {
        if (anchorKin.forbiddenSpouseIds.has(p.id)) return false;
      }
    }

    // Hide people who are already married to someone else unless explicitly requested
    if (!includeAlreadyMarriedSpouses) {
      const existingSpouses = getSpouses(p.id, relationships);
      if (existingSpouses.size > 0) {
        return false;
      }
    }

    return true;
  });

  const children = persons.filter((p) => {
    if (p.id === subjectId || p.id === anchorId) return false;
    if (subjectAncestors.has(p.id) || subjectSiblings.has(p.id) || subjectSpouses.has(p.id)) {
      return false;
    }
    if (subjectKin && (subjectKin.auntsUncles.has(p.id) || subjectKin.cousins.has(p.id))) {
      return false;
    }
    if (formParentAncestors.has(p.id) || p.id === selectedSpouseId || selectedSiblingIds.includes(p.id)) {
      return false;
    }
    if (
      anchorId &&
      (anchorRelation === 'father' ||
        anchorRelation === 'mother' ||
        anchorRelation === 'grandfather' ||
        anchorRelation === 'grandmother')
    ) {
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
    if (
      anchorId &&
      (anchorRelation === 'father' ||
        anchorRelation === 'mother' ||
        anchorRelation === 'grandfather' ||
        anchorRelation === 'grandmother')
    ) {
      if (anchorDescendants.has(p.id)) return false;
    }
    return true;
  });

  return { fathers, mothers, spouses, children, siblings };
}
