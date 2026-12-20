const mongoose = require('mongoose');
const { TYPES } = require('./matcher');

const reconRunSchema = new mongoose.Schema(
  {
    client: { type: mongoose.Schema.Types.ObjectId, ref: 'Client', required: true, index: true },
    period: { type: String, required: true, match: [/^\d{4}-(0[1-9]|1[0-2])$/, 'Period must be YYYY-MM'] },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    booksCount: Number,
    gstrCount: Number,
    summary: { type: mongoose.Schema.Types.Mixed },
  },
  { timestamps: true }
);

const reconItemSchema = new mongoose.Schema(
  {
    run: { type: mongoose.Schema.Types.ObjectId, ref: 'ReconRun', required: true, index: true },
    type: { type: String, enum: TYPES, required: true },
    method: String,
    score: Number,
    reason: String,
    books: { type: mongoose.Schema.Types.Mixed },
    gstr: { type: mongoose.Schema.Types.Mixed },
    // matched rows need no human review; everything else waits for a reviewer
    decision: { type: String, enum: ['not_required', 'pending', 'approved', 'rejected'], default: 'pending' },
    note: { type: String, maxlength: 500 },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    reviewedAt: Date,
  },
  { timestamps: true }
);

module.exports = {
  ReconRun: mongoose.model('ReconRun', reconRunSchema),
  ReconItem: mongoose.model('ReconItem', reconItemSchema),
};
