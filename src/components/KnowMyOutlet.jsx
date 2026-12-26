import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { formatDistance } from '../lib/geo';
import PerfumeLoader from './PerfumeLoader';

const ZONES = ['North', 'South', 'East', 'West', 'Central'];
const formatINR = (val) => `₹${Number(val || 0).toLocaleString('en-IN')}`;

export default function KnowMyOutlet() {
  const { profile, isManager } = useAuth();
  const [outlets, setOutlets] = useState([]);
  const [totalOutlets, setTotalOutlets] = useState(0);
  const [fees, setFees] = useState([]);
  const [search, setSearch] = useState('');
  const [zoneFilter, setZoneFilter] = useState('');
  const [selectedOutletId, setSelectedOutletId] = useState('');
  const [reports, setReports] = useState([]);
  const [loadingOutlets, setLoadingOutlets] = useState(true);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [error, setError] = useState('');
  const [copiedCoords, setCopiedCoords] = useState(false);

  useEffect(() => {
    if (!isManager) return;
    supabase
      .from('fees')
      .select('fee_id, full_name, contact, email, city, zone')
      .order('full_name')
      .then(({ data }) => {
        if (data) setFees(data);
      });
  }, [isManager]);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(async () => {
      setLoadingOutlets(true);
      setError('');

      let query = supabase
        .from('outlets')
        .select('*', { count: 'exact' })
        .order('store_name')
        .limit(100);

      if (zoneFilter) query = query.eq('zone', zoneFilter);

      const q = search.trim();
      if (q) {
        const safe = q.replace(/[,%()]/g, ' ').trim();
        if (safe) {
          query = query.or(
            `outlet_id.ilike.%${safe}%,store_name.ilike.%${safe}%,city.ilike.%${safe}%,beat_name.ilike.%${safe}%,state_name.ilike.%${safe}%,phone_number.ilike.%${safe}%`
          );
        }
      }

      const { data, count, error: outletErr } = await query;
      if (!active) return;

      if (outletErr) {
        setError(outletErr.message);
      } else {
        const list = data || [];
        setOutlets(list);
        setTotalOutlets(count ?? list.length);
        setSelectedOutletId((prev) =>
          list.some((o) => o.outlet_id === prev) ? prev : list[0]?.outlet_id || ''
        );
      }
      setLoadingOutlets(false);
    }, 200);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [search, zoneFilter, profile?.fee_id]);

  useEffect(() => {
    if (!selectedOutletId) {
      setReports([]);
      return;
    }

    async function loadOutletReports() {
      setLoadingDetails(true);
      const { data, error: repErr } = await supabase
        .from('daily_reports')
        .select('*, fees(full_name)')
        .eq('outlet_id', selectedOutletId)
        .order('report_date', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(50);

      if (repErr) setError(repErr.message);
      else setReports(data || []);
      setLoadingDetails(false);
    }

    loadOutletReports();
  }, [selectedOutletId]);

  const selectedOutlet = useMemo(
    () => outlets.find((o) => o.outlet_id === selectedOutletId) || null,
    [outlets, selectedOutletId]
  );

  const assignedFee = useMemo(() => {
    if (!selectedOutlet?.assigned_fee_id) return null;
    if (!isManager && profile?.fee_id === selectedOutlet.assigned_fee_id) return profile;
    return fees.find((f) => f.fee_id === selectedOutlet.assigned_fee_id) || null;
  }, [selectedOutlet, isManager, profile, fees]);

  const stats = useMemo(() => {
    const visitReports = reports.filter(
      (r) => r.shift_status !== 'Week Off' && r.shift_status !== 'Store Closed'
    );
    const totalSales = visitReports.reduce((s, r) => s + Number(r.sales_amount || 0), 0);
    const totalTarget = visitReports.reduce((s, r) => s + Number(r.daily_target || 0), 0);
    const totalUnits = visitReports.reduce((s, r) => s + Number(r.total_units_sold || 0), 0);
    const customers = visitReports.reduce((s, r) => s + Number(r.customers_attended || 0), 0);
    const trials = visitReports.reduce((s, r) => s + Number(r.perfume_trials_given || 0), 0);
    const staffTrained = visitReports.reduce((s, r) => s + Number(r.staff_trained || 0), 0);

    const packMix = {
      '18 ml': visitReports.reduce((s, r) => s + Number(r.units_18ml || 0), 0),
      '30 ml': visitReports.reduce((s, r) => s + Number(r.units_30ml || 0), 0),
      '75 ml': visitReports.reduce((s, r) => s + Number(r.units_75ml || 0), 0),
      '100 ml': visitReports.reduce((s, r) => s + Number(r.units_100ml || 0), 0),
      'Deo 150 ml': visitReports.reduce((s, r) => s + Number(r.units_deo_150ml || 0), 0),
      'Gift 18 ml': visitReports.reduce((s, r) => s + Number(r.units_gift_pack_18ml || 0), 0)
    };

    return {
      visits: visitReports.length,
      totalSales,
      targetPct: totalTarget > 0 ? ((totalSales / totalTarget) * 100).toFixed(1) : '0.0',
      totalUnits,
      asp: totalUnits > 0 ? Math.round(totalSales / totalUnits) : 0,
      customers,
      trials,
      trialRate: customers > 0 ? ((trials / customers) * 100).toFixed(1) : '0.0',
      staffTrained,
      packMix,
      latest: reports[0] || null
    };
  }, [reports]);

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {error && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">
          {error}
        </div>
      )}

      {/* Outlet Selection & Search Card */}
      <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900">Know My Outlet</h2>
            <p className="text-xs text-slate-500">
              Search and select an outlet to view Outlet Master details, owner contact, location, and visit history
            </p>
          </div>
          <span className="text-xs font-medium text-slate-500">
            {loadingOutlets ? 'Searching...' : `${totalOutlets.toLocaleString()} outlet(s) matched`}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <input
            type="text"
            placeholder="Search by Outlet ID, Store Name, City, Beat, State, Phone..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="sm:col-span-5 rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <select
            aria-label="Filter by Zone"
            value={zoneFilter}
            onChange={(e) => setZoneFilter(e.target.value)}
            className="sm:col-span-2 rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
          >
            <option value="">All Zones</option>
            {ZONES.map((z) => <option key={z} value={z}>{z}</option>)}
          </select>
          <select
            aria-label="Select Outlet"
            value={selectedOutletId}
            onChange={(e) => setSelectedOutletId(e.target.value)}
            className="sm:col-span-5 rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
          >
            {outlets.length === 0 ? (
              <option value="">{loadingOutlets ? 'Loading outlets...' : 'No matching outlets'}</option>
            ) : (
              outlets.map((o) => (
                <option key={o.outlet_id} value={o.outlet_id}>
                  {o.outlet_id} - {o.store_name} ({o.city})
                </option>
              ))
            )}
          </select>
        </div>
      </div>

      {!selectedOutlet ? (
        <div className="bg-white p-8 rounded-xl border border-slate-200 text-center text-sm text-slate-500">
          {loadingOutlets
            ? 'Loading outlets...'
            : 'No outlets found. Adjust your search/filter or contact your Admin to assign outlets.'}
        </div>
      ) : (
        <>
          {/* Store & Owner / Master Details */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-800">Store & Territory Details</h3>
                <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                  selectedOutlet.status === 'Active' ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'
                }`}>
                  {selectedOutlet.status}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-y-2 text-sm">
                <div className="text-slate-500 text-xs">Outlet ID</div>
                <div className="font-mono font-semibold text-slate-900">{selectedOutlet.outlet_id}</div>
                <div className="text-slate-500 text-xs">Store Name</div>
                <div className="font-medium text-slate-900">{selectedOutlet.store_name}</div>
                <div className="text-slate-500 text-xs">Outlet / Business Type</div>
                <div className="text-slate-800">
                  {[selectedOutlet.outlet_type, selectedOutlet.business_type].filter(Boolean).join(' · ') || '-'}
                </div>
                <div className="text-slate-500 text-xs">Address & Pin</div>
                <div className="text-slate-800">
                  {[selectedOutlet.address, selectedOutlet.pin_code].filter(Boolean).join(' - ') || '-'}
                </div>
                <div className="text-slate-500 text-xs">City / District / State</div>
                <div className="text-slate-800">
                  {[selectedOutlet.city, selectedOutlet.district_name, selectedOutlet.state_name].filter(Boolean).join(', ') || '-'}
                </div>
                <div className="text-slate-500 text-xs">Zone / Subzone</div>
                <div className="text-slate-800">
                  {selectedOutlet.zone}{selectedOutlet.subzone ? ` (${selectedOutlet.subzone})` : ''}
                </div>
                <div className="text-slate-500 text-xs">Beat / Area</div>
                <div className="text-slate-800">
                  {[selectedOutlet.beat_name, selectedOutlet.area].filter(Boolean).join(' · ') || '-'}
                </div>
                <div className="text-slate-500 text-xs">Distributor</div>
                <div className="text-slate-800">{selectedOutlet.distributor || '-'}</div>
              </div>
            </div>

            <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-3">
              <h3 className="text-sm font-semibold text-slate-800">Owner, Contact & Field Assignment</h3>
              <div className="flex gap-4">
                <div className="flex-1 grid grid-cols-2 gap-y-2 text-sm">
                  <div className="text-slate-500 text-xs">Owner Name</div>
                  <div className="font-medium text-slate-900">{selectedOutlet.owner_name || '-'}</div>
                  <div className="text-slate-500 text-xs">Phone / Mobile</div>
                  <div className="text-slate-800">
                    {selectedOutlet.owner_mobile || selectedOutlet.phone_number || '-'}
                  </div>
                  <div className="text-slate-500 text-xs">Email / GST No</div>
                  <div className="text-slate-800">
                    {[selectedOutlet.email, selectedOutlet.gst_no].filter(Boolean).join(' · ') || '-'}
                  </div>
                  <div className="text-slate-500 text-xs">Assigned FEE</div>
                  <div className="font-medium text-slate-900">
                    {assignedFee ? `${assignedFee.full_name} (${assignedFee.fee_id})` : selectedOutlet.assigned_fee_id || 'Unassigned'}
                  </div>
                  <div className="text-slate-500 text-xs">Master SO / Rep</div>
                  <div className="text-slate-800">{selectedOutlet.assigned_so_name || '-'}</div>
                  <div className="text-slate-500 text-xs">Last Visit (Master)</div>
                  <div className="text-slate-800">{selectedOutlet.last_visit_date || '-'}</div>
                  <div className="text-slate-500 text-xs">Last Productive</div>
                  <div className="text-slate-800">{selectedOutlet.last_productive_date || '-'}</div>
                  <div className="text-slate-500 text-xs">Last Portal Report</div>
                  <div className="text-slate-800">{stats.latest?.report_date || 'No portal visits yet'}</div>
                </div>
                {selectedOutlet.outlet_image_url && (
                  <a
                    href={selectedOutlet.outlet_image_url}
                    target="_blank"
                    rel="noreferrer"
                    className="shrink-0 hidden sm:block"
                    title="View full outlet photo"
                  >
                    <img
                      src={selectedOutlet.outlet_image_url}
                      alt={selectedOutlet.store_name}
                      className="w-24 h-24 object-cover rounded-lg border border-slate-200"
                    />
                  </a>
                )}
              </div>
            </div>
          </div>

          {/* Outlet Location & Map */}
          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-800">Outlet Location & GPS Coordinates</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {[
                    selectedOutlet.address,
                    selectedOutlet.city,
                    selectedOutlet.district_name,
                    selectedOutlet.state_name,
                    selectedOutlet.pin_code
                  ].filter(Boolean).join(', ') || 'No address recorded'}
                </p>
              </div>

              {selectedOutlet.latitude && selectedOutlet.longitude ? (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2.5 py-1 rounded-md bg-slate-100 text-slate-700 font-mono text-xs">
                    {selectedOutlet.latitude}, {selectedOutlet.longitude}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(`${selectedOutlet.latitude}, ${selectedOutlet.longitude}`);
                      setCopiedCoords(true);
                      setTimeout(() => setCopiedCoords(false), 2000);
                    }}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    {copiedCoords ? 'Copied!' : 'Copy Coordinates'}
                  </button>
                  <a
                    href={`https://www.google.com/maps?q=${selectedOutlet.latitude},${selectedOutlet.longitude}`}
                    target="_blank"
                    rel="noreferrer"
                    className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
                  >
                    Open in Google Maps
                  </a>
                  <a
                    href={`https://www.google.com/maps/dir/?api=1&destination=${selectedOutlet.latitude},${selectedOutlet.longitude}`}
                    target="_blank"
                    rel="noreferrer"
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
                  >
                    Get Directions
                  </a>
                </div>
              ) : (
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                    [selectedOutlet.store_name, selectedOutlet.address, selectedOutlet.city, selectedOutlet.state_name, selectedOutlet.pin_code]
                      .filter(Boolean)
                      .join(', ')
                  )}`}
                  target="_blank"
                  rel="noreferrer"
                  className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Search Address on Maps
                </a>
              )}
            </div>

            {selectedOutlet.latitude && selectedOutlet.longitude ? (
              <div className="rounded-lg overflow-hidden border border-slate-200 bg-slate-100 h-52 sm:h-64">
                <iframe
                  title={`Map for ${selectedOutlet.store_name}`}
                  src={`https://maps.google.com/maps?q=${selectedOutlet.latitude},${selectedOutlet.longitude}&z=15&output=embed`}
                  className="w-full h-full border-0"
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                />
              </div>
            ) : (
              <div className="p-4 rounded-lg bg-slate-50 border border-slate-100 text-xs text-slate-500">
                No GPS coordinates recorded for this outlet in the Outlet Master.
              </div>
            )}
          </div>

          {/* Outlet KPIs */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {[
              ['Portal Visits Logged', stats.visits],
              ['Portal Total Sales', formatINR(stats.totalSales)],
              ['Target Achieved', `${stats.targetPct}%`],
              ['Total Units (ASP)', `${stats.totalUnits} (${formatINR(stats.asp)})`]
            ].map(([label, val]) => (
              <div key={label} className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
                <p className="text-xs text-slate-500 font-medium">{label}</p>
                <p className="text-xl font-bold text-slate-900 mt-1">{val}</p>
              </div>
            ))}
          </div>

          {/* Engagement & Pack Mix */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-3">
              <h3 className="text-sm font-semibold text-slate-800">Pack Mix Sold (Units)</h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {Object.entries(stats.packMix).map(([label, qty]) => (
                  <div key={label} className="bg-slate-50 rounded-lg p-2.5 text-center border border-slate-100">
                    <div className="text-[11px] text-slate-500">{label}</div>
                    <div className="text-base font-bold text-slate-900">{qty}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-3">
              <h3 className="text-sm font-semibold text-slate-800">Customer & Training Summary</h3>
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-slate-50 rounded-lg p-3 border border-slate-100">
                  <div className="text-xs text-slate-500">Customers Attended</div>
                  <div className="text-lg font-bold text-slate-900">{stats.customers}</div>
                </div>
                <div className="bg-slate-50 rounded-lg p-3 border border-slate-100">
                  <div className="text-xs text-slate-500">Perfume Trials (Rate)</div>
                  <div className="text-lg font-bold text-slate-900">{stats.trials} ({stats.trialRate}%)</div>
                </div>
                <div className="bg-slate-50 rounded-lg p-3 border border-slate-100">
                  <div className="text-xs text-slate-500">Total Staff Trained</div>
                  <div className="text-lg font-bold text-slate-900">{stats.staffTrained}</div>
                </div>
                <div className="bg-slate-50 rounded-lg p-3 border border-slate-100">
                  <div className="text-xs text-slate-500">Latest Next Focus</div>
                  <div className="text-xs font-medium text-slate-800 mt-1 truncate">
                    {stats.latest?.tomorrow_focus || '-'}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Visit History */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
            <div className="p-4 border-b border-slate-100 font-semibold text-sm text-slate-800">
              Recent Portal Visits at {selectedOutlet.store_name}
            </div>
            {loadingDetails ? (
              <PerfumeLoader label="Loading outlet scent & visit history..." />
            ) : reports.length === 0 ? (
              <p className="p-6 text-center text-sm text-slate-500">
                No portal reports have been submitted for this outlet yet.
              </p>
            ) : (
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 text-xs text-slate-600 uppercase">
                  <tr>
                    <th className="p-3">Date</th>
                    <th className="p-3">FEE</th>
                    <th className="p-3">Shift</th>
                    <th className="p-3">Timings</th>
                    <th className="p-3">Submission Location</th>
                    <th className="p-3 text-right">Sales</th>
                    <th className="p-3 text-right">Units</th>
                    <th className="p-3">Variant Breakdown</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {reports.map((r) => (
                    <tr key={r.id}>
                      <td className="p-3 whitespace-nowrap">{r.report_date}</td>
                      <td className="p-3">{r.fees?.full_name || r.fee_id}</td>
                      <td className="p-3">{r.shift_status}</td>
                      <td className="p-3 whitespace-nowrap text-xs text-slate-600">
                        {r.in_time ? `${r.in_time} – ${r.out_time || ''}` : '-'}
                      </td>
                      <td className="p-3 text-xs">
                        <span className={`inline-block px-2 py-0.5 rounded-full font-medium ${
                          r.location_status === 'In Outlet'
                            ? 'bg-emerald-50 text-emerald-700'
                            : r.location_status === 'Outside Outlet'
                              ? 'bg-amber-50 text-amber-700'
                              : 'bg-slate-100 text-slate-600'
                        }`}>
                          {r.location_status || 'Location Unavailable'}
                          {r.distance_from_outlet_m !== null && r.distance_from_outlet_m !== undefined
                            ? ` (${formatDistance(Number(r.distance_from_outlet_m))})`
                            : ''}
                        </span>
                        {r.submitted_at && (
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {new Date(r.submitted_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </div>
                        )}
                      </td>
                      <td className="p-3 text-right">{formatINR(r.sales_amount)}</td>
                      <td className="p-3 text-right">{r.total_units_sold}</td>
                      <td className="p-3 text-xs text-slate-600 max-w-xs truncate">
                        {r.variant_breakdown || '-'}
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
