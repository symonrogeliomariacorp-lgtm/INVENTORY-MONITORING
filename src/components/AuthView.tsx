import {useEffect, useState} from 'react';
import {Eye, EyeOff, Lock, ShieldCheck, User, UserPlus} from 'lucide-react';
import type {AuthStatusResponse, AuthUser} from '../types';
import {apiRequest} from '../utils/api';

interface AuthViewProps {
  authStatus: AuthStatusResponse | null;
  onAuthenticated: (token: string, user: AuthUser) => void;
  onRefreshStatus: () => Promise<void>;
}

type AuthTab = 'signin' | 'register' | 'admin-setup';

export default function AuthView({authStatus, onAuthenticated, onRefreshStatus}: AuthViewProps) {
  const needsAdminSetup = authStatus?.needsAdminSetup ?? false;
  const [activeTab, setActiveTab] = useState<AuthTab>(needsAdminSetup ? 'admin-setup' : 'signin');
  const [userTouchedTab, setUserTouchedTab] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [logoFailed, setLogoFailed] = useState(false);

  useEffect(() => {
    if (needsAdminSetup && !userTouchedTab && !username && !password) {
      setActiveTab('admin-setup');
    } else if (!needsAdminSetup && activeTab === 'admin-setup') {
      setActiveTab('signin');
    }
  }, [needsAdminSetup, userTouchedTab, username, password, activeTab]);

  const handleTabChange = (tab: AuthTab) => {
    setUserTouchedTab(true);
    setActiveTab(tab);
    setError(null);
    setPassword('');
    setConfirmPassword('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedUser = username.trim();
    if (!trimmedUser || !password) {
      setError('Please enter both username and password.');
      return;
    }

    if ((activeTab === 'register' || activeTab === 'admin-setup') && password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const endpoint =
        activeTab === 'signin'
          ? '/api/auth/login'
          : activeTab === 'register'
            ? '/api/auth/register'
            : '/api/auth/setup-admin';

      const result = await apiRequest<{token: string; user: AuthUser}>(endpoint, {
        method: 'POST',
        body: {username: trimmedUser, password},
      });

      if (activeTab === 'admin-setup') {
        await onRefreshStatus();
      }
      onAuthenticated(result.token, result.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Left Brand Showcase (Deep Navy Theme derived from uploaded FC Home Center Logo) */}
      <div className="bg-[#0B1E40] text-white lg:w-[46%] xl:w-[44%] flex flex-col justify-between px-6 py-8 lg:px-12 lg:py-12 relative overflow-hidden">
        <div
          className="absolute inset-0 opacity-20 pointer-events-none"
          style={{
            backgroundImage:
              'radial-gradient(circle at 20% 25%, rgba(14, 165, 233, 0.35), transparent 55%), radial-gradient(circle at 80% 80%, rgba(217, 119, 6, 0.25), transparent 50%)',
          }}
        />

        <div className="relative z-10 flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl overflow-hidden border border-white/15 bg-[#0F2952] shrink-0 flex items-center justify-center">
            {!logoFailed ? (
              <img
                src="/assets/aistudio/1794921351788_0b6ab61f.jpg"
                alt="FC Home Center Multifunctional Employee App logo"
                referrerPolicy="no-referrer"
                onError={() => setLogoFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <span className="text-sm font-bold tracking-tight text-white">FC</span>
            )}
          </div>
          <div>
            <p className="text-base font-bold tracking-tight text-white">FC Home Center</p>
            <p className="text-xs text-sky-200/80">Multifunctional Employee App</p>
          </div>
        </div>

        <div className="relative z-10 my-8 lg:my-0 flex flex-col items-center lg:items-start text-center lg:text-left">
          <div className="w-40 h-40 sm:w-48 sm:h-48 lg:w-56 lg:h-56 rounded-3xl overflow-hidden border border-white/15 shadow-2xl shadow-black/40 mb-6 bg-[#0F2952] flex items-center justify-center">
            {!logoFailed ? (
              <img
                src="/assets/aistudio/1794921351788_0b6ab61f.jpg"
                alt="FC Home Center Emblem"
                referrerPolicy="no-referrer"
                onError={() => setLogoFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="text-center p-4">
                <p className="text-4xl font-bold text-white">FC</p>
                <p className="text-xs text-sky-300 mt-1">Home Center</p>
              </div>
            )}
          </div>

          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white max-w-md text-balance">
            Appliance &amp; Home Inventory Control
          </h1>
          <p className="mt-3 text-sm text-slate-300 max-w-md leading-relaxed">
            Track floor display and warehouse stock across 9 store categories, monitor real-time asset
            valuation, and generate monthly sales reports with one-tap CSV, PDF, and snapshot backups.
          </p>
        </div>

        <div className="relative z-10 hidden lg:flex items-center gap-4 text-xs text-slate-400">
          <span>Stock &amp; Display Tracking</span>
          <span aria-hidden="true">·</span>
          <span>Automated Monthly Reports</span>
          <span aria-hidden="true">·</span>
          <span>Verified Snapshot Backups</span>
        </div>
      </div>

      {/* Right Authentication Panel */}
      <div className="flex-1 flex items-center justify-center px-5 py-8 sm:px-8 lg:px-14">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 sm:p-8">
          <div className="mb-6">
            <h2 className="text-xl font-bold text-slate-900">
              {activeTab === 'signin' && 'Employee & Admin Sign In'}
              {activeTab === 'register' && 'Create Employee Account'}
              {activeTab === 'admin-setup' && 'First-Run Admin Setup'}
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              {activeTab === 'signin' && 'Enter your username and password to access the store workspace.'}
              {activeTab === 'register' && 'Register a staff account with a unique username and password.'}
              {activeTab === 'admin-setup' &&
                'Claim the store administrator credentials to unlock full management and restore controls.'}
            </p>
          </div>

          {/* Mode Tabs */}
          <div
            className={`grid gap-1 p-1 bg-slate-100 rounded-xl mb-6 ${
              needsAdminSetup ? 'grid-cols-3' : 'grid-cols-2'
            }`}
          >
            <button
              type="button"
              onClick={() => handleTabChange('signin')}
              className={`py-2 px-3 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap min-h-[40px] ${
                activeTab === 'signin'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => handleTabChange('register')}
              className={`py-2 px-3 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap min-h-[40px] ${
                activeTab === 'register'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Register
            </button>
            {needsAdminSetup && (
              <button
                type="button"
                onClick={() => handleTabChange('admin-setup')}
                className={`py-2 px-3 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap min-h-[40px] ${
                  activeTab === 'admin-setup'
                    ? 'bg-[#0B1E40] text-white shadow-sm'
                    : 'text-amber-700 hover:text-amber-900'
                }`}
              >
                Admin Setup
              </button>
            )}
          </div>

          {error && (
            <div
              role="alert"
              className="mb-5 px-4 py-3 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-700"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="auth-username" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Username
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="auth-username"
                  type="text"
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Enter username"
                  required
                  className="w-full pl-10 pr-4 py-2.5 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 min-h-[44px]"
                />
              </div>
            </div>

            <div>
              <label htmlFor="auth-password" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={activeTab === 'signin' ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={activeTab === 'signin' ? 'Enter password' : 'Minimum 6 characters'}
                  required
                  minLength={activeTab === 'signin' ? 1 : 6}
                  className="w-full pl-10 pr-11 py-2.5 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 min-h-[44px]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-9 h-9 flex items-center justify-center text-slate-400 hover:text-slate-600 rounded-lg"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {(activeTab === 'register' || activeTab === 'admin-setup') && (
              <div>
                <label htmlFor="auth-confirm" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Confirm Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="auth-confirm"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    required
                    minLength={6}
                    className="w-full pl-10 pr-4 py-2.5 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 min-h-[44px]"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[46px] mt-2 px-4 py-2.5 bg-[#0B1E40] hover:bg-[#132E5E] disabled:opacity-60 text-white text-sm font-semibold rounded-xl transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              {activeTab === 'signin' && (
                <>
                  <Lock className="w-4 h-4" />
                  <span>{submitting ? 'Signing in...' : 'Sign In'}</span>
                </>
              )}
              {activeTab === 'register' && (
                <>
                  <UserPlus className="w-4 h-4" />
                  <span>{submitting ? 'Creating Account...' : 'Register Account'}</span>
                </>
              )}
              {activeTab === 'admin-setup' && (
                <>
                  <ShieldCheck className="w-4 h-4" />
                  <span>{submitting ? 'Saving Admin...' : 'Claim Administrator Account'}</span>
                </>
              )}
            </button>
          </form>

          {needsAdminSetup && activeTab !== 'admin-setup' && (
            <p className="mt-5 text-xs text-slate-500 text-center">
              First time launching?{' '}
              <button
                type="button"
                onClick={() => handleTabChange('admin-setup')}
                className="font-semibold text-blue-700 hover:underline cursor-pointer"
              >
                Set up the Administrator account
              </button>
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
