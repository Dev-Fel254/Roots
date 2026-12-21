import React, { createContext, useContext, useEffect, useState } from 'react';

type ThemeMode = 'light' | 'dark';

const PLAIN_LABELS = {
  archive: { normal: 'Family Archive', easy: 'Family Records' },
  generation: { normal: 'Generation', easy: 'Family Level' },
  generations: { normal: 'Generations', easy: 'Family Levels' },
  submit: { normal: 'Submit My Details', easy: 'Send My Details' },
  approvalQueue: { normal: 'Approval Queue', easy: 'Details Awaiting Review' },
  ancestor: { normal: 'Ancestor', easy: 'Earlier Family Member' },
  ancestors: { normal: 'Ancestors', easy: 'Earlier Family Members' },
  descendant: { normal: 'Descendant', easy: 'Children & Grandchildren' },
  descendants: { normal: 'Descendants', easy: 'Children & Grandchildren' },
  editProfile: { normal: 'Edit Profile', easy: 'Change My Details' },
  exploreTree: { normal: 'Family Tree', easy: 'Explore Family' },
  stories: { normal: 'Family Stories', easy: 'Share a Story' },
} as const;

export type TermKey = keyof typeof PLAIN_LABELS;

interface PreferencesContextValue {
  theme: ThemeMode;
  toggleTheme: () => void;
  easyMode: boolean;
  setEasyMode: (enabled: boolean) => void;
  toggleEasyMode: () => void;
  fontScale: number;
  increaseTextSize: () => void;
  decreaseTextSize: () => void;
  resetTextSize: () => void;
  t: (key: TermKey) => string;
}

const PreferencesContext = createContext<PreferencesContextValue | null>(null);

function detectInitialTheme(): ThemeMode {
  const saved = localStorage.getItem('rb_theme');
  if (saved === 'light' || saved === 'dark') return saved;
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
    return 'dark';
  }
  return 'light';
}

export function PreferencesProvider({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = useState<ThemeMode>(detectInitialTheme);
  const [easyMode, setEasyModeState] = useState<boolean>(() => {
    return localStorage.getItem('rb_easy_mode') === 'true';
  });
  const [fontScale, setFontScale] = useState<number>(() => {
    const saved = Number(localStorage.getItem('rb_font_scale'));
    return Number.isFinite(saved) && saved >= 0.85 && saved <= 1.5 ? saved : 1;
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    localStorage.setItem('rb_theme', theme);
  }, [theme]);

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-easy-mode', easyMode ? 'true' : 'false');
    localStorage.setItem('rb_easy_mode', String(easyMode));
  }, [easyMode]);

  useEffect(() => {
    const effectiveScale = easyMode ? Math.max(fontScale, 1.15) : fontScale;
    document.documentElement.style.setProperty('--font-scale', String(effectiveScale));
    localStorage.setItem('rb_font_scale', String(fontScale));
  }, [fontScale, easyMode]);

  const toggleTheme = () => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));

  const setEasyMode = (enabled: boolean) => {
    setEasyModeState(enabled);
  };

  const toggleEasyMode = () => setEasyModeState((prev) => !prev);

  const increaseTextSize = () => {
    setFontScale((prev) => Math.min(1.45, Number((prev + 0.1).toFixed(2))));
  };

  const decreaseTextSize = () => {
    setFontScale((prev) => Math.max(0.9, Number((prev - 0.1).toFixed(2))));
  };

  const resetTextSize = () => {
    setFontScale(1);
  };

  const t = (key: TermKey): string => {
    return easyMode ? PLAIN_LABELS[key].easy : PLAIN_LABELS[key].normal;
  };

  return (
    <PreferencesContext.Provider
      value={{
        theme,
        toggleTheme,
        easyMode,
        setEasyMode,
        toggleEasyMode,
        fontScale,
        increaseTextSize,
        decreaseTextSize,
        resetTextSize,
        t,
      }}
    >
      {children}
    </PreferencesContext.Provider>
  );
}

export function usePreferences() {
  const ctx = useContext(PreferencesContext);
  if (!ctx) throw new Error('usePreferences must be used within PreferencesProvider');
  return ctx;
}
