const mongoose = require('mongoose');

// Format: 2 digits state code + 10-char PAN + entity digit + 'Z' + checksum char
const GSTIN_REGEX = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

const clientSchema = new mongoose.Schema(
  {
    name: { type: String, required: [true, 'Client name is required'], trim: true, maxlength: 150, unique: true },
    gstin: {
      type: String,
      trim: true,
      uppercase: true,
      validate: { validator: (v) => !v || GSTIN_REGEX.test(v), message: 'GSTIN format is invalid' },
    },
    contactEmail: { type: String, trim: true, lowercase: true, match: [/^\S+@\S+\.\S+$|^$/, 'Contact email is not valid'] },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Client', clientSchema);
module.exports.GSTIN_REGEX = GSTIN_REGEX;
