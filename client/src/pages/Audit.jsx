import { useEffect, useState } from 'react';
import { api } from '../api.js';

export default function Audit() {
  const [rows, setRows] = useState([]);
  const [error, setError] = useState('');
  useEffect(() => { api('/audit?limit=100').then(setRows).catch((e) => setError(e.message)); }, []);
  return (
    <section>
      <h2>Audit log</h2>
      {error && <p className="error">{error}</p>}
      <table>
        <thead><tr><th>When</th><th>Who</th><th>Action</th><th>Details</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r._id}>
              <td>{new Date(r.createdAt).toLocaleString()}</td>
              <td>{r.user ? `${r.user.name} (${r.user.role})` : '–'}</td>
              <td className="mono">{r.action}</td>
              <td className="small muted">{r.details ? JSON.stringify(r.details) : ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
