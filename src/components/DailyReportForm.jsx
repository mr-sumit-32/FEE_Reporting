import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { evaluateOutletLocation, formatDistance, getBrowserLocation } from '../lib/geo';
import { buildEveningReportSummary, getWhatsAppUrl } from '../lib/whatsappSummary';
import { DEFAULT_REPORT_CARDS, fetchDailyReportConfig } from '../lib/dailyReportConfig';

const DRAFT_KEY = 'fee_daily_report_draft_v1';

const SECTIONS = [
  { id: 0, title: 'Shift & Location', subtitle: 'Attendance, store & GPS verification' },
  { id: 1, title: 'Staff Training', subtitle: 'Fragrance notes, pitch & knowledge lift' },
  { id: 2, title: 'Customer Trials', subtitle: 'Walk-ins, scent trials & consultations' },
  { id: 3, title: 'Sales & Pack Mix', subtitle: 'Bottle & deo units, variants & revenue' },
  { id: 4, title: 'LMS & Next Plan', subtitle: 'Learning progress & tomorrow’s focus' }
];

const initialForm = {
  report_date: new Date().toISOString().slice(0, 10),
  fee_id: '',
  outlet_id: '',
  other_outlet_name: '',
  shift_status: 'Regular Store Visit',
  in_time: '',
  out_time: '',
  training_conducted: true,
  staff_present: 0,
  staff_trained: 0,
  new_staff_trained: 0,
  training_duration: '30 mins',
  training_topics: [],
  live_demo_done: false,
  fragrance_categories: [],
  top_3_products: '',
  knowledge_before: 3,
  knowledge_after: 4,
  staff_knowledge_gaps: '',
  customers_attended: 0,
  perfume_trials_given: 0,
  consultations_conducted: 0,
  positive_feedback: [],
  customer_objections: [],
  feedback_notes: '',
  units_18ml: 0,
  units_30ml: 0,
  units_75ml: 0,
  units_100ml: 0,
  units_deo_150ml: 0,
  units_gift_pack_18ml: 0,
  variant_breakdown: '',
  sales_amount: 0,
  daily_target: 0,
  mtd_achievement: 0,
  best_selling_category: '18ml',
  best_selling_variant: '',
  stock_movement: 'Moderate',
  lms_completed_today: 0,
  lms_pending_total: 0,
  lms_status: 'On Track',
  confidence_rating: 4,
  taught_well_today: '',
  learned_today: '',
  improvement_areas: [],
  operational_challenges: [],
  support_required: '',
  tomorrow_outlet_label: '',
  tomorrow_focus: '',
  checkin_at: null,
  checkin_latitude: null,
  checkin_longitude: null,
  checkout_at: null,
  tester_status: 'All Good',
  testers_needing_refill: '',
  counter_display_status: 'Well Merchandised',
  counter_photo_url: '',
  custom_fields: {}
};

