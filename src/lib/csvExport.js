function escapeCsv(val) {
  return `"${String(val ?? '').replace(/"/g, '""')}"`;
}

export function downloadCsv(filename, headers, rows) {
  const csv = [
    headers.map(escapeCsv).join(','),
    ...rows.map((row) => row.map(escapeCsv).join(','))
  ].join('\n');

  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportScorecardCsv(scorecard, { fromDate, toDate, isManager }) {
  const rangeTag = fromDate || toDate ? `${fromDate || 'start'}_to_${toDate || 'now'}` : 'all_time';
  const prefix = isManager ? 'fee-scorecard' : 'my-progress-scorecard';
  const headers = [
    'FEE ID', 'FEE Name', 'City', 'Zone', 'Days Reported', 'Total Sales (INR)',
    'Total Target (INR)', 'Target %', 'Total Units', 'ASP (INR)', 'Trial Rate %',
    'Training Coverage %', 'Avg Knowledge Lift', 'Avg Confidence', 'Latest LMS Pending'
  ];
  const rows = scorecard.map((r) => [
    r.fee_id, r.fee_name, r.city, r.zone, r.days_reported, r.total_sales,
    r.total_target, r.target_pct, r.total_units, r.asp, r.trial_rate_pct,
    r.training_coverage_pct, r.avg_knowledge_lift, r.avg_confidence, r.latest_lms_pending ?? ''
  ]);
  downloadCsv(`${prefix}_${rangeTag}.csv`, headers, rows);
}

export function exportReportsCsv(reports, { fromDate, toDate, isManager }) {
  const rangeTag = fromDate || toDate ? `${fromDate || 'start'}_to_${toDate || 'now'}` : 'all_time';
  const prefix = isManager ? 'all-daily-reports' : 'my-daily-reports';
  const headers = [
    'Report Date', 'FEE ID', 'FEE Name', 'Outlet', 'Shift Status', 'In Time', 'Out Time',
    'Location Status', 'Distance From Outlet (m)', 'Submitted At',
    'Staff Present', 'Staff Trained', 'New Staff Trained', 'Knowledge Before', 'Knowledge After',
    'Customers Attended', 'Perfume Trials', 'Consultations',
    '18ml Units', '30ml Units', '75ml Units', '100ml Units', 'Deo 150ml Units', 'Gift 18ml Units',
    'Total Units Sold', 'Variant Breakdown', 'Sales Amount (INR)', 'Daily Target (INR)',
    'MTD Achievement (INR)', 'LMS Completed', 'LMS Pending', 'Confidence',
    'Tomorrow Store', 'Tomorrow Focus', 'Custom Fields'
  ];
  const rows = reports.map((r) => [
    r.report_date, r.fee_id, r.fees?.full_name || '', r.outlet_label_snapshot,
    r.shift_status, r.in_time || '', r.out_time || '',
    r.location_status || '', r.distance_from_outlet_m ?? '', r.submitted_at || '',
    r.staff_present ?? 0, r.staff_trained ?? 0, r.new_staff_trained ?? 0,
    r.knowledge_before ?? '', r.knowledge_after ?? '',
    r.customers_attended ?? 0, r.perfume_trials_given ?? 0, r.consultations_conducted ?? 0,
    r.units_18ml ?? 0, r.units_30ml ?? 0, r.units_75ml ?? 0, r.units_100ml ?? 0,
    r.units_deo_150ml ?? 0, r.units_gift_pack_18ml ?? 0, r.total_units_sold ?? 0,
    r.variant_breakdown || '', r.sales_amount ?? 0, r.daily_target ?? 0,
    r.mtd_achievement ?? 0, r.lms_completed_today ?? 0, r.lms_pending_total ?? 0,
    r.confidence_rating ?? '', r.tomorrow_outlet_label || '', r.tomorrow_focus || '',
    r.custom_fields && Object.keys(r.custom_fields).length > 0 ? JSON.stringify(r.custom_fields) : ''
  ]);
  downloadCsv(`${prefix}_${rangeTag}.csv`, headers, rows);
}
