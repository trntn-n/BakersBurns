'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { customerFrontendUrl, customerOrderUrl } = require('../utils/customerFrontend');

test('production ignores stale user and register origin settings', () => {
  const env = {
    NODE_ENV: 'production',
    USER_FRONTEND: 'https://user.bakersburns.com',
    REGISTER_FRONTEND: 'https://user.bakersburns.com',
    PROD_REGISTER_FRONTEND: 'https://user.bakersburns.com',
    ORDER_URL: 'https://user.bakersburns.com/orders',
  };
  assert.equal(customerFrontendUrl(env), 'https://bakersburns.com');
  assert.equal(customerOrderUrl(42, env), 'https://bakersburns.com/account/orders/42');
});

test('development uses the register Vite port, not the old user port', () => {
  assert.equal(customerFrontendUrl({ DEV_USER_URL: 'http://localhost:4002' }), 'http://localhost:3010');
  assert.equal(customerFrontendUrl({ DEV_REGISTER_URL: 'http://localhost:3010/' }), 'http://localhost:3010');
  assert.equal(customerFrontendUrl({ REGISTER_FRONTEND: 'https://user.bakersburns.com/' }), 'https://bakersburns.com');
  assert.equal(customerFrontendUrl({ DEV_REGISTER_URL: 'javascript:alert(1)' }), 'http://localhost:3010');
  assert.equal(customerFrontendUrl({ DEV_REGISTER_URL: 'https://admin.bakersburns.com' }), 'http://localhost:3010');
});

test('order links encode a single path segment', () => {
  assert.equal(customerOrderUrl('a/b?c', { NODE_ENV: 'production' }), 'https://bakersburns.com/account/orders/a%2Fb%3Fc');
});

test('customer login stays on internal route and preserves return query/hash', async () => {
  const { loginReturn } = await import('../../Frontend/registerFrontEnd/utils/loginReturn.js');
  assert.deepEqual(loginReturn({ from: { pathname: '/cart', search: '?step=2', hash: '#review' } }), {
    pathname: '/cart', search: '?step=2', hash: '#review',
  });
  assert.deepEqual(loginReturn({from: '/account/orders/55?view=detail#tracking'}), {
    pathname: '/account/orders/55', search: '?view=detail', hash: '#tracking',
  });
  for (const from of ['https://user.bakersburns.com', '//evil.example', '/\\evil.example', '/login/', '/sign-up', '/forgotpassword']) {
    assert.equal(loginReturn({ from }), '/account');
  }
  assert.equal(loginReturn({ from: { pathname: '//user.bakersburns.com' } }), '/account');
  assert.equal(loginReturn(undefined), '/account');
});
