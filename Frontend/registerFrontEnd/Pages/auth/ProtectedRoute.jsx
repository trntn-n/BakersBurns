import React from 'react';
import {
  Navigate,
  Outlet,
  useLocation,
} from 'react-router-dom';
import { useAuth } from '../../Context/AuthContext';
import './ProtectedRoute.css';

const ProtectedRoute = ({ allowedRoles }) => {
  const location = useLocation();

  const {
    user,
    authStatus,
    authError,
    refreshAuth,
  } = useAuth();

  if (authStatus === 'loading') {
    return (
      <main
        className="bb-protected-route"
        aria-busy="true"
        aria-live="polite"
      >
        <div
          className="bb-protected-route__spinner"
          aria-hidden="true"
        />
        <p>Checking your account…</p>
      </main>
    );
  }

  if (authStatus === 'error') {
    return (
      <main
        className="bb-protected-route"
        role="alert"
      >
        <div className="bb-protected-route__error-card">
          <h1>We couldn’t load your account</h1>
          <p>{authError}</p>
          <button type="button" onClick={() => refreshAuth()}>
            Try again
          </button>
        </div>
      </main>
    );
  }

  if (authStatus !== 'authenticated' || !user) {
    return (
      <Navigate
        to="/login"
        replace
        state={{
          from: {
            pathname: location.pathname,
            search: location.search,
            hash: location.hash,
          },
          message: 'Please log in to view your account.',
        }}
      />
    );
  }

  if (
    Array.isArray(allowedRoles) &&
    allowedRoles.length > 0 &&
    !allowedRoles.includes(user.role)
  ) {
    return <Navigate to="/" replace />;
  }

  return <Outlet />;
};

export default ProtectedRoute;
