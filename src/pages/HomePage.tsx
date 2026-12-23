import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRight,
  BookOpen,
  Compass,
  GitBranch,
  HelpCircle,
  Info,
  Search,
  Sparkles,
  Trees,
  UserPlus,
  Users,
} from 'lucide-react';
import { PersonAvatar, ProfilePortrait } from '../components/PersonAvatar';
import { usePreferences } from '../context/PreferencesContext';
import { useAutoRefresh } from '../hooks/useAutoRefresh';
import { apiFetch } from '../lib/api';
import type {
  AvatarConfig,
  BranchDTO,
  GenerationalSummaryItem,
  StoryItem,
} from '../types/family';

interface FeaturedMemberItem {
  id: string;
  fullName: string;
  photoUrl: string | null;
  thumbUrl: string | null;
  avatarConfig: AvatarConfig;
  generation: number;
  birthYear: number | null;
}

interface OverviewResponse {
  stats: {
    totalMembers: number;
    totalGenerations: number;
    totalBranches: number;
    totalStories: number;
    livingMembers: number;
    sampleDataActive: boolean;
  };
  generationalSummary: GenerationalSummaryItem[];
  branches: BranchDTO[];
  settings: {
    familyTitle: string;
    familySubtitle: string;
    aboutStory: string;
    sampleDataActive: boolean;
  };
  featuredStories: StoryItem[];
  featuredMembers?: FeaturedMemberItem[];
}

const FALLBACK_PORTRAITS: AvatarConfig[] = [
  {
    skinTone: '#B57B56',
    hairStyle: 'short',
    hairColor: '#231F20',
    clothingStyle: 'collar',
    clothingColor: '#1B3B2B',
    accessory: 'none',
    expression: 'warm',
    backgroundTone: '#E9EFE7',
  },
  {
    skinTone: '#8B5638',
    hairStyle: 'bun',
    hairColor: '#A9A9AE',
    clothingStyle: 'traditional',
    clothingColor: '#7A3E48',
    accessory: 'round_glasses',
    expression: 'gentle',
    backgroundTone: '#F5EFE2',
  },
  {
    skinTone: '#D49E7A',
    hairStyle: 'parted',
    hairColor: '#A9A9AE',
    clothingStyle: 'vest',
    clothingColor: '#5C4033',
    accessory: 'mustache',
    expression: 'proud',
    backgroundTone: '#EFE7DF',
  },
  {
    skinTone: '#EAC0A2',
    hairStyle: 'wavy',
    hairColor: '#4A3222',
    clothingStyle: 'sweater',
    clothingColor: '#4F6D58',
    accessory: 'earrings',
    expression: 'warm',
    backgroundTone: '#E5ECEA',
  },
  {
    skinTone: '#5E3924',
    hairStyle: 'curly',
    hairColor: '#231F20',
    clothingStyle: 'jacket',
    clothingColor: '#3D4F63',
    accessory: 'glasses',
    expression: 'serene',
    backgroundTone: '#E7EBF0',
  },
];

const BRANCH_SLOTS = [
  { cx: 80, cy: 112, size: 64, delay: 0.52, floatY: -4, duration: 4.2 },
  { cx: 126, cy: 64, size: 62, delay: 0.62, floatY: -5, duration: 4.6 },
  { cx: 180, cy: 52, size: 74, delay: 0.72, floatY: -6, duration: 4.0 },
  { cx: 234, cy: 64, size: 62, delay: 0.82, floatY: -5, duration: 4.8 },
  { cx: 280, cy: 108, size: 64, delay: 0.92, floatY: -4, duration: 4.4 },
];

