const { GSTIN_REGEX } = require('../../models/Client');

const MAX_ROWS = 5000;

// Minimal RFC-4180 style CSV parser (quotes, escaped quotes, CRLF).
function parseCsv(text) {
  const src = String(text).replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') { field += '"'; i++; } else inQuotes = false;
      } else field += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(field); field = ''; rows.push(row); row = [];
    } else field += ch;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

const ALIASES = {
  gstin: ['gstin', 'supplier_gstin', 'gstin_of_supplier'],
  supplierName: ['supplier', 'supplier_name', 'party', 'party_name', 'trade_name'],
  invoiceNo: ['invoice_no', 'invoice_number', 'invoice', 'inv_no', 'bill_no'],
  invoiceDate: ['invoice_date', 'date', 'inv_date'],
  taxableValue: ['taxable_value', 'taxable', 'taxable_amount'],
  taxAmount: ['tax_amount', 'tax', 'gst', 'total_tax'],
};
const keyOf = (k) => String(k).trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');

function csvToObjects(text) {
  const rows = parseCsv(text);
  if (rows.length < 2) return [];
  const header = rows[0].map(keyOf);
  return rows.slice(1).map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] ?? ''])));
}

const toNumber = (v) => {
  if (typeof v === 'number') return v;
  const s = String(v ?? '').replace(/,/g, '').trim();
  return s === '' || Number.isNaN(Number(s)) ? NaN : Number(s);
};

function toIsoDate(v) {
  const s = String(v).trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) { m = s.match(/^(\d{2})[/-](\d{2})[/-](\d{4})$/); if (m) m = [null, m[3], m[2], m[1]]; }
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3] ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

/**
 * rawRows: array of objects (from JSON body or CSV). Returns { records, errors }.
 * Any invalid row is reported with its row number; the caller rejects the whole upload.
 */
function validateRecords(rawRows, source) {
  const errors = [];
  if (!Array.isArray(rawRows) || rawRows.length === 0) {
    return { records: [], errors: [{ source, row: 0, message: 'No rows provided' }] };
  }
  if (rawRows.length > MAX_ROWS) {
    return { records: [], errors: [{ source, row: 0, message: `Too many rows (max ${MAX_ROWS})` }] };
  }
  const records = rawRows.map((raw, idx) => {
    const lookup = {};
    const normalizedKeys = Object.fromEntries(Object.entries(raw || {}).map(([k, v]) => [keyOf(k), v]));
    for (const [field, names] of Object.entries(ALIASES)) {
      const hit = names.find((n) => normalizedKeys[n] !== undefined && String(normalizedKeys[n]).trim() !== '');
      lookup[field] = hit ? normalizedKeys[hit] : undefined;
    }
    const row = idx + 1;
    const bad = (message) => errors.push({ source, row, message });

    const gstin = String(lookup.gstin ?? '').trim().toUpperCase();
    if (!GSTIN_REGEX.test(gstin)) bad(`Invalid GSTIN "${lookup.gstin ?? ''}"`);
    const invoiceNo = String(lookup.invoiceNo ?? '').trim();
    if (!invoiceNo || invoiceNo.length > 50) bad('Invoice number is required (max 50 characters)');
    const taxableValue = toNumber(lookup.taxableValue);
    if (!(taxableValue >= 0)) bad('Taxable value must be a number >= 0');
    const taxAmount = toNumber(lookup.taxAmount);
    if (!(taxAmount >= 0)) bad('Tax amount must be a number >= 0');
    let invoiceDate;
    if (lookup.invoiceDate !== undefined) {
      invoiceDate = toIsoDate(lookup.invoiceDate);
      if (!invoiceDate) bad(`Invalid date "${lookup.invoiceDate}" (use YYYY-MM-DD or DD/MM/YYYY)`);
    }
    const supplierName = lookup.supplierName ? String(lookup.supplierName).trim().slice(0, 150) : undefined;
    return { gstin, supplierName, invoiceNo, invoiceDate, taxableValue, taxAmount };
  });
  return { records, errors };
}

module.exports = { parseCsv, csvToObjects, validateRecords, MAX_ROWS };
