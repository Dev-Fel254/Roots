import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  Ban,
  CheckCircle2,
  Clock,
  Copy,
  GitBranch,
  Home,
  KeyRound,
  Plus,
  RefreshCw,
  ShieldAlert,
  UserPlus,
  XCircle,
} from 'lucide-react';
import {
  InteractiveTutorialModal,
  TutorialLaunchBanner,
} from '../components/InteractiveTutorials';
import { useAuth } from '../context/AuthContext';
import { useAutoRefresh } from '../hooks/useAutoRefresh';
import { apiFetch } from '../lib/api';

interface CoordinatorDashboardData {
  branches: Array<{
    id: string;
    name: string;
    description: string | null;
    color: string;
    status: string;
    memberCount: number;
  }>;
  households: Array<{
    id: string;
    branch_id: string;
    name: string;
    description: string | null;
    status: string;
  }>;
  submissions: Array<{
    id: string;
    submission_type: string;
    target_person_name: string | null;
    branch_name: string | null;
    contributor_name: string;
    status: 'pending' | 'approved' | 'declined' | 'clarification_requested';
    admin_note: string | null;
    payload_json: string;
    created_at: string;
  }>;
  invitations: Array<{
    id: string;
    email: string | null;
    label: string | null;
    role: string;
    branch_id: string | null;
    uses_count: number;
    max_uses: number;
    expires_at: string | null;
    revoked_at: string | null;
  }>;
  recentActivity: Array<{
    id: string;
    actor_name: string;
    summary: string;
    created_at: string;
  }>;
}

