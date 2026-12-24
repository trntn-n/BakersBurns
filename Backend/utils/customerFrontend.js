'use strict';

// Production has one public customer origin. Legacy USER_FRONTEND and
// ORDER_URL values must not send customers back to the retired application.
const PRODUCTION_CUSTOMER_ORIGIN = 'https://bakersburns.com';

function customerFrontendUrl(env = process.env) {
  if (env.NODE_ENV === 'production') return PRODUCTION_CUSTOMER_ORIGIN;
  for (const value of [env.DEV_REGISTER_URL, env.REGISTER_FRONTEND, env.PROD_REGISTER_FRONTEND, env.CUSTOMER_FRONTEND]) {
    if (!value) continue;
    try {
      const url = new URL(value);
      if (url.protocol !== 'http:' && url.protocol !== 'https:') continue;
      if (url.username || url.password) continue;
      if (['user.bakersburns.com', 'www.bakersburns.com', 'bakersburns.com'].includes(url.hostname)) {
        return PRODUCTION_CUSTOMER_ORIGIN;
      }
      // Development and staging can explicitly use a different register origin.
      if (url.hostname === 'admin.bakersburns.com' || url.hostname === 'api.bakersburns.com') continue;
      return url.origin;
    } catch { /* Ignore malformed configuration. */ }
  }
  return 'http://localhost:3010';
}

const customerOrderUrl = (id, env = process.env) =>
  customerFrontendUrl(env) + '/account/orders/' + encodeURIComponent(String(id));

module.exports = { customerFrontendUrl, customerOrderUrl, PRODUCTION_CUSTOMER_ORIGIN };
