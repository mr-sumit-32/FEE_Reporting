import { useEffect, useState } from 'react';
import { useAuth } from './context/AuthContext';
import AuthScreen from './components/AuthScreen';
import DailyReportForm from './components/DailyReportForm';
import AdminPanel from './components/AdminPanel';
import Dashboard from './components/Dashboard';
import KnowMyOutlet from './components/KnowMyOutlet';
import PerfumeLoader from './components/PerfumeLoader';
import AnnouncementBoard from './components/AnnouncementBoard';
import ActivityFormsPanel from './components/ActivityFormsPanel';

export default function App() {
  const { session, profile, loading, profileLoading, isManager, signOut } = useAuth();
  const [tab, setTab] = useState('report');

  useEffect(() => {
    if (profile?.role === 'manager') {
      setTab('dashboard');
    } else if (profile?.role === 'fee') {
      setTab('report');
    }
  }, [profile?.role]);

  if (loading || profileLoading) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] flex items-center justify-center">
        <PerfumeLoader label="Distilling your fragrance workspace..." />
      </div>
    );
  }

  if (!session) {
    return <AuthScreen />;
  }

  if (!profile) {
    return <AuthScreen needsProfileOnly />;
  }

  const navItems = isManager
    ? [
        ['dashboard', 'Full Dashboard'],
        ['admin', 'Admin Console']
      ]
    : [
        ['report', 'Daily Report'],
        ['activities', 'Activities'],
        ['outlet', 'Know My Outlet'],
        ['dashboard', 'My Progress']
      ];

  const activeTab = isManager
    ? tab === 'admin' ? 'admin' : 'dashboard'
    : tab === 'admin' ? 'report' : tab;

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-stone-900">
      <header className="bg-white/95 backdrop-blur border-b border-stone-200 sticky top-0 z-10">
        <div className="max-w-6xl mx-auto px-3 sm:px-4 py-2.5 sm:py-0 sm:h-16 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-stone-900 text-amber-300 flex items-center justify-center text-sm font-serif shadow-sm shrink-0">
                ✦
              </div>
              <div className="min-w-0">
                <h1 className="font-bold text-stone-900 text-sm sm:text-base tracking-tight truncate">
                  Fragrance Experience Portal
                </h1>
                <p className="text-[11px] text-stone-500 truncate">
                  {profile.full_name} · {profile.fee_id} · {profile.city}
                  {isManager && (
                    <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-semibold">
                      Admin
                    </span>
                  )}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={signOut}
              className="sm:hidden px-3 py-1.5 rounded-xl text-xs font-medium text-stone-600 hover:bg-stone-100 border border-stone-200 shrink-0"
            >
              Sign Out
            </button>
          </div>

          <div className="flex items-center gap-2 min-w-0">
            <nav className="flex gap-1 bg-stone-100 p-1 rounded-xl overflow-x-auto no-scrollbar w-full sm:w-auto">
              {navItems.map(([id, label]) => (
                <button
                  key={id}
                  onClick={() => setTab(id)}
                  className={`px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
                    activeTab === id
                      ? 'bg-stone-900 text-amber-200 shadow-sm'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </nav>
            <button
              type="button"
              onClick={signOut}
              className="hidden sm:inline-flex px-3 py-1.5 rounded-xl text-xs font-medium text-stone-600 hover:bg-stone-100 border border-stone-200 shrink-0"
            >
              Sign Out
            </button>
          </div>
        </div>
      </header>

      <main key={activeTab} className="p-3 sm:p-6 animate-perfume-card">
        <AnnouncementBoard />
        {!isManager && activeTab === 'report' && <DailyReportForm onSubmitted={() => setTab('dashboard')} />}
        {!isManager && activeTab === 'activities' && <ActivityFormsPanel />}
        {!isManager && activeTab === 'outlet' && <KnowMyOutlet />}
        {activeTab === 'dashboard' && <Dashboard />}
        {isManager && activeTab === 'admin' && <AdminPanel />}
      </main>
    </div>
  );
}
