import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, Calendar, PlusCircle, ShieldCheck, Sparkles, User } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useAutoRefresh } from '../hooks/useAutoRefresh';
import { apiFetch } from '../lib/api';
import type { BranchDTO, PersonDTO, StoryItem } from '../types/family';

const CATEGORIES = [
  { value: '', label: 'All Categories' },
  { value: 'biography', label: 'Personal Biography' },
  { value: 'historical_account', label: 'Historical Account' },
  { value: 'oral_history', label: 'Oral Family History' },
  { value: 'family_event', label: 'Family Event' },
  { value: 'milestone', label: 'Milestone' },
  { value: 'tradition', label: 'Family Tradition' },
  { value: 'early_generation', label: 'Earlier Generations' },
];

export function StoriesPage() {
  const { user } = useAuth();
  const [stories, setStories] = useState<StoryItem[]>([]);
  const [branches, setBranches] = useState<BranchDTO[]>([]);
  const [persons, setPersons] = useState<PersonDTO[]>([]);
  const [loading, setLoading] = useState(true);

  const [categoryFilter, setCategoryFilter] = useState('');
  const [branchFilter, setBranchFilter] = useState('');
  const [factFilter, setFactFilter] = useState('');

  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [category, setCategory] = useState('oral_history');
  const [factType, setFactType] = useState<'documented_fact' | 'oral_recollection'>(
    'oral_recollection'
  );
  const [personId, setPersonId] = useState('');
  const [branchId, setBranchId] = useState('');
  const [eventYear, setEventYear] = useState('');
  const [formMsg, setFormMsg] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [storiesRes, treeRes] = await Promise.all([
        apiFetch<{ stories: StoryItem[] }>('/api/family/stories'),
        apiFetch<{ branches: BranchDTO[]; persons: PersonDTO[] }>('/api/family/tree'),
      ]);
      setStories(storiesRes.stories);
      setBranches(treeRes.branches);
      setPersons(treeRes.persons);
    } catch {
      if (!silent) setStories([]);
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  useAutoRefresh(() => loadData(true), true, 15000);

  const filteredStories = stories.filter((s) => {
    if (categoryFilter && s.category !== categoryFilter) return false;
    if (branchFilter && s.branch_id !== branchFilter) return false;
    if (factFilter && s.fact_type !== factFilter) return false;
    return true;
  });

  const handleSubmitStory = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormMsg(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{ published: boolean; message: string }>('/api/family/stories', {
        method: 'POST',
        body: JSON.stringify({
          title,
          content,
          category,
          factType,
          personId: personId || null,
          branchId: branchId || null,
          eventYear: eventYear ? Number(eventYear) : null,
        }),
      });
      setFormMsg(res.message);
      setTitle('');
      setContent('');
      setEventYear('');
      if (res.published) {
        await loadData();
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to send story.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-serif-heritage text-3xl sm:text-4xl font-bold flex items-center gap-2.5">
            <BookOpen className="w-8 h-8 text-[var(--accent-gold)]" />
            Family Stories &amp; Heritage Archive
          </h1>
          <p className="text-[var(--text-secondary)]">
            Biographies, traditions, milestones, and oral histories preserved for future generations.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowForm((s) => !s)}
          className="btn-primary px-5 py-3 rounded-2xl font-semibold inline-flex items-center gap-2 cursor-pointer"
        >
          <PlusCircle className="w-5 h-5" />
          {showForm ? 'Close Story Form' : 'Share a Story'}
        </button>
      </div>

      {showForm && (
        <div className="surface-card rounded-3xl p-6 space-y-4">
          {!user ? (
            <div className="space-y-3">
              <p className="font-semibold">Sign in or use your Family Code to share a story.</p>
              <Link
                to="/signin"
                className="btn-primary inline-flex px-5 py-2.5 rounded-xl font-semibold"
              >
                Sign In / Enter Family Code
              </Link>
            </div>
          ) : user.role === 'viewer' ? (
            <p className="text-sm text-[var(--text-secondary)]">
              Your account is currently set to Viewer. Ask your family administrator for Contributor access to submit stories.
            </p>
          ) : (
            <form onSubmit={handleSubmitStory} className="space-y-4">
              <h2 className="font-serif-heritage text-2xl font-bold">Share a Family Story</h2>
              {formMsg && (
                <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-700 p-3 text-sm font-medium">
                  {formMsg}
                </div>
              )}
              {formError && (
                <div className="rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-300 p-3 text-sm text-red-700 dark:text-red-200">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold mb-1">Story Title *</label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g., Grandpa’s Old Walnut Tree"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)]"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold mb-1">Category</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)]"
                  >
                    {CATEGORIES.filter((c) => c.value).map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-sm font-semibold mb-1">
                    Who is this story about?
                  </label>
                  <select
                    value={personId}
                    onChange={(e) => setPersonId(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)]"
                  >
                    <option value="">General family story</option>
                    {persons.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.fullName}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-semibold mb-1">Family Branch</label>
                  <select
                    value={branchId}
                    onChange={(e) => setBranchId(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)]"
                  >
                    <option value="">All branches</option>
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-semibold mb-1">
                    Approximate Year (optional)
                  </label>
                  <input
                    type="number"
                    value={eventYear}
                    onChange={(e) => setEventYear(e.target.value)}
                    placeholder="e.g., 1968"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-semibold mb-1.5">Basis of Story</label>
                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() => setFactType('oral_recollection')}
                    className={`px-4 py-2 rounded-xl border text-sm font-semibold cursor-pointer ${
                      factType === 'oral_recollection'
                        ? 'bg-[#1B3B2B] text-[#FAF6EE] border-[#1B3B2B]'
                        : 'bg-[var(--bg-canvas)] border-[var(--border-warm)]'
                    }`}
                  >
                    Personal Recollection / Oral History
                  </button>
                  <button
                    type="button"
                    onClick={() => setFactType('documented_fact')}
                    className={`px-4 py-2 rounded-xl border text-sm font-semibold cursor-pointer ${
                      factType === 'documented_fact'
                        ? 'bg-[#1B3B2B] text-[#FAF6EE] border-[#1B3B2B]'
                        : 'bg-[var(--bg-canvas)] border-[var(--border-warm)]'
                    }`}
                  >
                    Supported by Written Document
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-sm font-semibold mb-1">Your Story *</label>
                <textarea
                  required
                  rows={5}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="Write the memory, event, or biography here..."
                  className="w-full px-4 py-3 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)]"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={submitting}
                  className="btn-primary px-6 py-3 rounded-xl font-semibold cursor-pointer disabled:opacity-60"
                >
                  {submitting
                    ? 'Sending...'
                    : user.role === 'admin'
                      ? 'Publish Story'
                      : 'Send Story for Review'}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* Filters */}
      <div className="surface-card rounded-2xl p-4 flex flex-wrap gap-3">
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          aria-label="Filter stories by category"
          className="px-3 py-2 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)] text-sm"
        >
          {CATEGORIES.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </select>

        <select
          value={branchFilter}
          onChange={(e) => setBranchFilter(e.target.value)}
          aria-label="Filter stories by branch"
          className="px-3 py-2 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)] text-sm"
        >
          <option value="">All Branches</option>
          {branches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>

        <select
          value={factFilter}
          onChange={(e) => setFactFilter(e.target.value)}
          aria-label="Filter stories by source type"
          className="px-3 py-2 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)] text-sm"
        >
          <option value="">Documented &amp; Oral Memories</option>
          <option value="documented_fact">Documented Facts Only</option>
          <option value="oral_recollection">Oral Recollections Only</option>
        </select>
      </div>

      {/* Story List */}
      {loading ? (
        <p className="text-[var(--text-secondary)]">Loading family stories...</p>
      ) : filteredStories.length === 0 ? (
        <div className="surface-card rounded-3xl p-8 text-center text-[var(--text-secondary)]">
          No stories match these filters yet. Be the first to preserve one!
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {filteredStories.map((story) => (
            <article key={story.id} className="surface-card rounded-3xl p-6 flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {story.is_sample === 1 && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-bold bg-[#C59B43]/25 text-[#7B5912] dark:text-[#E5BE67]">
                      <Sparkles className="w-3 h-3" />
                      SAMPLE
                    </span>
                  )}
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-semibold border ${
                      story.fact_type === 'documented_fact'
                        ? 'bg-emerald-50 text-emerald-900 border-emerald-300 dark:bg-emerald-950/50 dark:text-emerald-200 dark:border-emerald-700'
                        : 'bg-amber-50 text-amber-900 border-amber-300 border-dashed dark:bg-amber-950/40 dark:text-amber-200 dark:border-amber-700'
                    }`}
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    {story.fact_type === 'documented_fact'
                      ? 'Documented Fact'
                      : 'Oral Recollection'}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-[var(--bg-muted)] capitalize">
                    {story.category.replace('_', ' ')}
                  </span>
                </div>

                <h2 className="font-serif-heritage text-2xl font-bold leading-snug">
                  {story.title}
                </h2>
                <p className="text-sm sm:text-base text-[var(--text-secondary)] whitespace-pre-line leading-relaxed">
                  {story.content}
                </p>
              </div>

              <div className="pt-3 border-t border-[var(--border-warm)] flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
                <div className="flex flex-wrap items-center gap-3">
                  {story.person_id && story.person_name && (
                    <Link
                      to={`/tree?focus=${story.person_id}`}
                      className="inline-flex items-center gap-1 font-semibold text-[var(--accent-forest)] hover:underline"
                    >
                      <User className="w-3.5 h-3.5" />
                      {story.person_name}
                    </Link>
                  )}
                  {story.event_year && (
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5" />
                      {story.event_year}
                    </span>
                  )}
                </div>
                {story.author_name && <span>Shared by {story.author_name}</span>}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
