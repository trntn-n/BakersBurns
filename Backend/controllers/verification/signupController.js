'use strict';

const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { v4: uuidv4 } = require('uuid');

const PendingUser = require('../../models/pendingUser');
const User = require('../../models/user');
const Message = require('../../models/messages');
const Thread = require('../../models/threads');

const sendVerificationEmail = require('../../utils/buildEmail');

const PENDING_USER_LIFETIME_MS = 24 * 60 * 60 * 1000;
const AUTH_COOKIE_LIFETIME_MS = 60 * 60 * 1000;
const AUTH_ISSUER = 'bakersburns-api';
const AUTH_AUDIENCE = 'bakersburns-customer';
const VERIFICATION_AUDIENCE = 'bakersburns-email-verification';

const isProduction = process.env.NODE_ENV === 'production';

const AUTH_COOKIE_NAME = isProduction
  ? '__Host-bb_session'
  : 'bb_session';

const RESTRICTED_USERNAMES = new Set([
  'null',
  'admin',
  'administrator',
  'root',
  'support',
  'system',
]);

const getJwtSecret = () => {
  const secret = process.env.JWT_SECRET;

  if (!secret) {
    throw new Error('JWT_SECRET is not configured.');
  }

  return secret;
};

const normalizeEmail = (value) =>
  String(value || '').trim().toLowerCase();

const normalizeUsername = (value) =>
  String(value || '').trim();

const normalizePhoneNumber = (value) => {
  if (value === undefined || value === null) {
    return null;
  }

  const phoneNumber = String(value).trim();
  return phoneNumber || null;
};

const isValidEmail = (value) =>
  value.length <= 320 &&
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

const isValidUsername = (value) =>
  value.length >= 3 &&
  value.length <= 50 &&
  /^[A-Za-z0-9._-]+$/.test(value);

const isRestrictedUsername = (username) =>
  RESTRICTED_USERNAMES.has(username.toLowerCase());

const isValidPassword = (password) =>
  typeof password === 'string' &&
  password.length >= 8 &&
  Buffer.byteLength(password, 'utf8') <= 72;

const getCustomerFrontendUrl = () => {
  const value = isProduction
    ? process.env.REGISTER_FRONTEND ||
      process.env.CUSTOMER_FRONTEND ||
      process.env.USER_FRONTEND
    : process.env.REGISTER_FRONTEND ||
      process.env.CUSTOMER_FRONTEND ||
      process.env.DEV_USER_URL ||
      process.env.USER_FRONTEND;

  return (
    String(value || '').replace(/\/+$/, '') ||
    'http://localhost:4001'
  );
};

const getLoginUrl = () =>
  process.env.LOGIN_URL ||
  `${getCustomerFrontendUrl()}/login`;

const getAuthCookieOptions = () => ({
  httpOnly: true,
  secure: isProduction,
  sameSite: 'strict',
  path: '/',
  maxAge: AUTH_COOKIE_LIFETIME_MS,
});

const isPendingUserExpired = (pendingUser) => {
  const createdAt = new Date(pendingUser.createdAt).getTime();

  return (
    !Number.isFinite(createdAt) ||
    Date.now() - createdAt > PENDING_USER_LIFETIME_MS
  );
};

const createVerificationToken = (email) =>
  jwt.sign(
    {
      email,
      purpose: 'email-verification',
    },
    getJwtSecret(),
    {
      algorithm: 'HS256',
      expiresIn: '24h',
      issuer: AUTH_ISSUER,
      audience: VERIFICATION_AUDIENCE,
    }
  );

const verifyEmailToken = (token) =>
  jwt.verify(token, getJwtSecret(), {
    algorithms: ['HS256'],
    issuer: AUTH_ISSUER,
    audience: VERIFICATION_AUDIENCE,
  });

const createAuthenticationToken = (user) =>
  jwt.sign(
    {
      id: user.id,
      sub: String(user.id),
    },
    getJwtSecret(),
    {
      algorithm: 'HS256',
      expiresIn: '1h',
      issuer: AUTH_ISSUER,
      audience: AUTH_AUDIENCE,
    }
  );

const setAuthenticationCookie = (res, user) => {
  const token = createAuthenticationToken(user);

  res.cookie(
    AUTH_COOKIE_NAME,
    token,
    getAuthCookieOptions()
  );
};

/*
 * POST /sign-up
 */
