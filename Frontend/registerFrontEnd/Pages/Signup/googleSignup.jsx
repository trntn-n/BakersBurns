import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { registerApi } from '../../config/axios';
import { useAuth } from '../Context/AuthContext';
import { loginReturn } from '../../utils/loginReturn';
import OptInModal from '../../Components/pp&tos';

const GoogleSignInButton = ({ onFailure }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { refreshAuth } = useAuth();
  const container = useRef(null);
  const [idToken, setIdToken] = useState(null);
  const [needsAcceptance, setNeedsAcceptance] = useState(false);
  const [error, setError] = useState('');

  const reportError = (err) => {
    const message = err?.response?.data?.message || err?.message || 'Google sign-in failed.';
    setError(message);
    onFailure?.(err);
  };

  const finish = async (response) => {
    if (!response.data?.success) throw new Error('Google sign-in failed.');
    const user = await refreshAuth();
    if (!user) throw new Error('Unable to verify your session.');
    localStorage.removeItem('sessionId');
    setIdToken(null);
    setNeedsAcceptance(false);
    navigate(loginReturn(location.state), { replace: true });
  };

  const handleGoogleSignIn = async ({ credential } = {}) => {
    setError('');
    try {
      if (!credential) throw new Error('Google credential was not received.');
      const check = await registerApi.post('/google/check', { idToken: credential });
      if (check.data.needsAcceptance) {
        setIdToken(credential);
        setNeedsAcceptance(true);
      } else {
        await finish(await registerApi.post('/google', { idToken: credential, guestSessionId: localStorage.getItem('sessionId') }));
      }
    } catch (err) { reportError(err); }
  };

  const accept = async (preferences) => {
    setError('');
    try {
      if (!idToken || !preferences.acceptedTerms || !preferences.acceptedPrivacy) {
        throw new Error('Please accept the terms and privacy policy.');
      }
      await finish(await registerApi.post('/google/accept-terms', {
        idToken,
        guestSessionId: localStorage.getItem('sessionId'),
        hasAcceptedTermsOfService: true,
        hasAcceptedPrivacyPolicy: true,
        isOptedInForPromotions: preferences.isOptedInForPromotions === true,
        isOptedInForEmailUpdates: preferences.isOptedInForEmailUpdates === true,
      }));
    } catch (err) { reportError(err); }
  };

  useEffect(() => {
    if (needsAcceptance) return;
    const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
    if (!clientId) return;
    let active = true;
    function render() {
      if (!active || !container.current || !window.google?.accounts?.id) return;
      window.google.accounts.id.initialize({ client_id: clientId, callback: handleGoogleSignIn });
      window.google.accounts.id.renderButton(container.current, { theme: 'outline', size: 'large' });
    }
    if (window.google?.accounts?.id) {
      render();
      return () => { active = false; };
    }
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.onload = render;
    script.onerror = () => { if (active) setError('Google sign-in could not load.'); };
    document.head.appendChild(script);
    return () => { active = false; script.remove(); };
  }, [needsAcceptance]);

  return (
    <div>
      {needsAcceptance
        ? <OptInModal onAccept={accept} onClose={() => { setNeedsAcceptance(false); setIdToken(null); }} />
        : <div ref={container} style={{ width: '100%', marginTop: '10%' }} />}
      {error && <p role="alert">{error}</p>}
    </div>
  );
};

export default GoogleSignInButton;
