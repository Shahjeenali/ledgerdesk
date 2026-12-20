const express = require('express');
const cors = require('cors');
const authRoutes = require('./routes/authRoutes');
const clientRoutes = require('./routes/clientRoutes');
const auditRoutes = require('./routes/auditRoutes');
const modules = require('./modules');
const { protect } = require('./middleware/auth');
const { notFound, errorHandler } = require('./middleware/errorHandler');

const app = express();

app.use(cors({ origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173' }));
app.use(express.json({ limit: '2mb' }));

app.get('/api/health', (req, res) => res.json({ ok: true }));
app.use('/api/auth', authRoutes);
app.use('/api/clients', clientRoutes);
app.use('/api/audit', auditRoutes);

// Module manifest for the frontend sidebar (router objects are not sent).
app.get('/api/modules', protect, (req, res) =>
  res.json(modules.map(({ id, name, description, status }) => ({ id, name, description, status })))
);

// Mount each active module's own router under /api/m/<id>.
modules
  .filter((m) => m.status === 'active' && m.router)
  .forEach((m) => app.use(`/api/m/${m.id}`, protect, m.router));

app.use(notFound);
app.use(errorHandler);

module.exports = app;
