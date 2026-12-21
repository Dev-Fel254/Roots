import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { MapPin, Search, Trees } from 'lucide-react';
import { ProfilePortrait } from '../components/PersonAvatar';
import { ConfidenceBadge, PersonDetailModal } from '../components/PersonDetailModal';
import { usePreferences } from '../context/PreferencesContext';
import { apiFetch } from '../lib/api';
import type { BranchDTO, PersonDTO } from '../types/family';

export function SearchPage() {
  const { t } = usePreferences();
  const [searchParams] = useSearchParams();
  const [q, setQ] = useState(searchParams.get('q') || '');
  const [branchId, setBranchId] = useState('');
  const [generation, setGeneration] = useState('');

  const [allPersons, setAllPersons] = useState<PersonDTO[]>([]);
  const [results, setResults] = useState<PersonDTO[]>([]);
  const [branches, setBranches] = useState<BranchDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalPersonId, setModalPersonId] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<{ persons: PersonDTO[]; branches: BranchDTO[] }>('/api/family/tree')
      .then((d) => {
        setAllPersons(d.persons);
        setBranches(d.branches);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    setLoading(true);
    const params = new URLSearchParams();
    if (q.trim()) params.set('q', q.trim());
    if (branchId) params.set('branchId', branchId);
    if (generation) params.set('generation', generation);

    apiFetch<{ results: PersonDTO[] }>(`/api/family/search?${params.toString()}`)
      .then((d) => setResults(d.results))
      .catch(() => setResults([]))
      .finally(() => setLoading(false));
  }, [q, branchId, generation]);

  const maxGen = allPersons.length ? Math.max(...allPersons.map((p) => p.generation)) : 0;

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 space-y-6">
      <div>
        <h1 className="font-serif-heritage text-3xl sm:text-4xl font-bold">
          Find a Family Member
        </h1>
        <p className="text-[var(--text-secondary)]">
          Search by full name, nickname, family branch, {t('generation').toLowerCase()}, occupation, or place of residence.
        </p>
      </div>

      <div className="surface-card rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-4 gap-3">
        <div className="sm:col-span-2 relative">
          <Search className="w-4 h-4 text-[var(--text-secondary)] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Name, nickname, occupation, town..."
            className="w-full pl-10 pr-3 py-2.5 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)]"
          />
        </div>

        <select
          value={branchId}
          onChange={(e) => setBranchId(e.target.value)}
          aria-label="Filter by family branch"
          className="px-3 py-2.5 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)]"
        >
          <option value="">All Branches</option>
          {branches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>

        <select
          value={generation}
          onChange={(e) => setGeneration(e.target.value)}
          aria-label={`Filter by ${t('generation')}`}
          className="px-3 py-2.5 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)]"
        >
          <option value="">All {t('generations')}</option>
          {Array.from({ length: maxGen }, (_, i) => i + 1).map((g) => (
            <option key={g} value={g}>
              {t('generation')} {g}
            </option>
          ))}
        </select>
      </div>

      {loading ? (
        <p className="text-[var(--text-secondary)]">Searching family records...</p>
      ) : results.length === 0 ? (
        <div className="surface-card rounded-2xl p-8 text-center text-[var(--text-secondary)]">
          No relatives matched your search. Try a shorter name or clear your filters.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {results.map((person) => (
            <div
              key={person.id}
              className="surface-card rounded-2xl p-4 flex items-start justify-between gap-3"
            >
              <button
                type="button"
                onClick={() => setModalPersonId(person.id)}
                className="flex items-start gap-3.5 text-left flex-1 cursor-pointer"
              >
                <ProfilePortrait
                  fullName={person.fullName}
                  photoUrl={person.photoUrl}
                  thumbUrl={person.thumbUrl}
                  avatarConfig={person.avatarConfig}
                  size={56}
                />
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h2 className="font-serif-heritage text-xl font-bold leading-tight">
                      {person.fullName}
                    </h2>
                    <span className="text-xs px-2 py-0.5 rounded bg-[var(--bg-muted)]">
                      Level {person.generation}
                    </span>
                  </div>
                  <p className="text-sm text-[var(--text-secondary)]">
                    {person.birthYear ? `Born ${person.birthYear}` : 'Birth year unknown'}
                    {person.occupation ? ` • ${person.occupation}` : ''}
                  </p>
                  {person.residence && (
                    <p className="text-xs text-[var(--text-secondary)] inline-flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5" />
                      {person.residence}
                    </p>
                  )}
                  <div className="pt-1">
                    <ConfidenceBadge level={person.confidenceLevel} />
                  </div>
                </div>
              </button>

              <Link
                to={`/tree?focus=${person.id}`}
                title="Highlight in Family Tree"
                className="p-2.5 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-muted)] shrink-0"
              >
                <Trees className="w-4 h-4 text-[var(--accent-forest)]" />
              </Link>
            </div>
          ))}
        </div>
      )}

      <PersonDetailModal
        personId={modalPersonId}
        allPersons={allPersons}
        onClose={() => setModalPersonId(null)}
        onSelectPerson={(id) => setModalPersonId(id)}
      />
    </div>
  );
}
