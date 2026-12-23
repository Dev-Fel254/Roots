import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  Check,
  Database,
  Download,
  GitBranch,
  HelpCircle,
  KeyRound,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { MiniPhotoEditor } from '../components/MiniPhotoEditor';
import { ProfilePortrait } from '../components/PersonAvatar';
import { useAuth } from '../context/AuthContext';
import { usePreferences } from '../context/PreferencesContext';
import { useAutoRefresh } from '../hooks/useAutoRefresh';
import { apiFetch } from '../lib/api';
import {
  getAncestors,
  getDescendants,
  getSiblings,
  getSpouses,
} from '../lib/relationshipFilters';
import type { BranchDTO, ConfidenceLevel, PersonDTO, RelationshipRecord } from '../types/family';

interface DashboardData {
  stats: {
    totalMembers: number;
    totalGenerations: number;
    totalBranches: number;
    totalStories: number;
    pendingSubmissions: number;
    approvedSubmissions: number;
    declinedSubmissions: number;
    sampleDataActive: boolean;
  };
  branches: BranchDTO[];
  recentActivity: Array<{
    id: string;
    actor_name: string;
    action_type: string;
    summary: string;
    created_at: string;
  }>;
  users: Array<{
    id: string;
    email: string;
    display_name: string;
    role: 'admin' | 'contributor' | 'viewer';
    is_active: number;
    created_at: string;
  }>;
  invitations: Array<{
    id: string;
    code: string;
    email: string | null;
    role: string;
    uses_count: number;
    max_uses: number;
    note: string | null;
    created_at: string;
  }>;
  settings: Record<string, string>;
}

interface EnrichedSubmission {
  id: string;
  submission_type: string;
  target_person_id: string | null;
  target_person_name: string | null;
  contributor_name: string;
  contributor_email: string | null;
  contributor_relation: string | null;
  status: 'pending' | 'approved' | 'declined' | 'clarification_requested';
  admin_note: string | null;
  created_at: string;
  payload: {
    person?: Record<string, unknown>;
    relationships?: Array<{
      type: string;
      existingPersonId: string;
      newPersonRole?: string;
      parentRole?: string;
    }>;
    story?: { title?: string; content?: string };
  };
  changes: Array<{ field_name: string; old_value: string | null; new_value: string | null }>;
  history: Array<{ id: string; action: string; actor_name: string; note: string | null; created_at: string }>;
  photo: {
    id: string;
    profile_path: string;
    thumb_path: string;
    thumbUrl?: string;
    profileUrl?: string;
  } | null;
}

