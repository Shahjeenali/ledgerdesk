const mongoose = require('mongoose');
const Client = require('../models/Client');
const { HttpError, asyncHandler } = require('../middleware/errorHandler');

const WRITABLE = ['name', 'gstin', 'contactEmail'];
const pick = (body) => Object.fromEntries(WRITABLE.filter((k) => k in body).map((k) => [k, body[k]]));

const checkId = (req, res, next) =>
  mongoose.isValidObjectId(req.params.id) ? next() : next(new HttpError(400, 'Invalid client id'));

const list = asyncHandler(async (req, res) => res.json(await Client.find().sort('name')));

const create = asyncHandler(async (req, res) => {
  const doc = await Client.create({ ...pick(req.body), createdBy: req.user._id });
  res.status(201).json(doc);
});

const getOne = asyncHandler(async (req, res) => {
  const doc = await Client.findById(req.params.id);
  if (!doc) throw new HttpError(404, 'Client not found');
  res.json(doc);
});

const update = asyncHandler(async (req, res) => {
  const doc = await Client.findByIdAndUpdate(req.params.id, pick(req.body), { new: true, runValidators: true });
  if (!doc) throw new HttpError(404, 'Client not found');
  res.json(doc);
});

const remove = asyncHandler(async (req, res) => {
  const doc = await Client.findByIdAndDelete(req.params.id);
  if (!doc) throw new HttpError(404, 'Client not found');
  res.status(204).end();
});

module.exports = { list, create, getOne, update, remove, checkId };