function AnimatedHeritageTreeIllustration({
  members = [],
}: {
  members?: FeaturedMemberItem[];
}) {
  const [rotationOffset, setRotationOffset] = useState(0);

  useEffect(() => {
    if (members.length <= BRANCH_SLOTS.length) {
      setRotationOffset(0);
      return;
    }
    const timer = window.setInterval(() => {
      setRotationOffset((prev) => (prev + 1) % members.length);
    }, 4500);
    return () => window.clearInterval(timer);
  }, [members.length]);

  const slotItems = BRANCH_SLOTS.map((slot, idx) => {
    const member =
      members.length > 0
        ? idx < members.length
          ? members[(idx + rotationOffset) % members.length]
          : null
        : null;
    return { slot, member, fallback: FALLBACK_PORTRAITS[idx % FALLBACK_PORTRAITS.length] };
  });

  return (
    <div
      className="relative w-full max-w-sm mx-auto aspect-[360/300] select-none"
      role="img"
      aria-label="Animated family heritage tree with family portraits"
    >
      <svg viewBox="0 0 360 300" className="w-full h-full drop-shadow-sm">
        {/* Subtle ground hill */}
        <path
          d="M30 272 Q180 245 330 272"
          fill="none"
          stroke="currentColor"
          strokeOpacity="0.2"
          strokeWidth="3"
          strokeLinecap="round"
        />

        {/* Roots */}
        <motion.path
          d="M180 240 C175 256, 150 264, 120 272 M180 240 C185 256, 210 264, 240 272 M180 242 C180 258, 178 268, 180 278"
          fill="none"
          stroke="#6D4C3D"
          strokeWidth="4"
          strokeLinecap="round"
          initial={{ pathLength: 0, opacity: 0 }}
          animate={{ pathLength: 1, opacity: 0.9 }}
          transition={{ duration: 1.1, ease: 'easeOut' }}
        />

        {/* Trunk & Primary Branches */}
        <motion.path
          d="M180 242 C180 198, 178 160, 180 115"
          fill="none"
          stroke="#5C4033"
          strokeWidth="10"
          strokeLinecap="round"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 0.9, ease: 'easeOut' }}
        />
        <motion.path
          d="M179 165 C145 140, 115 126, 80 112"
          fill="none"
          stroke="#5C4033"
          strokeWidth="6"
          strokeLinecap="round"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 0.9, delay: 0.25 }}
        />
        <motion.path
          d="M181 155 C215 130, 245 118, 280 108"
          fill="none"
          stroke="#5C4033"
          strokeWidth="6"
          strokeLinecap="round"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 0.9, delay: 0.35 }}
        />
        <motion.path
          d="M180 122 C164 95, 146 76, 126 64 M180 122 C198 92, 214 75, 234 64 M180 115 C180 90, 180 72, 180 52"
          fill="none"
          stroke="#5C4033"
          strokeWidth="4.5"
          strokeLinecap="round"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 0.8, delay: 0.45 }}
        />

        {/* Soft organic glow halo behind each portrait medallion */}
        {BRANCH_SLOTS.map((slot, i) => (
          <motion.circle
            key={`halo-${i}`}
            cx={slot.cx}
            cy={slot.cy}
            r={slot.size * 0.56}
            fill="#4F775A"
            opacity="0.24"
            initial={{ scale: 0, opacity: 0 }}
            animate={{ scale: [1, 1.06, 1], opacity: 0.24 }}
            transition={{
              scale: { repeat: Infinity, duration: slot.duration, ease: 'easeInOut' },
              opacity: { duration: 0.5, delay: slot.delay },
            }}
          />
        ))}
      </svg>

      {/* Animated Circular Family Portrait Medallions */}
      {slotItems.map(({ slot, member, fallback }, idx) => (
        <motion.div
          key={idx}
          style={{
            left: `${(slot.cx / 360) * 100}%`,
            top: `${(slot.cy / 300) * 100}%`,
            width: `${(slot.size / 360) * 100}%`,
            height: `${(slot.size / 300) * 100}%`,
          }}
          className="absolute -translate-x-1/2 -translate-y-1/2 group"
          initial={{ scale: 0, opacity: 0 }}
          animate={{
            scale: 1,
            opacity: 1,
            y: [0, slot.floatY, 0],
          }}
          transition={{
            scale: { type: 'spring', stiffness: 220, damping: 16, delay: slot.delay },
            opacity: { duration: 0.4, delay: slot.delay },
            y: {
              repeat: Infinity,
              duration: slot.duration,
              ease: 'easeInOut',
              delay: slot.delay,
            },
          }}
          whileHover={{ scale: 1.14, zIndex: 20 }}
        >
          <AnimatePresence mode="wait">
            <motion.div
              key={member ? member.id : `fallback-${idx}`}
              initial={{ opacity: 0, scale: 0.88 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.88 }}
              transition={{ duration: 0.4 }}
              className="w-full h-full"
            >
              {member ? (
                <Link
                  to={`/tree?focus=${member.id}`}
                  title={`${member.fullName}${member.birthYear ? ` (b. ${member.birthYear})` : ''}`}
                  className="block w-full h-full rounded-full p-0.5 bg-gradient-to-br from-[#C59B43] to-[#6E8F76] shadow-lg ring-2 ring-[var(--bg-surface)]"
                >
                  <ProfilePortrait
                    fullName={member.fullName}
                    photoUrl={member.photoUrl}
                    thumbUrl={member.thumbUrl}
                    avatarConfig={member.avatarConfig}
                    size={slot.size}
                    className="!w-full !h-full"
                  />
                </Link>
              ) : (
                <div className="w-full h-full rounded-full p-0.5 bg-gradient-to-br from-[#6E8F76] to-[#C59B43]/80 shadow-md ring-2 ring-[var(--bg-surface)] opacity-90">
                  <PersonAvatar
                    config={fallback}
                    size={slot.size}
                    className="!w-full !h-full rounded-full"
                  />
                </div>
              )}
            </motion.div>
          </AnimatePresence>

          {member && (
            <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute left-1/2 -translate-x-1/2 -bottom-7 whitespace-nowrap px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#1B3B2B] text-[#FAF6EE] shadow-md z-30">
              {member.fullName}
            </span>
          )}
        </motion.div>
      ))}
    </div>
  );
}