export function AdminDashboardPage() {
  const { user, refreshAuth } = useAuth();
  const { t } = usePreferences();

  const [tab, setTab] = useState<'queue' | 'people' | 'branches' | 'backup'>('queue');
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [submissions, setSubmissions] = useState<EnrichedSubmission[]>([]);
  const [persons, setPersons] = useState<PersonDTO[]>([]);
  const [relationships, setRelationships] = useState<RelationshipRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Submission review note state
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});

  // Direct Add Person form state
  const [newName, setNewName] = useState('');
  const [newBirthDate, setNewBirthDate] = useState('');
  const [newDeathDate, setNewDeathDate] = useState('');
  const [newLiving, setNewLiving] = useState(true);
  const [newGender, setNewGender] = useState<'male' | 'female' | ''>('');
  const [newOccupation, setNewOccupation] = useState('');
  const [newResidence, setNewResidence] = useState('');
  const [newBranchId, setNewBranchId] = useState('');
  const [newConfidence, setNewConfidence] = useState<ConfidenceLevel>('documented');
  const [newSource, setNewSource] = useState('');
  const [newPhotoId, setNewPhotoId] = useState<string | null>(null);
  const [relTargetId, setRelTargetId] = useState('');
  const [relDirection, setRelDirection] = useState<
    'none' | 'parent_father' | 'parent_mother' | 'child' | 'spouse' | 'sibling'
  >('none');

  // Direct Relationship Linker state
  const [linkA, setLinkA] = useState('');
  const [linkB, setLinkB] = useState('');
  const [linkType, setLinkType] = useState<'parent_child' | 'spouse' | 'sibling'>('parent_child');
  const [linkParentRole, setLinkParentRole] = useState<'father' | 'mother' | 'parent'>('parent');

  // Branch & Invite form state
  const [branchName, setBranchName] = useState('');
  const [branchColor, setBranchColor] = useState('#1B3B2B');
  const [inviteRole, setInviteRole] = useState<'contributor' | 'viewer' | 'admin'>('contributor');
  const [inviteNote, setInviteNote] = useState('');
  const [familyTitleInput, setFamilyTitleInput] = useState('');
  const [accessCodeInput, setAccessCodeInput] = useState('');

  // Read-only SQL inspector
  const [sqlQuery, setSqlQuery] = useState(
    'SELECT id, full_name, birth_year, confidence_level, is_living FROM persons LIMIT 25'
  );
  const [sqlRows, setSqlRows] = useState<Array<Record<string, unknown>> | null>(null);

  const loadAll = useCallback(async (silent = false) => {
    if (!silent) {
      setLoading(true);
      setError(null);
    }
    try {
      const [dashRes, subRes, treeRes] = await Promise.all([
        apiFetch<DashboardData>('/api/admin/dashboard'),
        apiFetch<{ submissions: EnrichedSubmission[] }>('/api/admin/submissions'),
        apiFetch<{ persons: PersonDTO[]; relationships: RelationshipRecord[] }>('/api/family/tree'),
      ]);
      setDashboard(dashRes);
      setSubmissions(subRes.submissions);
      setPersons(treeRes.persons);
      setRelationships(treeRes.relationships);
      if (!silent) {
        setFamilyTitleInput(dashRes.settings.family_title || '');
        setAccessCodeInput(dashRes.settings.family_access_code || '');
      }
    } catch (err) {
      if (!silent) {
        setError(err instanceof Error ? err.message : 'Unable to load administrator dashboard.');
      }
    } finally {
      if (!silent) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (user?.role === 'admin') {
      void loadAll(false);
    } else {
      setLoading(false);
    }
  }, [user, loadAll]);

  useAutoRefresh(() => loadAll(true), user?.role === 'admin', 10000);

  if (!user || user.role !== 'admin') {
    return (
      <div className="max-w-2xl mx-auto px-4 py-12 text-center space-y-4">
        <ShieldAlert className="w-12 h-12 text-[var(--accent-earth)] mx-auto" />
        <h1 className="font-serif-heritage text-3xl font-bold">Administrator Access Required</h1>
        <p className="text-[var(--text-secondary)]">
          This area is restricted to the Family Administrator.
        </p>
        <Link to="/signin" className="btn-primary inline-flex px-6 py-3 rounded-xl font-semibold">
          Sign In as Administrator
        </Link>
      </div>
    );
  }

  const personName = (id?: string | null) =>
    persons.find((p) => p.id === id)?.fullName || id || 'Unknown';

  const handleReviewAction = async (
    subId: string,
    action: 'approve' | 'decline' | 'clarify'
  ) => {
    setError(null);
    setBanner(null);
    try {
      await apiFetch(`/api/admin/submissions/${subId}/${action}`, {
        method: 'POST',
        body: JSON.stringify({ note: reviewNotes[subId] || '' }),
      });
      setBanner(
        action === 'approve'
          ? 'Submission approved and added to the shared family tree.'
          : action === 'decline'
            ? 'Submission marked as declined.'
            : 'Clarification request recorded for the contributor.'
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed.');
    }
  };

  const handleDirectAddPerson = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBanner(null);

    const rels: Array<{
      type: 'parent_child' | 'spouse' | 'sibling';
      existingPersonId: string;
      newPersonRole?: 'parent' | 'child';
      parentRole?: 'father' | 'mother' | 'parent';
    }> = [];

    if (relTargetId && relDirection !== 'none') {
      if (relDirection === 'parent_father') {
        rels.push({
          type: 'parent_child',
          existingPersonId: relTargetId,
          newPersonRole: 'parent',
          parentRole: 'father',
        });
      } else if (relDirection === 'parent_mother') {
        rels.push({
          type: 'parent_child',
          existingPersonId: relTargetId,
          newPersonRole: 'parent',
          parentRole: 'mother',
        });
      } else if (relDirection === 'child') {
        rels.push({
          type: 'parent_child',
          existingPersonId: relTargetId,
          newPersonRole: 'child',
          parentRole: 'parent',
        });
      } else {
        rels.push({ type: relDirection, existingPersonId: relTargetId });
      }
    }

    try {
      await apiFetch('/api/admin/persons', {
        method: 'POST',
        body: JSON.stringify({
          fullName: newName,
          birthDate: newBirthDate || null,
          deathDate: newLiving ? null : newDeathDate || null,
          isLiving: newLiving,
          gender: newGender || null,
          occupation: newOccupation || null,
          residence: newResidence || null,
          branchId: newBranchId || null,
          confidenceLevel: newConfidence,
          confidenceSource: newSource || null,
          photoId: newPhotoId,
          relationships: rels,
        }),
      });
      setNewName('');
      setNewBirthDate('');
      setNewDeathDate('');
      setNewOccupation('');
      setNewResidence('');
      setNewSource('');
      setNewPhotoId(null);
      setRelTargetId('');
      setRelDirection('none');
      setBanner('Family member added directly to the tree.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add family member.');
    }
  };

  const handleLinkRelationship = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBanner(null);
    try {
      await apiFetch('/api/admin/relationships', {
        method: 'POST',
        body: JSON.stringify({
          personAId: linkA,
          personBId: linkB,
          type: linkType,
          parentRole: linkType === 'parent_child' ? linkParentRole : undefined,
          confidenceLevel: 'documented',
        }),
      });
      setBanner('Family relationship saved.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save relationship.');
    }
  };

  const handleCreateBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!branchName.trim()) return;
    await apiFetch('/api/admin/branches', {
      method: 'POST',
      body: JSON.stringify({ name: branchName, color: branchColor }),
    });
    setBranchName('');
    setBanner('Family branch created.');
    await loadAll();
  };

  const handleCreateInvite = async () => {
    const res = await apiFetch<{ code: string }>('/api/admin/invitations', {
      method: 'POST',
      body: JSON.stringify({ role: inviteRole, maxUses: 5, note: inviteNote }),
    });
    setInviteNote('');
    setBanner(`Created invitation code: ${res.code}`);
    await loadAll();
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/api/admin/settings', {
      method: 'PATCH',
      body: JSON.stringify({
        family_title: familyTitleInput,
        family_access_code: accessCodeInput,
      }),
    });
    setBanner('Archive settings updated.');
    await loadAll();
    await refreshAuth();
  };

  const handleClearSampleData = async () => {
    if (
      !window.confirm(
        'Remove all sample demonstration records? Any real records you added will be kept.'
      )
    ) {
      return;
    }
    await apiFetch('/api/admin/sample-data/clear', { method: 'POST' });
    setBanner('Sample demonstration data removed. You now have a clean family archive.');
    await loadAll();
    await refreshAuth();
  };

  const handleRunSql = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await apiFetch<{ rows: Array<Record<string, unknown>> }>('/api/admin/sql-inspect', {
        method: 'POST',
        body: JSON.stringify({ sql: sqlQuery }),
      });
      setSqlRows(res.rows);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Query failed.');
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-serif-heritage text-3xl sm:text-4xl font-bold flex items-center gap-2.5">
            <ShieldCheck className="w-8 h-8 text-[var(--accent-forest)]" />
            Family Administrator Dashboard
          </h1>
          <p className="text-[var(--text-secondary)]">
            Review relative submissions, manage relationships and branches, and back up your shared database.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-700 text-xs font-semibold text-emerald-800 dark:text-emerald-200">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            Live Sync
          </span>
          <button
            type="button"
            onClick={() => void loadAll()}
            className="px-4 py-2.5 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-surface)] hover:bg-[var(--bg-muted)] text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            Refresh
          </button>
        </div>
      </div>

      {banner && (
        <div className="rounded-2xl border border-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 p-4 text-emerald-900 dark:text-emerald-200 font-medium">
          {banner}
        </div>
      )}
      {error && (
        <div className="rounded-2xl border border-red-400 bg-red-50 dark:bg-red-950/50 p-4 text-red-800 dark:text-red-200 font-medium">
          {error}
        </div>
      )}

      {/* Summary Metrics */}
      {dashboard && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {[
            { label: 'Pending Review', val: dashboard.stats.pendingSubmissions },
            { label: 'Approved Updates', val: dashboard.stats.approvedSubmissions },
            { label: 'Declined', val: dashboard.stats.declinedSubmissions },
            { label: 'Total Relatives', val: dashboard.stats.totalMembers },
            { label: t('generations'), val: dashboard.stats.totalGenerations },
          ].map((m) => (
            <div key={m.label} className="surface-card rounded-2xl p-4">
              <div className="font-serif-heritage text-3xl font-bold">{m.val}</div>
              <div className="text-xs text-[var(--text-secondary)] font-semibold">{m.label}</div>
            </div>
          ))}
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          {
            id: 'queue',
            label: `${t('approvalQueue')} (${dashboard?.stats.pendingSubmissions ?? 0})`,
          },
          { id: 'people', label: 'People & Relationships' },
          { id: 'branches', label: 'Branches, Users & Setup' },
          { id: 'backup', label: 'Backup, Export & SQL' },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id as typeof tab)}
            className={`px-4 py-2.5 rounded-xl font-semibold text-sm border cursor-pointer ${
              tab === item.id
                ? 'bg-[#1B3B2B] text-[#FAF6EE] border-[#1B3B2B]'
                : 'bg-[var(--bg-surface)] border-[var(--border-warm)]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {loading ? (
        <p>Loading administrator data...</p>
      ) : (
        <>
          {/* TAB 1: APPROVAL QUEUE */}
          {tab === 'queue' && (
            <div className="space-y-4">
              {submissions.length === 0 ? (
                <div className="surface-card rounded-2xl p-8 text-center text-[var(--text-secondary)]">
                  No submissions in the queue yet.
                </div>
              ) : (
                submissions.map((sub) => (
                  <div key={sub.id} className="surface-card rounded-3xl p-5 sm:p-6 space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2 mb-1">
                          <span
                            className={`text-xs px-2.5 py-0.5 rounded-full font-bold uppercase ${
                              sub.status === 'pending'
                                ? 'bg-amber-100 text-amber-900'
                                : sub.status === 'approved'
                                  ? 'bg-emerald-100 text-emerald-900'
                                  : sub.status === 'declined'
                                    ? 'bg-red-100 text-red-900'
                                    : 'bg-blue-100 text-blue-900'
                            }`}
                          >
                            {sub.status.replace('_', ' ')}
                          </span>
                          <span className="text-xs px-2.5 py-0.5 rounded-full bg-[var(--bg-muted)] font-semibold">
                            {sub.submission_type.replace('_', ' ')}
                          </span>
                        </div>
                        <h2 className="font-serif-heritage text-2xl font-bold">
                          {String(
                            sub.payload?.person?.fullName ||
                              sub.target_person_name ||
                              sub.payload?.story?.title ||
                              'Family Submission'
                          )}
                        </h2>
                        <p className="text-sm text-[var(--text-secondary)]">
                          Sent by <strong>{sub.contributor_name}</strong>
                          {sub.contributor_email ? ` (${sub.contributor_email})` : ''} •{' '}
                          {new Date(sub.created_at).toLocaleString()}
                        </p>
                      </div>

                      {sub.photo && (
                        <img
                          src={sub.photo.thumbUrl || `/uploads/${sub.photo.thumb_path}`}
                          alt="Submitted portrait"
                          className="w-16 h-16 rounded-full object-cover border-2 border-[var(--accent-gold)]"
                        />
                      )}
                    </div>

                    {/* Proposed Details */}
                    {sub.payload?.person && (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-sm bg-[var(--bg-canvas)] rounded-2xl p-4 border border-[var(--border-warm)]">
                        <div>
                          <strong>Name:</strong> {String(sub.payload.person.fullName || '—')}
                        </div>
                        <div>
                          <strong>Born:</strong> {String(sub.payload.person.birthDate || 'Unknown')}
                        </div>
                        <div>
                          <strong>Status:</strong>{' '}
                          {sub.payload.person.isLiving === false ? 'Dead' : 'Alive'}
                        </div>
                        <div>
                          <strong>Birthplace:</strong>{' '}
                          {String(sub.payload.person.birthplace || 'Unknown')}
                        </div>
                        <div>
                          <strong>Residence:</strong>{' '}
                          {String(sub.payload.person.residence || 'Unknown')}
                        </div>
                        <div>
                          <strong>Occupation:</strong>{' '}
                          {String(sub.payload.person.occupation || 'Unknown')}
                        </div>
                      </div>
                    )}

                    {/* Proposed Relationships */}
                    {sub.payload?.relationships && sub.payload.relationships.length > 0 && (
                      <div className="text-sm space-y-1">
                        <strong className="block">Proposed Family Connections:</strong>
                        <ul className="list-disc pl-5 space-y-0.5 text-[var(--text-secondary)]">
                          {sub.payload.relationships.map((r, i) => (
                            <li key={i}>
                              {r.type === 'parent_child' && r.newPersonRole === 'parent'
                                ? `Parent (${r.parentRole || 'parent'}) ABOVE ${personName(r.existingPersonId)}`
                                : r.type === 'parent_child'
                                  ? `Child BELOW ${personName(r.existingPersonId)} (${r.parentRole || 'parent'})`
                                  : `${r.type} with ${personName(r.existingPersonId)}`}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {/* Field Changes Diff for Edits */}
                    {sub.changes.length > 0 && (
                      <div className="space-y-1.5">
                        <strong className="text-sm block">Comparison with Existing Record:</strong>
                        <div className="overflow-x-auto">
                          <table className="w-full text-xs border border-[var(--border-warm)] rounded-xl">
                            <thead className="bg-[var(--bg-muted)]">
                              <tr>
                                <th className="p-2 text-left">Field</th>
                                <th className="p-2 text-left">Current Value</th>
                                <th className="p-2 text-left">Proposed Value</th>
                              </tr>
                            </thead>
                            <tbody>
                              {sub.changes.map((c, idx) => (
                                <tr key={idx} className="border-t border-[var(--border-warm)]">
                                  <td className="p-2 font-semibold">{c.field_name}</td>
                                  <td className="p-2 text-[var(--text-secondary)]">
                                    {c.old_value || '—'}
                                  </td>
                                  <td className="p-2 font-semibold text-emerald-700 dark:text-emerald-300">
                                    {c.new_value || '—'}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}

                    {sub.payload?.story?.title && (
                      <div className="rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-warm)] p-3 text-sm">
                        <strong>Story: {sub.payload.story.title}</strong>
                        <p className="text-[var(--text-secondary)] mt-1">
                          {sub.payload.story.content}
                        </p>
                      </div>
                    )}

                    {(sub.status === 'pending' || sub.status === 'clarification_requested') && (
                      <div className="pt-3 border-t border-[var(--border-warm)] space-y-3">
                        <input
                          type="text"
                          value={reviewNotes[sub.id] || ''}
                          onChange={(e) =>
                            setReviewNotes({ ...reviewNotes, [sub.id]: e.target.value })
                          }
                          placeholder="Optional note for the contributor or archive log..."
                          className="w-full px-3.5 py-2 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)] text-sm"
                        />
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => void handleReviewAction(sub.id, 'approve')}
                            className="btn-primary px-4 py-2 rounded-xl text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Check className="w-4 h-4" />
                            Approve &amp; Publish
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleReviewAction(sub.id, 'clarify')}
                            className="px-4 py-2 rounded-xl border border-blue-400 text-blue-800 dark:text-blue-200 text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <HelpCircle className="w-4 h-4" />
                            Request Clarification
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleReviewAction(sub.id, 'decline')}
                            className="px-4 py-2 rounded-xl border border-red-400 text-red-700 dark:text-red-300 text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                            Decline
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {/* TAB 2: DIRECT PEOPLE & RELATIONSHIPS MANAGEMENT */}
          {tab === 'people' && (
            <div className="space-y-6">
              {/* Direct Add Person */}
              <form
                onSubmit={handleDirectAddPerson}
                className="surface-card rounded-3xl p-6 space-y-4"
              >
                <h2 className="font-serif-heritage text-2xl font-bold flex items-center gap-2">
                  <UserPlus className="w-6 h-6 text-[var(--accent-forest)]" />
                  Add Family Member Directly (Published Immediately)
                </h2>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-sm font-semibold mb-1">Full Name *</label>
                    <input
                      required
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)]"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold mb-1">
                      Birth Date / Year (optional)
                    </label>
                    <input
                      value={newBirthDate}
                      onChange={(e) => setNewBirthDate(e.target.value)}
                      placeholder="e.g. 1945 or 1945-03-10"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)]"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold mb-1">Gender</label>
                    <select
                      value={newGender}
                      onChange={(e) => setNewGender(e.target.value as typeof newGender)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)]"
                    >
                      <option value="">Select gender...</option>
                      <option value="male">Male</option>
                      <option value="female">Female</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-sm font-semibold mb-1">Occupation</label>
                    <input
                      value={newOccupation}
                      onChange={(e) => setNewOccupation(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)]"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold mb-1">Residence</label>
                    <input
                      value={newResidence}
                      onChange={(e) => setNewResidence(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)]"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold mb-1">Branch</label>
                    <select
                      value={newBranchId}
                      onChange={(e) => setNewBranchId(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)]"
                    >
                      <option value="">No branch assigned</option>
                      {dashboard?.branches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                  <div>
                    <label className="block text-sm font-semibold mb-1">
                      Information Confidence
                    </label>
                    <select
                      value={newConfidence}
                      onChange={(e) => setNewConfidence(e.target.value as ConfidenceLevel)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)]"
                    >
                      <option value="verified">Verified Record</option>
                      <option value="documented">Documented</option>
                      <option value="oral_history">Oral History</option>
                      <option value="unverified">Unverified</option>
                      <option value="unknown">Unknown / Incomplete</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-semibold mb-1">
                      Source Note (optional)
                    </label>
                    <input
                      value={newSource}
                      onChange={(e) => setNewSource(e.target.value)}
                      placeholder="e.g., Parish register, family story"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)]"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold mb-1">Status</label>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setNewLiving(true);
                          setNewDeathDate('');
                        }}
                        className={`flex-1 py-2.5 px-3 rounded-xl border font-semibold text-sm cursor-pointer ${
                          newLiving
                            ? 'bg-[#1B3B2B] text-[#FAF6EE] border-[#1B3B2B]'
                            : 'bg-[var(--bg-canvas)] border-[var(--border-warm)]'
                        }`}
                      >
                        Alive
                      </button>
                      <button
                        type="button"
                        onClick={() => setNewLiving(false)}
                        className={`flex-1 py-2.5 px-3 rounded-xl border font-semibold text-sm cursor-pointer ${
                          !newLiving
                            ? 'bg-[#5C4033] text-[#FAF6EE] border-[#5C4033]'
                            : 'bg-[var(--bg-canvas)] border-[var(--border-warm)]'
                        }`}
                      >
                        Dead
                      </button>
                    </div>
                  </div>
                </div>

                {!newLiving && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-sm font-semibold mb-1">
                        Death Date / Year (optional)
                      </label>
                      <input
                        value={newDeathDate}
                        onChange={(e) => setNewDeathDate(e.target.value)}
                        placeholder="e.g. 2012"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)]"
                      />
                    </div>
                  </div>
                )}

                {/* Bidirectional Relationship Connection */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-warm)]">
                  <div>
                    <label className="block text-sm font-semibold mb-1">
                      Connect to Existing Relative (optional)
                    </label>
                    <select
                      value={relTargetId}
                      onChange={(e) => setRelTargetId(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-surface)]"
                    >
                      <option value="">None (standalone / connect later)</option>
                      {persons.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.fullName} (Gen {p.generation})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-sm font-semibold mb-1">
                      Relationship Role of New Person
                    </label>
                    <select
                      value={relDirection}
                      onChange={(e) => setRelDirection(e.target.value as typeof relDirection)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-surface)]"
                    >
                      <option value="none">Select connection type...</option>
                      <option value="parent_father">Father ABOVE selected person</option>
                      <option value="parent_mother">Mother ABOVE selected person</option>
                      <option value="child">Child BELOW selected person</option>
                      <option value="spouse">Spouse / Partner</option>
                      <option value="sibling">Brother / Sister</option>
                    </select>
                  </div>
                </div>

                <MiniPhotoEditor
                  onSaved={(photo) => setNewPhotoId(photo.photoId)}
                  onRemoved={() => setNewPhotoId(null)}
                />

                <div className="flex justify-end">
                  <button
                    type="submit"
                    className="btn-primary px-6 py-3 rounded-xl font-semibold cursor-pointer"
                  >
                    Save Family Member
                  </button>
                </div>
              </form>

              {/* Link Any Two Existing Relatives */}
              <form
                onSubmit={handleLinkRelationship}
                className="surface-card rounded-3xl p-6 space-y-4"
              >
                <h2 className="font-serif-heritage text-2xl font-bold flex items-center gap-2">
                  <GitBranch className="w-6 h-6 text-[var(--accent-earth)]" />
                  Connect Existing Relatives
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
                  <div>
                    <label className="block text-xs font-bold mb-1">
                      {linkType === 'parent_child' ? 'Parent' : 'First Person'}
                    </label>
                    <select
                      required
                      value={linkA}
                      onChange={(e) => setLinkA(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)]"
                    >
                      <option value="">Choose person...</option>
                      {persons
                        .filter((p) => {
                          if (!linkA) return true;
                          if (p.id === linkA) return false;
                          const ancestors = getAncestors(linkA, relationships);
                          const descendants = getDescendants(linkA, relationships);
                          const siblings = getSiblings(linkA, relationships);
                          const spouses = getSpouses(linkA, relationships);
                          if (linkType === 'spouse') {
                            return (
                              !descendants.has(p.id) &&
                              !ancestors.has(p.id) &&
                              !siblings.has(p.id)
                            );
                          }
                          if (linkType === 'parent_child') {
                            return !ancestors.has(p.id) && !spouses.has(p.id) && !siblings.has(p.id);
                          }
                          return !ancestors.has(p.id) && !descendants.has(p.id) && !spouses.has(p.id);
                        })
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.fullName}
                          </option>
                        ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold mb-1">Relationship</label>
                    <select
                      value={linkType}
                      onChange={(e) => setLinkType(e.target.value as typeof linkType)}
                      className="w-full px-3 py-2.5 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)]"
                    >
                      <option value="parent_child">Is Parent Of</option>
                      <option value="spouse">Spouse / Partner Of</option>
                      <option value="sibling">Sibling Of</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold mb-1">
                      {linkType === 'parent_child' ? 'Child' : 'Second Person'}
                    </label>
                    <select
                      required
                      value={linkB}
                      onChange={(e) => setLinkB(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)]"
                    >
                      <option value="">Choose person...</option>
                      {persons
                        .filter((p) => {
                          if (!linkA) return true;
                          if (p.id === linkA) return false;
                          const ancestors = getAncestors(linkA, relationships);
                          const descendants = getDescendants(linkA, relationships);
                          const siblings = getSiblings(linkA, relationships);
                          const spouses = getSpouses(linkA, relationships);
                          if (linkType === 'spouse') {
                            return (
                              !descendants.has(p.id) &&
                              !ancestors.has(p.id) &&
                              !siblings.has(p.id)
                            );
                          }
                          if (linkType === 'parent_child') {
                            return !ancestors.has(p.id) && !spouses.has(p.id) && !siblings.has(p.id);
                          }
                          return !ancestors.has(p.id) && !descendants.has(p.id) && !spouses.has(p.id);
                        })
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.fullName}
                          </option>
                        ))}
                    </select>
                  </div>
                  {linkType === 'parent_child' ? (
                    <select
                      value={linkParentRole}
                      onChange={(e) => setLinkParentRole(e.target.value as typeof linkParentRole)}
                      className="px-3 py-2.5 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)]"
                    >
                      <option value="father">Role: Father</option>
                      <option value="mother">Role: Mother</option>
                      <option value="parent">Role: Parent</option>
                    </select>
                  ) : (
                    <div />
                  )}
                </div>
                <button
                  type="submit"
                  className="btn-primary px-5 py-2.5 rounded-xl font-semibold text-sm cursor-pointer"
                >
                  Create Connection
                </button>
              </form>

              {/* Existing People Directory */}
              <div className="surface-card rounded-3xl p-6 space-y-3">
                <h2 className="font-serif-heritage text-2xl font-bold">
                  All Family Records ({persons.length})
                </h2>
                <div className="divide-y divide-[var(--border-warm)]">
                  {persons.map((p) => (
                    <div
                      key={p.id}
                      className="py-3 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3">
                        <ProfilePortrait
                          fullName={p.fullName}
                          photoUrl={p.photoUrl}
                          thumbUrl={p.thumbUrl}
                          avatarConfig={p.avatarConfig}
                          size={44}
                        />
                        <div>
                          <p className="font-semibold">
                            {p.fullName}{' '}
                            {p.isSample && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#C59B43]/25 font-bold">
                                SAMPLE
                              </span>
                            )}
                          </p>
                          <p className="text-xs text-[var(--text-secondary)]">
                            Gen {p.generation} • {p.confidenceLevel} •{' '}
                            {p.branchName || 'Unassigned branch'}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Link
                          to={`/tree?focus=${p.id}`}
                          className="px-3 py-1.5 rounded-lg border border-[var(--border-warm)] text-xs font-semibold"
                        >
                          View in Tree
                        </Link>
                        <button
                          type="button"
                          onClick={async () => {
                            if (!window.confirm(`Remove ${p.fullName}?`)) return;
                            await apiFetch(`/api/admin/persons/${p.id}`, { method: 'DELETE' });
                            await loadAll();
                          }}
                          className="p-2 rounded-lg text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                          title="Delete record"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Existing Relationships */}
              <div className="surface-card rounded-3xl p-6 space-y-3">
                <h2 className="font-serif-heritage text-2xl font-bold">
                  Recorded Relationships ({relationships.length})
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm">
                  {relationships.map((r) => (
                    <div
                      key={r.id}
                      className="flex items-center justify-between gap-2 p-2.5 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)]"
                    >
                      <span>
                        <strong>{personName(r.person_a_id)}</strong>{' '}
                        {r.relationship_type === 'parent_child'
                          ? `→ (${r.parent_role || 'parent'} of) →`
                          : r.relationship_type === 'spouse'
                            ? '♥ (spouse of)'
                            : '↔ (sibling of)'}{' '}
                        <strong>{personName(r.person_b_id)}</strong>
                      </span>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/admin/relationships/${r.id}`, {
                            method: 'DELETE',
                          });
                          await loadAll();
                        }}
                        className="text-red-600 p-1 cursor-pointer"
                        title="Remove relationship"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: BRANCHES, USERS, INVITES & SAMPLE DATA */}
          {tab === 'branches' && dashboard && (
            <div className="space-y-6">
              {/* Sample Data Control */}
              <div className="surface-card rounded-3xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="font-serif-heritage text-2xl font-bold flex items-center gap-2">
                    <Sparkles className="w-5 h-5 text-[var(--accent-gold)]" />
                    Sample Demonstration Data &amp; Clean Family Setup
                  </h2>
                  <p className="text-sm text-[var(--text-secondary)]">
                    Safely clear the fictional demonstration dataset when you are ready to build your real family lineage starting from yourself.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleClearSampleData}
                    className="px-4 py-2.5 rounded-xl border border-red-400 text-red-700 dark:text-red-300 font-semibold text-sm cursor-pointer"
                  >
                    Remove Sample Data
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch('/api/admin/sample-data/restore', { method: 'POST' });
                      setBanner('Sample demonstration data restored.');
                      await loadAll();
                      await refreshAuth();
                    }}
                    className="px-4 py-2.5 rounded-xl border border-[var(--border-warm)] text-sm font-semibold cursor-pointer"
                  >
                    Restore Sample Data
                  </button>
                </div>
              </div>

              {/* Archive Settings */}
              <form
                onSubmit={handleSaveSettings}
                className="surface-card rounded-3xl p-6 space-y-4"
              >
                <h2 className="font-serif-heritage text-2xl font-bold">
                  Family Archive Settings &amp; Shared Access Code
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-semibold mb-1">Archive Title</label>
                    <input
                      value={familyTitleInput}
                      onChange={(e) => setFamilyTitleInput(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)]"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold mb-1">
                      Family Access Code (for relatives)
                    </label>
                    <input
                      value={accessCodeInput}
                      onChange={(e) => setAccessCodeInput(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)]"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  className="btn-primary px-5 py-2.5 rounded-xl font-semibold text-sm cursor-pointer"
                >
                  Save Settings
                </button>
              </form>

              {/* Family Branches */}
              <div className="surface-card rounded-3xl p-6 space-y-4">
                <h2 className="font-serif-heritage text-2xl font-bold">Family Branches</h2>
                <form onSubmit={handleCreateBranch} className="flex flex-wrap gap-3">
                  <input
                    value={branchName}
                    onChange={(e) => setBranchName(e.target.value)}
                    placeholder="New branch name (e.g., Maternal Side)"
                    className="flex-1 min-w-[200px] px-3.5 py-2.5 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)]"
                  />
                  <input
                    type="color"
                    value={branchColor}
                    onChange={(e) => setBranchColor(e.target.value)}
                    aria-label="Branch color"
                    className="w-12 h-11 rounded-xl border border-[var(--border-warm)] cursor-pointer"
                  />
                  <button
                    type="submit"
                    className="btn-primary px-5 py-2.5 rounded-xl font-semibold text-sm inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    Add Branch
                  </button>
                </form>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {dashboard.branches.map((b) => (
                    <div
                      key={b.id}
                      className="flex items-center justify-between p-3 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)]"
                    >
                      <div className="flex items-center gap-2.5">
                        <span
                          className="w-4 h-4 rounded-full"
                          style={{ backgroundColor: b.color }}
                        />
                        <div>
                          <p className="font-semibold">{b.name}</p>
                          <p className="text-xs text-[var(--text-secondary)]">
                            {b.memberCount} members
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/admin/branches/${b.id}`, { method: 'DELETE' });
                          await loadAll();
                        }}
                        className="text-red-600 p-1.5 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Invitations & User Management */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="surface-card rounded-3xl p-6 space-y-4">
                  <h2 className="font-serif-heritage text-2xl font-bold flex items-center gap-2">
                    <KeyRound className="w-5 h-5 text-[var(--accent-gold)]" />
                    Invitation Codes
                  </h2>
                  <div className="flex flex-wrap gap-2">
                    <select
                      value={inviteRole}
                      onChange={(e) => setInviteRole(e.target.value as typeof inviteRole)}
                      className="px-3 py-2 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)] text-sm"
                    >
                      <option value="contributor">Contributor</option>
                      <option value="viewer">Viewer</option>
                      <option value="admin">Admin</option>
                    </select>
                    <input
                      value={inviteNote}
                      onChange={(e) => setInviteNote(e.target.value)}
                      placeholder="Note (e.g., For Uncle John)"
                      className="flex-1 px-3 py-2 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)] text-sm"
                    />
                    <button
                      type="button"
                      onClick={handleCreateInvite}
                      className="btn-primary px-4 py-2 rounded-xl text-sm font-semibold cursor-pointer"
                    >
                      Generate Code
                    </button>
                  </div>
                  <div className="space-y-2 text-sm">
                    {dashboard.invitations.map((inv) => (
                      <div
                        key={inv.id}
                        className="flex items-center justify-between p-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-warm)]"
                      >
                        <div>
                          <code className="font-bold">{inv.code}</code> ({inv.role}) •{' '}
                          {inv.uses_count}/{inv.max_uses} used
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            await apiFetch(`/api/admin/invitations/${inv.id}`, { method: 'DELETE' });
                            await loadAll();
                          }}
                          className="text-red-600 p-1"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="surface-card rounded-3xl p-6 space-y-4">
                  <h2 className="font-serif-heritage text-2xl font-bold flex items-center gap-2">
                    <Users className="w-5 h-5 text-[var(--accent-forest)]" />
                    Registered Users
                  </h2>
                  <div className="space-y-2 text-sm">
                    {dashboard.users.map((u) => (
                      <div
                        key={u.id}
                        className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-warm)]"
                      >
                        <div>
                          <p className="font-semibold">{u.display_name}</p>
                          <p className="text-xs text-[var(--text-secondary)]">{u.email}</p>
                        </div>
                        <select
                          value={u.role}
                          disabled={u.id === user.id}
                          onChange={async (e) => {
                            await apiFetch(`/api/admin/users/${u.id}`, {
                              method: 'PATCH',
                              body: JSON.stringify({ role: e.target.value }),
                            });
                            await loadAll();
                          }}
                          className="px-2.5 py-1.5 rounded-lg border border-[var(--border-warm)] bg-[var(--bg-surface)] text-xs"
                        >
                          <option value="admin">Admin</option>
                          <option value="contributor">Contributor</option>
                          <option value="viewer">Viewer</option>
                        </select>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Recent Activity */}
              <div className="surface-card rounded-3xl p-6 space-y-3">
                <h2 className="font-serif-heritage text-2xl font-bold flex items-center gap-2">
                  <Activity className="w-5 h-5 text-[var(--accent-forest)]" />
                  Recent Archive Activity
                </h2>
                <div className="space-y-1.5 text-sm">
                  {dashboard.recentActivity.map((act) => (
                    <div
                      key={act.id}
                      className="flex flex-wrap justify-between gap-2 py-1.5 border-b border-[var(--border-warm)] last:border-0"
                    >
                      <span>
                        <strong>{act.actor_name}:</strong> {act.summary}
                      </span>
                      <span className="text-xs text-[var(--text-secondary)]">
                        {new Date(act.created_at).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: BACKUP, EXPORT & READ-ONLY SQL INSPECTOR */}
          {tab === 'backup' && (
            <div className="space-y-6">
              <div className="surface-card rounded-3xl p-6 space-y-4">
                <h2 className="font-serif-heritage text-2xl font-bold flex items-center gap-2">
                  <Database className="w-6 h-6 text-[var(--accent-forest)]" />
                  Long-Term Preservation &amp; Backups
                </h2>
                <p className="text-sm text-[var(--text-secondary)]">
                  Download the entire family archive for safekeeping or migration at any time.
                </p>
                <div className="flex flex-wrap gap-3">
                  <a
                    href="/api/admin/export/json"
                    className="btn-primary px-5 py-3 rounded-xl font-semibold text-sm inline-flex items-center gap-2"
                  >
                    <Download className="w-4 h-4" />
                    Download JSON Archive
                  </a>
                  <a
                    href="/api/admin/export/sql"
                    className="px-5 py-3 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)] font-semibold text-sm inline-flex items-center gap-2"
                  >
                    <Download className="w-4 h-4" />
                    Download SQL Backup
                  </a>
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await apiFetch<{ filename: string }>('/api/admin/backup', {
                        method: 'POST',
                      });
                      setBanner(`Server SQLite snapshot created: ${res.filename}`);
                    }}
                    className="px-5 py-3 rounded-xl border border-[var(--accent-gold)] font-semibold text-sm cursor-pointer"
                  >
                    Create Server Snapshot
                  </button>
                </div>
              </div>

              <div className="surface-card rounded-3xl p-6 space-y-4">
                <h2 className="font-serif-heritage text-2xl font-bold">
                  Read-Only SQL Inspector (Administrators Only)
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  Restricted to single read-only SELECT, WITH, or PRAGMA queries. Write queries and password/session columns are blocked.
                </p>
                <form onSubmit={handleRunSql} className="space-y-3">
                  <textarea
                    rows={3}
                    value={sqlQuery}
                    onChange={(e) => setSqlQuery(e.target.value)}
                    className="w-full font-mono text-xs p-3 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)]"
                  />
                  <button
                    type="submit"
                    className="btn-primary px-5 py-2.5 rounded-xl font-semibold text-sm cursor-pointer"
                  >
                    Run Read-Only Query
                  </button>
                </form>

                {sqlRows && (
                  <div className="overflow-x-auto max-h-80 border border-[var(--border-warm)] rounded-xl">
                    <table className="w-full text-xs">
                      <thead className="bg-[var(--bg-muted)]">
                        <tr>
                          {sqlRows[0] &&
                            Object.keys(sqlRows[0]).map((col) => (
                              <th key={col} className="p-2 text-left font-bold">
                                {col}
                              </th>
                            ))}
                        </tr>
                      </thead>
                      <tbody>
                        {sqlRows.map((row, idx) => (
                          <tr key={idx} className="border-t border-[var(--border-warm)]">
                            {Object.values(row).map((v, cIdx) => (
                              <td key={cIdx} className="p-2">
                                {v === null ? 'NULL' : String(v)}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
