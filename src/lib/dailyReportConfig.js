export const DEFAULT_REPORT_CARDS = [
  {
    id: 'shift_location',
    title: 'Shift & Location',
    subtitle: 'Attendance, store & GPS verification',
    enabled: true,
    is_core: true,
    fields: [
      { key: 'report_date', label: 'Report Date', type: 'date', required: true, enabled: true, is_core: true },
      { key: 'fee_id', label: 'Fragrance Experience Expert', type: 'text', required: true, enabled: true, is_core: true },
      { key: 'shift_status', label: 'Shift Status', type: 'select', required: true, enabled: true, is_core: true },
      { key: 'outlet_id', label: 'Assigned Outlet', type: 'select', required: true, enabled: true, is_core: true },
      { key: 'in_time', label: 'In Time', type: 'time', required: true, enabled: true, is_core: true },
      { key: 'out_time', label: 'Out Time', type: 'time', required: true, enabled: true, is_core: true }
    ]
  },
  {
    id: 'staff_training',
    title: 'Staff Training',
    subtitle: 'Fragrance notes, pitch & knowledge lift',
    enabled: true,
    is_core: true,
    fields: [
      { key: 'staff_present', label: 'Staff Present', type: 'number', required: false, enabled: true, is_core: true },
      { key: 'staff_trained', label: 'Staff Trained', type: 'number', required: false, enabled: true, is_core: true },
      { key: 'new_staff_trained', label: 'New Staff', type: 'number', required: false, enabled: true, is_core: true },
      { key: 'knowledge_before', label: 'Knowledge BEFORE (1–5)', type: 'range', required: false, enabled: true, is_core: true },
      { key: 'knowledge_after', label: 'Knowledge AFTER (1–5)', type: 'range', required: false, enabled: true, is_core: true },
      { key: 'training_topics', label: 'Topics Covered', type: 'multiselect', required: false, enabled: true, is_core: true }
    ]
  },
  {
    id: 'customer_trials',
    title: 'Customer Trials',
    subtitle: 'Walk-ins, scent trials & consultations',
    enabled: true,
    is_core: true,
    fields: [
      { key: 'customers_attended', label: 'Customers Attended', type: 'number', required: false, enabled: true, is_core: true },
      { key: 'perfume_trials_given', label: 'Perfume Trials Given', type: 'number', required: false, enabled: true, is_core: true },
      { key: 'consultations_conducted', label: 'Fragrance Consultations', type: 'number', required: false, enabled: true, is_core: true },
      { key: 'fragrance_categories', label: 'Fragrance Families Trialed', type: 'multiselect', required: false, enabled: true, is_core: true },
      { key: 'feedback_notes', label: 'Customer Feedback / Scent Preferences & Objections', type: 'textarea', required: false, enabled: true, is_core: true }
    ]
  },
  {
    id: 'sales_pack_mix',
    title: 'Sales & Pack Mix',
    subtitle: 'Bottle & deo units, variants & revenue',
    enabled: true,
    is_core: true,
    fields: [
      { key: 'variant_breakdown', label: 'Variant-wise Breakdown', type: 'textarea', required: true, enabled: true, is_core: true },
      { key: 'sales_amount', label: 'Today’s Sales (₹)', type: 'number', required: true, enabled: true, is_core: true },
      { key: 'daily_target', label: 'Daily Target (₹)', type: 'number', required: true, enabled: true, is_core: true },
      { key: 'mtd_achievement', label: 'MTD Achievement (₹)', type: 'number', required: true, enabled: true, is_core: true }
    ]
  },
  {
    id: 'lms_plan',
    title: 'LMS & Next Plan',
    subtitle: 'Learning progress & tomorrow’s focus',
    enabled: true,
    is_core: true,
    fields: [
      { key: 'lms_completed_today', label: 'LMS Done Today', type: 'number', required: false, enabled: true, is_core: true },
      { key: 'lms_pending_total', label: 'LMS Pending', type: 'number', required: false, enabled: true, is_core: true },
      { key: 'confidence_rating', label: 'Confidence (1–5)', type: 'number', required: false, enabled: true, is_core: true },
      { key: 'tomorrow_outlet_label', label: 'Tomorrow’s Store', type: 'select', required: true, enabled: true, is_core: true },
      { key: 'tomorrow_focus', label: 'Tomorrow’s Focus', type: 'text', required: true, enabled: true, is_core: true }
    ]
  }
];

export async function fetchDailyReportConfig(supabase) {
  const { data, error } = await supabase
    .from('daily_report_config')
    .select('cards')
    .eq('id', 'default')
    .maybeSingle();

  if (error || !data || !Array.isArray(data.cards) || data.cards.length === 0) {
    return DEFAULT_REPORT_CARDS;
  }
  return data.cards;
}
