/*
 * Test harness: in-memory MongoDB + the real Express app (server.js exports
 * `app` without listening). Each test file gets a fresh database.
 */
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'a'.repeat(40);
process.env.JWT_REFRESH_SECRET = 'b'.repeat(40);
process.env.RATE_LIMIT_MAX = '100000';
process.env.AUTH_RATE_LIMIT_MAX = '100000';
process.env.UPLOAD_DIR = process.env.UPLOAD_DIR || 'uploads-test';

const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const request = require('supertest');

let mongod;

async function startDb() {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
}

async function stopDb() {
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
}

function getApp() {
  return require('../server');
}

let counter = 0;
/** Registers a user through the API and returns { token, refreshToken, user }. */
async function registerUser(app, overrides = {}) {
  counter += 1;
  const res = await request(app)
    .post('/api/auth/register')
    .send({ identifier: `user${counter}_${Date.now()}@test.local`, password: 'password123', country: 'ZM', fullName: 'Test User', ...overrides });
  if (res.status !== 201) throw new Error(`register failed: ${res.status} ${JSON.stringify(res.body)}`);
  return { token: res.body.accessToken, refreshToken: res.body.refreshToken, user: res.body.user };
}

async function makeAdmin(app) {
  const u = await registerUser(app);
  const User = require('../models/User');
  await User.updateOne({ _id: u.user._id }, { $set: { role: 'admin' } });
  return u;
}

/** Sets a wallet balance directly (test setup only). */
async function setBalance(userId, balance) {
  const walletBridge = require('../utils/walletBridge');
  const Wallet = require('../models/Wallet');
  const w = await walletBridge.getWallet(userId);
  await Wallet.updateOne({ _id: w._id }, { $set: { balance } });
}

async function balanceOf(userId) {
  const Wallet = require('../models/Wallet');
  const w = await Wallet.findOne({ user: userId });
  return w ? w.balance : null;
}

module.exports = { startDb, stopDb, getApp, registerUser, makeAdmin, setBalance, balanceOf, request };
