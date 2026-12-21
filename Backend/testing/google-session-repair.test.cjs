'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../controllers/register/googleController.js'), 'utf8');
function setup({ payload = { email: 'customer@gmail.com', sub: 'subject', email_verified: true }, existing = null, verifyFails = false } = {}) {
  const calls = { verify: 0, create: 0, update: 0, cookie: 0 };
  const account = { id: 7, username: 'customer', role: 'user', ...existing };
  if (existing) account.update = async () => { calls.update++; };
  const mocks = {
    'google-auth-library': { OAuth2Client: class { async verifyIdToken() { calls.verify++; if (verifyFails) throw Error('invalid'); return { getPayload: () => payload }; } } },
    'crypto': require('node:crypto'),
    'bcryptjs': { hash: async () => 'mock-hash' },
    '../../models/user': { findOne: async () => existing ? account : null, create: async (data) => { calls.create++; calls.user = data; return { ...data, id: 8 }; } },
    '../../models/threads': { findOrCreate: async () => [{ threadId: 'thread' }, true] },
    '../../models/messages': { create: async () => {} },
    '../../config/database': { transaction: async fn => fn({ LOCK: { UPDATE: 'UPDATE' } }) },
    '../verification/loginController': { AUTH_COOKIE_NAME: '__Host-bb_session', getCookieOptions: () => ({ secure: true, httpOnly: true }), createAuthenticationToken: () => 'mock-token' },
  };
  const module = { exports: {} };
  vm.runInNewContext(source, { module, require: name => mocks[name], process: { env: { GOOGLE_CLIENT_ID: 'mock-id' } }, console });
  const res = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; }, cookie(name) { calls.cookie++; calls.cookieName = name; } };
  return { handlers: module.exports, res, calls };
}
test('email alone cannot create verified account', async () => {
  const { handlers, res, calls } = setup();
  await handlers.updateTermsAcceptance({ body: { email: 'victim@example.com', hasAcceptedTermsOfService: true, hasAcceptedPrivacyPolicy: true } }, res);
  assert.equal(res.statusCode, 401); assert.equal(calls.create, 0); assert.equal(calls.cookie, 0);
});
test('invalid token and unverified email are rejected', async () => {
  for (const options of [{ verifyFails: true }, { payload: { email: 'customer@gmail.com', sub: 'x', email_verified: false } }]) {
    const { handlers, res, calls } = setup(options);
    await handlers.handleGoogleAuth({ body: { idToken: 'token' } }, res);
    assert.equal(res.statusCode, 401); assert.equal(calls.cookie, 0);
  }
});
test('new account uses verified identity and new cookie, not body email', async () => {
  const { handlers, res, calls } = setup();
  await handlers.updateTermsAcceptance({ body: { idToken: 'token', email: 'other@example.com', hasAcceptedTermsOfService: true, hasAcceptedPrivacyPolicy: true, isOptedInForPromotions: true } }, res);
  assert.equal(res.statusCode, 200); assert.equal(calls.user.email, 'customer@gmail.com'); assert.equal(calls.user.isOptedInForPromotions, true); assert.equal(calls.cookieName, '__Host-bb_session'); assert.equal(res.body.user.role, 'user');
});
test('existing verified user signs in without changing preferences', async () => {
  const { handlers, res, calls } = setup({ existing: { isVerified: true, hasAcceptedPrivacyPolicy: true, hasAcceptedTermsOfService: true } });
  await handlers.handleGoogleAuth({ body: { idToken: 'token' } }, res);
  assert.equal(res.statusCode, 200); assert.equal(calls.create, 0); assert.equal(calls.update, 0); assert.equal(calls.cookie, 1);
});
test('existing account with admin role cannot use customer Google login', async () => {
  const { handlers, res, calls } = setup({ existing: { role: 'admin', isVerified: true } });
  await handlers.handleGoogleAuth({ body: { idToken: 'token' } }, res);
  assert.equal(res.statusCode, 403); assert.equal(calls.cookie, 0);
});
test('non-authoritative email does not silently link an account', async () => {
  const { handlers, res, calls } = setup({ payload: { email: 'customer@example.com', sub: 'x', email_verified: true } });
  await handlers.handleGoogleAuth({ body: { idToken: 'token' } }, res);
  assert.equal(res.statusCode, 403); assert.equal(calls.cookie, 0);
});
test('terms acceptance is required before new account creation', async () => {
  const { handlers, res, calls } = setup();
  await handlers.handleGoogleAuth({ body: { idToken: 'token' } }, res);
  assert.equal(res.statusCode, 403); assert.equal(calls.create, 0);
});
