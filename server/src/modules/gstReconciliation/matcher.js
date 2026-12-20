/**
 * Pure matching engine: no database, no Express. Given purchase-register records
 * ("books") and GSTR-2B records ("gstr"), classify every record.
 *
 * Record shape: { gstin, supplierName?, invoiceNo, invoiceDate?, taxableValue, taxAmount }
 *
 * Passes run in order, each one only looking at records still unmatched, so a
 * strict match is never "stolen" by a looser one:
 *   1 exact            same GSTIN + same invoice no + amounts within tolerance   -> matched
 *   2 normalized       same GSTIN + invoice no equal after normalizing           -> matched
 *   3 amount mismatch  same GSTIN + normalized invoice no, amounts differ        -> amount_mismatch
 *   4 fuzzy invoice    same GSTIN + similar invoice no + amounts equal           -> probable_match
 *   5 fuzzy GSTIN      same invoice no + amounts equal + GSTIN 1-2 chars apart   -> probable_match
 * Leftovers become missing_in_2b (books only) or missing_in_books (2B only).
 */
const AMOUNT_TOLERANCE = 1; // rupees; absorbs rounding differences
const SIMILARITY_THRESHOLD = 0.8;

const TYPES = ['matched', 'probable_match', 'amount_mismatch', 'missing_in_2b', 'missing_in_books'];

const rawInvoice = (s) => String(s).trim().toUpperCase();

// Uppercase, drop separators, drop zeros right after a letter or at the start: "inv/0012" -> "INV12"
const normInvoice = (s) =>
  String(s).toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/(^|[A-Z])0+(?=[0-9])/g, '$1');

function levenshtein(a, b) {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  return dp[a.length][b.length];
}

const similarity = (a, b) => (a === b ? 1 : 1 - levenshtein(a, b) / Math.max(a.length, b.length));
const close = (x, y) => Math.abs(x - y) <= AMOUNT_TOLERANCE;
const amountsMatch = (b, g) => close(b.taxableValue, g.taxableValue) && close(b.taxAmount, g.taxAmount);
const inr = (n) => `₹${Number(n).toFixed(2)}`;

function reconcile(books, gstr) {
  const results = [];
  const bDone = new Set();
  const gDone = new Set();

  const gByGstin = new Map();
  gstr.forEach((g, i) => {
    if (!gByGstin.has(g.gstin)) gByGstin.set(g.gstin, []);
    gByGstin.get(g.gstin).push(i);
  });

  // Runs one pass. `candidates(b)` gives gstr indexes to try; `decide(b, g)` returns a result or null.
  const runPass = (candidates, decide) => {
    books.forEach((b, bi) => {
      if (bDone.has(bi)) return;
      for (const gi of candidates(b)) {
        if (gDone.has(gi)) continue;
        const out = decide(b, gstr[gi]);
        if (out) {
          bDone.add(bi);
          gDone.add(gi);
          results.push({ ...out, books: b, gstr: gstr[gi] });
          return;
        }
      }
    });
  };
  const sameSupplier = (b) => gByGstin.get(b.gstin) || [];
  const everyone = () => gstr.map((_, i) => i);

  // 1. exact
  runPass(sameSupplier, (b, g) =>
    rawInvoice(b.invoiceNo) === rawInvoice(g.invoiceNo) && amountsMatch(b, g)
      ? { type: 'matched', method: 'exact', score: 1, reason: 'Exact match on GSTIN, invoice number and amounts.' }
      : null
  );

  // 2. normalized invoice number
  runPass(sameSupplier, (b, g) =>
    normInvoice(b.invoiceNo) === normInvoice(g.invoiceNo) && amountsMatch(b, g)
      ? {
          type: 'matched',
          method: 'normalized',
          score: 1,
          reason: `Matched after normalizing invoice number ("${b.invoiceNo}" vs "${g.invoiceNo}").`,
        }
      : null
  );

  // 3. same invoice, different amounts
  runPass(sameSupplier, (b, g) => {
    if (normInvoice(b.invoiceNo) !== normInvoice(g.invoiceNo)) return null;
    const parts = [];
    if (!close(b.taxableValue, g.taxableValue)) parts.push(`taxable value ${inr(b.taxableValue)} in books vs ${inr(g.taxableValue)} in GSTR-2B`);
    if (!close(b.taxAmount, g.taxAmount)) parts.push(`tax ${inr(b.taxAmount)} in books vs ${inr(g.taxAmount)} in GSTR-2B`);
    return { type: 'amount_mismatch', method: 'invoice_equal', score: 1, reason: `Same invoice, amounts differ: ${parts.join('; ')}.` };
  });

  // 4. similar invoice number (probable typo), amounts equal
  runPass(sameSupplier, (b, g) => {
    const s = similarity(normInvoice(b.invoiceNo), normInvoice(g.invoiceNo));
    return s >= SIMILARITY_THRESHOLD && amountsMatch(b, g)
      ? {
          type: 'probable_match',
          method: 'fuzzy_invoice',
          score: Number(s.toFixed(2)),
          reason: `Invoice numbers are similar ("${b.invoiceNo}" vs "${g.invoiceNo}") and amounts agree: likely a typo. Needs review.`,
        }
      : null;
  });

  // 5. GSTIN typo: same invoice and amounts, GSTIN differs slightly
  runPass(everyone, (b, g) => {
    if (b.gstin === g.gstin) return null;
    if (normInvoice(b.invoiceNo) !== normInvoice(g.invoiceNo) || !amountsMatch(b, g)) return null;
    const d = levenshtein(b.gstin, g.gstin);
    return d <= 2
      ? {
          type: 'probable_match',
          method: 'fuzzy_gstin',
          score: Number((1 - d / 15).toFixed(2)),
          reason: `Invoice and amounts agree but GSTIN differs (${b.gstin} vs ${g.gstin}). Needs review.`,
        }
      : null;
  });

  // Leftovers
  books.forEach((b, bi) => {
    if (bDone.has(bi)) return;
    const duplicate = books.some((o, oi) => oi !== bi && o.gstin === b.gstin && normInvoice(o.invoiceNo) === normInvoice(b.invoiceNo));
    let reason;
    if (duplicate) reason = 'Invoice number appears more than once in the purchase register: possible duplicate entry.';
    else if (gByGstin.has(b.gstin)) reason = 'Supplier has other invoices in GSTR-2B for this period but not this one: it may be filed in a later period or not reported.';
    else reason = 'Supplier has no invoices in GSTR-2B for this period: supplier may not have filed. Follow up.';
    results.push({ type: 'missing_in_2b', method: 'none', score: 0, reason, books: b, gstr: null });
  });
  gstr.forEach((g, gi) => {
    if (gDone.has(gi)) return;
    results.push({
      type: 'missing_in_books',
      method: 'none',
      score: 0,
      reason: 'In GSTR-2B but not in the purchase register: possible unrecorded purchase.',
      books: null,
      gstr: g,
    });
  });

  return results;
}

function summarize(results, bookCount) {
  const counts = Object.fromEntries(TYPES.map((t) => [t, 0]));
  let taxOnMissingIn2B = 0;
  results.forEach((r) => {
    counts[r.type] += 1;
    if (r.type === 'missing_in_2b') taxOnMissingIn2B += r.books.taxAmount;
  });
  return {
    counts,
    matchRate: bookCount ? Number((counts.matched / bookCount).toFixed(4)) : 0,
    taxOnMissingIn2B: Number(taxOnMissingIn2B.toFixed(2)),
  };
}

module.exports = { reconcile, summarize, normInvoice, levenshtein, similarity, TYPES, AMOUNT_TOLERANCE };
