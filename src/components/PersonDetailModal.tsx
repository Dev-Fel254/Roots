import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  BookOpen,
  Briefcase,
  Calendar,
  Edit3,
  GitBranch,
  Heart,
  Lock,
  MapPin,
  ShieldCheck,
  Sparkles,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { usePreferences } from '../context/PreferencesContext';
import { apiFetch } from '../lib/api';
import { getKinshipProfile } from '../lib/relationshipFilters';
import type {
  LineageResult,
  PersonDTO,
  PersonRelatives,
  RelationshipRecord,
  StoryItem,
} from '../types/family';
import { ProfilePortrait } from './PersonAvatar';

export function ConfidenceBadge({ level }: { level: PersonDTO['confidenceLevel'] }) {
  const styles: Record<PersonDTO['confidenceLevel'], { label: string; cls: string }> = {
    verified: {
      label: 'Verified Record',
      cls: 'bg-emerald-100 text-emerald-900 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-700',
    },
    documented: {
      label: 'Documented',
      cls: 'bg-teal-100 text-teal-900 border-teal-300 dark:bg-teal-950/60 dark:text-teal-200 dark:border-teal-700',
    },
    corroborated: {
      label: 'Confirmed by Multiple Relatives',
      cls: 'bg-sky-100 text-sky-900 border-sky-300 dark:bg-sky-950/60 dark:text-sky-200 dark:border-sky-700',
    },
    oral_history: {
      label: 'Oral History',
      cls: 'bg-amber-100 text-amber-900 border-amber-300 border-dashed dark:bg-amber-950/50 dark:text-amber-200 dark:border-amber-700',
    },
    unverified: {
      label: 'Needs Review',
      cls: 'bg-stone-100 text-stone-800 border-stone-300 dark:bg-stone-800 dark:text-stone-200 dark:border-stone-600',
    },
    unknown: {
      label: 'Incomplete / Unknown',
      cls: 'bg-stone-100 text-stone-700 border-stone-300 border-dotted dark:bg-stone-800 dark:text-stone-300 dark:border-stone-600',
    },
  };
  const info = styles[level] || styles.unverified;
  return (
    <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${info.cls}`}>
      <ShieldCheck className="w-3.5 h-3.5" />
      {info.label}
    </span>
  );
}

export function PersonDetailModal({
  personId,
  allPersons,
  relationships = [],
  onClose,
  onSelectPerson,
  onTraceLineage,
}: {
  personId: string | null;
  allPersons: PersonDTO[];
  relationships?: RelationshipRecord[];
  onClose: () => void;
  onSelectPerson: (id: string) => void;
  onTraceLineage?: (id: string) => void;
}) {
  const { user } = useAuth();
  const { t } = usePreferences();
  const [loading, setLoading] = useState(false);
  const [person, setPerson] = useState<PersonDTO | null>(null);
  const [relatives, setRelatives] = useState<PersonRelatives | null>(null);
  const [stories, setStories] = useState<StoryItem[]>([]);
  const [lineage, setLineage] = useState<LineageResult | null>(null);

  const personById = new Map(allPersons.map((p) => [p.id, p]));

  useEffect(() => {
    if (!personId) {
      setPerson(null);
      return;
    }
    let active = true;
    setLoading(true);
    apiFetch<{
      person: PersonDTO;
      relatives: PersonRelatives;
      stories: StoryItem[];
      lineage: LineageResult;
    }>(`/api/family/persons/${personId}`)
      .then((data) => {
        if (!active) return;
        setPerson(data.person);
        setRelatives(data.relatives);
        setStories(data.stories);
        setLineage(data.lineage);
      })
      .catch(() => {
        if (!active) return;
        setPerson(personById.get(personId) || null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [personId]);

  const renderRelativeChips = (
    title: string,
    items: Array<{ personId: string; extra?: string }>
  ) => {
    if (items.length === 0) return null;
    return (
      <div>
        <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)] mb-2">
          {title}
        </h4>
        <div className="flex flex-wrap gap-2">
          {items.map((item) => {
            const relPerson = personById.get(item.personId);
            if (!relPerson) return null;
            return (
              <button
                key={`${title}-${item.personId}`}
                type="button"
                onClick={() => onSelectPerson(relPerson.id)}
                className="flex items-center gap-2.5 px-3 py-2 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-muted)] text-left transition-colors cursor-pointer"
              >
                <ProfilePortrait
                  fullName={relPerson.fullName}
                  photoUrl={relPerson.photoUrl}
                  thumbUrl={relPerson.thumbUrl}
                  avatarConfig={relPerson.avatarConfig}
                  size={34}
                />
                <div>
                  <span className="font-semibold text-sm block leading-tight">
                    {relPerson.fullName}
                  </span>
                  <span className="text-xs text-[var(--text-secondary)]">
                    {item.extra ||
                      (relPerson.birthYear
                        ? `b. ${relPerson.birthYear}`
                        : 'Birth year unknown')}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <AnimatePresence>
      {personId && (
        <motion.div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/55 backdrop-blur-xs"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={person ? `${person.fullName} profile` : 'Relative details'}
            initial={{ opacity: 0, y: 24, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.97 }}
            transition={{ duration: 0.2 }}
            onClick={(e) => e.stopPropagation()}
            className="surface-card w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-3xl p-5 sm:p-7 space-y-6"
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-4">
              <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                {person && (
                  <ProfilePortrait
                    fullName={person.fullName}
                    photoUrl={person.photoUrl}
                    thumbUrl={person.thumbUrl}
                    avatarConfig={person.avatarConfig}
                    size={88}
                    preferThumb={false}
                    className="border-2 border-[var(--accent-gold)] shadow-sm"
                  />
                )}
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    {person?.isSample && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#C59B43]/25 text-[#7B5912] dark:text-[#E5BE67]">
                        <Sparkles className="w-3 h-3" />
                        SAMPLE DATA
                      </span>
                    )}
                    {person && (
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[var(--bg-muted)] text-[var(--text-primary)]">
                        {t('generation')} {person.generation}
                      </span>
                    )}
                    {person?.isLiving && (
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-green-100 text-green-900 dark:bg-green-950/60 dark:text-green-200">
                        Living Family Member
                      </span>
                    )}
                    {person && <ConfidenceBadge level={person.confidenceLevel} />}
                  </div>

                  <h2 className="font-serif-heritage text-2xl sm:text-3xl font-bold leading-tight">
                    {person?.fullName || (loading ? 'Loading relative...' : 'Relative')}
                  </h2>

                  {person?.otherNames && (
                    <p className="text-sm text-[var(--text-secondary)]">
                      Also known as <span className="font-medium">{person.otherNames}</span>
                    </p>
                  )}

                  {person?.branchName && (
                    <p className="text-xs font-semibold inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
                      <span
                        className="w-2.5 h-2.5 rounded-full inline-block"
                        style={{ backgroundColor: person.branchColor || '#1B3B2B' }}
                      />
                      {person.branchName}
                      {person.householdName ? ` • ${person.householdName}` : ''}
                    </p>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close profile card"
                className="p-2 rounded-full border border-[var(--border-warm)] hover:bg-[var(--bg-muted)] shrink-0 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {person && (
              <>
                {/* Key Facts Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[var(--bg-canvas)] rounded-2xl p-4 border border-[var(--border-warm)] text-sm">
                  <div className="flex items-start gap-2.5">
                    <Calendar className="w-4 h-4 mt-0.5 text-[var(--accent-forest)] shrink-0" />
                    <div>
                      <span className="font-semibold block">
                        {person.isLiving ? 'Birth' : 'Birth & Death'}
                      </span>
                      <span className="text-[var(--text-secondary)]">
                        Born:{' '}
                        {person.birthDate
                          ? `${person.birthDateApprox ? 'c. ' : ''}${person.birthDate}`
                          : person.birthYear
                            ? `${person.birthDateApprox ? 'c. ' : ''}${person.birthYear}`
                            : 'Not yet known'}
                        {!person.isLiving && (
                          <>
                            {' • Died: '}
                            {person.deathDate || person.deathYear || 'Year unknown'}
                          </>
                        )}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-start gap-2.5">
                    <MapPin className="w-4 h-4 mt-0.5 text-[var(--accent-forest)] shrink-0" />
                    <div>
                      <span className="font-semibold block">Places</span>
                      <span className="text-[var(--text-secondary)]">
                        Birthplace: {person.birthplace || 'Unknown'}
                        {person.residence ? ` • Lived in: ${person.residence}` : ''}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-start gap-2.5">
                    <Briefcase className="w-4 h-4 mt-0.5 text-[var(--accent-forest)] shrink-0" />
                    <div>
                      <span className="font-semibold block">Occupation / Role</span>
                      <span className="text-[var(--text-secondary)]">
                        {person.occupation || 'Not recorded yet'}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-start gap-2.5">
                    <ShieldCheck className="w-4 h-4 mt-0.5 text-[var(--accent-forest)] shrink-0" />
                    <div>
                      <span className="font-semibold block">Source Notes</span>
                      <span className="text-[var(--text-secondary)]">
                        {person.confidenceSource || 'No written source recorded yet'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Biography */}
                {person.biography && (
                  <div>
                    <h3 className="font-serif-heritage text-xl font-bold mb-1.5">Life Notes</h3>
                    <p className="text-sm sm:text-base text-[var(--text-secondary)] whitespace-pre-line leading-relaxed">
                      {person.biography}
                    </p>
                  </div>
                )}

                {/* Breadcrumb Lineage Path */}
                {lineage && lineage.breadcrumbPaths.length > 0 && lineage.breadcrumbPaths[0].length > 1 && (
                  <div className="bg-[var(--bg-muted)]/60 rounded-2xl p-4 border border-[var(--border-warm)]">
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)] inline-flex items-center gap-1.5">
                        <GitBranch className="w-4 h-4" />
                        Lineage from Earliest Known {t('ancestor')}
                      </span>
                      {onTraceLineage && (
                        <button
                          type="button"
                          onClick={() => {
                            onTraceLineage(person.id);
                            onClose();
                          }}
                          className="text-xs font-semibold underline text-[var(--accent-forest)] cursor-pointer"
                        >
                          Highlight on Tree
                        </button>
                      )}
                    </div>
                    <div className="space-y-1.5">
                      {lineage.breadcrumbPaths.slice(0, 2).map((path, idx) => (
                        <div key={idx} className="flex flex-wrap items-center gap-1.5 text-sm">
                          {path.map((step, sIdx) => (
                            <span key={step.id} className="inline-flex items-center gap-1.5">
                              {sIdx > 0 && <span className="text-[var(--text-secondary)]">→</span>}
                              <button
                                type="button"
                                onClick={() => onSelectPerson(step.id)}
                                className={`px-2 py-0.5 rounded-lg cursor-pointer ${
                                  step.id === person.id
                                    ? 'bg-[#1B3B2B] text-[#FAF6EE] font-semibold'
                                    : 'bg-[var(--bg-surface)] border border-[var(--border-warm)] hover:bg-[var(--bg-muted)]'
                                }`}
                              >
                                {step.fullName}
                              </button>
                            </span>
                          ))}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Family Connections */}
                {relatives && (
                  <div className="space-y-4">
                    <h3 className="font-serif-heritage text-xl font-bold flex items-center gap-2">
                      <Users className="w-5 h-5 text-[var(--accent-forest)]" />
                      Family Connections
                    </h3>
                    {renderRelativeChips(
                      'Parents',
                      relatives.parents.map((p) => ({
                        personId: p.personId,
                        extra: p.role === 'father' ? 'Father' : p.role === 'mother' ? 'Mother' : 'Parent',
                      }))
                    )}
                    {renderRelativeChips(
                      'Spouse / Partner',
                      relatives.spouses.map((s) => ({
                        personId: s.personId,
                        extra: s.status ? `Spouse (${s.status})` : 'Spouse',
                      }))
                    )}
                    {renderRelativeChips(
                      'Brothers & Sisters',
                      relatives.siblings.map((s) => ({
                        personId: s.personId,
                        extra: 'Sibling',
                      }))
                    )}
                    {renderRelativeChips(
                      'Children',
                      relatives.children.map((c) => ({
                        personId: c.personId,
                        extra: 'Child',
                      }))
                    )}
                    {relationships.length > 0 &&
                      (() => {
                        const kin = getKinshipProfile(person.id, relationships);
                        return (
                          <>
                            {renderRelativeChips(
                              'Grandparents',
                              Array.from(kin.grandparents).map((id) => ({
                                personId: id,
                                extra: 'Grandparent',
                              }))
                            )}
                            {renderRelativeChips(
                              'Aunts & Uncles',
                              Array.from(kin.auntsUncles).map((id) => ({
                                personId: id,
                                extra: 'Aunt / Uncle',
                              }))
                            )}
                            {renderRelativeChips(
                              'Cousins',
                              Array.from(kin.cousins).map((id) => ({
                                personId: id,
                                extra: 'Cousin',
                              }))
                            )}
                            {renderRelativeChips(
                              'Grandchildren',
                              Array.from(kin.grandchildren).map((id) => ({
                                personId: id,
                                extra: 'Grandchild',
                              }))
                            )}
                          </>
                        );
                      })()}
                  </div>
                )}

                {/* Linked Stories */}
                {stories.length > 0 && (
                  <div className="space-y-2.5">
                    <h3 className="font-serif-heritage text-xl font-bold flex items-center gap-2">
                      <BookOpen className="w-5 h-5 text-[var(--accent-forest)]" />
                      Stories &amp; Memories
                    </h3>
                    {stories.map((st) => (
                      <div
                        key={st.id}
                        className="rounded-2xl p-4 border border-[var(--border-warm)] bg-[var(--bg-canvas)] space-y-1"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h4 className="font-semibold text-base">{st.title}</h4>
                          <span className="text-xs px-2 py-0.5 rounded-full bg-[var(--bg-muted)]">
                            {st.fact_type === 'documented_fact'
                              ? 'Documented Fact'
                              : 'Oral Recollection'}
                          </span>
                        </div>
                        <p className="text-sm text-[var(--text-secondary)]">{st.content}</p>
                      </div>
                    ))}
                  </div>
                )}

                {/* Action Footer */}
                <div className="pt-4 border-t border-[var(--border-warm)] flex flex-wrap gap-3 justify-between items-center">
                  <div className="flex flex-wrap gap-2.5">
                    {user ? (
                      user.role !== 'viewer' && (
                        <>
                          <Link
                            to={`/add-details?mode=relative&anchorId=${person.id}`}
                            onClick={onClose}
                            className="btn-primary px-4 py-2.5 rounded-xl text-sm font-semibold inline-flex items-center gap-2"
                          >
                            <UserPlus className="w-4 h-4" />
                            Add a Relative to {person.fullName.split(' ')[0]}
                          </Link>

                          <Link
                            to={`/add-details?mode=edit&personId=${person.id}`}
                            onClick={onClose}
                            className="px-4 py-2.5 rounded-xl text-sm font-semibold border border-[var(--border-warm)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-muted)] inline-flex items-center gap-2"
                          >
                            <Edit3 className="w-4 h-4" />
                            {t('editProfile')}
                          </Link>
                        </>
                      )
                    ) : (
                      <>
                        <Link
                          to={`/signin?redirect=${encodeURIComponent(
                            `/add-details?mode=relative&anchorId=${person.id}`
                          )}`}
                          onClick={onClose}
                          className="btn-primary px-4 py-2.5 rounded-xl text-sm font-semibold inline-flex items-center gap-2"
                        >
                          <Lock className="w-4 h-4" />
                          Sign In to Add Relative
                        </Link>

                        <Link
                          to={`/signin?redirect=${encodeURIComponent(
                            `/add-details?mode=edit&personId=${person.id}`
                          )}`}
                          onClick={onClose}
                          className="px-4 py-2.5 rounded-xl text-sm font-semibold border border-[var(--border-warm)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-muted)] inline-flex items-center gap-2"
                        >
                          <Lock className="w-4 h-4 text-[var(--accent-earth)]" />
                          Sign In to Edit
                        </Link>
                      </>
                    )}
                  </div>

                  {onTraceLineage && (
                    <button
                      type="button"
                      onClick={() => {
                        onTraceLineage(person.id);
                        onClose();
                      }}
                      className="px-4 py-2.5 rounded-xl text-sm font-semibold border border-[var(--accent-gold)] text-[var(--text-primary)] hover:bg-[var(--bg-muted)] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Heart className="w-4 h-4 text-[var(--accent-gold)]" />
                      Trace Lineage
                    </button>
                  )}
                </div>
              </>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
