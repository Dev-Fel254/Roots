import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  GitBranch,
  Home,
  PlayCircle,
  ShieldCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { InteractiveTutorialModal } from '../components/InteractiveTutorials';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../lib/api';
import { clearAllGuidedDrafts } from '../lib/draftStorage';

interface InvitePreview {
  valid: boolean;
  error?: string;
  invitation?: {
    id: string;
    label: string | null;
    role: 'admin' | 'coordinator' | 'contributor' | 'viewer';
    canInvite: boolean;
    emailLocked: string | null;
    expiresAt: string | null;
    family: { id: string; name: string; description: string | null };
    branch: { id: string; name: string; description: string | null; color: string } | null;
    household: { id: string; name: string; description: string | null } | null;
  };
}

export function InviteAcceptPage() {
  const { token = '' } = useParams();
  const { user, refreshAuth } = useAuth();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [preview, setPreview] = useState<InvitePreview | null>(null);
  const [accepted, setAccepted] = useState(false);

  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showTutorial, setShowTutorial] = useState(false);

  useEffect(() => {
    setLoading(true);
    apiFetch<InvitePreview>(`/api/invitations/preview/${encodeURIComponent(token)}`)
      .then((data) => {
        setPreview(data);
        if (data.invitation?.emailLocked) {
          setEmail(data.invitation.emailLocked);
        }
      })
      .catch((err) => {
        setPreview({
          valid: false,
          error: err instanceof Error ? err.message : 'This invitation link is not valid.',
        });
      })
      .finally(() => setLoading(false));
  }, [token]);

  const handleAccept = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await apiFetch('/api/invitations/accept', {
        method: 'POST',
        body: JSON.stringify({
          token,
          ...(user
            ? {}
            : {
                displayName: displayName.trim(),
                email: email.trim(),
                password,
              }),
        }),
      });
      clearAllGuidedDrafts();
      await refreshAuth();
      setAccepted(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to accept this invitation.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-xl mx-auto px-4 py-14 text-center text-[var(--text-secondary)]">
        Checking your family branch invitation...
      </div>
    );
  }

  if (!preview?.valid || !preview.invitation) {
    return (
      <div className="max-w-xl mx-auto px-4 py-12">
        <div className="surface-card rounded-3xl p-8 text-center space-y-4">
          <AlertTriangle className="w-12 h-12 text-amber-600 mx-auto" />
          <h1 className="font-serif-heritage text-3xl font-bold">
            Invitation Unavailable
          </h1>
          <p className="text-[var(--text-secondary)]">
            {preview?.error || 'This invitation link may have expired, been revoked, or reached its use limit.'}
          </p>
          <div className="pt-2 flex flex-wrap justify-center gap-3">
            <Link to="/" className="btn-primary px-5 py-2.5 rounded-xl font-semibold text-sm">
              Return Home
            </Link>
            <Link
              to="/signin"
              className="px-5 py-2.5 rounded-xl border border-[var(--border-warm)] font-semibold text-sm"
            >
              Sign In
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const inv = preview.invitation;
  const branchQuery = inv.branch ? `branchId=${encodeURIComponent(inv.branch.id)}` : '';
  const hhQuery = inv.household ? `&householdId=${encodeURIComponent(inv.household.id)}` : '';

  if (accepted) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-10 space-y-6">
        <div className="surface-card rounded-3xl p-6 sm:p-9 space-y-6">
          <div className="space-y-2">
            <span className="text-xs font-bold uppercase tracking-widest text-[var(--accent-gold)]">
              {inv.family.name}
            </span>
            <h1 className="font-serif-heritage text-3xl sm:text-4xl font-bold flex items-center gap-2.5">
              <CheckCircle2 className="w-8 h-8 text-emerald-600 shrink-0" />
              Welcome to your family branch
            </h1>
            <p className="text-[var(--text-secondary)]">
              You are now connected and ready to help document your parents, household, and earlier generations.
            </p>
          </div>

          {inv.branch && (
            <div className="rounded-2xl border border-[var(--border-warm)] bg-[var(--bg-canvas)] p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)] block">
                  Your Assigned Branch
                </span>
                <span className="font-serif-heritage text-2xl font-bold flex items-center gap-2">
                  <span
                    className="w-3.5 h-3.5 rounded-full inline-block"
                    style={{ backgroundColor: inv.branch.color }}
                  />
                  {inv.branch.name}
                </span>
                {inv.household && (
                  <span className="text-sm text-[var(--text-secondary)] block">
                    Household: {inv.household.name}
                  </span>
                )}
              </div>
              <span className="px-3 py-1 rounded-full text-xs font-bold uppercase bg-[var(--bg-muted)]">
                {inv.role} invitation
              </span>
            </div>
          )}

          <div className="space-y-3">
            <h2 className="font-serif-heritage text-2xl font-bold">
              Who would you like to add first?
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <button
                type="button"
                onClick={() => navigate(`/add-details?${branchQuery}${hhQuery}&intent=parents`)}
                className="surface-card rounded-2xl p-4 text-left hover:border-[var(--accent-forest)] transition-colors space-y-1.5 cursor-pointer"
              >
                <Users className="w-6 h-6 text-[var(--accent-forest)]" />
                <span className="font-bold block">My parents</span>
                <span className="text-xs text-[var(--text-secondary)] block">
                  Document your mother and father.
                </span>
              </button>

              <button
                type="button"
                onClick={() =>
                  navigate(`/add-details?${branchQuery}${hhQuery}&intent=grandparents`)
                }
                className="surface-card rounded-2xl p-4 text-left hover:border-[var(--accent-forest)] transition-colors space-y-1.5 cursor-pointer"
              >
                <GitBranch className="w-6 h-6 text-[var(--accent-gold)]" />
                <span className="font-bold block">My grandparents</span>
                <span className="text-xs text-[var(--text-secondary)] block">
                  Add the generations above your parents.
                </span>
              </button>

              <button
                type="button"
                onClick={() => navigate(`/add-details?${branchQuery}${hhQuery}&intent=household`)}
                className="surface-card rounded-2xl p-4 text-left hover:border-[var(--accent-forest)] transition-colors space-y-1.5 cursor-pointer"
              >
                <Home className="w-6 h-6 text-[var(--accent-earth)]" />
                <span className="font-bold block">My siblings &amp; children</span>
                <span className="text-xs text-[var(--text-secondary)] block">
                  Document your household and next generation.
                </span>
              </button>
            </div>
          </div>

          <div className="pt-2 flex flex-wrap gap-3">
            {(inv.role === 'coordinator' || inv.role === 'admin') && (
              <Link
                to="/coordinator"
                className="btn-primary px-5 py-2.5 rounded-xl font-semibold text-sm inline-flex items-center gap-2"
              >
                <ShieldCheck className="w-4 h-4" />
                Open Branch Coordinator Hub
              </Link>
            )}
            <button
              type="button"
              onClick={() => setShowTutorial(true)}
              className="px-5 py-2.5 rounded-xl border border-[var(--accent-gold)] bg-[#C59B43]/15 font-semibold text-sm inline-flex items-center gap-2 cursor-pointer"
            >
              <PlayCircle className="w-4 h-4 text-[var(--accent-gold)]" />
              See 1-Minute Cousin Walkthrough
            </button>
            <Link
              to="/tree"
              className="px-5 py-2.5 rounded-xl border border-[var(--border-warm)] font-semibold text-sm inline-flex items-center gap-2"
            >
              Explore Family Tree
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>

        <InteractiveTutorialModal
          open={showTutorial}
          onClose={() => setShowTutorial(false)}
          defaultTrack="cousins"
        />
      </div>
    );
  }

  return (
    <div className="max-w-xl mx-auto px-4 py-10 space-y-6">
      <div className="surface-card rounded-3xl p-6 sm:p-8 space-y-5">
        <div className="space-y-1.5">
          <span className="text-xs font-bold uppercase tracking-widest text-[var(--accent-gold)]">
            {inv.family.name}
          </span>
          <h1 className="font-serif-heritage text-3xl sm:text-4xl font-bold">
            Welcome to your family branch
          </h1>
          <p className="text-sm sm:text-base text-[var(--text-secondary)]">
            You have been invited to help document your family’s branch in one shared archive.
          </p>
        </div>

        <div className="rounded-2xl border border-[var(--border-warm)] bg-[var(--bg-canvas)] p-4 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
              Assigned Branch
            </span>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold uppercase bg-[var(--bg-muted)]">
              {inv.role} invitation
            </span>
          </div>
          <p className="font-serif-heritage text-2xl font-bold flex items-center gap-2">
            {inv.branch ? (
              <>
                <span
                  className="w-3.5 h-3.5 rounded-full inline-block"
                  style={{ backgroundColor: inv.branch.color }}
                />
                {inv.branch.name}
              </>
            ) : (
              inv.family.name
            )}
          </p>
          {inv.branch?.description && (
            <p className="text-sm text-[var(--text-secondary)]">{inv.branch.description}</p>
          )}
          {inv.household && (
            <p className="text-sm font-medium">Household: {inv.household.name}</p>
          )}
          {inv.label && (
            <p className="text-xs text-[var(--text-secondary)]">Note: {inv.label}</p>
          )}
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-red-300 bg-red-50 dark:bg-red-950/40 p-3.5 text-sm text-red-800 dark:text-red-200"
          >
            {error}
          </div>
        )}

        {user ? (
          <div className="space-y-4">
            <p className="text-sm text-[var(--text-secondary)]">
              Signed in as <strong>{user.displayName}</strong> ({user.email}).
            </p>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleAccept()}
              className="btn-primary w-full py-3.5 rounded-xl font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <UserPlus className="w-5 h-5" />
              {submitting ? 'Joining Branch...' : 'Accept Branch Invitation'}
            </button>
          </div>
        ) : (
          <form onSubmit={handleAccept} className="space-y-4">
            <div>
              <label className="block text-sm font-semibold mb-1">Your Full Name *</label>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g., Grace Anyuola"
                className="w-full px-4 py-3 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)]"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold mb-1">Email Address *</label>
              <input
                type="email"
                required
                readOnly={Boolean(inv.emailLocked)}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full px-4 py-3 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)] read-only:opacity-75"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold mb-1">
                Create a Password (min 8 characters) *
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Choose a password for future visits"
                className="w-full px-4 py-3 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)]"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="btn-primary w-full py-3.5 rounded-xl font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <UserPlus className="w-5 h-5" />
              {submitting ? 'Setting Up Account...' : 'Accept Invitation & Continue'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
