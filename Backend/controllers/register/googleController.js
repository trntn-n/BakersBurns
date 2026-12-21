'use strict';

const { OAuth2Client } = require('google-auth-library');
const { randomUUID, randomBytes } = require('crypto');
const bcrypt = require('bcryptjs');
const User = require('../../models/user');
const Thread = require('../../models/threads');
const Message = require('../../models/messages');
const sequelize = require('../../config/database');
const {
  AUTH_COOKIE_NAME, getCookieOptions, createAuthenticationToken,
} = require('../verification/loginController');

const { mergeGuestCartToUserCart } = require('../verification/cartUtil');
const client = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

function fail(status, message) {
  return Object.assign(new Error(message), { status });
}

async function verifyIdentity(idToken) {
  if (!process.env.GOOGLE_CLIENT_ID) {
    throw fail(503, 'Google sign-in is temporarily unavailable.');
  }
  if (typeof idToken !== 'string' || !idToken || idToken.length > 16384) {
    throw fail(401, 'A valid Google credential is required.');
  }
  let payload;
  try {
    const ticket = await client.verifyIdToken({
      idToken, audience: process.env.GOOGLE_CLIENT_ID,
    });
    payload = ticket.getPayload();
  } catch {
    throw fail(401, 'Google identity could not be verified.');
  }
  const email = typeof payload?.email === 'string'
    ? payload.email.trim().toLowerCase() : '';
  if (!email || !payload.sub || payload.email_verified !== true) {
    throw fail(401, 'A verified Google identity is required.');
  }
  // The existing User model has no persistent Google subject identifier.
  // Only use Google as proof of current email ownership when it is authoritative.
  if (!email.endsWith('@gmail.com') && !payload.hd) {
    throw fail(403, 'Please use email and password for this account.');
  }
  return { email };
}

function validateExisting(user) {
  if (user && (user.role !== 'user' || user.isVerified !== true)) {
    throw fail(403, 'Please use the existing account sign-in or verification flow.');
  }
}

function needsTerms(user) {
  return !user || !user.hasAcceptedPrivacyPolicy || !user.hasAcceptedTermsOfService;
}

function respondError(res, error) {
  if (!error.status) console.error('[GOOGLE AUTH]', error.name);
  return res.status(error.status || 500).json({
    success: false, message: error.status ? error.message : 'Google sign-in failed.',
  });
}

async function checkGoogleUserStatus(req, res) {
  try {
    const { email } = await verifyIdentity(req.body?.idToken);
    const user = await User.findOne({ where: { email } });
    validateExisting(user);
    return res.json({ success: true, needsAcceptance: needsTerms(user) });
  } catch (error) { return respondError(res, error); }
}

async function handleGoogleAuth(req, res) {
  try {
    const body = req.body || {};
    const { email } = await verifyIdentity(body.idToken);
    const accepted = body.hasAcceptedPrivacyPolicy === true &&
      body.hasAcceptedTermsOfService === true;
    const user = await sequelize.transaction(async transaction => {
      let account = await User.findOne({
        where: { email }, transaction, lock: transaction.LOCK.UPDATE,
      });
      validateExisting(account);
      if (needsTerms(account) && !accepted) {
        throw fail(403, 'Please accept the terms and privacy policy.');
      }
      if (!account) {
        // The password column is required. Store a hash of an unguessable,
        // undisclosed password; the normal password reset flow remains available.
        const password = await bcrypt.hash(randomBytes(32).toString('hex'), 12);
        account = await User.create({
          email, username: email, password, role: 'user', isVerified: true,
          hasAcceptedPrivacyPolicy: true, privacyPolicyAcceptedAt: new Date(),
          hasAcceptedTermsOfService: true, termsAcceptedAt: new Date(),
          isOptedInForPromotions: body.isOptedInForPromotions === true,
          isOptedInForEmailUpdates: body.isOptedInForEmailUpdates === true,
        }, { transaction });
        const [thread, created] = await Thread.findOrCreate({
          where: { senderEmail: email, receiverEmail: null },
          defaults: { threadId: randomUUID(), senderEmail: email, receiverEmail: null },
          transaction,
        });
        if (created) {
          await Message.create({
            threadId: thread.threadId, senderUsername: 'NULL',
            receiverUsername: account.username,
            messageBody: 'Hi, welcome to BakersBurns! How can we assist you?',
          }, { transaction });
        }
      } else if (needsTerms(account)) {
        await account.update({
          hasAcceptedPrivacyPolicy: true, privacyPolicyAcceptedAt: new Date(),
          hasAcceptedTermsOfService: true, termsAcceptedAt: new Date(),
        }, { transaction });
      }
      return account;
    });
    await mergeGuestCartToUserCart(body.guestSessionId, user.id);
    const token = createAuthenticationToken(user);
    res.cookie(AUTH_COOKIE_NAME, token, getCookieOptions());
    return res.json({
      success: true,
      user: { id: user.id, username: user.username, role: user.role },
    });
  } catch (error) { return respondError(res, error); }
}

// Both entry points verify the actual signed token; no client email is trusted.
module.exports = {
  handleGoogleAuth, checkGoogleUserStatus, updateTermsAcceptance: handleGoogleAuth,
};
