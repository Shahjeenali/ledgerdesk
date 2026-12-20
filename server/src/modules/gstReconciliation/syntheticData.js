/**
 * Synthetic purchase-register + GSTR-2B generator with KNOWN ground truth.
 * No real client data is used anywhere in this project.
 * Seeded, so results are reproducible.
 */
function mulberry32(seed) {
  let a = seed;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const round2 = (n) => Math.round(n * 100) / 100;

function generate({ seed = 42, n = 300, suppliers = 25 } = {}) {
  const rnd = mulberry32(seed);
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  const letter = () => LETTERS[Math.floor(rnd() * 26)];
  const digit = () => String(Math.floor(rnd() * 10));

  const sups = Array.from({ length: suppliers }, (_, i) => ({
    name: `Supplier ${i + 1} Pvt Ltd`,
    gstin: `${pick(['27', '29', '24', '07', '33'])}${letter()}${letter()}${letter()}${letter()}${letter()}${digit()}${digit()}${digit()}${digit()}${letter()}${1 + Math.floor(rnd() * 9)}Z${digit()}`,
  }));
  const allGstins = new Set(sups.map((s) => s.gstin));

  const books = [];
  const gstr = [];
  const truth = {}; // books id -> expected type
  const usedInvoices = new Set();
  let counter = 100;

  const mutateInvoice = (inv) => {
    // substitute the last digit: edit distance 1, never collides with a real invoice
    const last = inv[inv.length - 1];
    for (let d = 0; d < 10; d++) {
      const cand = inv.slice(0, -1) + String((Number(last) + 1 + d) % 10);
      if (!usedInvoices.has(cand)) return cand;
    }
    return inv + '9';
  };

  for (let i = 0; i < n; i++) {
    const sup = pick(sups);
    // skip numbers already taken by an earlier typo, so ground truth stays unambiguous
    while (usedInvoices.has(`INV/${String(counter).padStart(5, '0')}`)) counter++;
    const invoiceNo = `INV/${String(counter++).padStart(5, '0')}`;
    usedInvoices.add(invoiceNo);
    const taxableValue = round2(1000 + rnd() * 99000);
    const taxAmount = round2(taxableValue * 0.18);
    const id = `B${i}`;
    const b = { id, gstin: sup.gstin, supplierName: sup.name, invoiceNo, taxableValue, taxAmount };
    books.push(b);

    const r = rnd();
    const g = { ...b, id: `G${i}` };
    if (r < 0.55) truth[id] = 'matched';
    else if (r < 0.63) { g.taxAmount = round2(taxAmount + (rnd() < 0.5 ? 0.5 : -0.5)); truth[id] = 'matched'; }
    else if (r < 0.73) { g.invoiceNo = invoiceNo.toLowerCase().replace('/', '-').replace(/0+(?=\d)/, ''); truth[id] = 'matched'; }
    else if (r < 0.79) { g.invoiceNo = mutateInvoice(invoiceNo); usedInvoices.add(g.invoiceNo); truth[id] = 'probable_match'; }
    else if (r < 0.85) { g.taxableValue = round2(taxableValue + 100 + rnd() * 4900); g.taxAmount = round2(g.taxableValue * 0.18); truth[id] = 'amount_mismatch'; }
    else if (r < 0.88) {
      let bad;
      do { const p = 7 + Math.floor(rnd() * 4); bad = sup.gstin.slice(0, p) + String((Number(sup.gstin[p]) + 1 + Math.floor(rnd() * 8)) % 10) + sup.gstin.slice(p + 1); } while (allGstins.has(bad));
      g.gstin = bad; truth[id] = 'probable_match';
    } else { truth[id] = 'missing_in_2b'; continue; }
    gstr.push(g);
  }

  const extras = Math.round(n * 0.05);
  const extraIds = [];
  for (let i = 0; i < extras; i++) {
    const sup = pick(sups);
    const taxableValue = round2(1000 + rnd() * 99000);
    const g = { id: `X${i}`, gstin: sup.gstin, supplierName: sup.name, invoiceNo: `EXTRA/${i + 1}`, taxableValue, taxAmount: round2(taxableValue * 0.18) };
    gstr.push(g); extraIds.push(g.id);
  }
  // shuffle 2B so order carries no information
  for (let i = gstr.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [gstr[i], gstr[j]] = [gstr[j], gstr[i]]; }
  return { books, gstr, truth, extraIds };
}

module.exports = { generate };
