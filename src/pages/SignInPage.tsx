import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { KeyRound, LogIn, ShieldCheck, Sparkles, UserPlus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export function SignInPage() {
  const { login, register, accessWithCode, setupAdmin, sampleDataActive } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const redirectParam = searchParams.get('redirect');
  const safeRedirect =
    redirectParam && redirectParam.startsWith('/') && !redirectParam.startsWith('//')
      ? redirectParam
      : null;

  const [tab, setTab] = useState<'signin' | 'code' | 'register' | 'setup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [accessCode, setAccessCode] = useState('');
  const [familyTitle, setFamilyTitle] = useState('');
  const [clearSample, setClearSample] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const user = await login(email, password);
      navigate(safeRedirect || (user.role === 'admin' ? '/admin' : '/tree'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setLoading(false);
    }
  };

  const handleQuickCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await accessWithCode(displayName, accessCode);
      navigate(safeRedirect || '/add-details');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid family code.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await register({
        email,
        displayName,
        password,
        inviteOrAccessCode: accessCode,
      });
      navigate(safeRedirect || '/tree');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to register.');
    } finally {
      setLoading(false);
    }
  };

  const handleSetupAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await setupAdmin({
        email,
        displayName,
        password,
        familyTitle: familyTitle || undefined,
        clearSampleData: clearSample,
      });
      navigate('/admin');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete initial setup.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-xl mx-auto px-4 py-10 space-y-6">
      <div className="text-center space-y-2">
        <h1 className="font-serif-heritage text-3xl sm:text-4xl font-bold">
          Sign In to Roots &amp; Branches
        </h1>
        <p className="text-sm sm:text-base text-[var(--text-secondary)]">
          Sign in with your account or enter your family access code. No external account is required.
        </p>
      </div>

      <div className="flex flex-wrap gap-2 justify-center">
        {[
          { id: 'signin', label: 'Email Sign In', icon: LogIn },
          { id: 'code', label: 'Family Code (Easy)', icon: KeyRound },
          { id: 'register', label: 'Create Account', icon: UserPlus },
          { id: 'setup', label: 'First-Time Admin Setup', icon: ShieldCheck },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id as typeof tab);
                setError(null);
              }}
              className={`px-3.5 py-2 rounded-xl text-sm font-semibold border inline-flex items-center gap-1.5 cursor-pointer ${
                tab === item.id
                  ? 'bg-[#1B3B2B] text-[#FAF6EE] border-[#1B3B2B]'
                  : 'bg-[var(--bg-surface)] border-[var(--border-warm)]'
              }`}
            >
              <Icon className="w-4 h-4" />
              {item.label}
            </button>
          );
        })}
      </div>

      <div className="surface-card rounded-3xl p-6 sm:p-8 space-y-5">
        {error && (
          <div
            role="alert"
            className="rounded-xl border border-red-300 bg-red-50 dark:bg-red-950/40 dark:border-red-800 p-3.5 text-sm text-red-800 dark:text-red-200"
          >
            {error}
          </div>
        )}

        {tab === 'signin' && (
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-sm font-semibold mb-1">Email Address</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full px-4 py-3 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)]"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold mb-1">Password</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Your password"
                className="w-full px-4 py-3 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)]"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="btn-primary w-full py-3.5 rounded-xl font-semibold cursor-pointer disabled:opacity-60"
            >
              {loading ? 'Signing In...' : 'Sign In'}
            </button>

            {sampleDataActive && (
              <div className="pt-4 border-t border-[var(--border-warm)] space-y-2">
                <p className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)] flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[var(--accent-gold)]" />
                  Sample Demo Accounts (Remove when setting up real family)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setEmail('admin@samplefamily.org');
                      setPassword('HeritageAdmin2026!');
                    }}
                    className="p-2 rounded-lg border border-[var(--border-warm)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-muted)] text-left cursor-pointer"
                  >
                    <strong className="block">Sample Admin</strong>
                    admin@samplefamily.org
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEmail('daniel@samplefamily.org');
                      setPassword('FamilyMember2026!');
                    }}
                    className="p-2 rounded-lg border border-[var(--border-warm)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-muted)] text-left cursor-pointer"
                  >
                    <strong className="block">Sample Contributor</strong>
                    daniel@samplefamily.org
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEmail('guest@samplefamily.org');
                      setPassword('FamilyViewer2026!');
                    }}
                    className="p-2 rounded-lg border border-[var(--border-warm)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-muted)] text-left cursor-pointer"
                  >
                    <strong className="block">Sample Viewer</strong>
                    guest@samplefamily.org
                  </button>
                </div>
              </div>
            )}
          </form>
        )}

        {tab === 'code' && (
          <form onSubmit={handleQuickCode} className="space-y-4">
            <p className="text-sm text-[var(--text-secondary)]">
              No password needed! Enter your name and the shared Family Access Code (or an invitation code) to contribute details and stories.
            </p>
            <div>
              <label className="block text-sm font-semibold mb-1">Your Full Name</label>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g., Aunt Clara"
                className="w-full px-4 py-3 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)]"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold mb-1">Family Access Code</label>
              <input
                type="text"
                required
                value={accessCode}
                onChange={(e) => setAccessCode(e.target.value)}
                placeholder="e.g., ROOTS-FAMILY-2026"
                className="w-full px-4 py-3 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)]"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="btn-primary w-full py-3.5 rounded-xl font-semibold cursor-pointer"
            >
              {loading ? 'Entering...' : 'Continue with Family Code'}
            </button>
          </form>
        )}

        {tab === 'register' && (
          <form onSubmit={handleRegister} className="space-y-4">
            <div>
              <label className="block text-sm font-semibold mb-1">Your Name</label>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full px-4 py-3 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)]"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold mb-1">Email Address</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-4 py-3 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)]"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold mb-1">
                Password (at least 8 characters)
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-4 py-3 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)]"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold mb-1">
                Invitation or Family Access Code
              </label>
              <input
                type="text"
                required
                value={accessCode}
                onChange={(e) => setAccessCode(e.target.value)}
                placeholder="Ask your family administrator"
                className="w-full px-4 py-3 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)]"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="btn-primary w-full py-3.5 rounded-xl font-semibold cursor-pointer"
            >
              {loading ? 'Creating Account...' : 'Create Account'}
            </button>
          </form>
        )}

        {tab === 'setup' && (
          <form onSubmit={handleSetupAdmin} className="space-y-4">
            <p className="text-sm text-[var(--text-secondary)]">
              Starting your real family archive? Create your own Family Administrator account and optionally clear the sample dataset in one step.
            </p>
            <div>
              <label className="block text-sm font-semibold mb-1">Family Archive Title</label>
              <input
                type="text"
                value={familyTitle}
                onChange={(e) => setFamilyTitle(e.target.value)}
                placeholder="e.g., The Silva Family Archive"
                className="w-full px-4 py-3 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)]"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold mb-1">Administrator Name</label>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Your full name"
                className="w-full px-4 py-3 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)]"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold mb-1">Administrator Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-4 py-3 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)]"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold mb-1">
                Strong Password (min 8 chars)
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-4 py-3 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-canvas)]"
              />
            </div>
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={clearSample}
                onChange={(e) => setClearSample(e.target.checked)}
                className="w-4 h-4 accent-[#1B3B2B]"
              />
              Remove sample demonstration data and start with a clean family tree
            </label>
            <button
              type="submit"
              disabled={loading}
              className="btn-primary w-full py-3.5 rounded-xl font-semibold cursor-pointer"
            >
              {loading ? 'Setting Up...' : 'Create Administrator & Begin'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
