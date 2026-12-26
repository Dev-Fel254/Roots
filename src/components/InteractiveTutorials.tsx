import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  GitBranch,
  HelpCircle,
  Home,
  PlayCircle,
  Search,
  ShieldCheck,
  Sparkles,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';

export type TutorialTrack = 'cousins' | 'personal';

interface AnimatedArrowProps {
  direction: 'right' | 'down' | 'up' | 'left';
  label?: string;
  tone?: 'forest' | 'gold' | 'amber';
}

function AnimatedArrow({ direction, label, tone = 'forest' }: AnimatedArrowProps) {
  const toneClass =
    tone === 'gold'
      ? 'text-[#C59B43] bg-[#C59B43]/15 border-[#C59B43]/50'
      : tone === 'amber'
        ? 'text-amber-700 dark:text-amber-300 bg-amber-100/80 dark:bg-amber-950/50 border-amber-400'
        : 'text-[var(--accent-forest)] bg-emerald-50 dark:bg-emerald-950/50 border-emerald-400/60';

  const axis =
    direction === 'right'
      ? { x: [0, 8, 0] }
      : direction === 'left'
        ? { x: [0, -8, 0] }
        : direction === 'down'
          ? { y: [0, 7, 0] }
          : { y: [0, -7, 0] };

  const Icon =
    direction === 'right'
      ? ArrowRight
      : direction === 'left'
        ? ArrowLeft
        : direction === 'down'
          ? ArrowDown
          : ArrowUp;

  return (
    <motion.div
      animate={axis}
      transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }}
      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-bold shadow-xs ${toneClass}`}
    >
      <Icon className="w-4 h-4 shrink-0" />
      {label && <span>{label}</span>}
    </motion.div>
  );
}

/* -------------------------------------------------------------------------- */
/* Animated Interactive Visuals per Step                                      */
/* -------------------------------------------------------------------------- */

function CousinStep1Visual() {
  return (
    <div className="rounded-2xl border border-[var(--border-warm)] bg-[var(--bg-canvas)] p-4 sm:p-5 space-y-4">
      <div className="flex flex-col sm:flex-row items-center justify-center gap-3 sm:gap-4">
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="w-full sm:w-56 rounded-2xl border border-[var(--border-warm)] bg-[var(--bg-surface)] p-3.5 shadow-xs space-y-1.5"
        >
          <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--accent-gold)]">
            WhatsApp / SMS Link
          </span>
          <p className="text-xs font-semibold">Tap your personal invite link:</p>
          <code className="block text-[11px] px-2 py-1 rounded-lg bg-[var(--bg-muted)] text-[var(--accent-forest)] truncate">
            .../invite/cousin-branch-token
          </code>
        </motion.div>

        <div className="hidden sm:block">
          <AnimatedArrow direction="right" label="Opens automatically" tone="gold" />
        </div>
        <div className="sm:hidden">
          <AnimatedArrow direction="down" label="Opens automatically" tone="gold" />
        </div>

        <motion.div
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: 0.15 }}
          className="w-full sm:w-64 rounded-2xl border-2 border-[var(--accent-forest)] bg-[var(--bg-surface)] p-3.5 shadow-sm space-y-2"
        >
          <div className="flex items-center gap-2">
            <span className="w-3 h-3 rounded-full bg-[#2D5A3D]" />
            <span className="font-serif-heritage font-bold text-sm">
              Uncle Okello&apos;s Line
            </span>
          </div>
          <p className="text-xs text-[var(--text-secondary)]">
            Enter your Name, Email &amp; Password once to lock your account to your branch.
          </p>
          <motion.div
            animate={{ scale: [1, 1.03, 1] }}
            transition={{ duration: 1.8, repeat: Infinity }}
            className="btn-primary text-center py-1.5 rounded-lg text-xs font-semibold"
          >
            Join My Family Branch
          </motion.div>
        </motion.div>
      </div>
    </div>
  );
}

function CousinStep2Visual() {
  const [focusDir, setFocusDir] = useState<'up' | 'side' | 'down'>('up');

  return (
    <div className="rounded-2xl border border-[var(--border-warm)] bg-[var(--bg-canvas)] p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-center gap-2">
        {[
          { id: 'up' as const, label: 'Add Parents / Grandparents ↑' },
          { id: 'side' as const, label: 'Add Brothers, Sisters & Spouse ↔' },
          { id: 'down' as const, label: 'Add Children ↓' },
        ].map((btn) => (
          <button
            key={btn.id}
            type="button"
            onClick={() => setFocusDir(btn.id)}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
              focusDir === btn.id
                ? 'bg-[#1B3B2B] text-[#FAF6EE] border-[#1B3B2B]'
                : 'bg-[var(--bg-surface)] border-[var(--border-warm)]'
            }`}
          >
            {btn.label}
          </button>
        ))}
      </div>

      <div className="flex flex-col items-center gap-2 py-2">
        {/* Ancestors */}
        <motion.div
          animate={{
            scale: focusDir === 'up' ? 1.05 : 0.96,
            opacity: focusDir === 'up' ? 1 : 0.65,
          }}
          className={`px-4 py-2 rounded-xl border-2 text-xs font-bold ${
            focusDir === 'up'
              ? 'border-[#C59B43] bg-amber-50 dark:bg-amber-950/40'
              : 'border-[var(--border-warm)] bg-[var(--bg-surface)]'
          }`}
        >
          Parents &amp; Grandparents (Placed ABOVE)
        </motion.div>

        {focusDir === 'up' && (
          <AnimatedArrow direction="up" label="Connects upward automatically" tone="gold" />
        )}

        {/* Middle row: Siblings / Spouse <-> Anchor */}
        <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-3 my-1">
          <motion.div
            animate={{
              scale: focusDir === 'side' ? 1.05 : 0.96,
              opacity: focusDir === 'side' ? 1 : 0.65,
            }}
            className={`px-3.5 py-2 rounded-xl border-2 text-xs font-bold ${
              focusDir === 'side'
                ? 'border-[var(--accent-forest)] bg-emerald-50 dark:bg-emerald-950/40'
                : 'border-[var(--border-warm)] bg-[var(--bg-surface)]'
            }`}
          >
            Spouse / Sibling
          </motion.div>

          {focusDir === 'side' && <AnimatedArrow direction="left" label="Linked side-by-side" />}

          <div className="px-4 py-2.5 rounded-xl bg-[#1B3B2B] text-[#FAF6EE] text-xs font-bold shadow-sm">
            Selected Relative
          </div>
        </div>

        {focusDir === 'down' && (
          <AnimatedArrow direction="down" label="Connects downward automatically" />
        )}

        {/* Descendants */}
        <motion.div
          animate={{
            scale: focusDir === 'down' ? 1.05 : 0.96,
            opacity: focusDir === 'down' ? 1 : 0.65,
          }}
          className={`px-4 py-2 rounded-xl border-2 text-xs font-bold ${
            focusDir === 'down'
              ? 'border-[var(--accent-forest)] bg-emerald-50 dark:bg-emerald-950/40'
              : 'border-[var(--border-warm)] bg-[var(--bg-surface)]'
          }`}
        >
          Sons &amp; Daughters (Placed BELOW)
        </motion.div>
      </div>
    </div>
  );
}

