import { Link } from 'react-router-dom';
import { Lock, ShieldCheck, Trees, Users } from 'lucide-react';

export function AboutPage() {
  return (
    <div className="max-w-4xl mx-auto px-4 py-8 space-y-6">
      <div className="surface-card rounded-3xl p-6 sm:p-9 space-y-5">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[var(--bg-muted)] text-xs font-semibold">
          <Trees className="w-4 h-4 text-[var(--accent-forest)]" />
          Our Heritage Philosophy
        </div>
        <h1 className="font-serif-heritage text-3xl sm:text-4xl font-bold">
          Everyone Is Part of the Story
        </h1>
        <p className="text-base text-[var(--text-secondary)] leading-relaxed">
          Roots &amp; Branches was created as a lasting, shared family archive—not just a chart of names and dates, but a living record of the people, journeys, and memories that brought us here.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
          <div className="rounded-2xl border border-[var(--border-warm)] bg-[var(--bg-canvas)] p-4 space-y-2">
            <ShieldCheck className="w-6 h-6 text-[var(--accent-forest)]" />
            <h2 className="font-serif-heritage text-xl font-bold">Honest Records</h2>
            <p className="text-sm text-[var(--text-secondary)]">
              We distinguish written documents from stories passed down by word of mouth, and we allow unknown dates or ancestors to remain honestly unknown.
            </p>
          </div>

          <div className="rounded-2xl border border-[var(--border-warm)] bg-[var(--bg-canvas)] p-4 space-y-2">
            <Users className="w-6 h-6 text-[var(--accent-earth)]" />
            <h2 className="font-serif-heritage text-xl font-bold">Reviewed Together</h2>
            <p className="text-sm text-[var(--text-secondary)]">
              Relatives can contribute updates and stories anytime. Every contribution passes through our family administrator before appearing on the main tree.
            </p>
          </div>

          <div className="rounded-2xl border border-[var(--border-warm)] bg-[var(--bg-canvas)] p-4 space-y-2">
            <Lock className="w-6 h-6 text-[var(--accent-gold)]" />
            <h2 className="font-serif-heritage text-xl font-bold">Privacy for the Living</h2>
            <p className="text-sm text-[var(--text-secondary)]">
              Exact birthdates and sensitive details for living relatives are protected from public view and governed by administrator visibility settings.
            </p>
          </div>
        </div>

        <div className="pt-4 flex flex-wrap gap-3">
          <Link to="/tree" className="btn-primary px-6 py-3 rounded-xl font-semibold">
            Explore Family Tree
          </Link>
          <Link
            to="/add-details"
            className="px-6 py-3 rounded-xl border border-[var(--border-warm)] font-semibold"
          >
            Add My Details
          </Link>
        </div>
      </div>
    </div>
  );
}
