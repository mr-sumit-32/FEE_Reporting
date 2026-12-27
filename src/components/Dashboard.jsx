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
  const [todayComplianceReports, setTodayComplianceReports] = useState([]);
  const [mtdSalesForEmployee, setMtdSalesForEmployee] = useState(0);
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
        const compDate = toDate || toIso(new Date());
        queries.push(
          supabase.from('outlets').select('*', { count: 'exact', head: true }).eq('status', 'Active'),
          supabase
            .from('outlets')
            .select('*', { count: 'exact', head: true })
            .eq('status', 'Active')
            .not('assigned_fee_id', 'is', null),
          supabase
            .from('daily_reports')
            .select('fee_id, shift_status')
            .eq('report_date', compDate)
        );
      } else if (profile?.fee_id) {
        const now = new Date();
        const mStart = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
        queries.push(
          supabase
            .from('daily_reports')
            .select('sales_amount')
            .eq('fee_id', profile.fee_id)
            .gte('report_date', mStart)
        );
      }

      const results = await Promise.all(queries);
      const [scRes, logRes] = results;

      if (scRes.error) setError(scRes.error.message);
      else if (scRes.data) setScorecard(scRes.data);

      if (logRes.error) setError((prev) => prev || logRes.error.message);
      else if (logRes.data) setLogs(logRes.data);

      if (isManager) {
        const [, , totalOutRes, assignedOutRes, compRes] = results;
        setOutletCounts({
          total: totalOutRes?.count ?? 0,
          assigned: assignedOutRes?.count ?? 0
        });
        setTodayComplianceReports(compRes?.data || []);
      } else if (results[2]?.data) {
        setMtdSalesForEmployee(
          results[2].data.reduce((s, r) => s + Number(r.sales_amount || 0), 0)
        );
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

  const employeePacing = useMemo(() => {
    if (isManager) return null;
    const monthlyTarget = Number(profile?.monthly_target || 0);
    if (monthlyTarget <= 0) return null;
    const now = new Date();
    const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const daysLeft = Math.max(1, daysInMonth - now.getDate() + 1);
    const remaining = Math.max(0, monthlyTarget - mtdSalesForEmployee);
    const dailyNeeded = Math.ceil(remaining / daysLeft);
    const pct = Math.min(100, Math.round((mtdSalesForEmployee / monthlyTarget) * 100));
    const myAsp = Number(scorecard[0]?.asp || 0);
    const unitsPerDay = myAsp > 0 ? Math.ceil(dailyNeeded / myAsp) : null;
    return { monthlyTarget, mtdSalesForEmployee, remaining, daysLeft, dailyNeeded, pct, myAsp, unitsPerDay };
  }, [isManager, profile?.monthly_target, mtdSalesForEmployee, scorecard]);

  const compliance = useMemo(() => {
    if (!isManager) return null;
    const statusByFee = new Map();
    todayComplianceReports.forEach((r) => {
      if (!statusByFee.has(r.fee_id)) statusByFee.set(r.fee_id, r.shift_status);
    });
    const submitted = [];
    const off = [];
    const pending = [];
    scorecard.forEach((f) => {
      const st = statusByFee.get(f.fee_id);
      if (!st) pending.push(f);
      else if (st === 'Week Off' || st === 'Store Closed') off.push(f);
      else submitted.push(f);
    });
    return { submitted, off, pending, date: toDate || toIso(new Date()) };
  }, [isManager, scorecard, todayComplianceReports, toDate]);

  const analytics = useMemo(() => {
    const packTotals = [
      ['18 ml', logs.reduce((s, r) => s + Number(r.units_18ml || 0), 0)],
      ['30 ml', logs.reduce((s, r) => s + Number(r.units_30ml || 0), 0)],
      ['75 ml', logs.reduce((s, r) => s + Number(r.units_75ml || 0), 0)],
      ['100 ml', logs.reduce((s, r) => s + Number(r.units_100ml || 0), 0)],
      ['Deo 150ml', logs.reduce((s, r) => s + Number(r.units_deo_150ml || 0), 0)],
      ['Gift 18ml', logs.reduce((s, r) => s + Number(r.units_gift_pack_18ml || 0), 0)]
    ];
    const maxPack = Math.max(1, ...packTotals.map((p) => p[1]));

    const famMap = new Map();
    logs.forEach((r) => {
      (r.fragrance_categories || []).forEach((cat) => {
        famMap.set(cat, (famMap.get(cat) || 0) + 1);
      });
    });
    const families = Array.from(famMap.entries()).sort((a, b) => b[1] - a[1]);
    const maxFam = Math.max(1, ...families.map((f) => f[1]));

    return { packTotals, maxPack, families, maxFam };
  }, [logs]);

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

          {!isManager && employeePacing && (
            <div className="bg-white p-5 rounded-2xl border border-amber-200 shadow-sm space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-[11px] uppercase tracking-wider text-amber-700 font-semibold">
                    Monthly Target Pacing
                  </span>
                  <h3 className="text-base font-bold text-stone-900">
                    {formatINR(employeePacing.mtdSalesForEmployee)} / {formatINR(employeePacing.monthlyTarget)} ({employeePacing.pct}%)
                  </h3>
                </div>
                <span className="px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold">
                  {employeePacing.daysLeft} day(s) left this month
                </span>
              </div>
              <div className="h-2.5 rounded-full bg-stone-100 overflow-hidden">
                <div className="h-full bg-amber-600 rounded-full transition-all" style={{ width: `${employeePacing.pct}%` }} />
              </div>
              <p className="text-xs text-stone-700 font-medium">
                {employeePacing.remaining === 0
                  ? 'Target achieved for this month! Every additional sale adds to your overachievement.'
                  : `To complete your monthly target, you need ${formatINR(employeePacing.remaining)} more — aim for ${formatINR(employeePacing.dailyNeeded)}/day${
                      employeePacing.unitsPerDay ? ` (≈ ${employeePacing.unitsPerDay} units/day at your ${formatINR(employeePacing.myAsp)} ASP)` : ''
                    }.`}
              </p>
            </div>
          )}

          {isManager && compliance && (
            <div className="bg-white p-5 rounded-2xl border border-stone-200 shadow-sm space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-stone-800">
                  Daily Reporting Compliance ({compliance.date})
                </h3>
                <div className="flex flex-wrap gap-2 text-xs font-semibold">
                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700">
                    Submitted: {compliance.submitted.length}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-stone-100 text-stone-600">
                    Off/Closed: {compliance.off.length}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-red-50 text-red-700">
                    Pending: {compliance.pending.length}
                  </span>
                </div>
              </div>
              {compliance.pending.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  <span className="text-xs text-stone-500 mr-1">Pending FEEs:</span>
                  {compliance.pending.map((f) => (
                    <span key={f.fee_id} className="px-2.5 py-0.5 rounded-full bg-red-50 border border-red-200 text-red-700 text-xs font-medium">
                      {f.fee_name} ({f.city})
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-emerald-700 font-medium">All active FEEs have reported for {compliance.date}!</p>
              )}
            </div>
          )}

          {logs.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="bg-white p-5 rounded-2xl border border-stone-200 shadow-sm space-y-3">
                <h3 className="text-sm font-semibold text-stone-800">Pack-Mix Units Breakdown</h3>
                <div className="space-y-2">
                  {analytics.packTotals.map(([label, qty]) => (
                    <div key={label} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="font-medium text-stone-700">{label}</span>
                        <span className="font-bold text-stone-900">{qty}</span>
                      </div>
                      <div className="h-2 rounded-full bg-stone-100 overflow-hidden">
                        <div
                          className="h-full bg-stone-900 rounded-full"
                          style={{ width: `${Math.round((qty / analytics.maxPack) * 100)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-white p-5 rounded-2xl border border-stone-200 shadow-sm space-y-3">
                <h3 className="text-sm font-semibold text-stone-800">Top Fragrance Families Trialed</h3>
                {analytics.families.length === 0 ? (
                  <p className="text-xs text-stone-500">No fragrance family tags logged in this range yet.</p>
                ) : (
                  <div className="space-y-2">
                    {analytics.families.map(([cat, cnt]) => (
                      <div key={cat} className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="font-medium text-stone-700">{cat}</span>
                          <span className="font-bold text-amber-800">{cnt} report(s)</span>
                        </div>
                        <div className="h-2 rounded-full bg-amber-50 overflow-hidden">
                          <div
                            className="h-full bg-amber-600 rounded-full"
                            style={{ width: `${Math.round((cnt / analytics.maxFam) * 100)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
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
                      <td className="p-3">{l.tomorrow_outlet_label || '-'}
                        {l.counter_photo_url && (
                          <a href={l.counter_photo_url} target="_blank" rel="noreferrer" className="block text-[11px] text-emerald-700 hover:underline">
                            Counter Photo ↗
                          </a>
                        )}
                      </td>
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