function CousinStep3Visual() {
  return (
    <div className="rounded-2xl border border-[var(--border-warm)] bg-[var(--bg-canvas)] p-4 sm:p-5 space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
        <div className="rounded-xl border border-[var(--border-warm)] bg-[var(--bg-surface)] p-3.5 space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold">
            <Home className="w-4 h-4 text-[var(--accent-forest)]" />
            1. Pick Nuclear Household
          </div>
          <div className="px-3 py-2 rounded-lg border border-[var(--accent-forest)] bg-[var(--bg-canvas)] text-xs font-semibold flex items-center justify-between">
            <span>Okello Nuclear Household</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-[11px] text-[var(--text-secondary)]">
            Keeps your parents and siblings grouped neatly inside your aunt/uncle&apos;s branch.
          </p>
        </div>

        <div className="flex flex-col items-center sm:items-start gap-2">
          <AnimatedArrow direction="down" label="2. Watch for Duplicate Check" tone="amber" />
          <motion.div
            animate={{ boxShadow: ['0 0 0 0 rgba(217,119,6,0)', '0 0 0 6px rgba(217,119,6,0.18)', '0 0 0 0 rgba(217,119,6,0)'] }}
            transition={{ duration: 2, repeat: Infinity }}
            className="w-full rounded-xl border-2 border-amber-400 bg-amber-50 dark:bg-amber-950/40 p-3 space-y-1.5 text-xs"
          >
            <div className="font-bold flex items-center gap-1.5 text-amber-900 dark:text-amber-200">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              Grandfather Already Listed!
            </div>
            <p className="text-[11px] text-amber-900/90 dark:text-amber-100/90">
              If another cousin already added your shared grandparent, click:
            </p>
            <span className="inline-block px-2.5 py-1 rounded-lg bg-amber-700 text-white font-bold text-[11px]">
              Update This Record Instead
            </span>
          </motion.div>
        </div>
      </div>
    </div>
  );
}

