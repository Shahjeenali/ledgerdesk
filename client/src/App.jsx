import { useEffect, useState } from 'react';
import { api, getToken, setToken } from './api.js';
import Login from './pages/Login.jsx';
import Clients from './pages/Clients.jsx';
import Reconciliation from './pages/Reconciliation.jsx';
import Audit from './pages/Audit.jsx';

// Modules that have a screen. Adding a module = one entry here + one backend registry entry.
const MODULE_VIEWS = { 'gst-reconciliation': Reconciliation };

export default function App() {
  const [user, setUser] = useState(null);
  const [booting, setBooting] = useState(!!getToken());
  const [modules, setModules] = useState([]);
  const [view, setView] = useState('clients');

  useEffect(() => {
    if (!getToken()) return;
    api('/auth/me')
      .then((d) => setUser(d.user))
      .catch(() => setToken(null))
      .finally(() => setBooting(false));
  }, []);

  useEffect(() => {
    if (user) api('/modules').then(setModules).catch(() => setModules([]));
  }, [user]);

  const logout = () => { setToken(null); setUser(null); setView('clients'); };

  if (booting) return <p className="center muted">Loading…</p>;
  if (!user) return <Login onAuth={(u) => setUser(u)} />;

  const ModuleView = MODULE_VIEWS[view];
  return (
    <div className="shell">
      <aside className="side">
        <div className="brand">LedgerDesk</div>
        <nav>
          <button className={view === 'clients' ? 'on' : ''} onClick={() => setView('clients')}>Clients</button>
          <div className="label">Services</div>
          {modules.map((m) => (
            <button
              key={m.id}
              className={view === m.id ? 'on' : ''}
              disabled={m.status !== 'active'}
              title={m.status === 'active' ? m.description : 'Coming soon'}
              onClick={() => setView(m.id)}
            >
              {m.name}
              {m.status !== 'active' && <span className="soon">soon</span>}
            </button>
          ))}
          {user.role === 'reviewer' && (
            <>
              <div className="label">Admin</div>
              <button className={view === 'audit' ? 'on' : ''} onClick={() => setView('audit')}>Audit log</button>
            </>
          )}
        </nav>
        <div className="who">
          <div>{user.name}</div>
          <div className="muted small">{user.role}</div>
          <button className="link" onClick={logout}>Sign out</button>
        </div>
      </aside>
      <main className="main">
        {view === 'clients' && <Clients user={user} />}
        {view === 'audit' && <Audit />}
        {ModuleView && <ModuleView user={user} />}
      </main>
    </div>
  );
}
