// Writes sample CSVs (synthetic data) to ../sample-data for uploading through the UI/API.
const fs = require('fs');
const path = require('path');
const { generate } = require('../src/modules/gstReconciliation/syntheticData');

const { books, gstr } = generate({ seed: 7, n: 60, suppliers: 8 });
const toCsv = (rows) =>
  ['gstin,supplier_name,invoice_no,taxable_value,tax_amount', ...rows.map((r) => [r.gstin, r.supplierName, r.invoiceNo, r.taxableValue, r.taxAmount].join(','))].join('\n');

const dir = path.join(__dirname, '..', '..', 'sample-data');
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, 'purchase_register.csv'), toCsv(books));
fs.writeFileSync(path.join(dir, 'gstr2b.csv'), toCsv(gstr));
console.log(`Wrote ${books.length} books rows and ${gstr.length} GSTR-2B rows to ${dir}`);