function CousinStep4Visual() {
  return (
    <div className="rounded-2xl border border-[var(--border-warm)] bg-[var(--bg-canvas)] p-4 sm:p-5">
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 text-center">
        <motion.div
          initial={{ opacity: 0, x: -8 }}
          animate={{ opacity: 1, x: 0 }}
          className="flex-1 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-surface)] p-3 space-y-1"
        >
          <Camera className="w-5 h-5 text-[var(--accent-forest)] mx-auto" />
          <p className="text-xs font-bold">1. Crop &amp; Send</p>
          <p className="text-[11px] text-[var(--text-secondary)]">
            Add photo or skip dates you don&apos;t know.
          </p>
        </motion.div>

        <div className="hidden sm:block">
          <AnimatedArrow direction="right" />
        </div>
        <div className="sm:hidden">
          <AnimatedArrow direction="down" />
        </div>

        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.15 }}
          className="flex-1 rounded-xl border border-amber-400 bg-amber-50/70 dark:bg-amber-950/30 p-3 space-y-1"
        >
          <ShieldCheck className="w-5 h-5 text-amber-700 dark:text-amber-300 mx-auto" />
          <p className="text-xs font-bold">2. Admin Reviews</p>
          <p className="text-[11px] text-[var(--text-secondary)]">
            Track status in Branch Hub or My Updates.
          </p>
        </motion.div>

        <div className="hidden sm:block">
          <AnimatedArrow direction="right" tone="gold" />
        </div>
        <div className="sm:hidden">
          <AnimatedArrow direction="down" tone="gold" />
        </div>

        <motion.div
          initial={{ opacity: 0, x: 8 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ delay: 0.3 }}
          className="flex-1 rounded-xl border-2 border-emerald-500 bg-emerald-50/80 dark:bg-emerald-950/30 p-3 space-y-1"
        >
          <CheckCircle2 className="w-5 h-5 text-emerald-600 mx-auto" />
          <p className="text-xs font-bold">3. Live on Tree</p>
          <p className="text-[11px] text-[var(--text-secondary)]">
            Everyone in the family sees the update!
          </p>
        </motion.div>
      </div>
    </div>
  );
}

/* --- Personal Details Track Visuals --- */

