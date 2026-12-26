const VALID_ZONES = new Set(['North', 'South', 'East', 'West', 'Central']);

function parseCSV(text) {
  const clean = text.replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let cur = '';
  let inQ = false;

  for (let i = 0; i < clean.length; i++) {
    const c = clean[i];
    if (c === '"') {
      if (inQ && clean[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQ = !inQ;
      }
    } else if (c === ',' && !inQ) {
      row.push(cur);
      cur = '';
    } else if ((c === '\n' || c === '\r') && !inQ) {
      if (c === '\r' && clean[i + 1] === '\n') i++;
      row.push(cur);
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
      cur = '';
    } else {
      cur += c;
    }
  }

  if (cur.length || row.length) {
    row.push(cur);
    rows.push(row);
  }
  return rows;
}

const strOrNull = (v) => {
  const s = String(v ?? '').trim();
  return s === '' ? null : s;
};

const numOrNull = (v) => {
  const s = String(v ?? '').trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
};

export function parseOutletMasterCsv(text) {
  const rows = parseCSV(text);
  if (rows.length < 2) return [];

  const hdr = rows[0].map((h) => h.trim());
  const idx = (name) => hdr.indexOf(name);
  const get = (r, name) => {
    const i = idx(name);
    return i >= 0 ? r[i] : '';
  };

  const deduped = new Map();

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const outletId = String(get(r, 'OutletId') || get(r, 'outlet_id') || '').trim();
    if (!outletId) continue;

    const zoneRaw = String(get(r, 'ZONE') || get(r, 'zone') || '').trim();
    const zone = VALID_ZONES.has(zoneRaw) ? zoneRaw : 'North';
    const statusRaw = String(get(r, 'Outlet_Status') || get(r, 'status') || '').trim();
    const status = statusRaw === 'Inactive' ? 'Inactive' : 'Active';

    const city =
      String(get(r, 'City_Name') || get(r, 'city') || '').trim() ||
      String(get(r, 'District_Name') || '').trim() ||
      'Unknown';

    deduped.set(outletId, {
      outlet_id: outletId,
      store_name: String(get(r, 'Outlet Name') || get(r, 'store_name') || '').trim() || `Outlet ${outletId}`,
      city,
      zone,
      status,
      address: strOrNull(get(r, 'Address')),
      pin_code: strOrNull(get(r, 'Pin Code')),
      latitude: numOrNull(get(r, 'Outlet_Latitude')),
      longitude: numOrNull(get(r, 'Outlet_Longitude')),
      phone_number: strOrNull(get(r, 'Phone Number')),
      owner_name: strOrNull(get(r, 'Owner Name')),
      owner_mobile: strOrNull(get(r, 'Owner Mobile')),
      email: strOrNull(get(r, 'Email')),
      gst_no: strOrNull(get(r, 'GST_No')),
      outlet_type: strOrNull(get(r, 'Outlet Type')),
      business_type: strOrNull(get(r, 'Business_Type')),
      beat_name: strOrNull(get(r, 'Beat Name')),
      area: strOrNull(get(r, 'Area')),
      state_name: strOrNull(get(r, 'State_Name')),
      district_name: strOrNull(get(r, 'District_Name')),
      subzone: strOrNull(get(r, 'Subzone')),
      distributor: strOrNull(get(r, 'DISTRIBUTOR')),
      depo_name: strOrNull(get(r, 'Depo_Name')),
      created_by_name: strOrNull(get(r, 'Created By')),
      assigned_so_name: strOrNull(get(r, 'Name')),
      last_productive_date: strOrNull(get(r, 'Last_Productive_date')),
      last_visit_date: strOrNull(get(r, 'Last_Visit_date')),
      outlet_image_url: strOrNull(get(r, 'Outlet_image_url'))
    });
  }

  return Array.from(deduped.values());
}