const signup = async (req, res) => {
  const {
    userName,
    email,
    password,
    phoneNumber,
    isOptedInForPromotions = false,
    isOptedInForEmailUpdates = false,
    hasAcceptedPrivacyPolicy,
    hasAcceptedTermsOfService,
  } = req.body || {};

  const normalizedUsername = normalizeUsername(userName);
  const normalizedEmail = normalizeEmail(email);
  const normalizedPhoneNumber =
    normalizePhoneNumber(phoneNumber);

  if (
    !isValidUsername(normalizedUsername) ||
    isRestrictedUsername(normalizedUsername)
  ) {
    return res.status(400).json({
      message:
        'Username must be 3–50 characters and may contain only ' +
        'letters, numbers, periods, underscores, and hyphens.',
    });
  }

  if (!isValidEmail(normalizedEmail)) {
    return res.status(400).json({
      message: 'Please enter a valid email address.',
    });
  }

  if (!isValidPassword(password)) {
    return res.status(400).json({
      message:
        'Password must contain at least 8 characters and must not ' +
        'exceed 72 UTF-8 bytes.',
    });
  }

  if (
    normalizedPhoneNumber &&
    normalizedPhoneNumber.length > 30
  ) {
    return res.status(400).json({
      message: 'Please enter a valid phone number.',
    });
  }

  if (
    hasAcceptedPrivacyPolicy !== true ||
    hasAcceptedTermsOfService !== true
  ) {
    return res.status(400).json({
      message:
        'You must accept the Privacy Policy and Terms of Service.',
    });
  }

  try {
    const [registeredEmail, registeredUsername] =
      await Promise.all([
        User.findOne({
          where: { email: normalizedEmail },
          attributes: ['id'],
        }),
        User.findOne({
          where: { username: normalizedUsername },
          attributes: ['id'],
        }),
      ]);

    if (registeredEmail) {
      return res.status(409).json({
        message:
          'This email is already registered. Please log in.',
      });
    }

    if (registeredUsername) {
      return res.status(409).json({
        message: 'That username is already registered.',
      });
    }

    const pendingUsername = await PendingUser.findOne({
      where: { userName: normalizedUsername },
    });

    if (
      pendingUsername &&
      normalizeEmail(pendingUsername.email) !== normalizedEmail &&
      !isPendingUserExpired(pendingUsername)
    ) {
      return res.status(409).json({
        message:
          'That username is awaiting email verification.',
      });
    }

    let pendingUser = await PendingUser.findOne({
      where: { email: normalizedEmail },
    });

    if (pendingUser && !isPendingUserExpired(pendingUser)) {
      const verificationToken =
        createVerificationToken(normalizedEmail);

      await pendingUser.update({ verificationToken });

      await sendVerificationEmail(
        normalizedEmail,
        verificationToken,
        'sign-up'
      );

      return res.status(200).json({
        message:
          'Verification email resent. Please check your inbox.',
      });
    }

    if (pendingUser) {
      await pendingUser.destroy();
    }

    const [hashedPassword, verificationToken] =
      await Promise.all([
        bcrypt.hash(password, 12),
        Promise.resolve(
          createVerificationToken(normalizedEmail)
        ),
      ]);

    pendingUser = await PendingUser.create({
      userName: normalizedUsername,
      email: normalizedEmail,
      password: hashedPassword,
      phoneNumber: normalizedPhoneNumber,
      verificationToken,
      role: 'user',
      isOptedInForPromotions:
        isOptedInForPromotions === true,
      isOptedInForEmailUpdates:
        isOptedInForEmailUpdates === true,
      hasAcceptedPrivacyPolicy: true,
      privacyPolicyAcceptedAt: new Date(),
      hasAcceptedTermsOfService: true,
      termsAcceptedAt: new Date(),
      createdAt: new Date(),
    });

    try {
      await sendVerificationEmail(
        normalizedEmail,
        verificationToken,
        'sign-up'
      );
    } catch (emailError) {
      console.error(
        'Pending user created, but verification email failed:',
        {
          message: emailError.message,
        }
      );

      return res.status(502).json({
        message:
          'Your registration was saved, but the verification ' +
          'email could not be sent. Please use the resend ' +
          'verification option.',
      });
    }

    return res.status(200).json({
      message:
        'Verification email sent. Please verify your email.',
    });
  } catch (error) {
    console.error('Signup error:', {
      name: error.name,
      message: error.message,
    });

    return res.status(500).json({
      message: 'Signup failed.',
    });
  }
};

