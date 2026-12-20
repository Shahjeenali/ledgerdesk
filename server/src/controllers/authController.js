const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { HttpError, asyncHandler } = require('../middleware/errorHandler');

// Compared against when the email is unknown, so both failure paths take similar time.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);

const signToken = (user) => jwt.sign({ sub: user._id.toString(), role: user.role }, process.env.JWT_SECRET, { expiresIn: '8h' });

const register = asyncHandler(async (req, res) => {
  const { name, email, password, role } = req.body;
  if (typeof password !== 'string' || password.length < 8) {
    throw new HttpError(400, 'Password must be at least 8 characters');
  }
  const passwordHash = await bcrypt.hash(password, 10);
  const user = await User.create({ name, email, passwordHash, role });
  res.status(201).json({ token: signToken(user), user });
});

const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  const user = await User.findOne({ email: String(email || '').toLowerCase() }).select('+passwordHash');
  // Same message AND similar timing for unknown email and wrong password.
  const matches = typeof password === 'string' && (await bcrypt.compare(password, user ? user.passwordHash : DUMMY_HASH));
  if (!user || !matches) throw new HttpError(401, 'Invalid email or password');
  res.json({ token: signToken(user), user });
});

const me = (req, res) => res.json({ user: req.user });

module.exports = { register, login, me };
