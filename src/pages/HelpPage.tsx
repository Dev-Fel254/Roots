import { Link, useSearchParams } from 'react-router-dom';
import { BookOpen, Camera, HelpCircle, PlayCircle, Search, Trees, UserPlus } from 'lucide-react';
import {
  InteractiveTutorialExperience,
  type TutorialTrack,
} from '../components/InteractiveTutorials';
import { usePreferences } from '../context/PreferencesContext';

export function HelpPage() {
  const { easyMode, toggleEasyMode, increaseTextSize, decreaseTextSize } = usePreferences();
  const [searchParams] = useSearchParams();
  const tourParam = searchParams.get('tour');
  const defaultTrack: TutorialTrack = tourParam === 'personal' ? 'personal' : 'cousins';

  const steps = [
    {
      num: '1',
      title: 'Explore the Family Tree',
      desc: 'Open “Explore Family” at the top. Click any person’s picture or name to see their parents, brothers, sisters, children, and life stories.',
      icon: Trees,
      to: '/tree',
      cta: 'Open Family Tree',
    },
    {
      num: '2',
      title: 'Find a Relative Quickly',
      desc: 'Use “Find a Relative” to type any family member’s name, nickname, or town. You can also switch the tree to “Simple List View” on phones.',
      icon: Search,
      to: '/search',
      cta: 'Find a Relative',
    },
    {
      num: '3',
      title: 'Add Yourself or a Parent / Child',
      desc: 'Click “Add My Details” and answer one simple question at a time. You can skip any date you do not know. Your details are reviewed by the family administrator before appearing.',
      icon: UserPlus,
      to: '/add-details',
      cta: 'Add My Details',
    },
    {
      num: '4',
      title: 'Upload a Photo or Share a Story',
      desc: 'Inside “Add My Details”, choose a photo from your phone or computer, drag to centre the face, and press “Save Photo”. Or visit Family Stories to write a memory.',
      icon: Camera,
      to: '/stories',
      cta: 'Visit Family Stories',
    },
  ];

  return (
    <div className="max-w-4xl mx-auto px-4 py-8 space-y-6">
      <div className="surface-card rounded-3xl p-6 sm:p-8 space-y-4">
        <div className="flex items-center gap-3">
          <HelpCircle className="w-8 h-8 text-[var(--accent-forest)]" />
          <h1 className="font-serif-heritage text-3xl sm:text-4xl font-bold">
            How Do I Use This Website?
          </h1>
        </div>
        <p className="text-base text-[var(--text-secondary)]">
          Everything here is designed to be simple and gentle to use. You can also turn on <strong>Easy Mode</strong> or make the words bigger below.
        </p>

        <div className="flex flex-wrap gap-3 pt-1">
          <button
            type="button"
            onClick={toggleEasyMode}
            className={`px-5 py-3 rounded-2xl font-bold border-2 cursor-pointer ${
              easyMode
                ? 'bg-[#1B3B2B] text-[#FAF6EE] border-[#1B3B2B]'
                : 'bg-[var(--bg-canvas)] border-[var(--accent-forest)]'
            }`}
          >
            {easyMode ? 'Easy Mode is ON (Turn Off)' : 'Turn On Easy Mode (Bigger & Simpler)'}
          </button>

          <button
            type="button"
            onClick={increaseTextSize}
            className="px-5 py-3 rounded-2xl border border-[var(--border-warm)] bg-[var(--bg-canvas)] font-bold cursor-pointer"
          >
            Make Text Bigger (A+)
          </button>
          <button
            type="button"
            onClick={decreaseTextSize}
            className="px-5 py-3 rounded-2xl border border-[var(--border-warm)] bg-[var(--bg-canvas)] font-semibold cursor-pointer"
          >
            Make Text Smaller (A-)
          </button>
        </div>
      </div>

      <div className="surface-card rounded-3xl p-6 sm:p-8 space-y-4">
        <div className="flex items-center gap-2.5">
          <PlayCircle className="w-7 h-7 text-[var(--accent-gold)]" />
          <h2 className="font-serif-heritage text-2xl sm:text-3xl font-bold">
            Interactive Guided Walkthroughs
          </h2>
        </div>
        <p className="text-sm sm:text-base text-[var(--text-secondary)]">
          Choose the guide that matches what you want to do—follow the animated arrows step by step.
        </p>
        <InteractiveTutorialExperience defaultTrack={defaultTrack} />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {steps.map((s) => {
          const Icon = s.icon;
          return (
            <div key={s.num} className="surface-card rounded-3xl p-6 space-y-3 flex flex-col justify-between">
              <div className="space-y-2.5">
                <div className="flex items-center gap-3">
                  <span className="w-9 h-9 rounded-full bg-[#1B3B2B] text-[#FAF6EE] font-bold flex items-center justify-center">
                    {s.num}
                  </span>
                  <Icon className="w-6 h-6 text-[var(--accent-forest)]" />
                </div>
                <h2 className="font-serif-heritage text-2xl font-bold">{s.title}</h2>
                <p className="text-sm sm:text-base text-[var(--text-secondary)] leading-relaxed">
                  {s.desc}
                </p>
              </div>
              <Link
                to={s.to}
                className="btn-primary inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl font-semibold text-sm mt-2"
              >
                <BookOpen className="w-4 h-4" />
                {s.cta}
              </Link>
            </div>
          );
        })}
      </div>
    </div>
  );
}