/*
 * POST /check-username
 */
const checkUsername = async (req, res) => {
  const normalizedUsername = normalizeUsername(
    req.body?.userName
  );

  if (
    !isValidUsername(normalizedUsername) ||
    isRestrictedUsername(normalizedUsername)
  ) {
    return res.status(400).json({
      message: 'Invalid username. Please choose another.',
    });
  }

  try {
    const pendingUser = await PendingUser.findOne({
      where: { userName: normalizedUsername },
    });

    if (pendingUser && !isPendingUserExpired(pendingUser)) {
      return res.status(409).json({
        message: 'Username is awaiting verification.',
      });
    }

    if (pendingUser) {
      await pendingUser.destroy();
    }

    const existingUser = await User.findOne({
      where: { username: normalizedUsername },
      attributes: ['id'],
    });

    if (existingUser) {
      return res.status(409).json({
        message: 'Username is already registered.',
      });
    }

    return res.status(200).json({
      message: 'Username is available.',
    });
  } catch (error) {
    console.error('Username availability check failed:', {
      name: error.name,
      message: error.message,
    });

    return res.status(500).json({
      message: 'Unable to check username availability.',
    });
  }
};

/*
 * GET /verify
 *
 * A successful verification creates the account and immediately establishes
 * the authenticated session. No separate email-only token endpoint is needed.
 */
const createAccount = async (req, res) => {
  const normalizedEmail = normalizeEmail(req.query?.email);
  const token = String(req.query?.token || '').trim();

  if (!isValidEmail(normalizedEmail) || !token) {
    return res.status(400).json({
      message: 'The verification link is invalid or incomplete.',
    });
  }

  let decoded;

  try {
    decoded = verifyEmailToken(token);
  } catch (error) {
    return res.status(400).json({
      message: 'The verification link is invalid or expired.',
    });
  }

  if (
    normalizeEmail(decoded.email) !== normalizedEmail ||
    decoded.purpose !== 'email-verification'
  ) {
    return res.status(400).json({
      message:
        'The verification token does not match this account.',
    });
  }

  const sequelize = User.sequelize;

  try {
    const newUser = await sequelize.transaction(
      async (transaction) => {
        const pendingUser = await PendingUser.findOne({
          where: { email: normalizedEmail },
          transaction,
          lock: transaction.LOCK.UPDATE,
        });

        if (!pendingUser) {
          const error = new Error('PENDING_ACCOUNT_NOT_FOUND');
          error.statusCode = 404;
          throw error;
        }

        if (isPendingUserExpired(pendingUser)) {
          await pendingUser.destroy({ transaction });

          const error = new Error('PENDING_ACCOUNT_EXPIRED');
          error.statusCode = 410;
          throw error;
        }

        if (pendingUser.verificationToken !== token) {
          const error = new Error('VERIFICATION_TOKEN_REPLACED');
          error.statusCode = 400;
          throw error;
        }

        const existingUser = await User.findOne({
          where: { email: normalizedEmail },
          transaction,
          lock: transaction.LOCK.UPDATE,
        });

        if (existingUser) {
          await pendingUser.destroy({ transaction });

          const error = new Error('ACCOUNT_ALREADY_EXISTS');
          error.statusCode = 409;
          throw error;
        }

        const usernameConflict = await User.findOne({
          where: { username: pendingUser.userName },
          transaction,
          lock: transaction.LOCK.UPDATE,
        });

        if (usernameConflict) {
          const error = new Error('USERNAME_CONFLICT');
          error.statusCode = 409;
          throw error;
        }

        const createdUser = await User.create(
          {
            username: pendingUser.userName,
            email: pendingUser.email,
            password: pendingUser.password,
            phoneNumber: pendingUser.phoneNumber,
            isOptedInForPromotions:
              pendingUser.isOptedInForPromotions === true,
            isOptedInForEmailUpdates:
              pendingUser.isOptedInForEmailUpdates === true,
            hasAcceptedPrivacyPolicy: Boolean(
              pendingUser.privacyPolicyAcceptedAt
            ),
            privacyPolicyAcceptedAt:
              pendingUser.privacyPolicyAcceptedAt || null,
            hasAcceptedTermsOfService: Boolean(
              pendingUser.termsAcceptedAt
            ),
            termsAcceptedAt:
              pendingUser.termsAcceptedAt || null,
            isVerified: true,
            role: 'user',
          },
          { transaction }
        );

        await pendingUser.destroy({ transaction });

        let thread = await Thread.findOne({
          where: {
            senderEmail: normalizedEmail,
            receiverEmail: null,
          },
          transaction,
          lock: transaction.LOCK.UPDATE,
        });

        if (!thread) {
          thread = await Thread.create(
            {
              threadId: uuidv4(),
              senderEmail: normalizedEmail,
              receiverEmail: null,
              adminId: null,
            },
            { transaction }
          );
        }

        const existingWelcomeMessage =
          await Message.findOne({
            where: {
              threadId: thread.threadId,
              receiverUsername: createdUser.username,
            },
            transaction,
          });

        if (!existingWelcomeMessage) {
          await Message.create(
            {
              threadId: thread.threadId,
              senderUsername: null,
              receiverUsername: createdUser.username,
              messageBody:
                'Hi, welcome to BakersBurns. How can I help?',
              createdAt: new Date(),
            },
            { transaction }
          );
        }

        return createdUser;
      }
    );

    setAuthenticationCookie(res, newUser);

    return res.status(200).json({
      message: 'Account created successfully.',
      verified: true,
      redirectUrl: getCustomerFrontendUrl(),
      user: {
        id: newUser.id,
        username: newUser.username,
        role: newUser.role,
      },
    });
  } catch (error) {
    const knownErrors = {
      PENDING_ACCOUNT_NOT_FOUND: {
        status: 404,
        message:
          'Pending account not found or already verified.',
      },
      PENDING_ACCOUNT_EXPIRED: {
        status: 410,
        message:
          'Your pending registration expired. Please sign up again.',
      },
      VERIFICATION_TOKEN_REPLACED: {
        status: 400,
        message:
          'This verification link has been replaced. Please use ' +
          'the most recent verification email.',
      },
      ACCOUNT_ALREADY_EXISTS: {
        status: 409,
        message:
          'This email is already registered. Please log in.',
        redirectUrl: getLoginUrl(),
      },
      USERNAME_CONFLICT: {
        status: 409,
        message:
          'That username was registered by another account. ' +
          'Please restart signup with a different username.',
      },
    };

    const knownError = knownErrors[error.message];

    if (knownError) {
      return res
        .status(knownError.status)
        .json(knownError);
    }

    console.error('Account creation failed:', {
      name: error.name,
      message: error.message,
    });

    return res.status(500).json({
      message:
        'The account could not be created. Please try again.',
    });
  }
};

