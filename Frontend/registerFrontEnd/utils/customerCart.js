import { useAuth } from '../Pages/Context/AuthContext';
import { registerApi } from '../config/axios';
import { useCallback } from 'react';

export function getGuestSessionId() {
  let key = localStorage.getItem('sessionId');
  if (!key || !/^guest_[a-zA-Z0-9_-]{1,240}$/.test(key)) {
    key = 'guest_' + crypto.randomUUID();
    localStorage.setItem('sessionId', key);
  }
  return key;
}
export function useCartRequest() {
  const { authStatus, isAuthenticated } = useAuth();
  return useCallback((endpoint, payload = {}) => {
    if (!['guest','authenticated'].includes(authStatus)) return Promise.reject(new Error('Account session is not ready. Please retry.'));
    if (isAuthenticated) {
      if (endpoint.endsWith('/update-shipping')) return Promise.resolve();
      return registerApi.post(endpoint.replace('/register-cart/', '/customer-cart/'), payload);
    }
    return registerApi.post(endpoint, { ...payload, sessionId: getGuestSessionId() });
  }, [authStatus, isAuthenticated]);
}

export function useEventCheckoutRequest() {
  const { authStatus, isAuthenticated } = useAuth();
  return useCallback((endpoint, payload) => {
    if (!['guest','authenticated'].includes(authStatus)) return Promise.reject(new Error('Account session is not ready.'));
    return registerApi.post(isAuthenticated ? '/customer-account/checkout-events' : endpoint, payload);
  }, [authStatus, isAuthenticated]);
}
