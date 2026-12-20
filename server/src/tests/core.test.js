process.env.JWT_SECRET = 'test-secret';
const mongoose = require('mongoose');
const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');
const app = require('../app');
const User = require('../models/User');
const Client = require('../models/Client');

let mongod;
beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
});
afterAll(async () => {
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});
beforeEach(async () => {
  await User.deleteMany({});
  await Client.deleteMany({});
});

const signup = async (role = 'accountant', email = `${role}@firm.in`) => {
  const res = await request(app).post('/api/auth/register').send({ name: 'Test User', email, password: 'password123', role });
  return res.body.token;
};
const auth = (t) => ({ Authorization: `Bearer ${t}` });

describe('auth', () => {
  it('registers and never returns the password hash', async () => {
    const res = await request(app).post('/api/auth/register').send({ name: 'A', email: 'A@Firm.in', password: 'password123' });
    expect(res.status).toBe(201);
    expect(res.body.token).toBeTruthy();
    expect(res.body.user.email).toBe('a@firm.in');
    expect(res.body.user.passwordHash).toBeUndefined();
  });
  it('stores a hash, not the plain password', async () => {
    await signup();
    const u = await User.findOne().select('+passwordHash');
    expect(u.passwordHash).not.toBe('password123');
    expect(u.passwordHash.startsWith('$2')).toBe(true);
  });
  it('rejects short password, bad email, bad role, duplicate email', async () => {
    const base = { name: 'A', email: 'a@firm.in', password: 'password123' };
    expect((await request(app).post('/api/auth/register').send({ ...base, password: 'short' })).status).toBe(400);
    expect((await request(app).post('/api/auth/register').send({ ...base, email: 'nope' })).status).toBe(400);
    expect((await request(app).post('/api/auth/register').send({ ...base, role: 'admin' })).status).toBe(400);
    await request(app).post('/api/auth/register').send(base);
    expect((await request(app).post('/api/auth/register').send(base)).status).toBe(409);
  });
  it('logs in with right credentials, rejects wrong ones with the same message', async () => {
    await signup();
    const ok = await request(app).post('/api/auth/login').send({ email: 'accountant@firm.in', password: 'password123' });
    expect(ok.status).toBe(200);
    const badPw = await request(app).post('/api/auth/login').send({ email: 'accountant@firm.in', password: 'wrong' });
    const badUser = await request(app).post('/api/auth/login').send({ email: 'ghost@firm.in', password: 'password123' });
    expect(badPw.status).toBe(401);
    expect(badUser.body.error).toBe(badPw.body.error);
  });
  it('protects /me', async () => {
    expect((await request(app).get('/api/auth/me')).status).toBe(401);
    expect((await request(app).get('/api/auth/me').set(auth('garbage'))).status).toBe(401);
    const t = await signup();
    expect((await request(app).get('/api/auth/me').set(auth(t))).body.user.role).toBe('accountant');
  });
});

describe('clients and roles', () => {
  const valid = { name: 'Sharma Traders', gstin: '27ABCDE1234F1Z5', contactEmail: 'accounts@sharma.in' };

  it('requires login', async () => {
    expect((await request(app).get('/api/clients')).status).toBe(401);
  });
  it('accountant can create/update/delete; reviewer is read-only', async () => {
    const acc = await signup('accountant');
    const rev = await signup('reviewer');
    const created = await request(app).post('/api/clients').set(auth(acc)).send(valid);
    expect(created.status).toBe(201);
    const id = created.body._id;

    expect((await request(app).get('/api/clients').set(auth(rev))).body).toHaveLength(1);
    expect((await request(app).post('/api/clients').set(auth(rev)).send({ name: 'X' })).status).toBe(403);
    expect((await request(app).put(`/api/clients/${id}`).set(auth(rev)).send({ name: 'Y' })).status).toBe(403);
    expect((await request(app).delete(`/api/clients/${id}`).set(auth(rev))).status).toBe(403);

    const upd = await request(app).put(`/api/clients/${id}`).set(auth(acc)).send({ name: 'Sharma & Sons' });
    expect(upd.body.name).toBe('Sharma & Sons');
    expect((await request(app).delete(`/api/clients/${id}`).set(auth(acc))).status).toBe(204);
  });
  it('validates GSTIN, name, duplicates, ids', async () => {
    const acc = await signup();
    expect((await request(app).post('/api/clients').set(auth(acc)).send({ ...valid, gstin: '123' })).status).toBe(400);
    expect((await request(app).post('/api/clients').set(auth(acc)).send({})).status).toBe(400);
    await request(app).post('/api/clients').set(auth(acc)).send(valid);
    expect((await request(app).post('/api/clients').set(auth(acc)).send(valid)).status).toBe(409);
    expect((await request(app).get('/api/clients/123').set(auth(acc))).status).toBe(400);
    expect((await request(app).get('/api/clients/507f1f77bcf86cd799439011').set(auth(acc))).status).toBe(404);
  });
});

describe('module registry', () => {
  it('serves a manifest without leaking routers, requires login', async () => {
    expect((await request(app).get('/api/modules')).status).toBe(401);
    const t = await signup();
    const res = await request(app).get('/api/modules').set(auth(t));
    expect(res.status).toBe(200);
    const notice = res.body.find((m) => m.id === 'notice-reader');
    expect(notice).toEqual({ id: 'notice-reader', name: 'Notice Reader', description: expect.any(String), status: 'coming-soon' });
    expect(res.body.every((m) => m.router === undefined)).toBe(true);
  });
  it('does not mount coming-soon modules', async () => {
    const t = await signup();
    expect((await request(app).get('/api/m/notice-reader').set(auth(t))).status).toBe(404);
  });
});
