import { useState } from 'react';
import { api, setToken } from '../api.js';

export default function Login({ onAuth }) {
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState({ name: '', email: '', password: '', role: 'accountant' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setError(''); setBusy(true);
    try {
      const body = mode === 'login' ? { email: form.email, password: form.password } : form;
      const d = await api(`/auth/${mode}`, { method: 'POST', body });
      setToken(d.token);
      onAuth(d.user);
    } catch (err) {
      setError(err.details ? err.details.map((x) => x.message).join('. ') : err.message);
    } finally { setBusy(false); }
  }

  return (
    <div className="center">
      <form className="card login" onSubmit={submit}>
        <h1>LedgerDesk</h1>
        <p className="muted">Back-office tools for CA firms</p>
        {mode === 'register' && (
          <label>Name<input value={form.name} onChange={set('name')} required /></label>
        )}
        <label>Email<input type="email" value={form.email} onChange={set('email')} required /></label>
        <label>Password<input type="password" value={form.password} onChange={set('password')} required minLength={8} /></label>
        {mode === 'register' && (
          <label>Role (demo only: a real deployment would assign roles through an admin)
            <select value={form.role} onChange={set('role')}>
              <option value="accountant">Accountant: uploads and prepares</option>
              <option value="reviewer">Reviewer: approves or rejects</option>
            </select>
          </label>
        )}
        {error && <p className="error">{error}</p>}
        <button className="primary" disabled={busy}>{busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}</button>
        <button type="button" className="link" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(''); }}>
          {mode === 'login' ? 'Create an account' : 'I already have an account'}
        </button>
      </form>
    </div>
  );
}
