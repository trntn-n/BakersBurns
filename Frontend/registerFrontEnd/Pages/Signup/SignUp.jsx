import React, { useState } from 'react';
import {
  useLocation,
  useNavigate,
} from 'react-router-dom';

import SignUpForm from './signupForm';
import GoogleSignInButton from './googleSignup';
import { registerApi } from '../../config/axios';
import { useAuth } from '../../Context/AuthContext';

const Signup = () => {
  const navigate = useNavigate();
  const location = useLocation();

  const {
    setAuthenticatedUser,
  } = useAuth();

  const [errorMessage, setErrorMessage] = useState('');
  const [isGoogleLoading, setIsGoogleLoading] =
    useState(false);

  const handleGoogleSuccess = async (token) => {
    if (!token || isGoogleLoading) {
      return;
    }

    setIsGoogleLoading(true);
    setErrorMessage('');

    try {
      const response = await registerApi.post('/google', {
        idToken: token,
      });

      const authenticatedUser = response.data?.user;

      if (!authenticatedUser?.id) {
        throw new Error(
          'Google authentication did not return a user.'
        );
      }

      if (authenticatedUser.role === 'admin') {
        const adminRedirectUrl =
          response.data?.redirectUrl;

        if (!adminRedirectUrl) {
          throw new Error(
            'The admin dashboard URL is unavailable.'
          );
        }

        window.location.assign(adminRedirectUrl);
        return;
      }

      setAuthenticatedUser(authenticatedUser);

      const requestedPath =
        location.state?.from?.pathname || '/account';

      navigate(requestedPath, {
        replace: true,
      });
    } catch (error) {
      console.error('Google authentication failed:', {
        status: error?.response?.status,
        message: error?.message,
      });

      setErrorMessage(
        error?.response?.data?.message ||
          'Unable to sign in with Google. Please try again.'
      );
    } finally {
      setIsGoogleLoading(false);
    }
  };

  const handleGoogleFailure = (error) => {
    console.error('Google Sign-In failed:', {
      message: error?.message,
    });

    setErrorMessage(
      'Google Sign-In failed. Please try again.'
    );
  };

  return (
    <main className="form-section">
      <GoogleSignInButton
        onSuccess={handleGoogleSuccess}
        onFailure={handleGoogleFailure}
        disabled={isGoogleLoading}
      />

      {errorMessage ? (
        <p role="alert">{errorMessage}</p>
      ) : null}

      <SignUpForm />
    </main>
  );
};

export default Signup;