import { useState } from 'react';
import { useAuth } from '../context/AuthContext';

const ZONES = ['North', 'South', 'East', 'West', 'Central'];

export default function AuthScreen({ needsProfileOnly = false }) {
  const {
    user,
    hasAdmin,
    signIn,
    signInWithBizom,
    activateBizom,
    signUp,
    claimProfile,
    createProfile,
    bootstrapFirstAdmin,
    signOut
  } = useAuth();
  const isAdminUrl = typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('admin');
  const [adminPortal, setAdminPortal] = useState(isAdminUrl);
  const [mode, setMode] = useState('login'); // 'login' | 'activate' | 'admin_setup'
  const [bizomId, setBizomId] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [contact, setContact] = useState('');
  const [city, setCity] = useState('');
  const [zone, setZone] = useState('North');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', message: '' });

  const handleEmployeeLogin = async (e) => {
    e.preventDefault();
    setBusy(true);
    setFeedback({ type: '', message: '' });
    const { error } = await signInWithBizom(bizomId.trim(), password);
    setBusy(false);
    if (error) setFeedback({ type: 'error', message: error.message });
  };

  const handleEmployeeActivate = async (e) => {
    e.preventDefault();
    setBusy(true);
    setFeedback({ type: '', message: '' });
    const { error } = await activateBizom({
      bizomId: bizomId.trim(),
      password,
      email: email.trim()
    });
    setBusy(false);
    if (error) setFeedback({ type: 'error', message: error.message });
  };

  const handleAdminLogin = async (e) => {
    e.preventDefault();
    setBusy(true);
    setFeedback({ type: '', message: '' });
    const { error } = await signIn(email.trim(), password);
    setBusy(false);
    if (error) setFeedback({ type: 'error', message: error.message });
  };

  const handleAdminSetup = async (e) => {
    e.preventDefault();
    setBusy(true);
    setFeedback({ type: '', message: '' });
    const { data, error } = await signUp({
      email: email.trim(),
      password,
      fullName: fullName.trim(),
      contact: contact.trim(),
      city: city.trim(),
      zone,
      bootstrapAdmin: true
    });
    setBusy(false);
    if (error) {
      setFeedback({ type: 'error', message: error.message });
      return;
    }
    if (data?.user && !data?.session) {
      setFeedback({
        type: 'success',
        message: 'Admin account created! Confirm your email, then sign in.'
      });
      setMode('login');
    }
  };

  const handleCompleteProfile = async (e) => {
    e.preventDefault();
    setBusy(true);
    setFeedback({ type: '', message: '' });
    const res = bizomId.trim()
      ? await claimProfile(bizomId.trim())
      : await createProfile({
          fullName: fullName.trim(),
          contact: contact.trim(),
          city: city.trim(),
          zone
        });
    setBusy(false);
    if (res.error) setFeedback({ type: 'error', message: res.error.message });
  };

  if (needsProfileOnly && user) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h1 className="text-lg font-bold text-slate-900">Link Employee Profile</h1>
              <p className="text-xs text-slate-500 mt-0.5">
                Signed in as {user.email}. Enter your Bizom ID to link your profile.
              </p>
            </div>
            <button
              type="button"
              onClick={signOut}
              className="text-xs font-medium text-slate-500 hover:text-slate-800"
            >
              Sign out
            </button>
          </div>

          <form onSubmit={handleCompleteProfile} className="space-y-3">
            <input
              required
              placeholder="Bizom ID (e.g., IBEL0100)"
              value={bizomId}
              onChange={(e) => setBizomId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase"
            />
            {feedback.message && (
              <div className="p-3 rounded-lg text-xs font-medium bg-red-50 text-red-700 border border-red-200">
                {feedback.message}
              </div>
            )}
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-50"
            >
              {busy ? 'Linking...' : 'Continue to Portal'}
            </button>
          </form>

          {!hasAdmin && (
            <button
              type="button"
              onClick={async () => {
                setBusy(true);
                const res = await bootstrapFirstAdmin({ fullName: fullName || 'Admin', city: city || 'HQ', zone });
                setBusy(false);
                if (res.error) setFeedback({ type: 'error', message: res.error.message });
              }}
              className="w-full py-2 rounded-lg border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50"
            >
              Claim First Admin Access (No Admin Configured Yet)
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF8F5] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-2xl border border-stone-200 shadow-sm p-7 space-y-5">
        <div className="text-center space-y-1.5">
          <div className="w-11 h-11 rounded-2xl bg-stone-900 text-amber-300 flex items-center justify-center text-lg font-serif mx-auto shadow-sm">
            ✦
          </div>
          <div className="flex items-center justify-center gap-2 pt-1">
            <h1 className="text-xl font-bold text-stone-900 tracking-tight">Fragrance Experience Portal</h1>
            {adminPortal && (
              <span className="px-2 py-0.5 rounded-full bg-stone-900 text-amber-300 text-[10px] font-semibold uppercase tracking-wide">
                Admin
              </span>
            )}
          </div>
          <p className="text-xs text-stone-500">
            {adminPortal
              ? 'Admin access point to manage employees, outlets, and dashboard'
              : 'Sign in with your Bizom ID to log daily scent trials, sales & progress'}
          </p>
        </div>

        {!adminPortal ? (
          <>
            <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-lg text-sm font-medium">
              <button
                type="button"
                onClick={() => { setMode('login'); setFeedback({ type: '', message: '' }); }}
                className={`py-2 rounded-md ${mode === 'login' ? 'bg-white shadow-sm text-blue-600' : 'text-slate-600'}`}
              >
                Employee Login
              </button>
              <button
                type="button"
                onClick={() => { setMode('activate'); setFeedback({ type: '', message: '' }); }}
                className={`py-2 rounded-md ${mode === 'activate' ? 'bg-white shadow-sm text-blue-600' : 'text-slate-600'}`}
              >
                First-Time Activation
              </button>
            </div>

            {mode === 'login' ? (
              <form onSubmit={handleEmployeeLogin} className="space-y-3">
                <label className="block text-xs font-medium text-slate-700">
                  Bizom ID *
                  <input
                    type="text"
                    required
                    autoComplete="username"
                    placeholder="e.g., IBEL0100"
                    value={bizomId}
                    onChange={(e) => setBizomId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase"
                  />
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  Password *
                  <input
                    type="password"
                    required
                    autoComplete="current-password"
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </label>

                {feedback.message && (
                  <div className="p-3 rounded-lg text-xs font-medium border bg-red-50 text-red-700 border-red-200">
                    {feedback.message}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2.5 rounded-xl bg-stone-900 text-amber-200 text-sm font-semibold hover:bg-stone-800 disabled:opacity-50"
                >
                  {busy ? 'Signing in...' : 'Sign In'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleEmployeeActivate} className="space-y-3">
                <label className="block text-xs font-medium text-slate-700">
                  Existing Bizom ID *
                  <input
                    type="text"
                    required
                    placeholder="e.g., IBEL0100"
                    value={bizomId}
                    onChange={(e) => setBizomId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase"
                  />
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  Email <span className="text-slate-400 font-normal">(Optional)</span>
                  <input
                    type="email"
                    autoComplete="email"
                    placeholder="you@company.com (optional)"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  Create Password *
                  <input
                    type="password"
                    required
                    minLength={6}
                    autoComplete="new-password"
                    placeholder="Min 6 characters"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </label>

                {feedback.message && (
                  <div className="p-3 rounded-lg text-xs font-medium border bg-red-50 text-red-700 border-red-200">
                    {feedback.message}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2.5 rounded-xl bg-stone-900 text-amber-200 text-sm font-semibold hover:bg-stone-800 disabled:opacity-50"
                >
                  {busy ? 'Activating...' : 'Activate Bizom ID & Sign In'}
                </button>
              </form>
            )}
          </>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-lg text-sm font-medium">
              <button
                type="button"
                onClick={() => { setMode('login'); setFeedback({ type: '', message: '' }); }}
                className={`py-2 rounded-md ${mode === 'login' ? 'bg-white shadow-sm text-slate-900' : 'text-slate-600'}`}
              >
                Admin Sign In
              </button>
              <button
                type="button"
                disabled={hasAdmin}
                onClick={() => { setMode('admin_setup'); setFeedback({ type: '', message: '' }); }}
                className={`py-2 rounded-md ${mode === 'admin_setup' ? 'bg-white shadow-sm text-slate-900' : 'text-slate-600'} disabled:opacity-40`}
              >
                {hasAdmin ? 'Admin Configured' : 'Setup First Admin'}
              </button>
            </div>

            {mode === 'login' ? (
              <form onSubmit={handleAdminLogin} className="space-y-3">
                <label className="block text-xs font-medium text-slate-700">
                  Admin Email
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    placeholder="admin@company.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  Password
                  <input
                    type="password"
                    required
                    autoComplete="current-password"
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </label>

                {feedback.message && (
                  <div
                    className={`p-3 rounded-lg text-xs font-medium border ${
                      feedback.type === 'success'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-red-50 text-red-700 border-red-200'
                    }`}
                  >
                    {feedback.message}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2.5 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 disabled:opacity-50"
                >
                  {busy ? 'Signing in...' : 'Admin Sign In'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleAdminSetup} className="space-y-3">
                <input required placeholder="Full Name" value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                <input placeholder="Phone Number" value={contact}
                  onChange={(e) => setContact(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                <div className="grid grid-cols-2 gap-2">
                  <input required placeholder="City" value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                  <select value={zone} onChange={(e) => setZone(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
                    {ZONES.map((z) => <option key={z}>{z}</option>)}
                  </select>
                </div>
                <input type="email" required placeholder="Admin Email" value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                <input type="password" required minLength={6} placeholder="Password (min 6 characters)"
                  value={password} onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />

                {feedback.message && (
                  <div className="p-3 rounded-lg text-xs font-medium border bg-red-50 text-red-700 border-red-200">
                    {feedback.message}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2.5 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 disabled:opacity-50"
                >
                  {busy ? 'Creating...' : 'Create First Admin'}
                </button>
              </form>
            )}
          </>
        )}

        <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
          <button
            type="button"
            onClick={() => {
              const next = !adminPortal;
              setAdminPortal(next);
              setMode('login');
              setFeedback({ type: '', message: '' });
            }}
            className="text-slate-500 hover:text-slate-900 font-medium"
          >
            {adminPortal ? '← Back to Employee Login' : 'Admin Access →'}
          </button>
        </div>
      </div>
    </div>
  );
}