export function CoordinatorDashboardPage() {
  const { user } = useAuth();
  const [data, setData] = useState<CoordinatorDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const [hhBranchId, setHhBranchId] = useState('');
  const [hhName, setHhName] = useState('');
  const [hhDesc, setHhDesc] = useState('');

  const [invBranchId, setInvBranchId] = useState('');
  const [invHouseholdId, setInvHouseholdId] = useState('');
  const [invRole, setInvRole] = useState<'contributor' | 'viewer'>('contributor');
  const [invLabel, setInvLabel] = useState('');
  const [invEmail, setInvEmail] = useState('');
  const [createdInviteUrl, setCreatedInviteUrl] = useState<string | null>(null);
  const [tutorialOpen, setTutorialOpen] = useState(false);

  const loadData = useCallback(async (silent = false) => {
    if (!silent) {
      setLoading(true);
      setError(null);
    }
    try {
      const res = await apiFetch<CoordinatorDashboardData>('/api/coordinator/dashboard');
      setData(res);
      if (res.branches.length > 0) {
        setHhBranchId((prev) => prev || res.branches[0].id);
        setInvBranchId((prev) => prev || res.branches[0].id);
      }
    } catch (err) {
      if (!silent) {
        setError(err instanceof Error ? err.message : 'Unable to load branch workspace.');
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user && (user.role === 'coordinator' || user.role === 'admin')) {
      void loadData(false);
    } else {
      setLoading(false);
    }
  }, [user, loadData]);

  useAutoRefresh(
    () => loadData(true),
    Boolean(user && (user.role === 'coordinator' || user.role === 'admin')),
    12000
  );

  if (!user || (user.role !== 'coordinator' && user.role !== 'admin')) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-12 text-center space-y-4">
        <ShieldAlert className="w-12 h-12 text-[var(--accent-earth)] mx-auto" />
        <h1 className="font-serif-heritage text-3xl font-bold">
          Branch Coordinator Access Required
        </h1>
        <p className="text-[var(--text-secondary)]">
          Sign in with your Branch Coordinator invitation account to manage households and submissions for your branch.
        </p>
        <Link to="/signin" className="btn-primary inline-flex px-6 py-3 rounded-xl font-semibold">
          Sign In
        </Link>
      </div>
    );
  }

  const canInviteForBranch = (branchId: string) => {
    if (user.role === 'admin') return true;
    return Boolean(
      user.branchMemberships?.some(
        (m) => m.branchId === branchId && m.role === 'coordinator' && m.canInvite
      )
    );
  };

  const handleCreateHousehold = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBanner(null);
    try {
      await apiFetch('/api/coordinator/households', {
        method: 'POST',
        body: JSON.stringify({ branchId: hhBranchId, name: hhName, description: hhDesc || null }),
      });
      setHhName('');
      setHhDesc('');
      setBanner('Nuclear household added to your branch.');
      await loadData(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add household.');
    }
  };

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBanner(null);
    try {
      const res = await apiFetch<{ invitePath: string }>('/api/coordinator/invitations', {
        method: 'POST',
        body: JSON.stringify({
          branchId: invBranchId,
          householdId: invHouseholdId || null,
          role: invRole,
          label: invLabel || undefined,
          email: invEmail || undefined,
        }),
      });
      const fullUrl = `${window.location.origin}${res.invitePath}`;
      setCreatedInviteUrl(fullUrl);
      setInvLabel('');
      setInvEmail('');
      setBanner('Branch invitation link created. Share it directly with your relative.');
      await loadData(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create invitation.');
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-serif-heritage text-3xl sm:text-4xl font-bold flex items-center gap-2.5">
            <GitBranch className="w-8 h-8 text-[var(--accent-forest)]" />
            Branch Coordinator Hub
          </h1>
          <p className="text-[var(--text-secondary)]">
            Coordinate nuclear households, track branch submissions, and submit records for your assigned branch.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Link
            to={
              data?.branches[0]
                ? `/add-details?branchId=${encodeURIComponent(data.branches[0].id)}`
                : '/add-details'
            }
            className="btn-primary px-4 py-2.5 rounded-xl text-sm font-semibold inline-flex items-center gap-2"
          >
            <UserPlus className="w-4 h-4" />
            Submit Branch Relative
          </Link>
          <button
            type="button"
            onClick={() => void loadData(false)}
            className="p-2.5 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-surface)] cursor-pointer"
            title="Refresh"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {banner && (
        <div className="rounded-2xl border border-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 p-4 text-sm font-medium">
          {banner}
        </div>
      )}
      <TutorialLaunchBanner
        track="cousins"
        label="Need a quick refresher on adding parents, households & avoiding duplicates?"
        onOpen={() => setTutorialOpen(true)}
      />
      {error && (
        <div className="rounded-2xl border border-red-400 bg-red-50 dark:bg-red-950/50 p-4 text-sm text-red-700 dark:text-red-200">
          {error}
        </div>
      )}

      {loading ? (
        <p>Loading your branch workspace...</p>
      ) : !data || data.branches.length === 0 ? (
        <div className="surface-card rounded-3xl p-8 text-center space-y-3">
          <p className="font-semibold">No active branches are assigned to you yet.</p>
          <p className="text-sm text-[var(--text-secondary)]">
            Ask the Family Administrator to assign your branch coordinator membership.
          </p>
        </div>
      ) : (
        <>
          {/* Assigned Branches */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {data.branches.map((b) => {
              const bHouseholds = data.households.filter((h) => h.branch_id === b.id);
              const bPending = data.submissions.filter(
                (s) => s.status === 'pending' && s.branch_name === b.name
              ).length;
              return (
                <div key={b.id} className="surface-card rounded-2xl p-5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-serif-heritage text-2xl font-bold flex items-center gap-2">
                      <span
                        className="w-3.5 h-3.5 rounded-full inline-block"
                        style={{ backgroundColor: b.color }}
                      />
                      {b.name}
                    </h2>
                    <span className="text-xs px-2.5 py-0.5 rounded-full bg-[var(--bg-muted)] font-semibold">
                      {b.memberCount} members
                    </span>
                  </div>
                  {b.description && (
                    <p className="text-sm text-[var(--text-secondary)]">{b.description}</p>
                  )}
                  <div className="flex flex-wrap gap-3 text-xs font-semibold text-[var(--text-secondary)] pt-1">
                    <span>{bHouseholds.length} households</span>
                    <span>•</span>
                    <span>{bPending} awaiting admin approval</span>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Households Manager */}
            <div className="surface-card rounded-3xl p-6 space-y-4">
              <h2 className="font-serif-heritage text-2xl font-bold flex items-center gap-2">
                <Home className="w-5 h-5 text-[var(--accent-earth)]" />
                Nuclear Households in Your Branch
              </h2>
              <form onSubmit={handleCreateHousehold} className="space-y-3">
                <select
                  value={hhBranchId}
                  onChange={(e) => setHhBranchId(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)] text-sm"
                >
                  {data.branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
                <div className="flex gap-2">
                  <input
                    required
                    value={hhName}
                    onChange={(e) => setHhName(e.target.value)}
                    placeholder="Household name (e.g., Uncle Peter's Household)"
                    className="flex-1 px-3.5 py-2.5 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)] text-sm"
                  />
                  <button
                    type="submit"
                    className="btn-primary px-4 py-2.5 rounded-xl text-sm font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    Add
                  </button>
                </div>
              </form>

              <div className="space-y-2 text-sm">
                {data.households.length === 0 ? (
                  <p className="text-[var(--text-secondary)]">
                    No nuclear households added yet.
                  </p>
                ) : (
                  data.households.map((h) => (
                    <div
                      key={h.id}
                      className="p-3 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)] flex items-center justify-between"
                    >
                      <span className="font-semibold">{h.name}</span>
                      <Link
                        to={`/add-details?branchId=${encodeURIComponent(h.branch_id)}&householdId=${encodeURIComponent(h.id)}`}
                        className="text-xs font-semibold text-[var(--accent-forest)] hover:underline"
                      >
                        Add Member →
                      </Link>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Branch Invitations (when permitted) */}
            <div className="surface-card rounded-3xl p-6 space-y-4">
              <h2 className="font-serif-heritage text-2xl font-bold flex items-center gap-2">
                <KeyRound className="w-5 h-5 text-[var(--accent-gold)]" />
                Branch Contributor Invitations
              </h2>

              {canInviteForBranch(invBranchId) ? (
                <form onSubmit={handleCreateInvite} className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <select
                      value={invBranchId}
                      onChange={(e) => setInvBranchId(e.target.value)}
                      className="px-3 py-2.5 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)] text-sm"
                    >
                      {data.branches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                    <select
                      value={invHouseholdId}
                      onChange={(e) => setInvHouseholdId(e.target.value)}
                      className="px-3 py-2.5 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)] text-sm"
                    >
                      <option value="">Any household in branch</option>
                      {data.households
                        .filter((h) => h.branch_id === invBranchId)
                        .map((h) => (
                          <option key={h.id} value={h.id}>
                            {h.name}
                          </option>
                        ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <select
                      value={invRole}
                      onChange={(e) => setInvRole(e.target.value as 'contributor' | 'viewer')}
                      className="px-3 py-2.5 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)] text-sm"
                    >
                      <option value="contributor">Contributor</option>
                      <option value="viewer">Viewer</option>
                    </select>
                    <input
                      value={invLabel}
                      onChange={(e) => setInvLabel(e.target.value)}
                      placeholder="Recipient name/note"
                      className="px-3 py-2.5 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)] text-sm"
                    />
                    <input
                      type="email"
                      value={invEmail}
                      onChange={(e) => setInvEmail(e.target.value)}
                      placeholder="Email lock (optional)"
                      className="px-3 py-2.5 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)] text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    className="btn-primary px-4 py-2.5 rounded-xl text-sm font-semibold cursor-pointer"
                  >
                    Generate Single-Use Invite Link
                  </button>
                </form>
              ) : (
                <p className="text-sm text-[var(--text-secondary)]">
                  Invitation creation is currently restricted to the Family Administrator for this branch.
                </p>
              )}

              {createdInviteUrl && (
                <div className="rounded-xl border border-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 p-3 text-xs space-y-1.5">
                  <strong className="block">Copy &amp; send this private invitation link:</strong>
                  <div className="flex items-center gap-2">
                    <input
                      readOnly
                      value={createdInviteUrl}
                      className="flex-1 px-2.5 py-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-warm)] font-mono text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => void navigator.clipboard?.writeText(createdInviteUrl)}
                      className="px-3 py-1.5 rounded-lg bg-[#1B3B2B] text-[#FAF6EE] font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      Copy
                    </button>
                  </div>
                </div>
              )}

              <div className="space-y-2 text-xs">
                {data.invitations.map((inv) => (
                  <div
                    key={inv.id}
                    className="flex items-center justify-between gap-2 p-2.5 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)]"
                  >
                    <div>
                      <span className="font-semibold">{inv.label || inv.role}</span> ({inv.role}) •{' '}
                      {inv.uses_count}/{inv.max_uses} used
                      {inv.revoked_at && (
                        <span className="ml-1.5 text-red-600 font-bold">REVOKED</span>
                      )}
                    </div>
                    {!inv.revoked_at && canInviteForBranch(inv.branch_id || '') && (
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/coordinator/invitations/${inv.id}/revoke`, {
                            method: 'POST',
                          });
                          await loadData(false);
                        }}
                        className="text-red-600 font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Ban className="w-3.5 h-3.5" />
                        Revoke
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Branch Submissions Status */}
          <div className="surface-card rounded-3xl p-6 space-y-4">
            <h2 className="font-serif-heritage text-2xl font-bold">
              Branch Submission Status ({data.submissions.length})
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              All branch submissions require Family Administrator approval before appearing on the official family tree.
            </p>
            {data.submissions.length === 0 ? (
              <p className="text-sm text-[var(--text-secondary)]">No submissions for your branch yet.</p>
            ) : (
              <div className="space-y-2.5">
                {data.submissions.map((s) => {
                  let title = s.target_person_name || 'Family Submission';
                  try {
                    const p = JSON.parse(s.payload_json);
                    if (p.person?.fullName) title = p.person.fullName;
                    else if (p.story?.title) title = p.story.title;
                  } catch {
                    // ignore
                  }
                  const badge = {
                    pending: { icon: Clock, label: 'Pending Review', cls: 'bg-amber-100 text-amber-900' },
                    approved: { icon: CheckCircle2, label: 'Approved', cls: 'bg-emerald-100 text-emerald-900' },
                    declined: { icon: XCircle, label: 'Declined', cls: 'bg-red-100 text-red-900' },
                    clarification_requested: {
                      icon: Clock,
                      label: 'Needs Clarification',
                      cls: 'bg-blue-100 text-blue-900',
                    },
                  }[s.status];
                  const Icon = badge.icon;
                  return (
                    <div
                      key={s.id}
                      className="p-3.5 rounded-2xl border border-[var(--border-warm)] bg-[var(--bg-canvas)] flex flex-wrap items-center justify-between gap-2"
                    >
                      <div>
                        <p className="font-semibold">{title}</p>
                        <p className="text-xs text-[var(--text-secondary)]">
                          By {s.contributor_name} • {s.branch_name || 'Branch'} •{' '}
                          {new Date(s.created_at).toLocaleDateString()}
                        </p>
                        {s.admin_note && (
                          <p className="text-xs mt-1 text-[var(--text-primary)]">
                            <strong>Admin note:</strong> {s.admin_note}
                          </p>
                        )}
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold ${badge.cls}`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        {badge.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Branch Audit Activity */}
          {data.recentActivity.length > 0 && (
            <div className="surface-card rounded-3xl p-6 space-y-3">
              <h2 className="font-serif-heritage text-xl font-bold flex items-center gap-2">
                <Activity className="w-5 h-5 text-[var(--accent-forest)]" />
                Recent Branch Activity
              </h2>
              <div className="space-y-1.5 text-sm">
                {data.recentActivity.slice(0, 10).map((act) => (
                  <div
                    key={act.id}
                    className="flex flex-wrap justify-between gap-2 py-1 border-b border-[var(--border-warm)] last:border-0"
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
          )}
        </>
      )}

      <InteractiveTutorialModal
        open={tutorialOpen}
        onClose={() => setTutorialOpen(false)}
        defaultTrack="cousins"
      />
    </div>
  );
}
