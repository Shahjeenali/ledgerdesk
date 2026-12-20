import { useEffect, useState } from 'react';
import { api } from '../api.js';

const BASE = '/m/gst-reconciliation';
const LABEL = {
  matched: 'Matched', probable_match: 'Probable match', amount_mismatch: 'Amount mismatch',
  missing_in_2b: 'Missing in GSTR-2B', missing_in_books: 'Missing in books',
};
const inr = (n) => (n == null ? '–' : Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const errText = (e) => (e.details ? `${e.message}: ` + e.details.slice(0, 5).map((d) => (d.row ? `${d.source} row ${d.row}: ${d.message}` : d.message)).join(' | ') : e.message);

export default function Reconciliation({ user }) {
  const [runId, setRunId] = useState(null);
  return runId ? <RunDetail id={runId} user={user} onBack={() => setRunId(null)} /> : <RunList user={user} onOpen={setRunId} />;
}

function RunList({ user, onOpen }) {
  const [runs, setRuns] = useState([]);
  const [clients, setClients] = useState([]);
  const [form, setForm] = useState({ clientId: '', period: '' });
  const [files, setFiles] = useState({ books: null, gstr: null });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const canCreate = user.role === 'accountant';

  const load = () => api(`${BASE}/runs`).then(setRuns).catch((e) => setError(e.message));
  useEffect(() => { load(); api('/clients').then(setClients).catch(() => {}); }, []);

  async function submit(e) {
    e.preventDefault();
    setError('');
    if (!files.books || !files.gstr) return setError('Choose both CSV files.');
    setBusy(true);
    try {
      const [booksCsv, gstr2bCsv] = await Promise.all([files.books.text(), files.gstr.text()]);
      const run = await api(`${BASE}/runs`, { method: 'POST', body: { ...form, booksCsv, gstr2bCsv } });
      onOpen(run._id);
    } catch (err) { setError(errText(err)); } finally { setBusy(false); }
  }

  return (
    <section>
      <h2>GST Reconciliation</h2>
      <p className="muted">Upload the purchase register and the GSTR-2B for a period. Columns: gstin, invoice_no, taxable_value, tax_amount (supplier_name and invoice_date optional).</p>
      {canCreate ? (
        <form className="card grid" onSubmit={submit}>
          <label>Client
            <select value={form.clientId} onChange={(e) => setForm({ ...form, clientId: e.target.value })} required>
              <option value="">Select…</option>
              {clients.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
            </select>
          </label>
          <label>Period<input type="month" value={form.period} onChange={(e) => setForm({ ...form, period: e.target.value })} required /></label>
          <label>Purchase register (CSV)<input type="file" accept=".csv" onChange={(e) => setFiles({ ...files, books: e.target.files[0] })} /></label>
          <label>GSTR-2B (CSV)<input type="file" accept=".csv" onChange={(e) => setFiles({ ...files, gstr: e.target.files[0] })} /></label>
          <button className="primary" disabled={busy}>{busy ? 'Reconciling…' : 'Run reconciliation'}</button>
        </form>
      ) : <p className="muted">Only accountants can start a run. Open a run below to review it.</p>}
      {error && <p className="error">{error}</p>}
      <table>
        <thead><tr><th>Client</th><th>Period</th><th>Rows (books / 2B)</th><th>Match rate</th><th>Created</th><th /></tr></thead>
        <tbody>
          {runs.map((r) => (
            <tr key={r._id}>
              <td>{r.client?.name || '–'}</td><td>{r.period}</td>
              <td>{r.booksCount} / {r.gstrCount}</td>
              <td>{(r.summary.matchRate * 100).toFixed(1)}%</td>
              <td>{new Date(r.createdAt).toLocaleString()}</td>
              <td><button className="link" onClick={() => onOpen(r._id)}>Open</button></td>
            </tr>
          ))}
          {runs.length === 0 && <tr><td colSpan="6" className="muted">No runs yet.</td></tr>}
        </tbody>
      </table>
    </section>
  );
}

function RunDetail({ id, user, onBack }) {
  const [run, setRun] = useState(null);
  const [items, setItems] = useState([]);
  const [filter, setFilter] = useState('');
  const [notes, setNotes] = useState({});
  const [error, setError] = useState('');
  const canReview = user.role === 'reviewer';

  const load = async () => {
    try {
      const [r, i] = await Promise.all([api(`${BASE}/runs/${id}`), api(`${BASE}/runs/${id}/items${filter ? `?type=${filter}` : ''}`)]);
      setRun(r); setItems(i);
    } catch (e) { setError(e.message); }
  };
  useEffect(() => { load(); }, [id, filter]);

  async function review(item, decision) {
    setError('');
    try {
      await api(`${BASE}/items/${item._id}/review`, { method: 'PATCH', body: { decision, note: notes[item._id] || undefined } });
      load();
    } catch (e) { setError(e.message); load(); }
  }

  if (!run) return <section><button className="link" onClick={onBack}>← Back</button>{error ? <p className="error">{error}</p> : <p className="muted">Loading…</p>}</section>;
  const c = run.summary.counts;
  return (
    <section>
      <button className="link" onClick={onBack}>← All runs</button>
      <h2>{run.client?.name} · {run.period}</h2>
      <div className="stats">
        {Object.keys(LABEL).map((t) => (
          <button key={t} className={`stat ${t} ${filter === t ? 'on' : ''}`} onClick={() => setFilter(filter === t ? '' : t)}>
            <span className="n">{c[t]}</span><span>{LABEL[t]}</span>
          </button>
        ))}
      </div>
      <p className="muted small">
        Match rate {(run.summary.matchRate * 100).toFixed(1)}% · Tax on invoices missing in GSTR-2B: ₹{inr(run.summary.taxOnMissingIn2B)} · Pending review: {run.pending}
        {filter && <> · Showing: {LABEL[filter]} <button className="link" onClick={() => setFilter('')}>clear</button></>}
      </p>
      {error && <p className="error">{error}</p>}
      <table>
        <thead><tr><th>Result</th><th>Purchase register</th><th>GSTR-2B</th><th>Why</th><th>Review</th></tr></thead>
        <tbody>
          {items.map((it) => (
            <tr key={it._id}>
              <td><span className={`badge ${it.type}`}>{LABEL[it.type]}</span></td>
              <td><Rec r={it.books} /></td>
              <td><Rec r={it.gstr} /></td>
              <td className="small">{it.reason}</td>
              <td>
                {it.decision === 'pending' && canReview && (
                  <div className="review">
                    <input placeholder="Note (optional)" value={notes[it._id] || ''} onChange={(e) => setNotes({ ...notes, [it._id]: e.target.value })} />
                    <button className="ok" onClick={() => review(it, 'approved')}>Approve</button>
                    <button className="no" onClick={() => review(it, 'rejected')}>Reject</button>
                  </div>
                )}
                {it.decision === 'pending' && !canReview && <span className="muted small">Awaiting reviewer</span>}
                {it.decision === 'not_required' && <span className="muted small">Auto</span>}
                {(it.decision === 'approved' || it.decision === 'rejected') && (
                  <span className={it.decision === 'approved' ? 'okText' : 'noText'}>{it.decision}{it.note ? ` · ${it.note}` : ''}</span>
                )}
              </td>
            </tr>
          ))}
          {items.length === 0 && <tr><td colSpan="5" className="muted">Nothing to show.</td></tr>}
        </tbody>
      </table>
    </section>
  );
}

function Rec({ r }) {
  if (!r) return <span className="muted">–</span>;
  return (
    <div className="rec">
      <div><b>{r.invoiceNo}</b></div>
      <div className="mono small">{r.gstin}</div>
      <div className="small">₹{inr(r.taxableValue)} + tax ₹{inr(r.taxAmount)}</div>
    </div>
  );
}
