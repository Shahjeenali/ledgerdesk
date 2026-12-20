import { useEffect, useState } from 'react';
import { api } from '../api.js';

export default function Clients({ user }) {
  const [clients, setClients] = useState([]);
  const [form, setForm] = useState({ name: '', gstin: '', contactEmail: '' });
  const [error, setError] = useState('');
  const canEdit = user.role === 'accountant';

  const load = () => api('/clients').then(setClients).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);

  async function add(e) {
    e.preventDefault();
    setError('');
    try {
      await api('/clients', { method: 'POST', body: form });
      setForm({ name: '', gstin: '', contactEmail: '' });
      load();
    } catch (err) {
      setError(err.details ? err.details.map((d) => d.message).join('. ') : err.message);
    }
  }

  async function remove(c) {
    if (!window.confirm(`Delete ${c.name}?`)) return;
    try { await api(`/clients/${c._id}`, { method: 'DELETE' }); load(); } catch (err) { setError(err.message); }
  }

  return (
    <section>
      <h2>Clients</h2>
      {canEdit ? (
        <form className="row card" onSubmit={add}>
          <input placeholder="Client name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
          <input placeholder="GSTIN (optional)" value={form.gstin} onChange={(e) => setForm({ ...form, gstin: e.target.value })} />
          <input placeholder="Contact email (optional)" value={form.contactEmail} onChange={(e) => setForm({ ...form, contactEmail: e.target.value })} />
          <button className="primary">Add client</button>
        </form>
      ) : <p className="muted">Reviewers have read-only access to clients.</p>}
      {error && <p className="error">{error}</p>}
      <table>
        <thead><tr><th>Name</th><th>GSTIN</th><th>Contact</th>{canEdit && <th />}</tr></thead>
        <tbody>
          {clients.map((c) => (
            <tr key={c._id}>
              <td>{c.name}</td><td className="mono">{c.gstin || '–'}</td><td>{c.contactEmail || '–'}</td>
              {canEdit && <td><button className="link danger" onClick={() => remove(c)}>Delete</button></td>}
            </tr>
          ))}
          {clients.length === 0 && <tr><td colSpan="4" className="muted">No clients yet.</td></tr>}
        </tbody>
      </table>
    </section>
  );
}
