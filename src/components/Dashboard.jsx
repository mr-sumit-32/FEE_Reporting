import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { formatDistance } from '../lib/geo';
import { exportReportsCsv, exportScorecardCsv } from '../lib/csvExport';
import PerfumeLoader from './PerfumeLoader';

const formatINR = (val) => `₹${Number(val || 0).toLocaleString('en-IN')}`;
const toIso = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export default function Dashboard() {
  const { isManager, profile } = useAuth();
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [scorecard, setScorecard] = useState([]);
  const [logs, setLogs] = useState([]);
  const [outletCounts, setOutletCounts] = useState({ total: 0, assigned: 0 });
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');

  const applyPreset = (preset) => {
    const now = new Date();
    if (preset === 'all') {
      setFromDate('');
      setToDate('');
    } else if (preset === 'today') {
      const today = toIso(now);
      setFromDate(today);
      setToDate(today);
    } else if (preset === 'yesterday') {
      const y = new Date(now);
      y.setDate(now.getDate() - 1);
      const yesterday = toIso(y);
      setFromDate(yesterday);
      setToDate(yesterday);
    } else if (preset === '7d') {
      const start = new Date(now);
      start.setDate(now.getDate() - 6);
      setFromDate(toIso(start));
      setToDate(toIso(now));
    } else if (preset === 'month') {
      const start = new Date(now.getFullYear(), now.getMonth(), 1);
      setFromDate(toIso(start));
      setToDate(toIso(now));
    }
  };

  useEffect(() => {
    async function loadDashboard() {
      setLoading(true);
      setError('');

      let logsQuery = supabase
        .from('daily_reports')
        .select('*, fees!inner(full_name, role)')
        .eq('fees.role', 'fee')
        .order('report_date', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(isManager ? 50 : 20);

      if (fromDate) logsQuery = logsQuery.gte('report_date', fromDate);
      if (toDate) logsQuery = logsQuery.lte('report_date', toDate);

      const queries = [
        supabase.rpc('get_fee_scorecard', {
          p_from: fromDate || null,
          p_to: toDate || null
        }),
        logsQuery
      ];

      if (isManager) {
        queries.push(
          supabase.from('outlets').select('*', { count: 'exact', head: true }).eq('status', 'Active'),
          supabase
            .from('outlets')
            .select('*', { count: 'exact', head: true })
            .eq('status', 'Active')
            .not('assigned_fee_id', 'is', null)
        );
      }

      const [scRes, logRes, totalOutRes, assignedOutRes] = await Promise.all(queries);

      if (scRes.error) setError(scRes.error.message);
      else if (scRes.data) setScorecard(scRes.data);

      if (logRes.error) setError((prev) => prev || logRes.error.message);
      else if (logRes.data) setLogs(logRes.data);

      if (isManager) {
        setOutletCounts({
          total: totalOutRes?.count ?? 0,
          assigned: assignedOutRes?.count ?? 0
        });
      }

      setLoading(false);
    }
    loadDashboard();
  }, [profile?.fee_id, isManager, fromDate, toDate]);

  const handleExportReports = async () => {
    setExporting(true);
    let q = supabase
      .from('daily_reports')
      .select('*, fees!inner(full_name, role)')
      .eq('fees.role', 'fee')
      .order('report_date', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(1000);
    if (fromDate) q = q.gte('report_date', fromDate);
    if (toDate) q = q.lte('report_date', toDate);

    const { data, error: expErr } = await q;
    setExporting(false);
    if (expErr) {
      setError(expErr.message);
      return;
    }
    exportReportsCsv(data || [], { fromDate, toDate, isManager });
  };

  const totalSales = scorecard.reduce((s, r) => s + Number(r.total_sales || 0), 0);
  const totalTarget = scorecard.reduce((s, r) => s + Number(r.total_target || 0), 0);
  const totalUnits = scorecard.reduce((s, r) => s + Number(r.total_units || 0), 0);
  const totalDays = scorecard.reduce((s, r) => s + Number(r.days_reported || 0), 0);
  const targetPct = totalTarget > 0 ? ((totalSales / totalTarget) * 100).toFixed(1) : '0.0';

  const totalLmsPending = scorecard.reduce((s, r) => s + Number(r.latest_lms_pending || 0), 0);
  const avgConfidence = useMemo(() => {
    const valid = scorecard.filter((r) => Number(r.avg_confidence || 0) > 0);
    if (valid.length === 0) return '0.0';
    const sum = valid.reduce((s, r) => s + Number(r.avg_confidence), 0);
    return (sum / valid.length).toFixed(1);
  }, [scorecard]);

  const zoneSummary = useMemo(() => {
    if (!isManager) return [];
    const map = new Map();
    scorecard.forEach((r) => {
      const z = r.zone || 'Other';
      const cur = map.get(z) || { zone: z, fees: 0, days: 0, sales: 0, target: 0, units: 0 };
      cur.fees += 1;
      cur.days += Number(r.days_reported || 0);
      cur.sales += Number(r.total_sales || 0);
      cur.target += Number(r.total_target || 0);
      cur.units += Number(r.total_units || 0);
      map.set(z, cur);
    });
    return Array.from(map.values()).sort((a, b) => b.sales - a.sales);
  }, [scorecard, isManager]);

  const now = new Date();
  const todayStr = toIso(now);
  const yDate = new Date(now);
  yDate.setDate(now.getDate() - 1);
  const yesterdayStr = toIso(yDate);
  const isAll = !fromDate && !toDate;
  const isToday = fromDate === todayStr && toDate === todayStr;
  const isYesterday = fromDate === yesterdayStr && toDate === yesterdayStr;

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {/* Date Filter Bar */}
      <div className="bg-white p-4 rounded-2xl border border-stone-200 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-semibold text-stone-700 mr-1">Date Filter:</span>
          {[
            ['all', 'All Time', isAll],
            ['today', 'Today', isToday],
            ['yesterday', 'Yesterday', isYesterday],
            ['7d', 'Last 7 Days', false],
            ['month', 'This Month', false]
          ].map(([key, label, active]) => (
            <button
              key={key}
              type="button"
              onClick={() => applyPreset(key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                active
                  ? 'bg-stone-900 text-amber-200 border-stone-900'
                  : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap sm:items-center gap-2 text-xs w-full sm:w-auto">
          <label className="flex flex-col sm:flex-row sm:items-center gap-1 text-stone-600 font-medium">
            From
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="rounded-lg border border-stone-300 px-2.5 py-1.5 text-xs bg-white w-full sm:w-auto"
            />
          </label>
          <label className="flex flex-col sm:flex-row sm:items-center gap-1 text-stone-600 font-medium">
            To
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="rounded-lg border border-stone-300 px-2.5 py-1.5 text-xs bg-white w-full sm:w-auto"
            />
          </label>
          {(fromDate || toDate) && (
            <button
              type="button"
              onClick={() => applyPreset('all')}
              className="text-amber-700 font-semibold hover:underline col-span-2 text-left sm:ml-1"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <PerfumeLoader label={isManager ? 'Blending organization scorecard...' : 'Distilling your fragrance progress...'} />
      ) : (
        <>
          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">
              {error}
            </div>
          )}

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {[
              [isManager ? 'Total Reports' : 'My Days Reported', totalDays],
              [isManager ? 'Total Sales' : 'My Total Sales', formatINR(totalSales)],
              ['Target Achieved', `${targetPct}%`],
              [isManager ? 'Total Units' : 'My Total Units', totalUnits]
            ].map(([label, val]) => (
              <div key={label} className="bg-white p-4 rounded-2xl border border-stone-200 shadow-sm">
                <p className="text-xs text-stone-500 font-medium">{label}</p>
                <p className="text-2xl font-bold text-stone-900 mt-1">{val}</p>
              </div>
            ))}
          </div>

          {isManager && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {[
                ['Active FEEs', scorecard.length],
                ['Active Outlets (Assigned)', `${outletCounts.total.toLocaleString()} (${outletCounts.assigned.toLocaleString()})`],
                ['Avg FEE Confidence', `${avgConfidence} / 5`],
                ['Total LMS Pending', totalLmsPending]
              ].map(([label, val]) => (
                <div key={label} className="bg-white p-4 rounded-2xl border border-stone-200 shadow-sm">
                  <p className="text-xs text-stone-500 font-medium">{label}</p>
                  <p className="text-xl font-bold text-stone-900 mt-1">{val}</p>
                </div>
              ))}
            </div>
          )}

          {isManager && zoneSummary.length > 0 && (
            <div className="bg-white rounded-2xl border border-stone-200 shadow-sm overflow-x-auto">
              <div className="p-4 border-b border-stone-100 font-semibold text-sm text-stone-800">
                Zone-wise Performance Summary
              </div>
              <table className="w-full text-sm text-left">
                <thead className="bg-stone-50 text-xs text-stone-600 uppercase">
                  <tr>
                    <th className="p-3">Zone</th>
                    <th className="p-3 text-right">FEEs</th>
                    <th className="p-3 text-right">Days Reported</th>
                    <th className="p-3 text-right">Total Sales</th>
                    <th className="p-3 text-right">Target %</th>
                    <th className="p-3 text-right">Total Units</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {zoneSummary.map((z) => {
                    const pct = z.target > 0 ? ((z.sales / z.target) * 100).toFixed(1) : '0.0';
                    return (
                      <tr key={z.zone}>
                        <td className="p-3 font-medium">{z.zone}</td>
                        <td className="p-3 text-right">{z.fees}</td>
                        <td className="p-3 text-right">{z.days}</td>
                        <td className="p-3 text-right">{formatINR(z.sales)}</td>
                        <td className="p-3 text-right">{pct}%</td>
                        <td className="p-3 text-right">{z.units}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <div className="bg-white rounded-2xl border border-stone-200 shadow-sm overflow-x-auto">
            <div className="p-4 border-b border-stone-100 flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-sm text-stone-800">
                {isManager ? 'All FEEs Progress Scorecard' : 'My Progress Scorecard'}
              </span>
              <button
                type="button"
                disabled={scorecard.length === 0}
                onClick={() => exportScorecardCsv(scorecard, { fromDate, toDate, isManager })}
                className="px-3 py-1.5 rounded-xl bg-stone-900 text-amber-200 text-xs font-semibold hover:bg-stone-800 disabled:opacity-40"
              >
                Export Scorecard CSV
              </button>
            </div>
            <table className="w-full text-sm text-left">
              <thead className="bg-stone-50 text-xs text-stone-600 uppercase">
                <tr>
                  <th className="p-3">FEE</th>
                  <th className="p-3">Zone</th>
                  <th className="p-3 text-right">Days</th>
                  <th className="p-3 text-right">Sales</th>
                  <th className="p-3 text-right">Target %</th>
                  <th className="p-3 text-right">Units</th>
                  <th className="p-3 text-right">ASP</th>
                  <th className="p-3 text-right">Trial %</th>
                  <th className="p-3 text-right">Know. Lift</th>
                  <th className="p-3 text-right">LMS Pend.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {scorecard.map((r) => (
                  <tr key={r.fee_id}>
                    <td className="p-3 font-medium">{r.fee_name}</td>
                    <td className="p-3">{r.zone}</td>
                    <td className="p-3 text-right">{r.days_reported}</td>
                    <td className="p-3 text-right">{formatINR(r.total_sales)}</td>
                    <td className="p-3 text-right">{r.target_pct}%</td>
                    <td className="p-3 text-right">{r.total_units}</td>
                    <td className="p-3 text-right">{formatINR(r.asp)}</td>
                    <td className="p-3 text-right">{r.trial_rate_pct}%</td>
                    <td className="p-3 text-right">{r.avg_knowledge_lift > 0 ? `+${r.avg_knowledge_lift}` : r.avg_knowledge_lift}</td>
                    <td className="p-3 text-right">{r.latest_lms_pending ?? '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="bg-white rounded-2xl border border-stone-200 shadow-sm overflow-x-auto">
            <div className="p-4 border-b border-stone-100 flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-sm text-stone-800">
                {isManager ? 'Latest Daily Reports (All FEEs)' : 'My Recent Daily Reports'}
              </span>
              <button
                type="button"
                disabled={exporting || logs.length === 0}
                onClick={handleExportReports}
                className="px-3 py-1.5 rounded-xl bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 disabled:opacity-40"
              >
                {exporting ? 'Exporting...' : 'Export Reports CSV'}
              </button>
            </div>
            {logs.length === 0 ? (
              <p className="p-6 text-center text-sm text-stone-500">
                No daily reports found for the selected date range.
              </p>
            ) : (
              <table className="w-full text-sm text-left">
                <thead className="bg-stone-50 text-xs text-stone-600 uppercase">
                  <tr>
                    <th className="p-3">Date</th>
                    <th className="p-3">FEE</th>
                    <th className="p-3">Outlet</th>
                    <th className="p-3">Shift</th>
                    <th className="p-3">Location & Time</th>
                    <th className="p-3 text-right">Sales</th>
                    <th className="p-3 text-right">Units</th>
                    <th className="p-3">Tomorrow's Store</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {logs.map((l) => (
                    <tr key={l.id}>
                      <td className="p-3 whitespace-nowrap">{l.report_date}</td>
                      <td className="p-3">{l.fees?.full_name}</td>
                      <td className="p-3">{l.outlet_label_snapshot}</td>
                      <td className="p-3">{l.shift_status}</td>
                      <td className="p-3 text-xs">
                        <span className={`inline-block px-2 py-0.5 rounded-full font-medium ${
                          l.location_status === 'In Outlet'
                            ? 'bg-emerald-50 text-emerald-700'
                            : l.location_status === 'Outside Outlet'
                              ? 'bg-amber-50 text-amber-700'
                              : 'bg-stone-100 text-stone-600'
                        }`}>
                          {l.location_status || 'Location Unavailable'}
                          {l.distance_from_outlet_m !== null && l.distance_from_outlet_m !== undefined
                            ? ` (${formatDistance(Number(l.distance_from_outlet_m))})`
                            : ''}
                        </span>
                        <div className="text-[11px] text-stone-500 mt-0.5">
                          {l.submitted_at ? new Date(l.submitted_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}
                          {l.submit_latitude && l.submit_longitude && (
                            <>
                              {' · '}
                              <a
                                href={`https://www.google.com/maps?q=${l.submit_latitude},${l.submit_longitude}`}
                                target="_blank"
                                rel="noreferrer"
                                className="text-amber-700 hover:underline"
                              >
                                Map
                              </a>
                            </>
                          )}
                        </div>
                      </td>
                      <td className="p-3 text-right">{formatINR(l.sales_amount)}</td>
                      <td className="p-3 text-right">{l.total_units_sold}</td>
                      <td className="p-3">{l.tomorrow_outlet_label || '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}
    </div>
  );
}
