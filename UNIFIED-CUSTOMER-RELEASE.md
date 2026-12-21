# Unified customer frontend — staged release

Source baseline: 497a9da29577058f1e63ac8e86aafca6b0dcd752.

This patch brings orders, tracking, reservations, messages, settings and the custom design preview into the existing register application. Password and Google login return to the requested route; guest and authenticated cart requests are separate. The old user application and its current deployment job remain in place as a short-term cutover fallback. No gallery/R2 changes or database migration are required.

## Configuration

For the new authenticated product checkout, the backend must have `SHIPPER_ZIP` set to the same five-digit origin ZIP as the register frontend's existing `VITE_SHIPPER_ZIP`. The new route fails closed if it is absent. No new R2 credentials are needed. Use the existing Stripe test-mode setup for checkout verification before production. The authenticated checkout uses a server-calculated UPS quote and a private checkout snapshot, but shipping destination enforcement and multi-device concurrent checkout/payment reconciliation still need end-to-end validation. Do not push this patch straight to production without that validation.

The existing register app builds with some dependencies hoisted from the repository root; install from both existing lockfiles. Three.js is now explicitly declared in the register app, with its version copied from the root package lock. No new database schema.

## Local check

From the repo root:

    git apply --check "$HOME/Downloads/bakersburns-unified-customer.patch"
    git apply "$HOME/Downloads/bakersburns-unified-customer.patch"
    node --test Backend/test/customer-unification.test.js
    (cd Frontend/registerFrontEnd && npm ci && npm run build)

Do not use npm audit fix --force as part of this change. This workflow deploys committed dist files. Rebuild and stage the register dist for the eventual main push, after testing.

## Required smoke test before pushing main

- Guest home, store, gallery, events and existing checkout paths.
- Login from store/cart: return to the same page, account menu displayed. Logout, refresh, expired session; no flash of private data.
- Password and Google sign-in; cart items merge once, existing account quantities remain, guest cart cleared after login; account cart from a second device.
- Account cart quantity and removal; UPS rate matches guest flow. Test-mode checkout with a paid transaction and a cancelled transaction; check exactly one order, correct unit quantities, paid amount, shipping address, order email, and inventory. Test simultaneous sessions as well.
- Ticket purchase from signed-in session: reservation attached to account; guest reservations visible only for verified matching email; validate event confirmation.
- Open order detail and shipment tracking; confirm ownership between two independent accounts.
- Send/read customer message and receive an admin reply; verify other customer's thread rejected.
- Settings save, current-password check, Google-created account password reset; account email change/deletion via support pending a verified self-service flow.
- Custom artwork with a real model, 2D canvas overlay and mobile fallback. The old custom checkout was a placeholder; no new custom-product payment endpoint is invented.
- Both light and dark theme navigation on mobile/desktop; R2 gallery upload and public image view; separate admin login.

## Cutover (after verified)

Set the existing customer email/receipt link configuration to the root domain (including ORDER_URL as appropriate), configure a path-preserving redirect from user.bakersburns.com to bakersburns.com, and remove deploy-user only once legacy URLs are confirmed. Do not delete legacy source or change Nginx during this first release. Public checkout and historical payment/inventory behavior require regression tests. Existing guest checkout routes are preserved; the old cancel endpoint no longer increments stock because checkout creation does not reserve inventory.

## Current verification

Source syntax and relative imports checked; mocked guest merge and messaging boundary tests pass. No production credentials, actual payments, live database, or browser WebGL validation used here. The full Vite build requires the local npm dependency set and the user's non-secret frontend build environment.
