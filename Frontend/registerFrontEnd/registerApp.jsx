import React, { Suspense } from 'react';
import {
  BrowserRouter as Router,
  Route,
  Routes,
  Navigate,
  useLocation,
  useParams,
} from 'react-router-dom';

import Navbar from './Components/navbar/navbar';
import ProtectedRoute from './Pages/auth/ProtectedRoute';
import { AuthProvider, useAuth } from './Pages/Context/AuthContext';
import BackgroundImage from './assets/tree.webp';

/*
 * Main customer-facing pages.
 */
import Home from './Pages/Home/Home';
import Store from './Pages/Store/Store';
import Events from './Pages/Events/Events';
import Cart from './Pages/Cart/Cart';
import CheckoutOptions from './Pages/Cart/checkoutOptions';
import GuestCheckout from './Pages/Cart/guestCheckout';
import AcceptPrivacyTerms from './Pages/Cart/privacy&terms';
import RefundPolicy from './Components/Privacy&Terms/refundPolicy';
import UserDashboard from './UserPages/userDashboard';
const CustomerPages = React.lazy(() => import('./UserPages/CustomerPages').then(m=>({default:m.Orders})));
const Reservations = React.lazy(() => import('./UserPages/CustomerPages').then(m=>({default:m.Reservations})));
const Messages = React.lazy(() => import('./UserPages/CustomerPages').then(m=>({default:m.Messages})));
const Settings = React.lazy(() => import('./UserPages/CustomerPages').then(m=>({default:m.Settings})));
const Create = React.lazy(() => import('./UserPages/CustomerPages').then(m=>({default:m.Create})));

/*
 * Secondary pages.
 */
const About = React.lazy(() =>
  import('./Pages/About/About')
);

const Contact = React.lazy(() =>
  import('./Pages/Contact/Contact')
);

const Gallery = React.lazy(() =>
  import('./Pages/Gallery/Gallery')
);

const VerifyEmail = React.lazy(() =>
  import('./Pages/Signup/verifyEmail')
);

const Signup = React.lazy(() =>
  import('./Pages/Signup/SignUp')
);

const Login = React.lazy(() =>
  import('./Pages/Login/Login')
);

const PasswordResetForm = React.lazy(() =>
  import('./Components/verification/passwordReset')
);

const ForgotPassword = React.lazy(() =>
  import('./Pages/Login/passwordForgot')
);

const PrivacyPolicy = React.lazy(() =>
  import('./Components/Privacy&Terms/privacyPolicy')
);

const TermsOfService = React.lazy(() =>
  import('./Components/Privacy&Terms/termsOfService')
);

const CancelPage = React.lazy(() =>
  import('./Pages/Cart/cancelCheckout')
);

const SuccessPage = React.lazy(() =>
  import('./Pages/Cart/successCheckout')
);

const PasswordSetupForm = React.lazy(() =>
  import('./Pages/Signup/password')
);

const EventCheckoutSuccess = React.lazy(() =>
  import('./Pages/Events/EventsCheckoutSuccessful')
);

const PageLoadingFallback = () => (
  <div
    role="status"
    aria-live="polite"
    style={{
      display: 'grid',
      minHeight: '50vh',
      placeItems: 'center',
      padding: '2rem',
      color: '#ffffff',
      fontWeight: 700,
    }}
  >
    Loading…
  </div>
);

function SessionCart() {
  const { authStatus, user, refreshAuth } = useAuth();
  if (authStatus === "loading") return <PageLoadingFallback />;
  if (authStatus === "error") return <div role="alert">Unable to check your session. <button onClick={()=>refreshAuth()}>Retry</button></div>;
  return <Cart key={user?.id || "guest"} />;
}
function LegacyRoute({ to }) {
  const location = useLocation();
  return <Navigate replace to={to + location.search + location.hash} />;
}
function LegacyOrder() {
  const { orderId } = useParams();
  return <LegacyRoute to={"/account/orders/" + encodeURIComponent(orderId)} />;
}
function App() {
  const appStyle = {
    backgroundImage: `url(${BackgroundImage})`,
    backgroundSize: 'cover',
    backgroundPosition: 'center',
    minHeight: '100vh',
    display: 'flex',
    flexDirection: 'column',
  };

  return (
    <Router>
      {/*
       * AuthProvider must be inside Router so the Navbar and protected pages
       * can share authentication state without reading the HttpOnly cookie.
       */}
      <AuthProvider>
        <div style={appStyle}>
          <Navbar />

          <Suspense fallback={<PageLoadingFallback />}>
            <Routes>
              {/* Public customer routes */}
              <Route path="/" element={<Home />} />
              <Route path="/store" element={<Store />} />
              <Route path="/events" element={<Events />} />
              <Route path="/cart" element={<SessionCart />} />

              <Route
                path="/checkout-options"
                element={<Navigate to="/cart" replace />}
              />

              <Route
                path="/guest-checkout"
                element={<Navigate to="/cart" replace />}
              />

              <Route
                path="/accept-privacy-terms"
                element={<AcceptPrivacyTerms />}
              />

              {/* Public informational routes */}
              <Route path="/about" element={<About />} />
              <Route path="/gallery" element={<Gallery />} />
              <Route path="/contact" element={<Contact />} />

              <Route
                path="/privacy-policy"
                element={<PrivacyPolicy />}
              />

              <Route
                path="/terms-of-service"
                element={<TermsOfService />}
              />

              <Route
                path="/refund-policy"
                element={<RefundPolicy />}
              />

              {/* Public authentication and verification routes */}
              <Route path="/sign-up" element={<Signup />} />
              <Route path="/login" element={<Login />} />

              <Route
                path="/verifyemail"
                element={<VerifyEmail />}
              />

              <Route
                path="/verify"
                element={<VerifyEmail />}
              />

              <Route
                path="/passwordreset"
                element={<PasswordResetForm />}
              />

              <Route
                path="/forgotpassword"
                element={<ForgotPassword />}
              />

              <Route
                path="/password-form"
                element={<PasswordSetupForm />}
              />

              {/* Public checkout results */}
              <Route path="/cancel" element={<CancelPage />} />
              <Route path="/success" element={<SuccessPage />} />

              <Route
                path="/event-checkout-success"
                element={<EventCheckoutSuccess />}
              />

              {/*
               * Protected customer routes.
               *
               * ProtectedRoute checks AuthContext. AuthContext calls the
               * backend's protected GET /account/me endpoint. The backend
               * userAuthMiddleware remains the real authorization boundary.
               */}
              <Route element={<ProtectedRoute allowedRoles={["user"]} />}>
                <Route
                  path="/account"
                  element={<UserDashboard />}
                />
                <Route path="/account/orders" element={<CustomerPages />} />
                <Route path="/account/orders/:orderId" element={<CustomerPages />} />
                <Route path="/account/events" element={<Reservations />} />
                <Route path="/account/messages" element={<Messages />} />
                <Route path="/account/settings" element={<Settings />} />
                <Route path="/account/create" element={<Create />} />
              </Route>
              <Route path="/orders" element={<LegacyRoute to="/account/orders" />} />
              <Route path="/orders/:orderId" element={<LegacyOrder />} />
              <Route path="/reset-password" element={<LegacyRoute to="/passwordreset" />} />
              <Route path="/settings" element={<LegacyRoute to="/account/settings" />} />
              <Route path="/in-app-messaging" element={<LegacyRoute to="/account/messages" />} />
              <Route path="/create" element={<LegacyRoute to="/account/create" />} />
              <Route path="/event" element={<LegacyRoute to="/events" />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </div>
      </AuthProvider>
    </Router>
  );
}

export default App;
