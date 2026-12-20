const mongoose = require('mongoose');
const Client = require('../../models/Client');
const audit = require('../../middleware/audit');
const { HttpError, asyncHandler } = require('../../middleware/errorHandler');
const { ReconRun, ReconItem } = require('./models');
const { reconcile, summarize, TYPES } = require('./matcher');
const { csvToObjects, validateRecords } = require('./parse');

const checkId = (req, res, next) =>
  mongoose.isValidObjectId(req.params.id) ? next() : next(new HttpError(400, 'Invalid id'));

// Accept either a JSON array (books / gstr2b) or CSV text (booksCsv / gstr2bCsv).
const rowsFrom = (body, jsonKey, csvKey) =>
  typeof body[csvKey] === 'string' ? csvToObjects(body[csvKey]) : body[jsonKey];

const createRun = asyncHandler(async (req, res) => {
  const { clientId, period } = req.body;
  if (!mongoose.isValidObjectId(clientId)) throw new HttpError(400, 'clientId is invalid');
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(period))) throw new HttpError(400, 'period must be YYYY-MM');
  const client = await Client.findById(clientId);
  if (!client) throw new HttpError(404, 'Client not found');

  const b = validateRecords(rowsFrom(req.body, 'books', 'booksCsv'), 'purchase_register');
  const g = validateRecords(rowsFrom(req.body, 'gstr2b', 'gstr2bCsv'), 'gstr2b');
  const errors = [...b.errors, ...g.errors];
  if (errors.length) {
    return res.status(400).json({ error: 'Input validation failed', total: errors.length, details: errors.slice(0, 20) });
  }

  const results = reconcile(b.records, g.records);
  const summary = summarize(results, b.records.length);

  const run = await ReconRun.create({
    client: client._id,
    period,
    createdBy: req.user._id,
    booksCount: b.records.length,
    gstrCount: g.records.length,
    summary,
  });
  await ReconItem.insertMany(
    results.map((r) => ({
      run: run._id,
      type: r.type,
      method: r.method,
      score: r.score,
      reason: r.reason,
      books: r.books,
      gstr: r.gstr,
      decision: r.type === 'matched' ? 'not_required' : 'pending',
    }))
  );
  await audit(req, 'recon.run.create', 'ReconRun', run._id, { client: client.name, period, summary: summary.counts });
  res.status(201).json(run);
});

const listRuns = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.clientId) {
    if (!mongoose.isValidObjectId(req.query.clientId)) throw new HttpError(400, 'clientId is invalid');
    filter.client = req.query.clientId;
  }
  res.json(await ReconRun.find(filter).sort('-createdAt').populate('client', 'name gstin'));
});

const getRun = asyncHandler(async (req, res) => {
  const run = await ReconRun.findById(req.params.id).populate('client', 'name gstin');
  if (!run) throw new HttpError(404, 'Run not found');
  const pending = await ReconItem.countDocuments({ run: run._id, decision: 'pending' });
  res.json({ ...run.toObject(), pending });
});

const listItems = asyncHandler(async (req, res) => {
  const { type, decision } = req.query;
  const filter = { run: req.params.id };
  if (type) {
    if (!TYPES.includes(type)) throw new HttpError(400, 'Invalid type filter');
    filter.type = type;
  }
  if (decision) {
    if (!['not_required', 'pending', 'approved', 'rejected'].includes(decision)) throw new HttpError(400, 'Invalid decision filter');
    filter.decision = decision;
  }
  res.json(await ReconItem.find(filter).sort({ type: 1, _id: 1 }));
});

const reviewItem = asyncHandler(async (req, res) => {
  const { decision, note } = req.body;
  if (!['approved', 'rejected'].includes(decision)) throw new HttpError(400, 'decision must be approved or rejected');
  if (note !== undefined && String(note).length > 500) throw new HttpError(400, 'note must be 500 characters or fewer');

  // Atomic: only a still-pending item can be reviewed, so two reviewers can't both decide.
  const item = await ReconItem.findOneAndUpdate(
    { _id: req.params.id, decision: 'pending' },
    { decision, note, reviewedBy: req.user._id, reviewedAt: new Date() },
    { new: true, runValidators: true }
  );
  if (!item) {
    const exists = await ReconItem.exists({ _id: req.params.id });
    throw new HttpError(exists ? 409 : 404, exists ? 'Item is not pending review' : 'Item not found');
  }
  await audit(req, `recon.item.${decision}`, 'ReconItem', item._id, { type: item.type, note });
  res.json(item);
});

module.exports = { createRun, listRuns, getRun, listItems, reviewItem, checkId };
