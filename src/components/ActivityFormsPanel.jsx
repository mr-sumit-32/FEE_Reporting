import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import PerfumeLoader from './PerfumeLoader';
import { buildActivitySummary, getWhatsAppUrl } from '../lib/whatsappSummary';

export default function ActivityFormsPanel() {
  const { profile } = useAuth();
  const [forms, setForms] = useState([]);
  const [outlets, setOutlets] = useState([]);
  const [myResponses, setMyResponses] = useState([]);
  const [selectedForm, setSelectedForm] = useState(null);
  const [outletId, setOutletId] = useState('');
  const [answers, setAnswers] = useState({});
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [status, setStatus] = useState({ type: '', message: '' });
  const [waSummary, setWaSummary] = useState('');
  const [copiedWa, setCopiedWa] = useState(false);

  const loadData = async () => {
    setLoading(true);
    let formsQuery = supabase
      .from('activity_forms')
      .select('*')
      .eq('is_active', true)
      .order('created_at', { ascending: false });

    if (profile?.zone) {
      formsQuery = formsQuery.in('target_zone', ['All', profile.zone]);
    }

    const [formRes, outletRes, respRes] = await Promise.all([
      formsQuery,
      supabase.from('outlets').select('outlet_id, store_name, city').eq('status', 'Active').order('store_name'),
      supabase
        .from('activity_responses')
        .select('*, activity_forms(title)')
        .order('submitted_at', { ascending: false })
        .limit(20)
    ]);

    const activeForms = formRes.data || [];
    setForms(activeForms);
    setOutlets(outletRes.data || []);
    setMyResponses(respRes.data || []);
    if (activeForms.length > 0 && !selectedForm) {
      setSelectedForm(activeForms[0]);
    }
    setLoading(false);
  };

  useEffect(() => {
    loadData();
  }, [profile?.fee_id]);

  const handleSelectForm = (f) => {
    setSelectedForm(f);
    setAnswers({});
    setOutletId('');
    setStatus({ type: '', message: '' });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!selectedForm || !profile?.fee_id) return;

    for (const field of selectedForm.fields || []) {
      if (field.required) {
        const val = answers[field.id];
        if (val === undefined || val === '' || val === false) {
          setStatus({ type: 'error', message: `Please complete "${field.label}".` });
          return;
        }
      }
    }

    setSubmitting(true);
    setStatus({ type: '', message: '' });

    const { error } = await supabase.from('activity_responses').insert([{
      form_id: selectedForm.id,
      fee_id: profile.fee_id,
      outlet_id: outletId || null,
      responses: answers
    }]);

    setSubmitting(false);
    if (error) {
      setStatus({ type: 'error', message: error.message });
      return;
    }

    const selectedOutletObj = outlets.find((o) => o.outlet_id === outletId);
    const summaryText = buildActivitySummary({
      formTitle: selectedForm.title,
      employeeName: profile.full_name || profile.fee_id,
      outletLabel: selectedOutletObj ? `${selectedOutletObj.store_name} (${selectedOutletObj.outlet_id})` : 'General',
      fields: selectedForm.fields,
      answers
    });

    setAnswers({});
    setOutletId('');
    setWaSummary(summaryText);
    setCopiedWa(false);
    setStatus({ type: 'success', message: `Activity "${selectedForm.title}" submitted!` });
    loadData();
  };

  if (loading) {
    return <PerfumeLoader label="Loading brand activities..." />;
  }

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="bg-white p-5 rounded-2xl border border-stone-200 shadow-sm">
        <span className="text-[11px] uppercase tracking-widest text-amber-700 font-semibold">
          Brand Campaigns & Audits
        </span>
        <h2 className="text-lg font-bold text-stone-900 mt-0.5">Activity Forms</h2>
        <p className="text-xs text-stone-500">
          Select an active campaign or sampling activity below to submit your field update
        </p>
      </div>

      {forms.length === 0 ? (
        <div className="bg-white p-8 rounded-2xl border border-stone-200 text-center text-sm text-stone-500">
          No active activity forms right now. Check back later or watch the Announcement Board.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
          {/* Forms List */}
          <div className="md:col-span-4 space-y-2.5">
            {forms.map((f) => {
              const active = selectedForm?.id === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => handleSelectForm(f)}
                  className={`w-full text-left p-4 rounded-2xl border transition-all ${
                    active
                      ? 'bg-stone-900 text-white border-stone-900 shadow-sm'
                      : 'bg-white text-stone-800 border-stone-200 hover:bg-stone-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className={`text-[10px] font-bold uppercase ${active ? 'text-amber-300' : 'text-amber-700'}`}>
                      {f.target_zone === 'All' ? 'All Zones' : `${f.target_zone} Zone`}
                    </span>
                    {f.due_date && (
                      <span className={`text-[10px] ${active ? 'text-stone-300' : 'text-stone-400'}`}>
                        Due {f.due_date}
                      </span>
                    )}
                  </div>
                  <div className="font-semibold text-sm mt-1">{f.title}</div>
                  {f.description && (
                    <p className={`text-xs mt-1 line-clamp-2 ${active ? 'text-stone-300' : 'text-stone-500'}`}>
                      {f.description}
                    </p>
                  )}
                </button>
              );
            })}
          </div>

          {/* Active Form */}
          {selectedForm && (
            <form
              key={selectedForm.id}
              onSubmit={handleSubmit}
              className="md:col-span-8 bg-white p-6 rounded-2xl border border-stone-200 shadow-sm space-y-4 animate-perfume-card"
            >
              <div className="border-b border-stone-100 pb-3">
                <h3 className="text-base font-bold text-stone-900">{selectedForm.title}</h3>
                {selectedForm.description && (
                  <p className="text-xs text-stone-500 mt-1">{selectedForm.description}</p>
                )}
              </div>

              <label className="block text-xs font-semibold text-stone-700">
                Outlet (Optional)
                <select
                  value={outletId}
                  onChange={(e) => setOutletId(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm bg-white"
                >
                  <option value="">General / No specific outlet</option>
                  {outlets.map((o) => (
                    <option key={o.outlet_id} value={o.outlet_id}>
                      {o.outlet_id} - {o.store_name} ({o.city})
                    </option>
                  ))}
                </select>
              </label>

              {(selectedForm.fields || []).map((field) => (
                <div key={field.id}>
                  {field.type === 'checkbox' ? (
                    <label className="flex items-center gap-2.5 text-sm font-medium text-stone-800 bg-stone-50 p-3 rounded-xl border border-stone-200">
                      <input
                        type="checkbox"
                        checked={Boolean(answers[field.id])}
                        onChange={(e) => setAnswers({ ...answers, [field.id]: e.target.checked })}
                      />
                      <span>
                        {field.label}
                        {field.required && <span className="text-red-500 ml-1">*</span>}
                      </span>
                    </label>
                  ) : field.type === 'select' ? (
                    <label className="block text-xs font-semibold text-stone-700">
                      {field.label} {field.required && '*'}
                      <select
                        value={answers[field.id] || ''}
                        onChange={(e) => setAnswers({ ...answers, [field.id]: e.target.value })}
                        className="mt-1.5 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm bg-white"
                      >
                        <option value="">Select option</option>
                        {(field.options || []).map((opt) => (
                          <option key={opt} value={opt}>{opt}</option>
                        ))}
                      </select>
                    </label>
                  ) : (
                    <label className="block text-xs font-semibold text-stone-700">
                      {field.label} {field.required && '*'}
                      <input
                        type={field.type === 'number' ? 'number' : 'text'}
                        value={answers[field.id] ?? ''}
                        onChange={(e) => setAnswers({ ...answers, [field.id]: e.target.value })}
                        className="mt-1.5 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
                      />
                    </label>
                  )}
                </div>
              ))}

              {status.message && (
                <div
                  className={`p-3 rounded-xl text-xs font-medium border ${
                    status.type === 'success'
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-red-50 text-red-700 border-red-200'
                  }`}
                >
                  {status.message}
                </div>
              )}

              {waSummary && (
                <div className="p-4 rounded-xl bg-emerald-50/50 border border-emerald-200 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-emerald-800">WhatsApp Pre-filled Summary</span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(waSummary);
                          setCopiedWa(true);
                          setTimeout(() => setCopiedWa(false), 2000);
                        }}
                        className="px-2.5 py-1 rounded-lg border border-stone-300 bg-white text-xs font-medium text-stone-700"
                      >
                        {copiedWa ? 'Copied!' : 'Copy'}
                      </button>
                      <a
                        href={getWhatsAppUrl(waSummary)}
                        target="_blank"
                        rel="noreferrer"
                        className="px-3 py-1 rounded-lg bg-[#25D366] text-white text-xs font-bold hover:brightness-95"
                      >
                        Share on WhatsApp
                      </a>
                    </div>
                  </div>
                  <pre className="text-xs text-stone-700 bg-white p-2.5 rounded-lg border border-stone-200 whitespace-pre-wrap font-sans">
                    {waSummary}
                  </pre>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="px-6 py-2.5 rounded-xl bg-stone-900 text-amber-200 text-sm font-semibold hover:bg-stone-800 disabled:opacity-50"
              >
                {submitting ? 'Submitting...' : 'Submit Activity'}
              </button>
            </form>
          )}
        </div>
      )}

      {myResponses.length > 0 && (
        <div className="bg-white rounded-2xl border border-stone-200 shadow-sm overflow-x-auto">
          <div className="p-4 border-b border-stone-100 font-semibold text-sm text-stone-800">
            My Recent Activity Submissions
          </div>
          <table className="w-full text-sm text-left">
            <thead className="bg-stone-50 text-xs text-stone-600 uppercase">
              <tr>
                <th className="p-3">Activity</th>
                <th className="p-3">Outlet</th>
                <th className="p-3">Responses</th>
                <th className="p-3">Submitted</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {myResponses.map((r) => (
                <tr key={r.id}>
                  <td className="p-3 font-medium">{r.activity_forms?.title || 'Activity'}</td>
                  <td className="p-3">{r.outlet_id || '-'}</td>
                  <td className="p-3 text-xs text-stone-600">
                    {Object.entries(r.responses || {}).map(([k, v]) => `${k}: ${v}`).join(' · ') || '-'}
                  </td>
                  <td className="p-3 text-xs text-stone-500">
                    {new Date(r.submitted_at).toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