function PersonalStep1Visual() {
  return (
    <div className="rounded-2xl border border-[var(--border-warm)] bg-[var(--bg-canvas)] p-4 sm:p-5 space-y-3">
      <div className="rounded-xl border border-[var(--border-warm)] bg-[var(--bg-surface)] p-3 flex flex-wrap items-center justify-between gap-2">
        <span className="font-serif-heritage font-bold text-sm">Roots &amp; Branches</span>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="px-2.5 py-1 rounded-lg bg-[var(--bg-muted)]">Explore Family</span>
          <motion.span
            animate={{ scale: [1, 1.07, 1] }}
            transition={{ duration: 1.5, repeat: Infinity }}
            className="px-3 py-1 rounded-lg bg-[#1B3B2B] text-[#FAF6EE] font-bold shadow-sm"
          >
            Add My Details
          </motion.span>
          <span className="px-2.5 py-1 rounded-lg border border-[var(--accent-gold)] font-semibold">
            Sign In
          </span>
        </div>
      </div>
      <div className="flex justify-center">
        <AnimatedArrow direction="up" label="Click 'Add My Details' in the top menu" tone="gold" />
      </div>
      <p className="text-xs text-center text-[var(--text-secondary)]">
        Signing in ensures only trusted family members can suggest updates to existing profiles.
      </p>
    </div>
  );
}

function PersonalStep2Visual() {
  const [choice, setChoice] = useState<'existing' | 'new'>('existing');

  return (
    <div className="rounded-2xl border border-[var(--border-warm)] bg-[var(--bg-canvas)] p-4 sm:p-5 space-y-3">
      <p className="text-xs font-bold text-center text-[var(--text-secondary)]">
        Tap an option to see what happens:
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => setChoice('existing')}
          className={`p-3 rounded-xl border-2 text-left transition-colors cursor-pointer ${
            choice === 'existing'
              ? 'border-[#1B3B2B] bg-[var(--bg-surface)]'
              : 'border-[var(--border-warm)] bg-[var(--bg-surface)] opacity-75'
          }`}
        >
          <div className="flex items-center gap-2 font-bold text-xs">
            <Search className="w-4 h-4 text-[var(--accent-forest)]" />
            Yes, I am already on the tree
          </div>
          <p className="text-[11px] text-[var(--text-secondary)] mt-1">
            Type your name to pick your card and fix or add missing info without duplicates.
          </p>
        </button>

        <button
          type="button"
          onClick={() => setChoice('new')}
          className={`p-3 rounded-xl border-2 text-left transition-colors cursor-pointer ${
            choice === 'new'
              ? 'border-[#1B3B2B] bg-[var(--bg-surface)]'
              : 'border-[var(--border-warm)] bg-[var(--bg-surface)] opacity-75'
          }`}
        >
          <div className="flex items-center gap-2 font-bold text-xs">
            <UserPlus className="w-4 h-4 text-[var(--accent-gold)]" />
            No, adding myself for the first time
          </div>
          <p className="text-[11px] text-[var(--text-secondary)] mt-1">
            Creates a brand-new profile card for you after admin approval.
          </p>
        </button>
      </div>

      <div className="flex justify-center">
        <AnimatedArrow
          direction="right"
          label={
            choice === 'existing'
              ? 'Opens search list to pick your existing profile'
              : 'Starts fresh 1-question-at-a-time form'
          }
        />
      </div>
    </div>
  );
}

function PersonalStep3Visual() {
  return (
    <div className="rounded-2xl border border-[var(--border-warm)] bg-[var(--bg-canvas)] p-4 sm:p-5 space-y-3">
      <div className="rounded-xl border border-[var(--border-warm)] bg-[var(--bg-surface)] p-3.5 space-y-2.5 max-w-md mx-auto">
        <div className="flex items-center justify-between text-[11px] font-bold text-[var(--text-secondary)]">
          <span>One Question at a Time</span>
          <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900">
            Optional to Skip
          </span>
        </div>
        <div className="h-2 rounded-full bg-[var(--bg-muted)] overflow-hidden">
          <motion.div
            animate={{ width: ['35%', '75%', '35%'] }}
            transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }}
            className="h-full bg-[#1B3B2B]"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="px-3 py-1 rounded-lg bg-[#1B3B2B] text-[#FAF6EE] font-semibold">
            Alive
          </span>
          <span className="px-3 py-1 rounded-lg border border-[var(--border-warm)]">Dead</span>
          <span className="px-3 py-1 rounded-lg border border-[var(--border-warm)]">Male</span>
          <span className="px-3 py-1 rounded-lg bg-[#1B3B2B] text-[#FAF6EE] font-semibold">
            Female
          </span>
        </div>
      </div>
      <div className="flex justify-center">
        <AnimatedArrow
          direction="up"
          label="Need bigger words? Use A+ or Easy Mode in the header!"
          tone="gold"
        />
      </div>
    </div>
  );
}

