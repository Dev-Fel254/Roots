import { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  BookOpen,
  Compass,
  GitBranch,
  HelpCircle,
  Home,
  Info,
  LogIn,
  LogOut,
  Menu,
  Moon,
  Search,
  ShieldCheck,
  Sparkles,
  Sun,
  Trees,
  UserPlus,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { usePreferences } from '../context/PreferencesContext';

export function Layout({ children }: { children: React.ReactNode }) {
  const { user, logout, sampleDataActive } = useAuth();
  const {
    theme,
    toggleTheme,
    easyMode,
    toggleEasyMode,
    increaseTextSize,
    decreaseTextSize,
    t,
  } = usePreferences();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [quickQuery, setQuickQuery] = useState('');
  const navigate = useNavigate();

  const navItems = [
    { to: '/', label: 'Home', icon: Home, end: true },
    { to: '/tree', label: t('exploreTree'), icon: Trees },
    { to: '/stories', label: t('stories'), icon: BookOpen },
    { to: '/add-details', label: 'Add My Details', icon: UserPlus },
    ...(!easyMode ? [{ to: '/about', label: 'About Us', icon: Info }] : []),
    { to: '/help', label: easyMode ? 'Get Help' : 'Help', icon: HelpCircle },
    ...(user?.role === 'coordinator'
      ? [{ to: '/coordinator', label: 'Branch Hub', icon: GitBranch }]
      : []),
    ...(user?.role === 'admin'
      ? [{ to: '/admin', label: 'Admin', icon: ShieldCheck }]
      : []),
  ];

  const handleQuickSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = quickQuery.trim();
    navigate(q ? `/search?q=${encodeURIComponent(q)}` : '/search');
    setMobileOpen(false);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)] transition-colors duration-200">
      {sampleDataActive && (
        <div className="bg-[#C59B43]/20 dark:bg-[#C59B43]/15 border-b border-[#C59B43]/40 px-4 py-2 text-center text-xs sm:text-sm font-medium flex flex-wrap items-center justify-center gap-2">
          <span className="inline-flex items-center gap-1.5 font-bold uppercase tracking-wide text-[#7B5912] dark:text-[#E5BE67]">
            <Sparkles className="w-4 h-4" />
            Sample Data Mode
          </span>
          <span className="text-[var(--text-primary)]">
            Showing fictional demonstration records (not real family history).
          </span>
          {user?.role === 'admin' && (
            <Link
              to="/admin"
              className="underline font-semibold text-[#1B3B2B] dark:text-[#93C5A0] ml-1"
            >
              Clear Sample Data
            </Link>
          )}
        </div>
      )}

      {/* Accessibility & Utility Top Bar */}
      <div className="border-b border-[var(--border-warm)] bg-[var(--bg-muted)]/60 px-4 py-1.5">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleEasyMode}
              aria-pressed={easyMode}
              className={`px-3 py-1 rounded-full font-semibold border transition-colors cursor-pointer ${
                easyMode
                  ? 'bg-[#1B3B2B] text-[#FAF6EE] border-[#1B3B2B] dark:bg-[#7EB38C] dark:text-[#101A14]'
                  : 'bg-[var(--bg-surface)] text-[var(--text-primary)] border-[var(--border-warm)] hover:bg-[var(--bg-muted)]'
              }`}
            >
              Easy Mode: {easyMode ? 'ON' : 'OFF'}
            </button>

            <div className="inline-flex items-center rounded-full border border-[var(--border-warm)] bg-[var(--bg-surface)] overflow-hidden">
              <button
                type="button"
                onClick={decreaseTextSize}
                aria-label="Decrease text size"
                title="Smaller text"
                className="px-2.5 py-1 hover:bg-[var(--bg-muted)] font-semibold cursor-pointer"
              >
                A-
              </button>
              <span className="w-px h-4 bg-[var(--border-warm)]" />
              <button
                type="button"
                onClick={increaseTextSize}
                aria-label="Increase text size"
                title="Bigger text"
                className="px-2.5 py-1 hover:bg-[var(--bg-muted)] font-bold cursor-pointer"
              >
                A+
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              to="/search"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full hover:bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <Search className="w-3.5 h-3.5" />
              <span>Find a Relative</span>
            </Link>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
              className="p-1.5 rounded-full border border-[var(--border-warm)] bg-[var(--bg-surface)] hover:bg-[var(--bg-muted)] cursor-pointer"
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </div>

      {/* Main Header Navigation */}
      <header className="sticky top-0 z-40 border-b border-[var(--border-warm)] bg-[var(--bg-surface)]/95 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 py-3 flex items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-2.5 shrink-0">
            <div className="w-10 h-10 rounded-xl bg-[#1B3B2B] dark:bg-[#2F5D43] text-[#FAF6EE] flex items-center justify-center shadow-sm">
              <Trees className="w-6 h-6" />
            </div>
            <div>
              <span className="font-serif-heritage text-xl sm:text-2xl font-bold tracking-tight block leading-none">
                Roots &amp; Branches
              </span>
              <span className="text-[11px] text-[var(--text-secondary)] hidden sm:block">
                Everyone it took to get us here
              </span>
            </div>
          </Link>

          {/* Desktop Navigation */}
          <nav aria-label="Main navigation" className="hidden lg:flex items-center gap-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    `px-3.5 py-2 rounded-xl text-sm font-semibold inline-flex items-center gap-1.5 transition-colors ${
                      isActive
                        ? 'bg-[#1B3B2B] text-[#FAF6EE] dark:bg-[#36684C]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-muted)]'
                    }`
                  }
                >
                  <Icon className="w-4 h-4" />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </nav>

          {/* Right side search + auth */}
          <div className="hidden md:flex items-center gap-2">
            {!easyMode && (
              <form onSubmit={handleQuickSearch} className="relative">
                <input
                  type="search"
                  value={quickQuery}
                  onChange={(e) => setQuickQuery(e.target.value)}
                  placeholder="Find a relative..."
                  aria-label="Find a relative by name"
                  className="w-44 xl:w-52 pl-8 pr-3 py-1.5 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)] text-sm"
                />
                <Search className="w-4 h-4 text-[var(--text-secondary)] absolute left-2.5 top-1/2 -translate-y-1/2" />
              </form>
            )}

            {user ? (
              <div className="flex items-center gap-2">
                <Link
                  to={
                    user.role === 'admin'
                      ? '/admin'
                      : user.role === 'coordinator'
                        ? '/coordinator'
                        : '/my-submissions'
                  }
                  className="px-3 py-1.5 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)] text-sm font-medium hover:bg-[var(--bg-muted)]"
                >
                  {user.displayName.split(' ')[0]}
                  <span className="ml-1.5 text-xs px-1.5 py-0.5 rounded-md bg-[var(--bg-muted)] text-[var(--text-secondary)] capitalize">
                    {user.role}
                  </span>
                </Link>
                <button
                  type="button"
                  onClick={() => void logout()}
                  title="Sign out"
                  aria-label="Sign out"
                  className="p-2 rounded-xl border border-[var(--border-warm)] hover:bg-[var(--bg-muted)] cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <Link
                to="/signin"
                className="btn-primary px-4 py-2 rounded-xl text-sm font-semibold inline-flex items-center gap-1.5"
              >
                <LogIn className="w-4 h-4" />
                Sign In
              </Link>
            )}
          </div>

          {/* Mobile Menu Toggle */}
          <button
            type="button"
            onClick={() => setMobileOpen((o) => !o)}
            aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
            className="lg:hidden p-2.5 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)]"
          >
            {mobileOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
          </button>
        </div>

        {/* Mobile Drawer */}
        {mobileOpen && (
          <div className="lg:hidden border-t border-[var(--border-warm)] bg-[var(--bg-surface)] px-4 py-4 space-y-3">
            <form onSubmit={handleQuickSearch} className="relative">
              <input
                type="search"
                value={quickQuery}
                onChange={(e) => setQuickQuery(e.target.value)}
                placeholder="Search by name, branch, or town..."
                className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)]"
              />
              <Search className="w-4 h-4 text-[var(--text-secondary)] absolute left-3 top-1/2 -translate-y-1/2" />
            </form>

            <nav className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {navItems.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    onClick={() => setMobileOpen(false)}
                    className={({ isActive }) =>
                      `easy-target px-4 py-3 rounded-xl text-base font-semibold inline-flex items-center gap-2.5 ${
                        isActive
                          ? 'bg-[#1B3B2B] text-[#FAF6EE]'
                          : 'bg-[var(--bg-canvas)] border border-[var(--border-warm)]'
                      }`
                    }
                  >
                    <Icon className="w-5 h-5" />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
            </nav>

            <div className="pt-2 border-t border-[var(--border-warm)] flex items-center justify-between gap-2">
              {user ? (
                <>
                  <Link
                    to={user.role === 'admin' ? '/admin' : '/my-submissions'}
                    onClick={() => setMobileOpen(false)}
                    className="text-sm font-semibold underline"
                  >
                    Signed in as {user.displayName} ({user.role})
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      void logout();
                      setMobileOpen(false);
                    }}
                    className="px-4 py-2 rounded-xl border border-[var(--border-warm)] text-sm font-semibold"
                  >
                    Sign Out
                  </button>
                </>
              ) : (
                <Link
                  to="/signin"
                  onClick={() => setMobileOpen(false)}
                  className="btn-primary w-full text-center py-3 rounded-xl font-semibold"
                >
                  Sign In / Family Code
                </Link>
              )}
            </div>
          </div>
        )}
      </header>

      <main className="flex-1">{children}</main>

      <footer className="border-t border-[var(--border-warm)] bg-[var(--bg-surface)] mt-12">
        <div className="max-w-7xl mx-auto px-4 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-sm text-[var(--text-secondary)]">
          <div>
            <p className="font-serif-heritage text-lg font-bold text-[var(--text-primary)]">
              Roots &amp; Branches
            </p>
            <p>Everyone is part of the story, and every generation deserves a place in it.</p>
          </div>
          <div className="flex flex-wrap gap-4">
            <Link to="/tree" className="hover:underline inline-flex items-center gap-1">
              <Compass className="w-4 h-4" />
              {t('exploreTree')}
            </Link>
            <Link to="/add-details" className="hover:underline">
              Add My Details
            </Link>
            <Link to="/about" className="hover:underline">
              About &amp; Privacy
            </Link>
            <Link to="/help" className="hover:underline">
              How Do I Use This?
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
