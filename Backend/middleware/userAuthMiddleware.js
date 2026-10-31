'use strict';

const jwt = require('jsonwebtoken');
const User = require('../models/user');

const isProduction = process.env.NODE_ENV === 'production';

const AUTH_COOKIE_NAME = isProduction
  ? '__Host-bb_session'
  : 'bb_session';

const getCookieClearOptions = () => ({
  httpOnly: true,
  secure: isProduction,
  sameSite: 'strict',
  path: '/',
});

const clearAuthenticationCookie = (res) => {
  res.clearCookie(
    AUTH_COOKIE_NAME,
    getCookieClearOptions()
  );
};

const getUserIdFromToken = (decodedToken) => {
  if (!decodedToken || typeof decodedToken !== 'object') {
    return null;
  }

  /*
   * `sub` is the preferred JWT identity claim.
   *
   * The `id` fallback can remain temporarily while old JWTs are being
   * replaced, although the new cookie should normally contain `sub`.
   */
  const rawUserId =
    decodedToken.sub ?? decodedToken.id;

  const userId = Number(rawUserId);

  if (!Number.isSafeInteger(userId) || userId <= 0) {
    return null;
  }

  return userId;
};

const userAuthMiddleware = () => {
  return async (req, res, next) => {
    const token = req.cookies?.[AUTH_COOKIE_NAME];

    if (!token) {
      return res.status(401).json({
        message: 'Authentication required.',
      });
    }

    if (!process.env.JWT_SECRET) {
      console.error(
        'Authentication failed because JWT_SECRET is not configured.'
      );

      return res.status(500).json({
        message: 'Authentication service is unavailable.',
      });
    }

    try {
      const decodedToken = jwt.verify(
        token,
        process.env.JWT_SECRET,
        {
          algorithms: ['HS256'],
          issuer: 'bakersburns-api',
          audience: 'bakersburns-customer',
        }
      );

      const userId = getUserIdFromToken(decodedToken);

      if (!userId) {
        clearAuthenticationCookie(res);

        return res.status(401).json({
          message: 'Invalid or expired session.',
        });
      }

      /*
       * Load the current user from the database.
       *
       * This ensures changes to the username, email, or role take effect
       * immediately instead of trusting stale values stored in the JWT.
       */
      const userRecord = await User.findByPk(userId, {
        attributes: [
          'id',
          'username',
          'email',
          'role',
        ],
      });

      if (!userRecord) {
        clearAuthenticationCookie(res);

        return res.status(401).json({
          message: 'Invalid or expired session.',
        });
      }

      /*
       * Attach only current, non-sensitive database values.
       *
       * Existing controllers can continue using:
       *
       * req.user.id
       * req.user.username
       * req.user.email
       * req.user.role
       */
      req.user = {
        id: userRecord.id,
        username: userRecord.username,
        email: userRecord.email,
        role: userRecord.role,
      };

      /*
       * Optional authentication metadata.
       *
       * Controllers normally should not need the decoded token, but this
       * provides safe access to identifiers needed for session auditing.
       */
      req.auth = {
        subject: decodedToken.sub,
        tokenId: decodedToken.jti || null,
        issuedAt: decodedToken.iat || null,
        expiresAt: decodedToken.exp || null,
      };

      return next();
    } catch (error) {
      clearAuthenticationCookie(res);

      if (
        error?.name !== 'JsonWebTokenError' &&
        error?.name !== 'TokenExpiredError' &&
        error?.name !== 'NotBeforeError'
      ) {
        console.error('Authentication middleware failed:', {
          name: error?.name,
          message: error?.message,
        });
      }

      return res.status(401).json({
        message: 'Invalid or expired session.',
      });
    }
  };
};

module.exports = userAuthMiddleware;