function PersonalStep4Visual() {
  return (
    <div className="rounded-2xl border border-[var(--border-warm)] bg-[var(--bg-canvas)] p-4 sm:p-5 space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-center text-xs">
        <motion.div
          animate={{ y: [0, -3, 0] }}
          transition={{ duration: 2, repeat: Infinity }}
          className="rounded-xl border border-[var(--border-warm)] bg-[var(--bg-surface)] p-3 space-y-1"
        >
          <div className="font-bold text-[var(--accent-forest)]">1. Adjust Photo</div>
          <p className="text-[11px] text-[var(--text-secondary)]">
            Centre face in the circle &amp; click Save Photo (or choose a cartoon avatar).
          </p>
        </motion.div>

        <div className="flex items-center justify-center">
          <AnimatedArrow direction="right" label="Next" tone="gold" />
        </div>

        <motion.div
          animate={{ y: [0, -3, 0] }}
          transition={{ duration: 2, delay: 0.4, repeat: Infinity }}
          className="rounded-xl border-2 border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30 p-3 space-y-1"
        >
          <div className="font-bold text-emerald-800 dark:text-emerald-200">
            2. Review &amp; Send
          </div>
          <p className="text-[11px] text-[var(--text-secondary)]">
            Press &ldquo;Send My Details&rdquo;—the admin reviews and publishes to the tree!
          </p>
        </motion.div>
      </div>
    </div>
  );
}

const COUSIN_STEPS = [
  {
    title: '1. Open Your Invite Link & Join Your Branch',
    summary:
      'Tap the private invite link sent by the family admin or coordinator. Create your quick password once—your account is automatically linked to your aunt or uncle’s branch.',
    icon: GitBranch,
    visual: CousinStep1Visual,
    ctaLabel: 'Explore Family Tree',
    ctaTo: '/tree',
  },
  {
    title: '2. Add Parents Above, Siblings Beside, or Children Below',
    summary:
      'Never worry about order! Tap “My parents” or “My grandparents” to add older generations ABOVE someone, or “My siblings & children” to fill your own household.',
    icon: Users,
    visual: CousinStep2Visual,
    ctaLabel: 'Open Add My Details',
    ctaTo: '/add-details',
  },
  {
    title: '3. Select Your Household & Avoid Grandparent Duplicates',
    summary:
      'Pick your nuclear household so relatives stay organized. When typing a grandparent’s name, watch for the yellow duplicate alert and click “Update This Record Instead” if they are already on the tree.',
    icon: AlertTriangle,
    visual: CousinStep3Visual,
    ctaLabel: 'Search Existing Relatives',
    ctaTo: '/search',
  },
  {
    title: '4. Upload Photos, Write Memories & Track Review',
    summary:
      'Crop faces with the photo circle, skip any dates you are unsure of, and track every submission in your Branch Hub or My Updates until the Family Administrator approves it.',
    icon: CheckCircle2,
    visual: CousinStep4Visual,
    ctaLabel: 'Check My Updates',
    ctaTo: '/my-submissions',
  },
];

