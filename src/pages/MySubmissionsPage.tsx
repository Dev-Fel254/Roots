import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Clock, CheckCircle2, XCircle, HelpCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../lib/api';

interface SubmissionRow {
  id: string;
  submission_type: string;
  target_person_name: string | null;
  status: 'pending' | 'approved' | 'declined' | 'clarification_requested';
  admin_note: string | null;
  created_at: string;
  payload_json: string;
}

export function MySubmissionsPage() {
  const { user } = useAuth();
  const [rows, setRows] = useState<SubmissionRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }
    apiFetch<{ submissions: SubmissionRow[] }>('/api/submissions/mine')
      .then((d) => setRows(d.submissions))
      .catch(() => setRows([]))
      .finally(() => setLoading(false));
  }, [user]);

  if (!user) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-12 text-center space-y-4">
        <p className="font-semibold">Please sign in to see your submitted updates.</p>
        <Link to="/signin" className="btn-primary inline-flex px-6 py-3 rounded-xl font-semibold">
          Sign In
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-4 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-serif-heritage text-3xl font-bold">My Sent Details</h1>
          <p className="text-[var(--text-secondary)]">
            Track whether your updates have been approved by the family administrator.
          </p>
        </div>
        <Link to="/add-details" className="btn-primary px-5 py-2.5 rounded-xl font-semibold text-sm">
          Send Another Update
        </Link>
      </div>

      {loading ? (
        <p>Loading your submissions...</p>
      ) : rows.length === 0 ? (
        <div className="surface-card rounded-2xl p-8 text-center text-[var(--text-secondary)]">
          You haven’t submitted any family updates from this account yet.
        </div>
      ) : (
        <div className="space-y-3">
          {rows.map((r) => {
            let title = r.target_person_name || 'Family Update';
            try {
              const p = JSON.parse(r.payload_json);
              if (p.person?.fullName) title = p.person.fullName;
              else if (p.story?.title) title = p.story.title;
            } catch {
              // ignore
            }

            const statusBadge = {
              pending: { icon: Clock, text: 'Awaiting Review', cls: 'bg-amber-100 text-amber-900' },
              approved: {
                icon: CheckCircle2,
                text: 'Approved & Published',
                cls: 'bg-emerald-100 text-emerald-900',
              },
              declined: { icon: XCircle, text: 'Declined', cls: 'bg-red-100 text-red-900' },
              clarification_requested: {
                icon: HelpCircle,
                text: 'Clarification Requested',
                cls: 'bg-blue-100 text-blue-900',
              },
            }[r.status];
            const Icon = statusBadge.icon;

            return (
              <div key={r.id} className="surface-card rounded-2xl p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-serif-heritage text-xl font-bold">{title}</h2>
                    <p className="text-xs text-[var(--text-secondary)]">
                      {r.submission_type.replace('_', ' ')} • Sent{' '}
                      {new Date(r.created_at).toLocaleDateString()}
                    </p>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold ${statusBadge.cls}`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {statusBadge.text}
                  </span>
                </div>
                {r.admin_note && (
                  <p className="text-sm bg-[var(--bg-canvas)] rounded-xl p-3 border border-[var(--border-warm)]">
                    <strong>Administrator note:</strong> {r.admin_note}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
