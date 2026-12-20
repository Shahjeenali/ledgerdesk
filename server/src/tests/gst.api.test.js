process.env.JWT_SECRET = 'test-secret';
const mongoose = require('mongoose');
const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');
const app = require('../app');
const User = require('../models/User');
const Client = require('../models/Client');
const AuditLog = require('../models/AuditLog');
const { ReconRun, ReconItem } = require('../modules/gstReconciliation/models');

let mongod, acc, rev, clientId;
const auth = (t) => ({ Authorization: `Bearer ${t}` });
const signup = async (role) =>
  (await request(app).post('/api/auth/register').send({ name: role, email: `${role}@firm.in`, password: 'password123', role })).body.token;
const G1 = '27ABCDE1234F1Z5';
const row = (o) => ({ gstin: G1, invoice_no: 'INV-1', taxable_value: 1000, tax_amount: 180, ...o });
const URL = '/api/m/gst-reconciliation';

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
});
afterAll(async () => {
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});
beforeEach(async () => {
  await Promise.all([User, Client, AuditLog, ReconRun, ReconItem].map((m) => m.deleteMany({})));
  acc = await signup('accountant');
  rev = await signup('reviewer');
  clientId = (await request(app).post('/api/clients').set(auth(acc)).send({ name: 'Sharma Traders' })).body._id;
});

const createRun = (body, token = acc) => request(app).post(`${URL}/runs`).set(auth(token)).send({ clientId, period: '2026-04', ...body });

describe('POST /runs', () => {
  it('reconciles JSON input, stores items, returns summary', async () => {
    const res = await createRun({
      books: [row(), row({ invoice_no: 'INV-2' }), row({ invoice_no: 'INV-3' })],
      gstr2b: [row(), row({ invoice_no: 'INV-2', taxable_value: 2000, tax_amount: 360 })],
    });
    expect(res.status).toBe(201);
    expect(res.body.summary.counts).toMatchObject({ matched: 1, amount_mismatch: 1, missing_in_2b: 1 });
    expect(await ReconItem.countDocuments({ run: res.body._id })).toBe(3);
    const matched = await ReconItem.findOne({ type: 'matched' });
    expect(matched.decision).toBe('not_required');
    expect((await ReconItem.findOne({ type: 'amount_mismatch' })).decision).toBe('pending');
  });
  it('accepts CSV text', async () => {
    const csv = `gstin,invoice_no,taxable_value,tax_amount\n${G1},INV-1,1000,180\n`;
    const res = await createRun({ booksCsv: csv, gstr2bCsv: csv });
    expect(res.status).toBe(201);
    expect(res.body.summary.counts.matched).toBe(1);
  });
  it('rejects bad rows with row numbers and saves nothing', async () => {
    const res = await createRun({ books: [row(), row({ gstin: 'nope' })], gstr2b: [row()] });
    expect(res.status).toBe(400);
    expect(res.body.details[0]).toMatchObject({ source: 'purchase_register', row: 2 });
    expect(await ReconRun.countDocuments()).toBe(0);
  });
  it('validates period, client, and missing input', async () => {
    expect((await createRun({ period: '2026-13', books: [row()], gstr2b: [row()] })).status).toBe(400);
    expect((await createRun({ books: [row()] })).status).toBe(400);
    const bad = await request(app).post(`${URL}/runs`).set(auth(acc)).send({ clientId: '507f1f77bcf86cd799439011', period: '2026-04', books: [row()], gstr2b: [row()] });
    expect(bad.status).toBe(404);
  });
  it('reviewer cannot create a run; anonymous cannot do anything', async () => {
    expect((await createRun({ books: [row()], gstr2b: [row()] }, rev)).status).toBe(403);
    expect((await request(app).get(`${URL}/runs`)).status).toBe(401);
  });
});

describe('review workflow (maker-checker)', () => {
  let runId, itemId;
  beforeEach(async () => {
    const run = await createRun({ books: [row({ invoice_no: 'ONLY-BOOKS' })], gstr2b: [row({ invoice_no: 'ONLY-2B', taxable_value: 5, tax_amount: 1 })] });
    runId = run.body._id;
    itemId = (await ReconItem.findOne({ run: runId, type: 'missing_in_2b' }))._id;
  });

  it('lists items with filters and shows pending count', async () => {
    const items = await request(app).get(`${URL}/runs/${runId}/items?type=missing_in_2b`).set(auth(rev));
    expect(items.body).toHaveLength(1);
    expect((await request(app).get(`${URL}/runs/${runId}`).set(auth(rev))).body.pending).toBe(2);
    expect((await request(app).get(`${URL}/runs/${runId}/items?type=bogus`).set(auth(rev))).status).toBe(400);
  });
  it('only a reviewer can approve; accountant gets 403', async () => {
    expect((await request(app).patch(`${URL}/items/${itemId}/review`).set(auth(acc)).send({ decision: 'approved' })).status).toBe(403);
  });
  it('reviewer approves once; a second decision is a 409; audit is written', async () => {
    const ok = await request(app).patch(`${URL}/items/${itemId}/review`).set(auth(rev)).send({ decision: 'approved', note: 'Supplier confirmed' });
    expect(ok.status).toBe(200);
    expect(ok.body.decision).toBe('approved');
    expect((await request(app).patch(`${URL}/items/${itemId}/review`).set(auth(rev)).send({ decision: 'rejected' })).status).toBe(409);
    expect((await request(app).get(`${URL}/runs/${runId}`).set(auth(rev))).body.pending).toBe(1);
    const log = await request(app).get('/api/audit').set(auth(rev));
    expect(log.body.map((l) => l.action)).toEqual(expect.arrayContaining(['recon.run.create', 'recon.item.approved']));
    expect((await request(app).get('/api/audit').set(auth(acc))).status).toBe(403);
  });
  it('validates decision and ids', async () => {
    expect((await request(app).patch(`${URL}/items/${itemId}/review`).set(auth(rev)).send({ decision: 'maybe' })).status).toBe(400);
    expect((await request(app).patch(`${URL}/items/123/review`).set(auth(rev)).send({ decision: 'approved' })).status).toBe(400);
    expect((await request(app).patch(`${URL}/items/507f1f77bcf86cd799439011/review`).set(auth(rev)).send({ decision: 'approved' })).status).toBe(404);
  });
});

describe('module registry', () => {
  it('lists gst-reconciliation as active', async () => {
    const res = await request(app).get('/api/modules').set(auth(acc));
    expect(res.body.find((m) => m.id === 'gst-reconciliation').status).toBe('active');
  });
});
