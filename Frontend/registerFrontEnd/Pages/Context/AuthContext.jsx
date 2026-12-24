import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { userApi } from '../../config/axios';

const AuthContext = createContext(null);

const AUTH_ENDPOINTS = Object.freeze({
  currentUser: '/user/verify-session',
  logout: '/auth/logout',
});

const isCanceledRequest = (error) =>
  error?.name === 'CanceledError' ||
  error?.code === 'ERR_CANCELED';

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [authStatus, setAuthStatus] = useState('loading');
  const [authError, setAuthError] = useState('');
  const authGeneration = useRef(0);

  const refreshAuth = useCallback(async ({ signal } = {}) => {
    const generation = ++authGeneration.current;
    setAuthStatus('loading');
    setAuthError('');

    try {
      const response = await userApi.get(
        AUTH_ENDPOINTS.currentUser,
        { signal }
      );

      if (signal?.aborted || generation !== authGeneration.current) return null;

      const authenticatedUser =
        response.data?.user || response.data;

      if (!authenticatedUser?.id) {
        throw new Error(
          'The authentication response did not contain a user.'
        );
      }

      setUser(authenticatedUser);
      setAuthStatus('authenticated');

      return authenticatedUser;
    } catch (error) {
      if (signal?.aborted || generation !== authGeneration.current || isCanceledRequest(error)) {
        return null;
      }

      setUser(null);

      if (error?.response?.status === 401) {
        setAuthStatus('guest');
        return null;
      }

      setAuthStatus('error');
      setAuthError(
        'We could not verify your account session. Please try again.'
      );

      return null;
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    refreshAuth({ signal: controller.signal });

    return () => controller.abort();
  }, [refreshAuth]);

  useEffect(() => {
    const requestInterceptor = userApi.interceptors.request.use(config => {
      config.bbAuthGeneration = authGeneration.current;
      return config;
    }, undefined, { synchronous: true });
    const responseInterceptor = userApi.interceptors.response.use(response => response, error => {
      const path = error.config?.url || '';
      if (error.response?.status === 401 &&
          error.config?.bbAuthGeneration === authGeneration.current &&
          /^\/(customer-account|customer-cart|user-orders|user-message-routes)\//.test(path)) {
        ++authGeneration.current;
        setUser(null);
        setAuthStatus('guest');
      }
      return Promise.reject(error);
    });
    return () => {
      userApi.interceptors.request.eject(requestInterceptor);
      userApi.interceptors.response.eject(responseInterceptor);
    };
  }, []);

  const logout = useCallback(async () => {
    try {
      await userApi.post(AUTH_ENDPOINTS.logout);
    } catch (error) {
      setAuthError('Unable to sign out. Please retry.');
      throw error;
    }
    {
      ++authGeneration.current;
      setUser(null);
      setAuthError('');
      setAuthStatus('guest');
      for (const cookie of ['shippingDetails','checkoutType','pendingTicketCheckout']) document.cookie = cookie + '=; Max-Age=0; path=/';
    }
  }, []);

  /*
   * Call setAuthenticatedUser after a successful login response if the
   * response already contains the current user. Otherwise call refreshAuth().
   */
  const setAuthenticatedUser = useCallback(
    (authenticatedUser) => {
      if (!authenticatedUser?.id) {
        return;
      }

      ++authGeneration.current;
      setUser(authenticatedUser);
      setAuthError('');
      setAuthStatus('authenticated');
    },
    []
  );

  const value = useMemo(
    () => ({
      user,
      authStatus,
      authError,
      isAuthenticated: authStatus === 'authenticated',
      isAuthLoading: authStatus === 'loading',
      refreshAuth,
      setAuthenticatedUser,
      logout,
    }),
    [
      authError,
      authStatus,
      logout,
      refreshAuth,
      setAuthenticatedUser,
      user,
    ]
  );

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error(
      'useAuth must be used inside an AuthProvider.'
    );
  }

  return context;
};

export default AuthContext;
