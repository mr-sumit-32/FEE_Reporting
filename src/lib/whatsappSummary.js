function formatDateShort(isoDate) {
  if (!isoDate) return '';
  const parts = String(isoDate).split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0].slice(-2)}`;
}

function formatTime12h(timeStr) {
  if (!timeStr) return '';
  const [hStr, mStr] = String(timeStr).split(':');
  const h = Number(hStr);
  if (!Number.isFinite(h)) return timeStr;
  const hour12 = h % 12 || 12;
  const ampm = h >= 12 ? 'PM' : 'AM';
  return mStr && mStr !== '00' ? `${hour12}:${mStr} ${ampm}` : `${hour12} ${ampm}`;
}

export function buildEveningReportSummary({ payload, employeeName, storeName }) {
  const salesNum = Number(payload.sales_amount || 0);
  const targetNum = Number(payload.daily_target || 0);
  const pct = targetNum > 0 ? `${((salesNum / targetNum) * 100).toFixed(1)}%` : '';
  const saleLine = [salesNum > 0 ? `₹${salesNum}` : '', payload.variant_breakdown || '']
    .filter(Boolean)
    .join(' - ');

  const lines = [
    '*Evening Report Format*',
    `DATE - ${formatDateShort(payload.report_date)}`,
    `NAME EMPLOYEE- ${employeeName || payload.fee_id}`,
    `Store Name- ${storeName || payload.outlet_label_snapshot || payload.shift_status}`,
    `IN TIME - ${formatTime12h(payload.in_time)}`,
    `OUT TIME - ${formatTime12h(payload.out_time)}`,
    `Customer Attend - ${payload.customers_attended ?? ''}`,
    `Total Perfumes Trail - ${payload.perfume_trials_given ?? ''}`,
    `18ML NO OF PC- ${payload.units_18ml || ''}`,
    `30 ML NO OF PC - ${payload.units_30ml || ''}`,
    `75 ML NO OF PC - ${payload.units_75ml || ''}`,
    `100 ML NO OF PC- ${payload.units_100ml || ''}`,
    `DEO 150 ML PC - ${payload.units_deo_150ml || ''}`,
    `GIFT PACK 18 ML PC - ${payload.units_gift_pack_18ml || ''}`,
    `TODAY'S SALE AMT - ${saleLine}`,
    '',
    `Todays Target- ${targetNum || ''}`,
    `Target- ${pct}`,
    `Till date achievement - ${payload.mtd_achievement || ''}`,
    `Tomorrow working Name- ${payload.tomorrow_outlet_label || ''}`
  ];

  return lines.join('\n');
}

export function buildActivitySummary({ formTitle, employeeName, outletLabel, fields, answers }) {
  const today = new Date().toISOString().slice(0, 10);
  const lines = [
    `*Activity Report: ${formTitle}*`,
    `DATE - ${formatDateShort(today)}`,
    `NAME EMPLOYEE- ${employeeName}`,
    `Store Name- ${outletLabel || 'General'}`
  ];

  (fields || []).forEach((f) => {
    const val = answers[f.id];
    lines.push(`${f.label}- ${val === true ? 'Yes' : val === false ? 'No' : (val ?? '')}`);
  });

  return lines.join('\n');
}

export function getWhatsAppUrl(text) {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}
