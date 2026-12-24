# BakersBurns — register customer cutover

The Dec 23 source bundle already contains the unified register application from the Dec 20 patch. The customer-facing React UI is not replaced: its existing navbar, store, cart, gallery, events, authenticated account pages and lazy-loaded custom creation tools are kept. No schema migration and no UPS credential changes are part of this patch.

## Build and deploy with the existing workflow

From the root of WebsiteTemplate/E-commerce, while on a clean branch:

    git apply --check "$HOME/Downloads/bakersburns-register-cutover.patch"
    git apply "$HOME/Downloads/bakersburns-register-cutover.patch"
    node --test Backend/test/customer-unification.test.js Backend/test/customer-cutover.test.js

Install dependencies from both existing lockfiles if not already installed (use the local project Node version and do not force an audit upgrade):

    npm ci
    npm --prefix Frontend/registerFrontEnd ci

Keep the existing register .env for the build (not committed), especially VITE_BACKEND, VITE_GOOGLE_CLIENT_ID, VITE_SHIPPER_ZIP and VITE_IMAGE_BASE_URL. Verify the existing VITE_BACKEND points at https://api.bakersburns.com and SHIPPER_ZIP on the backend agrees with the frontend build. Google Console should authorize https://bakersburns.com as a JavaScript origin. Do not expose private credentials to Vite.

    npm run build:main-frontend
    grep -q register-unified-v2 Frontend/registerFrontEnd/dist/index.html

The existing GitHub Actions workflow deploys committed dist assets; it does not run the Vite build on the runner. The new validation job blocks the entire deployment if the build lacks the new marker. Rebuild locally and stage the new dist, including obsolete asset deletions. The register deploy destination, backend environment-file exclusions, and admin deployment remain in place. The legacy user frontend deploy job and root build/start scripts for it are retired, but old source files remain for rollback. If the existing admin dist is not available locally, see the existing admin build process; it remains a required job.

After the tests below pass, commit and push using the existing main deployment route. Do not commit environment files.

## Regression smoke checks

- Start at the root domain, browse store, events, gallery, contact and add a guest item to cart.
- Password login with test customer, verify the URL remains on the root domain and account controls appear; return to store/cart with guest quantities merged once.
- Google login, signup/verification email, password reset, protected order link while logged out, browser refresh, logout and expired session.
- Account overview, order history/tracking, event reservations, messages, settings and custom preview on desktop/mobile.
- Test unrelated accounts cannot read each other's orders or messages.
- In Stripe test mode, complete and cancel both guest and authenticated product and event checkout; verify the return origin, totals, emails, inventory, order ownership and UPS rates.
- Existing admin and R2 gallery work unchanged. Do not change live Stripe mode to perform smoke tests.
- Older settings-change links land on account settings; self-service email change and deletion are still support-mediated, and custom product payment remains unavailable as in the previous unified patch.

## VPS legacy domain cutover (after validated root deploy)

The patch stops future deployments of the old app, but does not change Nginx remotely. Find the enabled vhost for user.bakersburns.com using:

    nginx -T 2>/dev/null | grep -n 'server_name.*user\.bakersburns\.com'

Back up the actual file outside Nginx include directories before editing. Keep the existing TLS certificate directives and replace the old frontend location/SPA fallback with a server-level temporary redirect in the legacy domain's server block only:

    return 302 https://bakersburns.com$request_uri;

Use the redirect for the legacy HTTP and HTTPS vhosts, not the root, API or admin vhosts. Ensure the root domain already serves its SPA index for direct account routes. The existing aliases in registerApp preserve old /orders, /orders/:id, /settings, /userDashboard, /create, /event, /in-app-messaging and /reset-password URLs, including query and hash (except that older cross-origin browser localStorage is not transferable). No tokens should be placed in diagnostics.

    nginx -t && systemctl reload nginx
    curl -sI 'https://user.bakersburns.com/orders/123?view=detail'

Verify the Location is the root URL with the same path/query, then switch 302 to 301 if desired after a stable release. A preexisting guest cart stored only in legacy origin localStorage will not follow this redirect; current root-origin guest carts and server account carts are unchanged. Keep the old deployment files until validation is complete. Do not remove TLS/DNS for old URLs.

## Verification limits

The six dependency-free source tests passed. A local Vite production bundle was compiled using a non-secret sample configuration; the GIF optimizer reported errors and left those assets uncompressed. Rebuild locally with the existing real frontend build variables before deployment. No live payment, real session, production Nginx, or Google/UPS credentials are used in these tests.
