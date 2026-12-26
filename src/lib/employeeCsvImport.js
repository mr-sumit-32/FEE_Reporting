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

export function parseEmployeeMasterCsv(text) {
  const rows = parseCSV(text);
  if (rows.length < 2) return [];

  const hdr = rows[0].map((h) => h.trim().toLowerCase());
  const findCol = (...names) => {
    for (const n of names) {
      const i = hdr.indexOf(n.toLowerCase());
      if (i >= 0) return i;
    }
    return -1;
  };

  const idxId = findCol('FEE ID', 'fee_id', 'Employee Code', 'Employee_Code');
  const idxName = findCol('FEE Name', 'Full Name', 'full_name', 'Name');
  const idxContact = findCol('Phone / Email', 'Phone', 'Contact', 'contact', 'Mobile');
  const idxEmail = findCol('Email', 'email');
  const idxCity = findCol('City', 'city');
  const idxZone = findCol('Zone', 'zone');
  const idxStatus = findCol('Status', 'status');
  const idxRole = findCol('Role', 'role');

  const deduped = new Map();

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const feeId = String(idxId >= 0 ? r[idxId] : '').trim().toUpperCase();
    const fullName = String(idxName >= 0 ? r[idxName] : '').trim();
    if (!feeId || !fullName) continue;

    const contactRaw = String(idxContact >= 0 ? r[idxContact] : '').trim();
    const emailRaw = String(idxEmail >= 0 ? r[idxEmail] : '').trim();
    const email = emailRaw || (contactRaw.includes('@') ? contactRaw : null);

    const city = String(idxCity >= 0 ? r[idxCity] : '').trim() || 'Unknown';
    const zoneRaw = String(idxZone >= 0 ? r[idxZone] : '').trim();
    const zone = VALID_ZONES.has(zoneRaw) ? zoneRaw : 'North';

    const statusRaw = String(idxStatus >= 0 ? r[idxStatus] : '').trim();
    const status = statusRaw.toLowerCase() === 'inactive' ? 'Inactive' : 'Active';

    const roleRaw = String(idxRole >= 0 ? r[idxRole] : '').trim().toLowerCase();
    const role = roleRaw === 'manager' || roleRaw === 'admin' ? 'manager' : 'fee';

    deduped.set(feeId, {
      fee_id: feeId,
      full_name: fullName,
      contact: contactRaw,
      email,
      city,
      zone,
      status,
      role
    });
  }

  return Array.from(deduped.values());
}