const PERSONAL_STEPS = [
  {
    title: '1. Sign In & Click “Add My Details”',
    summary:
      'Sign in with your family account (or invitation account), then press “Add My Details” in the top menu bar to begin your guided walkthrough.',
    icon: UserCheck,
    visual: PersonalStep1Visual,
    ctaLabel: 'Go to Add My Details',
    ctaTo: '/add-details',
  },
  {
    title: '2. Choose: Update Existing Record or Add Yourself',
    summary:
      'Already on the tree? Pick “Yes, update an existing record” to correct your birth year, occupation, residence, or photo without making a second card.',
    icon: Search,
    visual: PersonalStep2Visual,
    ctaLabel: 'Find Yourself on the Tree',
    ctaTo: '/search',
  },
  {
    title: '3. Answer One Simple Question at a Time',
    summary:
      'Fill in what you know—like Name, Alive or Dead, Male or Female, Birth Year, and Occupation. Skip anything unsure. Turn on Easy Mode or A+ anytime for bigger text.',
    icon: Sparkles,
    visual: PersonalStep3Visual,
    ctaLabel: 'Open Add My Details',
    ctaTo: '/add-details',
  },
  {
    title: '4. Crop a Photo, Add a Story & Send Safely',
    summary:
      'Upload and center a photo (or pick an illustrated avatar), optionally share a favorite life memory, review your summary, and click “Send My Details”.',
    icon: Camera,
    visual: PersonalStep4Visual,
    ctaLabel: 'Try It Now',
    ctaTo: '/add-details',
  },
];

interface InteractiveTutorialExperienceProps {
  defaultTrack?: TutorialTrack;
  onCloseModal?: () => void;
}

export function InteractiveTutorialExperience({
  defaultTrack = 'cousins',
  onCloseModal,
}: InteractiveTutorialExperienceProps) {
  const [track, setTrack] = useState<TutorialTrack>(defaultTrack);
  const [stepIdx, setStepIdx] = useState(0);

  useEffect(() => {
    setTrack(defaultTrack);
    setStepIdx(0);
  }, [defaultTrack]);

  const steps = track === 'cousins' ? COUSIN_STEPS : PERSONAL_STEPS;
  const current = steps[stepIdx] || steps[0];
  const Icon = current.icon;
  const Visual = current.visual;

  return (
    <div className="space-y-5">
      {/* Track Selector */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => {
            setTrack('cousins');
            setStepIdx(0);
          }}
          className={`p-3.5 rounded-2xl border-2 text-left transition-all cursor-pointer ${
            track === 'cousins'
              ? 'border-[#1B3B2B] bg-[#1B3B2B] text-[#FAF6EE]'
              : 'border-[var(--border-warm)] bg-[var(--bg-canvas)] hover:border-[var(--accent-forest)]'
          }`}
        >
          <div className="flex items-center gap-2 font-bold text-sm">
            <GitBranch className="w-4 h-4 shrink-0" />
            Cousins &amp; Extended Family Guide
          </div>
          <p
            className={`text-xs mt-1 ${
              track === 'cousins' ? 'text-[#FAF6EE]/85' : 'text-[var(--text-secondary)]'
            }`}
          >
            How invited cousins add parents, grandparents, households, and avoid duplicates.
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setTrack('personal');
            setStepIdx(0);
          }}
          className={`p-3.5 rounded-2xl border-2 text-left transition-all cursor-pointer ${
            track === 'personal'
              ? 'border-[#1B3B2B] bg-[#1B3B2B] text-[#FAF6EE]'
              : 'border-[var(--border-warm)] bg-[var(--bg-canvas)] hover:border-[var(--accent-forest)]'
          }`}
        >
          <div className="flex items-center gap-2 font-bold text-sm">
            <UserPlus className="w-4 h-4 shrink-0" />
            Updating Your Own Details Guide
          </div>
          <p
            className={`text-xs mt-1 ${
              track === 'personal' ? 'text-[#FAF6EE]/85' : 'text-[var(--text-secondary)]'
            }`}
          >
            Step-by-step walkthrough for elders and relatives updating their profile normally.
          </p>
        </button>
      </div>

      {/* Interactive Step Card */}
      <AnimatePresence mode="wait">
        <motion.div
          key={`${track}-${stepIdx}`}
          initial={{ opacity: 0, x: 16 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -16 }}
          transition={{ duration: 0.22 }}
          className="surface-card rounded-3xl p-5 sm:p-6 space-y-4 border-2 border-[var(--border-warm)]"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-[#1B3B2B] text-[#FAF6EE] flex items-center justify-center shrink-0">
                <Icon className="w-5 h-5" />
              </div>
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--accent-gold)]">
                  Step {stepIdx + 1} of {steps.length}
                </span>
                <h3 className="font-serif-heritage text-xl sm:text-2xl font-bold">
                  {current.title}
                </h3>
              </div>
            </div>
          </div>

          <p className="text-sm sm:text-base text-[var(--text-secondary)] leading-relaxed">
            {current.summary}
          </p>

          <Visual />

          {/* Navigation Controls + Progress Dots */}
          <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-warm)]">
            <button
              type="button"
              disabled={stepIdx === 0}
              onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
              className="px-4 py-2 rounded-xl border border-[var(--border-warm)] text-sm font-semibold inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
              Back
            </button>

            <div className="flex items-center gap-2">
              {steps.map((_, i) => (
                <button
                  key={i}
                  type="button"
                  aria-label={`Go to tutorial step ${i + 1}`}
                  onClick={() => setStepIdx(i)}
                  className={`h-2.5 rounded-full transition-all cursor-pointer ${
                    i === stepIdx ? 'w-7 bg-[#1B3B2B] dark:bg-[#7EB38C]' : 'w-2.5 bg-[var(--bg-muted)]'
                  }`}
                />
              ))}
            </div>

            {stepIdx < steps.length - 1 ? (
              <button
                type="button"
                onClick={() => setStepIdx((i) => Math.min(steps.length - 1, i + 1))}
                className="btn-primary px-4 py-2 rounded-xl text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                Next Step
                <ChevronRight className="w-4 h-4" />
              </button>
            ) : (
              <Link
                to={current.ctaTo}
                onClick={() => onCloseModal?.()}
                className="btn-primary px-4 py-2 rounded-xl text-sm font-semibold inline-flex items-center gap-1.5"
              >
                {current.ctaLabel}
                <ArrowRight className="w-4 h-4" />
              </Link>
            )}
          </div>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

