import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';

export default function AnnouncementBoard() {
  const { profile, isManager } = useAuth();
  const [announcements, setAnnouncements] = useState([]);
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    async function loadAnnouncements() {
      let query = supabase
        .from('announcements')
        .select('*')
        .eq('is_active', true)
        .order('created_at', { ascending: false })
        .limit(10);

      if (!isManager && profile?.zone) {
        query = query.in('target_zone', ['All', profile.zone]);
      }

      const { data } = await query;
      if (data) setAnnouncements(data);
    }

    loadAnnouncements();
  }, [isManager, profile?.zone]);

  if (announcements.length === 0) return null;

  return (
    <div className="max-w-6xl mx-auto mb-5 bg-white rounded-2xl border border-amber-200/80 shadow-sm overflow-hidden">
      <div className="px-4 py-2.5 bg-amber-50/70 border-b border-amber-100 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-amber-700 text-sm">✦</span>
          <span className="text-xs font-bold uppercase tracking-wider text-amber-900">
            Announcement Board ({announcements.length})
          </span>
        </div>
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          className="text-xs font-medium text-amber-800 hover:underline"
        >
          {collapsed ? 'Show' : 'Hide'}
        </button>
      </div>

      {!collapsed && (
        <div className="divide-y divide-stone-100">
          {announcements.map((a) => (
            <div key={a.id} className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                      a.priority === 'Urgent'
                        ? 'bg-red-100 text-red-700'
                        : a.priority === 'Important'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-stone-100 text-stone-700'
                    }`}
                  >
                    {a.priority}
                  </span>
                  <span className="text-sm font-semibold text-stone-900">{a.title}</span>
                  {a.target_zone !== 'All' && (
                    <span className="text-[11px] text-stone-500">({a.target_zone} Zone)</span>
                  )}
                </div>
                <p className="text-xs text-stone-600">{a.message}</p>
              </div>
              <span className="text-[11px] text-stone-400 whitespace-nowrap shrink-0">
                {new Date(a.created_at).toLocaleDateString()}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
