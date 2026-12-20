const { reconcile, summarize, normInvoice, levenshtein } = require('../modules/gstReconciliation/matcher');
const { generate } = require('../modules/gstReconciliation/syntheticData');
const { validateRecords, csvToObjects } = require('../modules/gstReconciliation/parse');

const G1 = '27ABCDE1234F1Z5';
const rec = (o) => ({ gstin: G1, invoiceNo: 'INV-1', taxableValue: 1000, taxAmount: 180, ...o });
const typeOf = (books, gstr) => reconcile(books, gstr).map((r) => r.type);

describe('helpers', () => {
  it('normalizes invoice numbers', () => {
    expect(normInvoice('inv/0012')).toBe('INV12');
    expect(normInvoice('INV-12')).toBe('INV12');
    expect(normInvoice('INV100')).toBe('INV100'); // zeros inside are kept
  });
  it('computes edit distance', () => {
    expect(levenshtein('kitten', 'sitting')).toBe(3);
    expect(levenshtein('', 'abc')).toBe(3);
  });
});

describe('reconcile: single cases', () => {
  it('exact match', () => expect(typeOf([rec()], [rec()])).toEqual(['matched']));
  it('rounding within tolerance still matches', () =>
    expect(typeOf([rec()], [rec({ taxAmount: 180.5 })])).toEqual(['matched']));
  it('format differences match via normalization', () => {
    const r = reconcile([rec({ invoiceNo: 'INV/0012' })], [rec({ invoiceNo: 'inv-12' })]);
    expect(r[0]).toMatchObject({ type: 'matched', method: 'normalized' });
  });
  it('same invoice, different amount -> amount_mismatch with the difference in the reason', () => {
    const r = reconcile([rec()], [rec({ taxableValue: 1500, taxAmount: 270 })]);
    expect(r[0].type).toBe('amount_mismatch');
    expect(r[0].reason).toMatch(/1000\.00.*1500\.00/);
  });
  it('invoice typo with equal amounts -> probable_match', () => {
    const r = reconcile([rec({ invoiceNo: 'INV101' })], [rec({ invoiceNo: 'INV102' })]);
    expect(r[0]).toMatchObject({ type: 'probable_match', method: 'fuzzy_invoice' });
  });
  it('similar invoice but different amounts is NOT matched', () => {
    const t = typeOf([rec({ invoiceNo: 'INV101' })], [rec({ invoiceNo: 'INV102', taxableValue: 5000, taxAmount: 900 })]);
    expect(t.sort()).toEqual(['missing_in_2b', 'missing_in_books']);
  });
  it('GSTIN typo -> probable_match', () => {
    const r = reconcile([rec()], [rec({ gstin: '27ABCDE1235F1Z5' })]);
    expect(r[0]).toMatchObject({ type: 'probable_match', method: 'fuzzy_gstin' });
  });
  it('missing in 2B: distinguishes silent supplier from partial filer', () => {
    const silent = reconcile([rec()], []);
    expect(silent[0].reason).toMatch(/no invoices/i);
    const partial = reconcile([rec()], [rec({ invoiceNo: 'OTHER-9', taxableValue: 7, taxAmount: 1 })]);
    expect(partial.find((x) => x.type === 'missing_in_2b').reason).toMatch(/other invoices/i);
  });
  it('flags duplicate entries in books', () => {
    const r = reconcile([rec(), rec()], [rec()]);
    expect(r.filter((x) => x.type === 'missing_in_2b')[0].reason).toMatch(/duplicate/i);
  });
  it('missing in books', () => expect(typeOf([], [rec()])).toEqual(['missing_in_books']));
  it('is one-to-one: a 2B record is used at most once', () => {
    const r = reconcile([rec(), rec({ invoiceNo: 'INV-2' })], [rec()]);
    expect(r.filter((x) => x.gstr).length).toBe(1);
  });
  it('strict matches are not stolen by fuzzy ones', () => {
    const books = [rec({ invoiceNo: 'INV101' }), rec({ invoiceNo: 'INV102' })];
    const gstr = [rec({ invoiceNo: 'INV102' }), rec({ invoiceNo: 'INV101' })];
    expect(reconcile(books, gstr).every((x) => x.type === 'matched' && x.method === 'exact')).toBe(true);
  });
  it('summary counts and match rate', () => {
    const results = reconcile([rec(), rec({ invoiceNo: 'ZZ-9', taxAmount: 50 })], [rec()]);
    const s = summarize(results, 2);
    expect(s.counts.matched).toBe(1);
    expect(s.matchRate).toBe(0.5);
    expect(s.taxOnMissingIn2B).toBe(50);
  });
});

describe('accuracy on synthetic data with known ground truth', () => {
  it('classifies >= 95% of purchase-register rows as expected, across several seeds', () => {
    let correct = 0, total = 0;
    const confusion = {};
    for (const seed of [1, 2, 3, 4, 5]) {
      const { books, gstr, truth, extraIds } = generate({ seed, n: 300 });
      const results = reconcile(books, gstr);
      results.forEach((r) => {
        if (r.books) {
          total++;
          const expected = truth[r.books.id];
          if (expected === r.type) correct++;
          else confusion[`${expected} -> ${r.type}`] = (confusion[`${expected} -> ${r.type}`] || 0) + 1;
        }
      });
      // every injected 2B-only row must be reported as missing_in_books
      const flagged = new Set(results.filter((r) => r.type === 'missing_in_books').map((r) => r.gstr.id));
      extraIds.forEach((id) => expect(flagged.has(id)).toBe(true));
    }
    const accuracy = correct / total;
    console.log(`Synthetic accuracy: ${(accuracy * 100).toFixed(2)}% (${correct}/${total})`, confusion);
    expect(accuracy).toBeGreaterThanOrEqual(0.95);
  });
});

describe('input parsing and validation', () => {
  it('parses CSV with quotes, aliases and thousands separators', () => {
    const csv = `GSTIN,Supplier Name,Invoice No,Taxable Value,Tax\r\n${G1},"Shah, Mehta & Co",INV-1,"1,000.50",180.09\r\n`;
    const { records, errors } = validateRecords(csvToObjects(csv), 'books');
    expect(errors).toEqual([]);
    expect(records[0]).toMatchObject({ gstin: G1, supplierName: 'Shah, Mehta & Co', invoiceNo: 'INV-1', taxableValue: 1000.5, taxAmount: 180.09 });
  });
  it('reports row-level errors', () => {
    const { errors } = validateRecords([{ gstin: 'BAD', invoice_no: '', taxable_value: 'abc', tax_amount: -1, invoice_date: '31/02/2026' }], 'books');
    expect(errors.map((e) => e.message).join('|')).toMatch(/GSTIN.*Invoice number.*Taxable.*Tax amount.*date/);
    expect(errors.every((e) => e.row === 1)).toBe(true);
  });
  it('accepts DD/MM/YYYY dates', () => {
    const { records, errors } = validateRecords([{ gstin: G1, invoice_no: 'A1', taxable_value: 1, tax_amount: 0, invoice_date: '05/04/2026' }], 'b');
    expect(errors).toEqual([]);
    expect(records[0].invoiceDate).toBe('2026-04-05');
  });
  it('rejects empty input', () => expect(validateRecords([], 'b').errors).toHaveLength(1));
});