interface InteractiveTutorialModalProps {
  open: boolean;
  onClose: () => void;
  defaultTrack?: TutorialTrack;
}

export function InteractiveTutorialModal({
  open,
  onClose,
  defaultTrack = 'personal',
}: InteractiveTutorialModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-warm)] p-5 sm:p-7 shadow-2xl space-y-4 my-auto"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <PlayCircle className="w-6 h-6 text-[var(--accent-gold)]" />
                <h2 className="font-serif-heritage text-2xl font-bold">
                  Interactive Family Walkthrough
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close tutorial"
                className="p-2 rounded-xl border border-[var(--border-warm)] hover:bg-[var(--bg-muted)] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <InteractiveTutorialExperience
              defaultTrack={defaultTrack}
              onCloseModal={onClose}
            />
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function TutorialLaunchBanner({
  track,
  label,
  onOpen,
}: {
  track: TutorialTrack;
  label: string;
  onOpen: (track: TutorialTrack) => void;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      className="rounded-2xl border border-[var(--accent-gold)]/60 bg-[#C59B43]/10 px-4 py-3 flex flex-wrap items-center justify-between gap-3"
    >
      <div className="flex items-center gap-2.5 text-sm font-medium">
        <HelpCircle className="w-5 h-5 text-[var(--accent-gold)] shrink-0" />
        <span>{label}</span>
      </div>
      <div className="flex items-center gap-2">
        <AnimatedArrow direction="right" tone="gold" />
        <button
          type="button"
          onClick={() => onOpen(track)}
          className="px-3.5 py-1.5 rounded-xl bg-[#1B3B2B] text-[#FAF6EE] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <PlayCircle className="w-4 h-4" />
          Watch Interactive Guide
        </button>
      </div>
    </motion.div>
  );
}
