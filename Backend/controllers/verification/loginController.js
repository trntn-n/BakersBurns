'use strict';

const { customerFrontendUrl } = require('../../utils/customerFrontend');

const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const {
  findUserByUsername,
  findUserByEmail,
} = require('../../models/loginUser');

const { mergeGuestCartToUserCart } = require('./cartUtil');

const ONE_HOUR_IN_MS = 60 * 60 * 1000;

const isProduction = process.env.NODE_ENV === 'production';

const AUTH_COOKIE_NAME = isProduction
  ? '__Host-bb_session'
  : 'bb_session';

const getCookieOptions = () => ({
  httpOnly: true,

  // Required for the __Host- prefix in production.
  secure: isProduction,

  // Prevent the browser from including the cookie in cross-site requests.
  sameSite: 'strict',

  // Required for the __Host- prefix.
  path: '/',

  maxAge: ONE_HOUR_IN_MS,

  // Do not add a domain property.
  // This keeps the cookie host-only to api.bakersburns.com.
});

const normalizeIdentifier = (value) => {
  if (typeof value !== 'string') {
    return '';
  }

  return value.trim().toLowerCase();
};

const normalizeGuestSessionId = (value) => {
  if (typeof value !== 'string') {
    return null;
  }

  const normalizedValue = value.trim();

  if (!normalizedValue || normalizedValue.length > 255) {
    return null;
  }

  return normalizedValue;
};

const getRedirectUrl = (user) => {
  if (user.role === 'admin') {
    return (
      process.env.ADMIN_FRONTEND ||
      process.env.DEV_ADMIN_URL ||
      null
    );
  }

  // Older clients may still consume redirectUrl. The register app uses
  // its local router for customer navigation, never this absolute URL.
  return customerFrontendUrl() + '/account';
};

const createAuthenticationToken = (user) => {
  if (!process.env.JWT_SECRET) {
    throw new Error('JWT_SECRET is not configured.');
  }

  /*
   * Keep `id` temporarily for compatibility with existing middleware.
   *
   * The middleware should load the current user and role from the database
   * instead of trusting mutable username, email, or role values in the JWT.
   */
  return jwt.sign(
    {
      id: user.id,
      sub: String(user.id),
    },
    process.env.JWT_SECRET,
    {
      algorithm: 'HS256',
      expiresIn: '1h',
      issuer: 'bakersburns-api',
      audience: 'bakersburns-customer',
    }
  );
};

const loginUser = async (req, res) => {
  const identifier = normalizeIdentifier(req.body?.identifier);
  const password =
    typeof req.body?.password === 'string'
      ? req.body.password
      : '';

  const guestSessionId = normalizeGuestSessionId(
    req.body?.guestSessionId
  );

  if (!identifier || !password) {
    return res.status(400).json({
      message: 'Username or email and password are required.',
    });
  }

  // Prevent unusually large login payloads.
  if (identifier.length > 320 || password.length > 1024) {
    return res.status(400).json({
      message: 'Invalid login request.',
    });
  }

  try {
    const isEmail = identifier.includes('@');

    const user = isEmail
      ? await findUserByEmail(identifier)
      : await findUserByUsername(identifier);

    if (!user || !user.password) {
      return res.status(401).json({
        message: 'Invalid username/email or password.',
      });
    }

    const isPasswordValid = await bcrypt.compare(
      password,
      user.password
    );

    if (!isPasswordValid) {
      return res.status(401).json({
        message: 'Invalid username/email or password.',
      });
    }

    /*
     * Add account-status checks here if the User model contains fields such as:
     *
     * isActive
     * isLocked
     * isSuspended
     * emailVerified
     */

    /*
     * Only attempt a cart merge when a guest session was supplied.
     *
     * mergeGuestCartToUserCart must independently verify that the supplied
     * guest session belongs to this browser. We should inspect that utility
     * before considering the cart merge fully secured.
     */
    if (guestSessionId && user.role === 'user') {
      await mergeGuestCartToUserCart(
        guestSessionId,
        user.id
      );
    }

    const token = createAuthenticationToken(user);

    /*
     * Remove the old broadly scoped cookie during migration.
     *
     * Clearing it requires the same options with which it was originally set.
     */
    res.clearCookie('authToken', {
      httpOnly: true,
      secure: isProduction,
      sameSite: 'strict',
      path: '/',
      domain: isProduction
        ? 'bakersburns.com'
        : 'localhost',
    });

    /*
     * Set the new host-only authentication cookie.
     *
     * No Domain attribute is provided. In production, the __Host- prefix
     * ensures the cookie cannot be scoped to bakersburns.com or overwritten
     * by another BakersBurns subdomain.
     */
    res.cookie(
      AUTH_COOKIE_NAME,
      token,
      getCookieOptions()
    );

    const redirectUrl = getRedirectUrl(user);

    return res.status(200).json({
      message: 'Login successful.',
      redirectUrl,

      /*
       * Returning non-sensitive user information is okay.
       * The authentication token is intentionally not returned.
       */
      user: {
        id: user.id,
        username: user.username,
        role: user.role,
      },
    });
  } catch (error) {
    console.error('Login failed:', {
      name: error?.name,
      message: error?.message,
    });

    return res.status(500).json({
      message: 'Unable to complete login at this time.',
    });
  }
};

module.exports = {
  loginUser,
  AUTH_COOKIE_NAME,
  getCookieOptions,
  createAuthenticationToken,
};