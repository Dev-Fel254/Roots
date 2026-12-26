import type { DbAdapter } from '../db/types.js';
import type { ConfidenceLevel, PersonRecord } from '../types/domain.js';

export interface DuplicateCheckInput {
  fullName: string;
  otherNames?: string | null;
  birthYear?: number | null;
  birthDate?: string | null;
  birthplace?: string | null;
  parentIds?: string[];
  excludePersonId?: string | null;
}

export interface DuplicateCandidate {
  personId: string;
  fullName: string;
  otherNames: string | null;
  birthYear: number | null;
  birthplace: string | null;
  branchId: string | null;
  branchName: string | null;
  isLiving: boolean;
  confidenceLevel: ConfidenceLevel;
  score: number;
  matchLevel: 'high' | 'medium';
  reasons: string[];
}

function normalizeName(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\(.*?\)/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenize(raw: string): string[] {
  return normalizeName(raw)
    .split(' ')
    .filter((t) => t.length >= 2);
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[n];
}

function parseYear(birthDate?: string | null, birthYear?: number | null): number | null {
  if (typeof birthYear === 'number' && Number.isFinite(birthYear) && birthYear > 0) {
    return Math.trunc(birthYear);
  }
  if (!birthDate) return null;
  const m = String(birthDate).match(/\b(1[0-9]{3}|20[0-9]{2})\b/);
  return m ? Number(m[1]) : null;
}

export async function findPotentialDuplicates(
  db: DbAdapter,
  input: DuplicateCheckInput
): Promise<DuplicateCandidate[]> {
  const queryName = normalizeName(input.fullName || '');
  if (!queryName || queryName.length < 2) return [];

  const [persons, branches, parentRels] = await Promise.all([
    db.query<PersonRecord>('SELECT * FROM persons'),
    db.query<{ id: string; name: string }>('SELECT id, name FROM family_branches'),
    db.query<{ person_a_id: string; person_b_id: string }>(
      "SELECT person_a_id, person_b_id FROM relationships WHERE relationship_type = 'parent_child'"
    ),
  ]);

  const branchNameById = new Map(branches.map((b) => [b.id, b.name]));
  const parentsByPerson = new Map<string, Set<string>>();
  for (const r of parentRels) {
    const set = parentsByPerson.get(r.person_b_id) || new Set<string>();
    set.add(r.person_a_id);
    parentsByPerson.set(r.person_b_id, set);
  }

  const inputTokens = tokenize(input.fullName);
  const inputOther = input.otherNames ? normalizeName(input.otherNames) : '';
  const inputYear = parseYear(input.birthDate, input.birthYear);
  const inputPlace = input.birthplace ? normalizeName(input.birthplace) : '';
  const inputParents = new Set(input.parentIds || []);

  const candidates: DuplicateCandidate[] = [];

  for (const p of persons) {
    if (input.excludePersonId && p.id === input.excludePersonId) continue;

    const pNorm = normalizeName(p.full_name);
    const pTokens = tokenize(p.full_name);
    const pOther = p.other_names ? normalizeName(p.other_names) : '';

    let score = 0;
    const reasons: string[] = [];

    if (pNorm === queryName) {
      score += 55;
      reasons.push('Exact matching name');
    } else {
      const sharedTokens = inputTokens.filter((t) => pTokens.includes(t));
      const unionSize = new Set([...inputTokens, ...pTokens]).size || 1;
      const jaccard = sharedTokens.length / unionSize;
      const dist = levenshtein(queryName, pNorm);
      const maxLen = Math.max(queryName.length, pNorm.length, 1);

      if (jaccard >= 0.65 || dist <= 2 || dist / maxLen <= 0.22) {
        score += 42;
        reasons.push('Very similar full name');
      } else if (sharedTokens.length >= 2 || (sharedTokens.length === 1 && inputTokens.length === 1)) {
        score += 28;
        reasons.push(`Shared name (${sharedTokens.join(', ')})`);
      } else if (
        (inputOther && (pNorm.includes(inputOther) || pOther.includes(inputOther))) ||
        (pOther && queryName.includes(pOther))
      ) {
        score += 30;
        reasons.push('Matches other/maiden name');
      }
    }

    if (score === 0) continue;

    if (inputYear && p.birth_year) {
      const diff = Math.abs(inputYear - p.birth_year);
      if (diff === 0) {
        score += 25;
        reasons.push(`Same birth year (${p.birth_year})`);
      } else if (diff <= 3) {
        score += 15;
        reasons.push(`Close birth year (${p.birth_year})`);
      } else if (diff > 12) {
        score -= 35;
      }
    }

    if (inputPlace && p.birthplace) {
      const pPlace = normalizeName(p.birthplace);
      if (pPlace === inputPlace || pPlace.includes(inputPlace) || inputPlace.includes(pPlace)) {
        score += 12;
        reasons.push(`Matching birthplace (${p.birthplace})`);
      }
    }

    const existingParents = parentsByPerson.get(p.id);
    if (existingParents && inputParents.size > 0) {
      let sharedParentCount = 0;
      for (const pid of inputParents) {
        if (existingParents.has(pid)) sharedParentCount++;
      }
      if (sharedParentCount > 0) {
        score += 25;
        reasons.push('Same recorded parent');
      }
    }

    if (score >= 40) {
      candidates.push({
        personId: p.id,
        fullName: p.full_name,
        otherNames: p.other_names,
        birthYear: p.birth_year,
        birthplace: p.birthplace,
        branchId: p.branch_id,
        branchName: p.branch_id ? branchNameById.get(p.branch_id) || null : null,
        isLiving: Boolean(p.is_living),
        confidenceLevel: p.confidence_level,
        score,
        matchLevel: score >= 65 ? 'high' : 'medium',
        reasons,
      });
    }
  }

  return candidates.sort((a, b) => b.score - a.score).slice(0, 5);
}
