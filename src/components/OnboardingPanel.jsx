import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

const ZONES = ['North', 'South', 'East', 'West', 'Central'];

export default function OnboardingPanel({ onUpdated }) {
  const [fees, setFees] = useState([]);
  const [feeForm, setFeeForm] = useState({ full_name: '', contact: '', city: '', zone: 'North' });
  const [outletForm, setOutletForm] = useState({
    outlet_id: '', store_name: '', city: '', zone: 'North', assigned_fee_id: ''
  });
  const [msg, setMsg] = useState('');

  const loadFees = async () => {
    const { data } = await supabase.from('fees').select('*').order('fee_id');
    if (data) setFees(data);
  };

  useEffect(() => { loadFees(); }, []);

  const onboardFee = async (e) => {
    e.preventDefault();
    const maxNum = fees.reduce((max, f) => {
      const m = f.fee_id?.match(/(\d+)$/);
      return m ? Math.max(max, Number(m[1])) : max;
    }, 0);
    const fee_id = `FEE-${String(maxNum + 1).padStart(3, '0')}`;
    const { error } = await supabase.from('fees').insert([{ fee_id, ...feeForm, status: 'Active' }]);
    if (error) return setMsg(`Error: ${error.message}`);
    setFeeForm({ full_name: '', contact: '', city: '', zone: 'North' });
    setMsg(`FEE onboarded: ${feeForm.full_name} (${fee_id})`);
    await loadFees();
    onUpdated?.();
  };

  const onboardOutlet = async (e) => {
    e.preventDefault();
    let assignedId = outletForm.assigned_fee_id;

    if (!assignedId) {
      const activeFees = fees.filter((f) => f.status === 'Active');
      const cityMatch = activeFees.find(
        (f) => f.city.trim().toLowerCase() === outletForm.city.trim().toLowerCase()
      );
      if (cityMatch) {
        assignedId = cityMatch.fee_id;
      } else {
        const zoneMatches = activeFees.filter((f) => f.zone === outletForm.zone);
        if (zoneMatches.length === 1) assignedId = zoneMatches[0].fee_id;
      }
    }

    const { error } = await supabase.from('outlets').insert([
      { ...outletForm, assigned_fee_id: assignedId || null, status: 'Active' }
    ]);
    if (error) return setMsg(`Error: ${error.message}`);

    const assignedName = fees.find((f) => f.fee_id === assignedId)?.full_name || 'Unassigned';
    setOutletForm({ outlet_id: '', store_name: '', city: '', zone: 'North', assigned_fee_id: '' });
    setMsg(`Outlet ${outletForm.outlet_id} saved → Assigned to: ${assignedName}`);
    onUpdated?.();
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {msg && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm font-medium">
          {msg}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <form onSubmit={onboardFee} className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-3">
          <h2 className="text-base font-semibold text-blue-700">Onboard New FEE</h2>
          <input required placeholder="Full Name" value={feeForm.full_name}
            onChange={(e) => setFeeForm({ ...feeForm, full_name: e.target.value })}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          <input required placeholder="Phone or Email" value={feeForm.contact}
            onChange={(e) => setFeeForm({ ...feeForm, contact: e.target.value })}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          <div className="grid grid-cols-2 gap-2">
            <input required placeholder="City" value={feeForm.city}
              onChange={(e) => setFeeForm({ ...feeForm, city: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            <select value={feeForm.zone}
              onChange={(e) => setFeeForm({ ...feeForm, zone: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
              {ZONES.map((z) => <option key={z}>{z}</option>)}
            </select>
          </div>
          <button type="submit" className="w-full py-2.5 rounded-lg bg-blue-600 text-white text-sm font-semibold">
            Save FEE
          </button>
        </form>

        <form onSubmit={onboardOutlet} className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-3">
          <h2 className="text-base font-semibold text-emerald-700">Onboard New Outlet</h2>
          <input required placeholder="Outlet ID (e.g., 4392)" value={outletForm.outlet_id}
            onChange={(e) => setOutletForm({ ...outletForm, outlet_id: e.target.value })}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          <input required placeholder="Store Name" value={outletForm.store_name}
            onChange={(e) => setOutletForm({ ...outletForm, store_name: e.target.value })}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          <div className="grid grid-cols-2 gap-2">
            <input required placeholder="City" value={outletForm.city}
              onChange={(e) => setOutletForm({ ...outletForm, city: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            <select value={outletForm.zone}
              onChange={(e) => setOutletForm({ ...outletForm, zone: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
              {ZONES.map((z) => <option key={z}>{z}</option>)}
            </select>
          </div>
          <select value={outletForm.assigned_fee_id}
            onChange={(e) => setOutletForm({ ...outletForm, assigned_fee_id: e.target.value })}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
            <option value="">Auto-assign by City / Zone</option>
            {fees.filter((f) => f.status === 'Active').map((f) => (
              <option key={f.fee_id} value={f.fee_id}>
                {f.full_name} ({f.city})
              </option>
            ))}
          </select>
          <button type="submit" className="w-full py-2.5 rounded-lg bg-emerald-600 text-white text-sm font-semibold">
            Save Outlet
          </button>
        </form>
      </div>
    </div>
  );
}