export default function DailyReportForm({ onSubmitted }) {
  const { profile, isManager } = useAuth();
  const draftKey = `${DRAFT_KEY}_${profile?.fee_id || 'anon'}`;
  const [fees, setFees] = useState([]);
  const [outlets, setOutlets] = useState([]);
  const [reportCards, setReportCards] = useState(DEFAULT_REPORT_CARDS);
  const [activeCard, setActiveCard] = useState(0);
  const [form, setForm] = useState(() => {
    try {
      const saved = localStorage.getItem(draftKey);
      const parsed = saved ? JSON.parse(saved) : {};
      return {
        ...initialForm,
        ...parsed,
        fee_id: !isManager && profile?.fee_id ? profile.fee_id : parsed.fee_id || profile?.fee_id || ''
      };
    } catch {
      return { ...initialForm, fee_id: profile?.fee_id || '' };
    }
  });
  const [status, setStatus] = useState({ type: '', message: '' });
  const [submittedSummary, setSubmittedSummary] = useState('');
  const [copiedWa, setCopiedWa] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [gps, setGps] = useState(null);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [editingReportId, setEditingReportId] = useState(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [mtdPriorSales, setMtdPriorSales] = useState(0);

  const captureGps = useCallback(async () => {
    setGpsLoading(true);
    const pos = await getBrowserLocation();
    setGps(pos);
    setGpsLoading(false);
    return pos;
  }, []);

  useEffect(() => {
    captureGps();
  }, [captureGps]);

  useEffect(() => {
    if (!isManager && profile?.fee_id && form.fee_id !== profile.fee_id) {
      setForm((prev) => ({ ...prev, fee_id: profile.fee_id }));
    }
  }, [isManager, profile?.fee_id, form.fee_id]);

  const isOffDay = form.shift_status === 'Week Off' || form.shift_status === 'Store Closed';

  // Auto-fill daily target & check if report already exists for date+fee+outlet
  useEffect(() => {
    if (!form.fee_id || !form.report_date) return;
    const activeFee =
      profile?.fee_id === form.fee_id ? profile : fees.find((f) => f.fee_id === form.fee_id);

    async function checkExistingAndTarget() {
      const monthStart = `${form.report_date.slice(0, 7)}-01`;
      const targetOutletId = isOffDay || !form.outlet_id || form.outlet_id === 'OTHER' ? null : form.outlet_id;
      let q = supabase
        .from('daily_reports')
        .select('*')
        .eq('report_date', form.report_date)
        .eq('fee_id', form.fee_id);

      q = targetOutletId ? q.eq('outlet_id', targetOutletId) : q.is('outlet_id', null);
      const [{ data: existing }, { data: monthReports }] = await Promise.all([
        q.maybeSingle(),
        supabase
          .from('daily_reports')
          .select('id, sales_amount')
          .eq('fee_id', form.fee_id)
          .gte('report_date', monthStart)
          .lte('report_date', form.report_date)
      ]);

      const priorSum = (monthReports || [])
        .filter((r) => !existing || r.id !== existing.id)
        .reduce((s, r) => s + Number(r.sales_amount || 0), 0);
      setMtdPriorSales(priorSum);

      if (existing) {
        setEditingReportId(existing.id);
        setForm((prev) => ({
          ...prev,
          shift_status: existing.shift_status || prev.shift_status,
          in_time: existing.in_time ? existing.in_time.slice(0, 5) : '',
          out_time: existing.out_time ? existing.out_time.slice(0, 5) : '',
          training_conducted: existing.training_conducted ?? true,
          staff_present: existing.staff_present ?? 0,
          staff_trained: existing.staff_trained ?? 0,
          new_staff_trained: existing.new_staff_trained ?? 0,
          training_topics: existing.training_topics || [],
          fragrance_categories: existing.fragrance_categories || [],
          knowledge_before: existing.knowledge_before ?? 3,
          knowledge_after: existing.knowledge_after ?? 4,
          customers_attended: existing.customers_attended ?? 0,
          perfume_trials_given: existing.perfume_trials_given ?? 0,
          consultations_conducted: existing.consultations_conducted ?? 0,
          feedback_notes: existing.feedback_notes || '',
          units_18ml: existing.units_18ml ?? 0,
          units_30ml: existing.units_30ml ?? 0,
          units_75ml: existing.units_75ml ?? 0,
          units_100ml: existing.units_100ml ?? 0,
          units_deo_150ml: existing.units_deo_150ml ?? 0,
          units_gift_pack_18ml: existing.units_gift_pack_18ml ?? 0,
          variant_breakdown: existing.variant_breakdown || '',
          sales_amount: existing.sales_amount ?? 0,
          daily_target: existing.daily_target ?? 0,
          mtd_achievement: existing.mtd_achievement ?? 0,
          lms_completed_today: existing.lms_completed_today ?? 0,
          lms_pending_total: existing.lms_pending_total ?? 0,
          confidence_rating: existing.confidence_rating ?? 4,
          tomorrow_outlet_label: existing.tomorrow_outlet_label || '',
          tomorrow_focus: existing.tomorrow_focus || '',
          checkin_at: existing.checkin_at || null,
          checkin_latitude: existing.checkin_latitude || null,
          checkin_longitude: existing.checkin_longitude || null,
          checkout_at: existing.checkout_at || null,
          tester_status: existing.tester_status || 'All Good',
          testers_needing_refill: existing.testers_needing_refill || '',
          counter_display_status: existing.counter_display_status || 'Well Merchandised',
          counter_photo_url: existing.counter_photo_url || '',
          custom_fields: existing.custom_fields || {}
        }));
      } else {
        setEditingReportId(null);
        const monthlyTarget = Number(activeFee?.monthly_target || 0);
        const defaultDaily = Number(activeFee?.daily_target_default || 0) || (monthlyTarget > 0 ? Math.round(monthlyTarget / 26) : 0);
        const d = new Date(`${form.report_date}T00:00:00`);
        const daysInMonth = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
        const daysLeft = Math.max(1, daysInMonth - d.getDate() + 1);
        const suggestedDaily =
          monthlyTarget > 0
            ? Math.max(0, Math.ceil((monthlyTarget - priorSum) / daysLeft))
            : defaultDaily;

        if (suggestedDaily > 0) {
          setForm((prev) =>
            Number(prev.daily_target) === 0
              ? { ...prev, daily_target: suggestedDaily }
              : prev
          );
        }
      }
    }

    if (isOffDay || form.outlet_id) {
      checkExistingAndTarget();
    }
  }, [form.report_date, form.fee_id, form.outlet_id, isOffDay, profile, fees]);

  useEffect(() => {
    async function loadMasters() {
      const [feeRes, outletRes, cfgCards] = await Promise.all([
        supabase.from('fees').select('*').eq('status', 'Active').eq('role', 'fee').order('full_name'),
        supabase.from('outlets').select('*').eq('status', 'Active').order('store_name'),
        fetchDailyReportConfig(supabase)
      ]);
      if (feeRes.data) setFees(feeRes.data);
      if (outletRes.data) setOutlets(outletRes.data);
      setReportCards(cfgCards);
    }
    loadMasters();
  }, []);

  useEffect(() => {
    localStorage.setItem(draftKey, JSON.stringify(form));
  }, [form, draftKey]);

  const assignedOutlets = useMemo(() => {
    if (!form.fee_id) return [];
    return outlets.filter((o) => o.assigned_fee_id === form.fee_id);
  }, [outlets, form.fee_id]);

  const totalUnits =
    Number(form.units_18ml || 0) +
    Number(form.units_30ml || 0) +
    Number(form.units_75ml || 0) +
    Number(form.units_100ml || 0) +
    Number(form.units_deo_150ml || 0) +
    Number(form.units_gift_pack_18ml || 0);


  const selectedOutletObj = useMemo(
    () => outlets.find((o) => o.outlet_id === form.outlet_id) || null,
    [outlets, form.outlet_id]
  );

  const liveLocationCheck = useMemo(
    () => evaluateOutletLocation(gps, selectedOutletObj),
    [gps, selectedOutletObj]
  );

  const handleCheckInNow = async () => {
    const pos = gps || (await captureGps());
    const now = new Date();
    const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    setForm((prev) => ({
      ...prev,
      in_time: hhmm,
      checkin_at: now.toISOString(),
      checkin_latitude: pos?.latitude ?? null,
      checkin_longitude: pos?.longitude ?? null
    }));
  };

  const handleCheckOutNow = () => {
    const now = new Date();
    const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    setForm((prev) => ({
      ...prev,
      out_time: hhmm,
      checkout_at: now.toISOString()
    }));
  };

  const handleCounterPhotoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !form.fee_id) return;
    setUploadingPhoto(true);
    const ext = file.name.split('.').pop() || 'jpg';
    const path = `${form.fee_id}/${form.report_date}_${Date.now()}.${ext}`;
    const { error: upErr } = await supabase.storage
      .from('counter-photos')
      .upload(path, file, { upsert: true });

    if (upErr) {
      setUploadingPhoto(false);
      setStatus({ type: 'error', message: `Photo upload failed: ${upErr.message}` });
      return;
    }

    const { data: pub } = supabase.storage.from('counter-photos').getPublicUrl(path);
    setField('counter_photo_url', pub?.publicUrl || '');
    setUploadingPhoto(false);
  };

  const activeFeeObj = useMemo(
    () => (profile?.fee_id === form.fee_id ? profile : fees.find((f) => f.fee_id === form.fee_id)),
    [profile, fees, form.fee_id]
  );

  const targetCoaching = useMemo(() => {
    const monthly = Number(activeFeeObj?.monthly_target || 0);
    if (monthly <= 0) return null;
    const d = new Date(`${form.report_date || new Date().toISOString().slice(0, 10)}T00:00:00`);
    const daysInMonth = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    const daysLeft = Math.max(1, daysInMonth - d.getDate() + 1);
    const mtdWithToday = mtdPriorSales + Number(form.sales_amount || 0);
    const remainingBeforeToday = Math.max(0, monthly - mtdPriorSales);
    const requiredPerDay = Math.ceil(remainingBeforeToday / daysLeft);
    return {
      monthly,
      mtdWithToday,
      remainingAfterToday: Math.max(0, monthly - mtdWithToday),
      daysLeft,
      requiredPerDay
    };
  }, [activeFeeObj, form.report_date, form.sales_amount, mtdPriorSales]);

  const setField = (key, value) => setForm((prev) => ({ ...prev, [key]: value }));

  const setCustomField = (key, value) =>
    setForm((prev) => ({
      ...prev,
      custom_fields: { ...(prev.custom_fields || {}), [key]: value }
    }));

  const enabledCards = useMemo(
    () => reportCards.filter((c) => c.enabled !== false),
    [reportCards]
  );

  const currentCard = enabledCards[activeCard] || enabledCards[0] || DEFAULT_REPORT_CARDS[0];

  const getFieldMeta = (card, key, fallbackLabel, fallbackReq = false) => {
    const f = card?.fields?.find((x) => x.key === key);
    return {
      label: f?.label || fallbackLabel,
      required: f ? Boolean(f.required) : fallbackReq,
      enabled: f ? f.enabled !== false : true
    };
  };

  const toggleMulti = (key, option) => {
    setForm((prev) => {
      const exists = prev[key].includes(option);
      return {
        ...prev,
        [key]: exists ? prev[key].filter((x) => x !== option) : [...prev[key], option]
      };
    });
  };

  const validateBeforeSubmit = () => {
    if (!form.report_date || !form.fee_id) {
      setActiveCard(0);
      return 'Please select Report Date and FEE.';
    }
    if (isOffDay) return null;

    for (let idx = 0; idx < enabledCards.length; idx++) {
      const card = enabledCards[idx];
      for (const f of card.fields || []) {
        if (f.enabled === false || !f.required) continue;
        if (card.id === 'staff_training' && !form.training_conducted && f.is_core) continue;

        const val = f.is_core ? form[f.key] : (form.custom_fields || {})[f.key];
        const isEmpty =
          val === undefined ||
          val === null ||
          val === '' ||
          val === false ||
          (Array.isArray(val) && val.length === 0);

        if (isEmpty) {
          setActiveCard(idx);
          return `Please complete required field "${f.label}" in Card 0${idx + 1} (${card.title}).`;
        }
      }

      if (card.id === 'shift_location' && form.outlet_id === 'OTHER' && !form.other_outlet_name.trim()) {
        setActiveCard(idx);
        return 'Please enter the Other Outlet ID & Store Name in Card 01.';
      }
    }
    return null;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const validationErr = validateBeforeSubmit();
    if (validationErr) {
      setStatus({ type: 'error', message: validationErr });
      return;
    }

    setSubmitting(true);
    setStatus({ type: '', message: '' });

    const selectedOutlet = outlets.find((o) => o.outlet_id === form.outlet_id);
    const activeGps = isOffDay ? gps : (gps || (await captureGps()));
    const locEval = evaluateOutletLocation(activeGps, selectedOutlet);
    const submittedAt = new Date().toISOString();

    const outletLabel =
      form.outlet_id === 'OTHER'
        ? `Other: ${form.other_outlet_name}`
        : selectedOutlet
          ? `${selectedOutlet.outlet_id} - ${selectedOutlet.store_name} (${selectedOutlet.city})`
          : isOffDay
            ? form.shift_status
            : '';

    const payload = {
      report_date: form.report_date,
      fee_id: form.fee_id,
      outlet_id: form.outlet_id === 'OTHER' || !form.outlet_id ? null : form.outlet_id,
      outlet_label_snapshot: outletLabel,
      shift_status: form.shift_status,
      in_time: isOffDay ? null : form.in_time || null,
      out_time: isOffDay ? null : form.out_time || null,
      training_conducted: isOffDay ? false : form.training_conducted,
      staff_present: isOffDay ? 0 : Number(form.staff_present),
      staff_trained: isOffDay ? 0 : Number(form.staff_trained),
      new_staff_trained: isOffDay ? 0 : Number(form.new_staff_trained),
      training_duration: form.training_conducted ? form.training_duration : null,
      training_topics: form.training_topics,
      live_demo_done: form.live_demo_done,
      fragrance_categories: form.fragrance_categories,
      top_3_products: form.top_3_products,
      knowledge_before: form.training_conducted ? Number(form.knowledge_before) : null,
      knowledge_after: form.training_conducted ? Number(form.knowledge_after) : null,
      staff_knowledge_gaps: form.staff_knowledge_gaps,
      customers_attended: isOffDay ? 0 : Number(form.customers_attended),
      perfume_trials_given: isOffDay ? 0 : Number(form.perfume_trials_given),
      consultations_conducted: isOffDay ? 0 : Number(form.consultations_conducted),
      positive_feedback: form.positive_feedback,
      customer_objections: form.customer_objections,
      feedback_notes: form.feedback_notes,
      units_18ml: isOffDay ? 0 : Number(form.units_18ml),
      units_30ml: isOffDay ? 0 : Number(form.units_30ml),
      units_75ml: isOffDay ? 0 : Number(form.units_75ml),
      units_100ml: isOffDay ? 0 : Number(form.units_100ml),
      units_deo_150ml: isOffDay ? 0 : Number(form.units_deo_150ml),
      units_gift_pack_18ml: isOffDay ? 0 : Number(form.units_gift_pack_18ml),
      variant_breakdown: form.variant_breakdown,
      sales_amount: isOffDay ? 0 : Number(form.sales_amount),
      daily_target: isOffDay ? 0 : Number(form.daily_target),
      mtd_achievement: isOffDay ? 0 : Number(form.mtd_achievement),
      best_selling_category: isOffDay ? null : form.best_selling_category,
      best_selling_variant: form.best_selling_variant,
      stock_movement: form.stock_movement,
      lms_completed_today: Number(form.lms_completed_today),
      lms_pending_total: Number(form.lms_pending_total),
      lms_status: form.lms_status,
      confidence_rating: isOffDay ? null : Number(form.confidence_rating),
      taught_well_today: form.taught_well_today,
      learned_today: form.learned_today,
      improvement_areas: form.improvement_areas,
      operational_challenges: form.operational_challenges,
      support_required: form.support_required,
      tomorrow_outlet_label: form.tomorrow_outlet_label,
      tomorrow_focus: form.tomorrow_focus,
      checkin_at: isOffDay ? null : form.checkin_at,
      checkin_latitude: isOffDay ? null : form.checkin_latitude,
      checkin_longitude: isOffDay ? null : form.checkin_longitude,
      checkout_at: isOffDay ? null : form.checkout_at,
      tester_status: isOffDay ? null : form.tester_status,
      testers_needing_refill: isOffDay ? null : form.testers_needing_refill,
      counter_display_status: isOffDay ? null : form.counter_display_status,
      counter_photo_url: isOffDay ? null : form.counter_photo_url || null,
      custom_fields: form.custom_fields || {},
      submitted_at: submittedAt,
      submit_latitude: activeGps?.latitude ?? null,
      submit_longitude: activeGps?.longitude ?? null,
      submit_accuracy_m: activeGps?.accuracy ?? null,
      distance_from_outlet_m: locEval.distanceMeters,
      location_status: locEval.status
    };

    const { error } = editingReportId
      ? await supabase.from('daily_reports').update(payload).eq('id', editingReportId)
      : await supabase.from('daily_reports').insert([payload]);
    setSubmitting(false);

    if (error) {
      setStatus({ type: 'error', message: error.message });
      return;
    }

    const empName =
      profile?.fee_id === form.fee_id
        ? profile.full_name
        : fees.find((f) => f.fee_id === form.fee_id)?.full_name || form.fee_id;
    const storeDisplay =
      form.outlet_id === 'OTHER'
        ? form.other_outlet_name
        : selectedOutlet?.store_name || outletLabel;

    const waText = buildEveningReportSummary({
      payload,
      employeeName: empName,
      storeName: storeDisplay
    });

    localStorage.removeItem(draftKey);
    setForm({
      ...initialForm,
      report_date: form.report_date,
      fee_id: !isManager && profile?.fee_id ? profile.fee_id : ''
    });
    setActiveCard(0);
    setSubmittedSummary(waText);
    setCopiedWa(false);
    setStatus({
      type: 'success',
      message: editingReportId
        ? 'Daily Fragrance Experience report updated!'
        : 'Daily Fragrance Experience report submitted!'
    });
    setEditingReportId(null);
  };

  const renderCustomFields = (card) => {
    const customList = (card?.fields || []).filter((f) => !f.is_core && f.enabled !== false);
    if (customList.length === 0) return null;
    return (
      <div className="space-y-3 pt-2 border-t border-stone-100">
        {customList.map((f) => {
          const val = (form.custom_fields || {})[f.key];
          if (f.type === 'checkbox') {
            return (
              <label key={f.key} className="flex items-center gap-2.5 text-sm font-medium text-stone-800 bg-stone-50 p-3 rounded-xl border border-stone-200">
                <input
                  type="checkbox"
                  checked={Boolean(val)}
                  onChange={(e) => setCustomField(f.key, e.target.checked)}
                />
                <span>{f.label}{f.required ? ' *' : ''}</span>
              </label>
            );
          }
          if (f.type === 'select') {
            return (
              <label key={f.key} className="block text-xs font-semibold text-stone-700">
                {f.label}{f.required ? ' *' : ''}
                <select
                  value={val || ''}
                  onChange={(e) => setCustomField(f.key, e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-stone-300 px-3 py-2.5 text-sm bg-white"
                >
                  <option value="">Select option</option>
                  {(f.options || []).map((opt) => (
                    <option key={opt} value={opt}>{opt}</option>
                  ))}
                </select>
              </label>
            );
          }
          if (f.type === 'textarea') {
            return (
              <label key={f.key} className="block text-xs font-semibold text-stone-700">
                {f.label}{f.required ? ' *' : ''}
                <textarea
                  rows={2}
                  value={val || ''}
                  onChange={(e) => setCustomField(f.key, e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-stone-300 px-3 py-2.5 text-sm"
                />
              </label>
            );
          }
          return (
            <label key={f.key} className="block text-xs font-semibold text-stone-700">
              {f.label}{f.required ? ' *' : ''}
              <input
                type={f.type === 'number' ? 'number' : 'text'}
                value={val ?? ''}
                onChange={(e) => setCustomField(f.key, e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-stone-300 px-3 py-2.5 text-sm"
              />
            </label>
          );
        })}
      </div>
    );
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-5 max-w-3xl mx-auto">
      {/* Fragrance Experience Header & Card Selector */}
      <div className="bg-white p-5 rounded-2xl border border-stone-200 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="text-[11px] uppercase tracking-widest text-amber-700 font-semibold">
              Fragrance Experience Expert · Daily Log
            </span>
            <h2 className="text-lg font-bold text-stone-900 mt-0.5">
              {isOffDay ? enabledCards[0]?.title : currentCard?.title}
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold px-3 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
              {totalUnits} Units Logged
            </span>
            {!isOffDay && (
              <span className="text-xs font-medium text-stone-500">
                Card {activeCard + 1} of {enabledCards.length}
              </span>
            )}
          </div>
        </div>

        {!isOffDay && (
          <div className="flex sm:grid sm:grid-cols-5 gap-2 overflow-x-auto no-scrollbar pb-1">
            {enabledCards.map((s, idx) => {
              const isCurrent = activeCard === idx;
              const isCompleted = idx < activeCard;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => { setActiveCard(idx); setStatus({ type: '', message: '' }); }}
                  className={`min-w-[120px] sm:min-w-0 shrink-0 p-2.5 sm:p-2 rounded-xl text-left border transition-all ${
                    isCurrent
                      ? 'bg-stone-900 text-white border-stone-900 shadow-sm'
                      : isCompleted
                        ? 'bg-amber-50/70 text-stone-800 border-amber-200 hover:bg-amber-50'
                        : 'bg-stone-50 text-stone-500 border-stone-200 hover:bg-stone-100'
                  }`}
                >
                  <div className={`text-[10px] font-bold uppercase ${isCurrent ? 'text-amber-300' : 'text-stone-400'}`}>
                    0{idx + 1}
                  </div>
                  <div className="text-xs font-semibold truncate mt-0.5">{s.title}</div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* CARD 1: SHIFT & LOCATION */}
      {(currentCard?.id === 'shift_location' || isOffDay) && (
        <section key="card-shift" className="animate-perfume-card bg-white p-6 rounded-2xl border border-stone-200 shadow-sm space-y-5">
          <div className="border-b border-stone-100 pb-3">
            <span className="text-[11px] uppercase tracking-wider text-amber-700 font-semibold">Card 01</span>
            <h3 className="text-base font-bold text-stone-900">{enabledCards[0]?.title || 'Shift & Location'}</h3>
            <p className="text-xs text-stone-500">{enabledCards[0]?.subtitle}</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="text-xs font-semibold text-stone-700">
              Report Date *
              <input
                type="date"
                value={form.report_date}
                onChange={(e) => setField('report_date', e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-stone-300 px-3 py-2.5 text-sm bg-white"
              />
            </label>

            <label className="text-xs font-semibold text-stone-700">
              Fragrance Experience Expert *
              {isManager ? (
                <select
                  value={form.fee_id}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, fee_id: e.target.value, outlet_id: '' }))
                  }
                  className="mt-1.5 w-full rounded-xl border border-stone-300 px-3 py-2.5 text-sm bg-white"
                >
                  <option value="">Select FEE</option>
                  {fees.map((f) => (
                    <option key={f.fee_id} value={f.fee_id}>
                      {f.full_name} ({f.city} | {f.zone})
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  readOnly
                  value={profile ? `${profile.full_name} (${profile.city} | ${profile.zone})` : ''}
                  className="mt-1.5 w-full rounded-xl border border-stone-200 bg-stone-100 px-3 py-2.5 text-sm text-stone-700"
                />
              )}
            </label>

            <label className="text-xs font-semibold text-stone-700">
              Shift Status *
              <select
                value={form.shift_status}
                onChange={(e) => setField('shift_status', e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-stone-300 px-3 py-2.5 text-sm bg-white"
              >
                {['Regular Store Visit', 'Split Shift', 'Training Only', 'Store Closed', 'Week Off'].map(
                  (s) => (
                    <option key={s} value={s}>{s}</option>
                  )
                )}
              </select>
            </label>

            {!isOffDay && (
              <label className="text-xs font-semibold text-stone-700">
                Assigned Outlet *
                <select
                  disabled={!form.fee_id}
                  value={form.outlet_id}
                  onChange={(e) => setField('outlet_id', e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-stone-300 px-3 py-2.5 text-sm bg-white disabled:bg-stone-100"
                >
                  <option value="">
                    {form.fee_id ? 'Select assigned outlet' : 'Select FEE first'}
                  </option>
                  {assignedOutlets.map((o) => (
                    <option key={o.outlet_id} value={o.outlet_id}>
                      {o.outlet_id} - {o.store_name} ({o.city})
                    </option>
                  ))}
                  <option value="OTHER">Other (Specify below)</option>
                </select>
              </label>
            )}
          </div>

          {form.outlet_id === 'OTHER' && !isOffDay && (
            <input
              type="text"
              placeholder="Enter Outlet ID & Store Name"
              value={form.other_outlet_name}
              onChange={(e) => setField('other_outlet_name', e.target.value)}
              className="w-full rounded-xl border border-stone-300 px-3 py-2.5 text-sm"
            />
          )}

          {!isOffDay && (
            <div className="p-3.5 rounded-xl bg-stone-50 border border-stone-200 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-stone-700">Submission GPS:</span>
                {gpsLoading ? (
                  <span className="text-stone-500">Detecting location...</span>
                ) : gps ? (
                  <span className={`px-2.5 py-0.5 rounded-full font-semibold ${
                    liveLocationCheck.status === 'In Outlet'
                      ? 'bg-emerald-100 text-emerald-800'
                      : liveLocationCheck.status === 'Outside Outlet'
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-stone-200 text-stone-700'
                  }`}>
                    {liveLocationCheck.status}
                    {liveLocationCheck.distanceMeters !== null
                      ? ` (${formatDistance(liveLocationCheck.distanceMeters)} from outlet)`
                      : ''}
                  </span>
                ) : (
                  <span className="text-amber-700">Location permission not granted</span>
                )}
              </div>
              <button
                type="button"
                onClick={captureGps}
                disabled={gpsLoading}
                className="text-amber-700 font-semibold hover:underline disabled:opacity-50"
              >
                {gpsLoading ? 'Checking...' : 'Refresh GPS'}
              </button>
            </div>
          )}

          {editingReportId && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-medium">
              A report was already submitted for this outlet on {form.report_date}. Your changes will update that report.
            </div>
          )}

          {!isOffDay && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="text-xs font-semibold text-stone-700">
                <div className="flex items-center justify-between">
                  <span>{getFieldMeta(currentCard, 'in_time', 'In Time', true).label}{getFieldMeta(currentCard, 'in_time', 'In Time', true).required ? ' *' : ''}</span>
                  <button type="button" onClick={handleCheckInNow}
                    className="text-emerald-700 font-semibold hover:underline">
                    1-Tap Check In
                  </button>
                </div>
                <input
                  type="time"
                  value={form.in_time}
                  onChange={(e) => setField('in_time', e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-stone-300 px-3 py-2.5 text-sm"
                />
              </div>
              <div className="text-xs font-semibold text-stone-700">
                <div className="flex items-center justify-between">
                  <span>{getFieldMeta(currentCard, 'out_time', 'Out Time', true).label}{getFieldMeta(currentCard, 'out_time', 'Out Time', true).required ? ' *' : ''}</span>
                  <button type="button" onClick={handleCheckOutNow}
                    className="text-amber-700 font-semibold hover:underline">
                    1-Tap Check Out
                  </button>
                </div>
                <input
                  type="time"
                  value={form.out_time}
                  onChange={(e) => setField('out_time', e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-stone-300 px-3 py-2.5 text-sm"
                />
              </div>
            </div>
          )}
          {!isOffDay && renderCustomFields(currentCard)}
        </section>
      )}

      {/* CARD 2: STAFF TRAINING */}
      {!isOffDay && currentCard?.id === 'staff_training' && (
        <section key="card-1" className="animate-perfume-card bg-white p-6 rounded-2xl border border-stone-200 shadow-sm space-y-5">
          <div className="flex items-start justify-between gap-4 border-b border-stone-100 pb-3">
            <div>
              <span className="text-[11px] uppercase tracking-wider text-amber-700 font-semibold">Card 0{activeCard + 1}</span>
              <h3 className="text-base font-bold text-stone-900">{currentCard.title}</h3>
              <p className="text-xs text-stone-500">{currentCard.subtitle}</p>
            </div>
            <label className="flex items-center gap-2 text-xs font-semibold text-stone-700 bg-stone-50 px-3 py-2 rounded-xl border border-stone-200">
              <input
                type="checkbox"
                checked={form.training_conducted}
                onChange={(e) => setField('training_conducted', e.target.checked)}
              />
              Training conducted
            </label>
          </div>

          {form.training_conducted ? (
            <div className="space-y-5">
              {targetCoaching && (
            <div className="p-3.5 rounded-xl bg-amber-50/80 border border-amber-200 text-xs space-y-1">
              <div className="font-bold text-amber-900">
                Monthly Target Coaching: ₹{targetCoaching.monthly.toLocaleString('en-IN')}
              </div>
              <p className="text-amber-800">
                {targetCoaching.remainingAfterToday === 0
                  ? 'Monthly target achieved! Great work.'
                  : `Aim for ₹${targetCoaching.requiredPerDay.toLocaleString('en-IN')}/day across the ${targetCoaching.daysLeft} day(s) left this month (Remaining after today: ₹${targetCoaching.remainingAfterToday.toLocaleString('en-IN')}).`}
              </p>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="text-xs font-semibold text-stone-700">
                  Staff Present
                  <input type="number" min="0" inputMode="numeric" value={form.staff_present}
                    onChange={(e) => setField('staff_present', e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-stone-300 px-3 py-2.5 text-sm" />
                </label>
                <label className="text-xs font-semibold text-stone-700">
                  Staff Trained
                  <input type="number" min="0" inputMode="numeric" value={form.staff_trained}
                    onChange={(e) => setField('staff_trained', e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-stone-300 px-3 py-2.5 text-sm" />
                </label>
                <label className="text-xs font-semibold text-stone-700">
                  New Staff
                  <input type="number" min="0" inputMode="numeric" value={form.new_staff_trained}
                    onChange={(e) => setField('new_staff_trained', e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-stone-300 px-3 py-2.5 text-sm" />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-stone-50 p-4 rounded-xl border border-stone-200">
                <label className="text-xs font-semibold text-stone-700">
                  Knowledge BEFORE (1–5): <strong className="text-amber-700 text-sm">{form.knowledge_before}</strong>
                  <input type="range" min="1" max="5" value={form.knowledge_before}
                    onChange={(e) => setField('knowledge_before', e.target.value)} className="w-full mt-2 accent-amber-600" />
                </label>
                <label className="text-xs font-semibold text-stone-700">
                  Knowledge AFTER (1–5): <strong className="text-emerald-700 text-sm">{form.knowledge_after}</strong>
                  <input type="range" min="1" max="5" value={form.knowledge_after}
                    onChange={(e) => setField('knowledge_after', e.target.value)} className="w-full mt-2 accent-emerald-600" />
                </label>
              </div>

              <div>
                <p className="text-xs font-semibold text-stone-700 mb-2">Topics Covered</p>
                <div className="flex flex-wrap gap-2">
                  {[
                    'Product Knowledge',
                    'Fragrance Notes & Ingredients',
                    'Brand Differentiation',
                    'Pitch & Recommendation Techniques',
                    'Objection Handling',
                    'Display / Merchandising'
                  ].map((topic) => (
                    <button
                      key={topic}
                      type="button"
                      onClick={() => toggleMulti('training_topics', topic)}
                      className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                        form.training_topics.includes(topic)
                          ? 'bg-stone-900 text-amber-200 border-stone-900'
                          : 'bg-stone-50 text-stone-700 border-stone-300 hover:bg-stone-100'
                      }`}
                    >
                      {topic}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <p className="text-sm text-stone-500 py-4 text-center bg-stone-50 rounded-xl border border-stone-200">
              No training conducted today. Click <strong>Next Card</strong> to continue.
            </p>
          )}
          {renderCustomFields(currentCard)}
        </section>
      )}

      {/* CARD 3: CUSTOMER TRIALS */}
      {!isOffDay && currentCard?.id === 'customer_trials' && (
        <section key="card-2" className="animate-perfume-card bg-white p-6 rounded-2xl border border-stone-200 shadow-sm space-y-5">
          <div className="border-b border-stone-100 pb-3">
            <span className="text-[11px] uppercase tracking-wider text-amber-700 font-semibold">Card 0{activeCard + 1}</span>
            <h3 className="text-base font-bold text-stone-900">{currentCard.title}</h3>
            <p className="text-xs text-stone-500">{currentCard.subtitle}</p>
          </div>

          {targetCoaching && (
            <div className="p-3.5 rounded-xl bg-amber-50/80 border border-amber-200 text-xs space-y-1">
              <div className="font-bold text-amber-900">
                Monthly Target Coaching: ₹{targetCoaching.monthly.toLocaleString('en-IN')}
              </div>
              <p className="text-amber-800">
                {targetCoaching.remainingAfterToday === 0
                  ? 'Monthly target achieved! Great work.'
                  : `Aim for ₹${targetCoaching.requiredPerDay.toLocaleString('en-IN')}/day across the ${targetCoaching.daysLeft} day(s) left this month (Remaining after today: ₹${targetCoaching.remainingAfterToday.toLocaleString('en-IN')}).`}
              </p>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {[
              ['customers_attended', 'Customers Attended'],
              ['perfume_trials_given', 'Perfume Trials Given'],
              ['consultations_conducted', 'Fragrance Consultations']
            ].map(([key, label]) => (
              <label key={key} className="text-xs font-semibold text-stone-700 bg-stone-50 p-3 rounded-xl border border-stone-200">
                {label}
                <input type="number" min="0" inputMode="numeric" value={form[key]}
                  onChange={(e) => setField(key, e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm bg-white" />
              </label>
            ))}
          </div>

          <div>
            <p className="text-xs font-semibold text-stone-700 mb-2">Fragrance Families Trialed</p>
            <div className="flex flex-wrap gap-2">
              {[
                'Woody & Oud',
                'Floral & Rose',
                'Citrus & Fresh',
                'Oriental & Amber',
                'Musky & Clean',
                'Gourmand & Sweet'
              ].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => toggleMulti('fragrance_categories', cat)}
                  className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                    form.fragrance_categories.includes(cat)
                      ? 'bg-stone-900 text-amber-200 border-stone-900'
                      : 'bg-stone-50 text-stone-700 border-stone-300 hover:bg-stone-100'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          <label className="block text-xs font-semibold text-stone-700">
            {getFieldMeta(currentCard, 'feedback_notes', 'Customer Feedback / Scent Preferences & Objections').label}
            {getFieldMeta(currentCard, 'feedback_notes', '').required ? ' *' : ''}
            <textarea
              rows={3}
              placeholder="e.g., Customers loved woody/oud notes; asked for travel-size 18ml packs..."
              value={form.feedback_notes}
              onChange={(e) => setField('feedback_notes', e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-stone-300 px-3 py-2.5 text-sm"
            />
          </label>
          {renderCustomFields(currentCard)}
        </section>
      )}

      {/* CARD 4: SALES & PACK MIX */}
      {!isOffDay && currentCard?.id === 'sales_pack_mix' && (
        <section key="card-3" className="animate-perfume-card bg-white p-6 rounded-2xl border border-stone-200 shadow-sm space-y-5">
          <div className="flex items-center justify-between border-b border-stone-100 pb-3">
            <div>
              <span className="text-[11px] uppercase tracking-wider text-amber-700 font-semibold">Card 0{activeCard + 1}</span>
              <h3 className="text-base font-bold text-stone-900">{currentCard.title}</h3>
              <p className="text-xs text-stone-500">{currentCard.subtitle}</p>
            </div>
            <span className="text-xs font-bold px-3 py-1.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
              Total Units: {totalUnits}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2.5">
            {[
              ['units_18ml', '18 ml'],
              ['units_30ml', '30 ml'],
              ['units_75ml', '75 ml'],
              ['units_100ml', '100 ml'],
              ['units_deo_150ml', 'Deo 150ml'],
              ['units_gift_pack_18ml', 'Gift 18ml']
            ].map(([key, label]) => (
              <label key={key} className="text-xs font-semibold text-stone-700 bg-stone-50 p-2.5 rounded-xl border border-stone-200 text-center">
                {label}
                <input type="number" min="0" inputMode="numeric" value={form[key]}
                  onChange={(e) => setField(key, e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-stone-300 px-2 py-2 text-sm text-center bg-white font-semibold" />
              </label>
            ))}
          </div>

          <label className="block text-xs font-semibold text-stone-700">
            Variant-wise Breakdown *
            <textarea
              rows={2}
              placeholder="e.g., Lit 18ml (1), Magic 18ml (2), Flow 30ml (1)"
              value={form.variant_breakdown}
              onChange={(e) => setField('variant_breakdown', e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-stone-300 px-3 py-2.5 text-sm"
            />
          </label>

          {targetCoaching && (
            <div className="p-3.5 rounded-xl bg-amber-50/80 border border-amber-200 text-xs space-y-1">
              <div className="font-bold text-amber-900">
                Monthly Target Coaching: ₹{targetCoaching.monthly.toLocaleString('en-IN')}
              </div>
              <p className="text-amber-800">
                {targetCoaching.remainingAfterToday === 0
                  ? 'Monthly target achieved! Great work.'
                  : `Aim for ₹${targetCoaching.requiredPerDay.toLocaleString('en-IN')}/day across the ${targetCoaching.daysLeft} day(s) left this month (Remaining after today: ₹${targetCoaching.remainingAfterToday.toLocaleString('en-IN')}).`}
              </p>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="text-xs font-semibold text-stone-700">
              Today’s Sales (₹) *
              <input type="number" min="0" inputMode="decimal" value={form.sales_amount}
                onChange={(e) => setField('sales_amount', e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-stone-300 px-3 py-2.5 text-sm" />
            </label>
            <label className="text-xs font-semibold text-stone-700">
              Daily Target (₹) *
              <input type="number" min="0" inputMode="decimal" value={form.daily_target}
                onChange={(e) => setField('daily_target', e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-stone-300 px-3 py-2.5 text-sm" />
            </label>
            <label className="text-xs font-semibold text-stone-700">
              MTD Achievement (₹) *
              <input type="number" min="0" inputMode="decimal" value={form.mtd_achievement}
                onChange={(e) => setField('mtd_achievement', e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-stone-300 px-3 py-2.5 text-sm" />
            </label>
          </div>

          <div className="bg-stone-50 p-4 rounded-xl border border-stone-200 space-y-3">
            <div className="text-xs font-bold uppercase tracking-wider text-amber-800">
              Tester & Counter Merchandising Audit
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="text-xs font-semibold text-stone-700">
                Tester Availability
                <select value={form.tester_status}
                  onChange={(e) => setField('tester_status', e.target.value)}
                  className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm bg-white">
                  <option value="All Good">All Good</option>
                  <option value="Low / Refill Needed">Low / Refill Needed</option>
                  <option value="Missing Testers">Missing Testers</option>
                </select>
              </label>
              <label className="text-xs font-semibold text-stone-700">
                Counter Display Condition
                <select value={form.counter_display_status}
                  onChange={(e) => setField('counter_display_status', e.target.value)}
                  className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm bg-white">
                  <option value="Well Merchandised">Well Merchandised</option>
                  <option value="Needs Setup">Needs Setup</option>
                  <option value="No Display">No Display</option>
                </select>
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
              <input placeholder="Testers needing refill (e.g. Oud 30ml, Lit 18ml)"
                value={form.testers_needing_refill}
                onChange={(e) => setField('testers_needing_refill', e.target.value)}
                className="rounded-xl border border-stone-300 px-3 py-2 text-sm bg-white" />
              <div className="flex items-center gap-3">
                <label className="px-3 py-2 rounded-xl border border-stone-300 bg-white text-xs font-semibold text-stone-700 cursor-pointer hover:bg-stone-100">
                  {uploadingPhoto ? 'Uploading...' : form.counter_photo_url ? 'Replace Counter Photo' : 'Upload Counter Photo'}
                  <input type="file" accept="image/*" capture="environment" onChange={handleCounterPhotoUpload} className="hidden" />
                </label>
                {form.counter_photo_url && (
                  <a href={form.counter_photo_url} target="_blank" rel="noreferrer" className="text-xs text-emerald-700 font-semibold hover:underline">
                    Photo Attached ✓
                  </a>
                )}
              </div>
            </div>
          </div>
          {renderCustomFields(currentCard)}
        </section>
      )}

      {/* CARD 5: LMS & TOMORROW'S PLAN */}
      {!isOffDay && currentCard?.id === 'lms_plan' && (
        <section key="card-4" className="animate-perfume-card bg-white p-6 rounded-2xl border border-stone-200 shadow-sm space-y-5">
          <div className="border-b border-stone-100 pb-3">
            <span className="text-[11px] uppercase tracking-wider text-amber-700 font-semibold">Card 0{activeCard + 1}</span>
            <h3 className="text-base font-bold text-stone-900">{currentCard.title}</h3>
            <p className="text-xs text-stone-500">{currentCard.subtitle}</p>
          </div>

          {targetCoaching && (
            <div className="p-3.5 rounded-xl bg-amber-50/80 border border-amber-200 text-xs space-y-1">
              <div className="font-bold text-amber-900">
                Monthly Target Coaching: ₹{targetCoaching.monthly.toLocaleString('en-IN')}
              </div>
              <p className="text-amber-800">
                {targetCoaching.remainingAfterToday === 0
                  ? 'Monthly target achieved! Great work.'
                  : `Aim for ₹${targetCoaching.requiredPerDay.toLocaleString('en-IN')}/day across the ${targetCoaching.daysLeft} day(s) left this month (Remaining after today: ₹${targetCoaching.remainingAfterToday.toLocaleString('en-IN')}).`}
              </p>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="text-xs font-semibold text-stone-700">
              LMS Done Today
              <input type="number" min="0" inputMode="numeric" value={form.lms_completed_today}
                onChange={(e) => setField('lms_completed_today', e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-stone-300 px-3 py-2.5 text-sm" />
            </label>
            <label className="text-xs font-semibold text-stone-700">
              LMS Pending
              <input type="number" min="0" inputMode="numeric" value={form.lms_pending_total}
                onChange={(e) => setField('lms_pending_total', e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-stone-300 px-3 py-2.5 text-sm" />
            </label>
            <label className="text-xs font-semibold text-stone-700">
              Confidence (1–5)
              <input type="number" min="1" max="5" value={form.confidence_rating}
                onChange={(e) => setField('confidence_rating', e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-stone-300 px-3 py-2.5 text-sm" />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="text-xs font-semibold text-stone-700">
              Tomorrow’s Store *
              <select
                value={form.tomorrow_outlet_label}
                onChange={(e) => setField('tomorrow_outlet_label', e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-stone-300 px-3 py-2.5 text-sm bg-white"
              >
                <option value="">Select outlet</option>
                {assignedOutlets.map((o) => (
                  <option key={o.outlet_id} value={`${o.outlet_id} - ${o.store_name}`}>
                    {o.outlet_id} - {o.store_name} ({o.city})
                  </option>
                ))}
                <option value="Other">Other</option>
              </select>
            </label>
            <label className="text-xs font-semibold text-stone-700">
              {getFieldMeta(currentCard, 'tomorrow_focus', 'Tomorrow’s Focus', true).label}{getFieldMeta(currentCard, 'tomorrow_focus', '', true).required ? ' *' : ''}
              <input type="text" placeholder="Key follow-up goal"
                value={form.tomorrow_focus}
                onChange={(e) => setField('tomorrow_focus', e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-stone-300 px-3 py-2.5 text-sm" />
            </label>
          </div>
          {renderCustomFields(currentCard)}
        </section>
      )}

      {/* CUSTOM ADMIN-ADDED CARDS */}
      {!isOffDay && currentCard && !currentCard.is_core && (
        <section key={currentCard.id} className="animate-perfume-card bg-white p-6 rounded-2xl border border-stone-200 shadow-sm space-y-5">
          <div className="border-b border-stone-100 pb-3">
            <span className="text-[11px] uppercase tracking-wider text-amber-700 font-semibold">Card 0{activeCard + 1}</span>
            <h3 className="text-base font-bold text-stone-900">{currentCard.title}</h3>
            {currentCard.subtitle && <p className="text-xs text-stone-500">{currentCard.subtitle}</p>}
          </div>
          {renderCustomFields(currentCard)}
        </section>
      )}

      {status.message && (
        <div
          className={`p-3.5 rounded-xl text-sm font-medium border ${
            status.type === 'success'
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
              : 'bg-red-50 text-red-700 border-red-200'
          }`}
        >
          {status.message}
        </div>
      )}

      {submittedSummary && (
        <div className="bg-white p-5 rounded-2xl border border-emerald-200 shadow-sm space-y-3 animate-perfume-card">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-[11px] uppercase tracking-wider text-emerald-700 font-semibold">
                WhatsApp Ready
              </span>
              <h4 className="text-sm font-bold text-stone-900">Evening Report Summary</h4>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(submittedSummary);
                  setCopiedWa(true);
                  setTimeout(() => setCopiedWa(false), 2000);
                }}
                className="px-3 py-1.5 rounded-xl border border-stone-300 text-xs font-semibold text-stone-700 hover:bg-stone-50"
              >
                {copiedWa ? 'Copied!' : 'Copy Text'}
              </button>
              <a
                href={getWhatsAppUrl(submittedSummary)}
                target="_blank"
                rel="noreferrer"
                className="px-4 py-1.5 rounded-xl bg-[#25D366] text-white text-xs font-bold hover:brightness-95 shadow-sm"
              >
                Share on WhatsApp
              </a>
              {onSubmitted && (
                <button
                  type="button"
                  onClick={() => onSubmitted()}
                  className="px-3 py-1.5 rounded-xl bg-stone-900 text-amber-200 text-xs font-semibold hover:bg-stone-800"
                >
                  View My Progress →
                </button>
              )}
            </div>
          </div>
          <pre className="text-xs text-stone-700 bg-stone-50 p-3 rounded-xl border border-stone-200 whitespace-pre-wrap font-sans">
            {submittedSummary}
          </pre>
        </div>
      )}

      {/* Card Navigation & Submit Footer */}
      <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2.5">
        {!isOffDay && activeCard > 0 ? (
          <button
            type="button"
            onClick={() => { setActiveCard((c) => c - 1); setStatus({ type: '', message: '' }); }}
            className="w-full sm:w-auto px-5 py-3 rounded-xl border border-stone-300 bg-white text-stone-700 font-semibold text-sm hover:bg-stone-50"
          >
            ← Previous Card
          </button>
        ) : (
          <div className="hidden sm:block" />
        )}

        {!isOffDay && activeCard < enabledCards.length - 1 ? (
          <button
            type="button"
            onClick={() => { setActiveCard((c) => c + 1); setStatus({ type: '', message: '' }); }}
            className="w-full sm:w-auto px-6 py-3 rounded-xl bg-stone-900 text-amber-200 font-semibold text-sm hover:bg-stone-800 shadow-sm"
          >
            Next Card →
          </button>
        ) : (
          <button
            type="submit"
            disabled={submitting}
            className="w-full sm:w-auto px-7 py-3 rounded-xl bg-amber-600 text-white font-semibold text-sm hover:bg-amber-700 disabled:opacity-50 shadow-sm"
          >
            {submitting ? 'Saving...' : editingReportId ? 'Update Daily Report' : 'Submit Daily Report'}
          </button>
        )}
      </div>
    </form>
  );
}