export function HomePage() {
  const { easyMode, t } = usePreferences();
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const loadOverview = useCallback((silent = false) => {
    apiFetch<OverviewResponse>('/api/family/overview')
      .then(setData)
      .catch(() => {
        if (!silent) setData(null);
      })
      .finally(() => {
        if (!silent) setLoading(false);
      });
  }, []);

  useEffect(() => {
    loadOverview(false);
  }, [loadOverview]);

  useAutoRefresh(() => loadOverview(true), true, 15000);

  const stats = data?.stats;

  return (
    <div className="space-y-12 pb-12">
      {/* Hero Section */}
      <section className="relative overflow-hidden border-b border-[var(--border-warm)] bg-gradient-to-b from-[var(--bg-surface)] to-[var(--bg-canvas)]">
        <div className="max-w-7xl mx-auto px-4 py-10 sm:py-16 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <motion.div
            className="lg:col-span-7 space-y-6"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45 }}
          >
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[var(--bg-muted)] border border-[var(--border-warm)] text-xs sm:text-sm font-semibold text-[var(--accent-earth)]">
              <Trees className="w-4 h-4 text-[var(--accent-forest)]" />
              <span>{data?.settings.familyTitle || 'Roots & Branches Family Archive'}</span>
            </div>

            <h1 className="font-serif-heritage text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight leading-[1.08]">
              Everyone it took to get us here.
            </h1>

            <p className="text-base sm:text-lg text-[var(--text-secondary)] max-w-2xl leading-relaxed">
              {data?.settings.aboutStory ||
                'Roots & Branches is a shared home for our family lineage, photographs, and personal stories—built so every generation can explore where we came from and add their own chapter.'}
            </p>

            <div className="flex flex-wrap gap-3.5 pt-2">
              <Link
                to="/tree"
                className="btn-primary easy-target px-6 py-3.5 rounded-2xl text-base font-semibold inline-flex items-center gap-2.5 shadow-md"
              >
                <Compass className="w-5 h-5" />
                Explore Our Family
                <ArrowRight className="w-4 h-4" />
              </Link>

              <Link
                to="/add-details"
                className="easy-target px-6 py-3.5 rounded-2xl text-base font-semibold border-2 border-[var(--accent-forest)] text-[var(--text-primary)] bg-[var(--bg-surface)] hover:bg-[var(--bg-muted)] inline-flex items-center gap-2.5 transition-colors"
              >
                <UserPlus className="w-5 h-5 text-[var(--accent-forest)]" />
                Add My Details
              </Link>
            </div>
          </motion.div>

          <motion.div
            className="lg:col-span-5"
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.5 }}
          >
            <div className="surface-card rounded-3xl p-6 bg-[var(--bg-surface)]/80">
              <AnimatedHeritageTreeIllustration members={data?.featuredMembers || []} />
              <p className="text-center text-xs sm:text-sm text-[var(--text-secondary)] mt-3 italic font-serif-heritage">
                “Everyone is part of the story, and every generation deserves a place in it.”
              </p>
            </div>
          </motion.div>
        </div>
      </section>

      {/* Live Family Statistics (only actual database counts) */}
      <section className="max-w-7xl mx-auto px-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <h2 className="font-serif-heritage text-2xl sm:text-3xl font-bold">
            Our {t('archive')} at a Glance
          </h2>
          {stats?.sampleDataActive && (
            <span className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1 rounded-full bg-[#C59B43]/20 text-[#7B5912] dark:text-[#E5BE67]">
              <Sparkles className="w-3.5 h-3.5" />
              Counts reflect SAMPLE DATA
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            {
              label: 'Registered Family Members',
              value: loading ? '—' : stats?.totalMembers ?? 0,
              icon: Users,
            },
            {
              label: `${t('generations')} Documented`,
              value: loading ? '—' : stats?.totalGenerations ?? 0,
              icon: Trees,
            },
            {
              label: 'Family Branches',
              value: loading ? '—' : stats?.totalBranches ?? 0,
              icon: GitBranch,
            },
            {
              label: 'Submitted Stories',
              value: loading ? '—' : stats?.totalStories ?? 0,
              icon: BookOpen,
            },
          ].map((stat) => {
            const Icon = stat.icon;
            return (
              <div key={stat.label} className="surface-card rounded-2xl p-5 flex items-start gap-3.5">
                <div className="w-11 h-11 rounded-xl bg-[var(--bg-muted)] flex items-center justify-center shrink-0">
                  <Icon className="w-5 h-5 text-[var(--accent-forest)]" />
                </div>
                <div>
                  <div className="font-serif-heritage text-3xl font-bold leading-none mb-1">
                    {stat.value}
                  </div>
                  <div className="text-xs sm:text-sm text-[var(--text-secondary)] font-medium">
                    {stat.label}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Quick Navigation */}
      <section className="max-w-7xl mx-auto px-4">
        <h2 className="font-serif-heritage text-2xl sm:text-3xl font-bold mb-4">
          Where Would You Like to Begin?
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Link
            to="/tree"
            className="surface-card easy-target rounded-2xl p-5 hover:border-[var(--accent-forest)] transition-colors group space-y-2"
          >
            <Trees className="w-7 h-7 text-[var(--accent-forest)]" />
            <h3 className="font-serif-heritage text-xl font-bold group-hover:underline">
              Explore Family Tree
            </h3>
            <p className="text-sm text-[var(--text-secondary)]">
              Walk through parents, grandparents, siblings, and branches interactively.
            </p>
          </Link>

          <Link
            to="/add-details"
            className="surface-card easy-target rounded-2xl p-5 hover:border-[var(--accent-forest)] transition-colors group space-y-2"
          >
            <UserPlus className="w-7 h-7 text-[var(--accent-earth)]" />
            <h3 className="font-serif-heritage text-xl font-bold group-hover:underline">
              Add My Details
            </h3>
            <p className="text-sm text-[var(--text-secondary)]">
              Answer one simple question at a time to add yourself or a relative.
            </p>
          </Link>

          <Link
            to="/stories"
            className="surface-card easy-target rounded-2xl p-5 hover:border-[var(--accent-forest)] transition-colors group space-y-2"
          >
            <BookOpen className="w-7 h-7 text-[var(--accent-gold)]" />
            <h3 className="font-serif-heritage text-xl font-bold group-hover:underline">
              Family Stories
            </h3>
            <p className="text-sm text-[var(--text-secondary)]">
              Read and preserve cherished family memories, traditions, and milestones.
            </p>
          </Link>

          <Link
            to={easyMode ? '/help' : '/about'}
            className="surface-card easy-target rounded-2xl p-5 hover:border-[var(--accent-forest)] transition-colors group space-y-2"
          >
            {easyMode ? (
              <HelpCircle className="w-7 h-7 text-[var(--accent-forest)]" />
            ) : (
              <Info className="w-7 h-7 text-[var(--accent-forest)]" />
            )}
            <h3 className="font-serif-heritage text-xl font-bold group-hover:underline">
              {easyMode ? 'Get Help' : 'About Our Family'}
            </h3>
            <p className="text-sm text-[var(--text-secondary)]">
              {easyMode
                ? 'See four simple illustrated steps for using this website.'
                : 'Learn how we verify records, honour oral history, and protect privacy.'}
            </p>
          </Link>
        </div>
      </section>

      {/* Generational Timeline */}
      <section className="max-w-7xl mx-auto px-4">
        <div className="surface-card rounded-3xl p-6 sm:p-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <h2 className="font-serif-heritage text-2xl sm:text-3xl font-bold">
                Generational Timeline
              </h2>
              <p className="text-sm sm:text-base text-[var(--text-secondary)]">
                Showing how far our recorded memory currently reaches—honestly distinguishing written records, oral family accounts, and unknown details.
              </p>
            </div>
            <Link
              to="/search"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--accent-forest)] hover:underline"
            >
              <Search className="w-4 h-4" />
              Search by {t('generation')}
            </Link>
          </div>

          {!data || data.generationalSummary.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--border-warm)] p-8 text-center space-y-3 bg-[var(--bg-canvas)]">
              <p className="font-semibold">No family records have been added yet.</p>
              <p className="text-sm text-[var(--text-secondary)]">
                Start with yourself or your parents, and build upward or downward at your own pace.
              </p>
              <Link
                to="/add-details"
                className="btn-primary inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-semibold text-sm"
              >
                <UserPlus className="w-4 h-4" />
                Add First Family Member
              </Link>
            </div>
          ) : (
            <div className="space-y-3">
              {data.generationalSummary.map((gen) => {
                const badgeMap = {
                  documented: {
                    label: 'Documented Generation',
                    style:
                      'border-solid border-emerald-500/60 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200',
                  },
                  oral_history: {
                    label: 'Supported by Oral Accounts',
                    style:
                      'border-dashed border-amber-500/70 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200',
                  },
                  incomplete: {
                    label: 'Incomplete / Unknown Details',
                    style:
                      'border-dotted border-stone-400 bg-stone-100 dark:bg-stone-800 text-stone-800 dark:text-stone-200',
                  },
                }[gen.dominantConfidence];

                return (
                  <Link
                    key={gen.generation}
                    to={`/tree?generation=${gen.generation}`}
                    className="block rounded-2xl border border-[var(--border-warm)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-muted)]/60 p-4 transition-colors"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <span className="font-serif-heritage text-xl font-bold block">
                          {gen.label}
                        </span>
                        <span className="text-xs sm:text-sm text-[var(--text-secondary)]">
                          {gen.totalMembers} {gen.totalMembers === 1 ? 'person' : 'people'}
                          {gen.earliestBirthYear
                            ? ` • Born ${gen.earliestBirthYear}${
                                gen.latestBirthYear && gen.latestBirthYear !== gen.earliestBirthYear
                                  ? `–${gen.latestBirthYear}`
                                  : ''
                              }`
                            : ' • Birth years still being gathered'}
                        </span>
                      </div>
                      <span
                        className={`self-start sm:self-center px-3 py-1 rounded-full text-xs font-semibold border-2 ${badgeMap.style}`}
                      >
                        {badgeMap.label}
                      </span>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