/*
 * POST /generate-login-token
 *
 * This legacy route previously accepted only an email address and then issued
 * a fully authenticated cookie. That allowed account impersonation. Keep this
 * handler temporarily so an old route does not crash the server, but never
 * issue a session from it. Remove the route after the frontend is migrated.
 */
const generateLoginTokenAndSetCookie = async (req, res) =>
  res.status(410).json({
    message:
      'This login endpoint has been retired. Please use the normal ' +
      'login or email-verification flow.',
  });

/*
 * POST /resend-verification
 */
const resendVerificationEmail = async (req, res) => {
  const normalizedEmail = normalizeEmail(req.body?.email);

  if (!isValidEmail(normalizedEmail)) {
    return res.status(400).json({
      message: 'Please provide a valid email address.',
    });
  }

  try {
    const pendingUser = await PendingUser.findOne({
      where: { email: normalizedEmail },
    });

    if (!pendingUser) {
      return res.status(404).json({
        message:
          'Pending account not found or already verified.',
      });
    }

    if (isPendingUserExpired(pendingUser)) {
      await pendingUser.destroy();

      return res.status(410).json({
        message:
          'Your pending registration expired. Please sign up again.',
      });
    }

    const verificationToken =
      createVerificationToken(normalizedEmail);

    await pendingUser.update({ verificationToken });

    await sendVerificationEmail(
      normalizedEmail,
      verificationToken,
      'sign-up'
    );

    return res.status(200).json({
      message:
        'Verification email resent. Please check your inbox.',
    });
  } catch (error) {
    console.error('Resend verification failed:', {
      name: error.name,
      message: error.message,
    });

    return res.status(500).json({
      message:
        'The verification email could not be sent.',
    });
  }
};

module.exports = {
  signup,
  resendVerificationEmail,
  checkUsername,
  createAccount,
  generateLoginTokenAndSetCookie,
};