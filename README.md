# WH Raw Material - J4 · Vue 3 Migration

This branch contains the Vue 3 migration workspace. The existing production application remains on `main`; this branch is deployed separately to Cloudflare Pages Preview.

## Stack
- Vue 3 + Vite
- Pinia
- Firebase Authentication + Realtime Database
- Tailwind CSS
- Apache ECharts
- SheetJS (XLSX)
- lucide-vue-next

## Local development
```bash
npm install
npm run dev
```

## Production build
```bash
npm run build
npm run preview
```

Vite outputs the production site to `dist/`. Cloudflare Pages uses `npm run build`, output directory `dist`, and Node.js 22.

## Firebase project and data compatibility
The migration uses the existing Firebase project and preserves these Realtime Database paths:
`items`, `supply_plans`, `balances`, `transactions`, `master_options`, `warehouse_blocks`, `block_stock`, `cycle_counts`, and `member_roles`.

No database migration or deletion is performed. Existing data is read in its legacy shape where supported; no automatic destructive conversion is included.

### Deploy the atomic Picking backend
The `dispatchPicking` callable is in `functions/`. Deploy it from the repository root using an authorized Firebase CLI account:

```bash
npm install --global firebase-tools
firebase login
firebase use j4whraw
firebase deploy --only functions
```

Cloud Functions deployment requires the Firebase project to use the Blaze billing plan and the deploying account to have the required Firebase/IAM permissions. Confirm the billing plan and project access before deployment. The function runs in `asia-southeast1`. The frontend calls this function; direct client writes for Picking are no longer used.

### Required access paths
The Vue application subscribes to warehouse collections before enabling warehouse operations:
- `items`
- `supply_plans`
- `balances`
- `transactions`
- `master_options`
- `cycle_counts` (optional; Stock Controller read/write)

The authentication store separately reads `member_roles` to resolve assigned roles. If the current Firebase Rules do not grant authenticated read access to `master_options` and `member_roles`, the app will show a database access error or custom users will remain read-only. The Rules last shared for this project did not include those paths. Cycle Count also needs an authenticated read/write rule for `cycle_counts` restricted to the Stock Controller account. Confirm Adjustment additionally writes to `items`, `transactions`, and `cycle_counts` in one multi-location update; existing rules must allow those writes for that account.

**Do not deploy a replacement Ruleset without reviewing it against the live database and the existing user-approved permissions.** In particular, Picker stock deductions, plan actuals, balances, and transaction creation need narrowly scoped write permissions. Frontend role checks are not a security boundary.

## Implemented migration modules
- Dashboard metrics, stock alerts, due-date reminders, recent stock activity, and carry-over balances.
- Item Master create/edit, item detail popup, item transaction history, item photos, and Excel template/import/export.
- Supply Plan multi-material entry, No Material detail popup, date validation, reservation warnings, register search/filter, and Excel export.
- Picking & Dispatch with required compressed handover photo, actual quantity entry, stock check, plan progress, balance update, and transaction creation.
- Stock Control with legacy Stock Opname and searchable Stock Movement Ledger.
- Cycle Count sessions with saved physical counts, pending review, recount/edit, and explicit Confirm Adjustment. Pending results do not change live stock.
- Material Traceability in Item Master detail and Transaction History, including confirmed Cycle Count records.
- Transaction History with item photos and handover proof links.
- Master Settings for item categories, locations, units of measure, and member access assignments.
- Google-only authentication and role-based interface.

## Known production-readiness blockers
1. The live Firebase Rules must be reviewed and updated by an authorized project administrator to cover `master_options` and `member_roles`, and to allow only the required writes for Team Leader and Picker.
2. A callable Firebase Cloud Function named `dispatchPicking` now performs role authorization and atomically commits stock, plan actuals, balance, and transaction data in a Realtime Database root transaction. This prevents concurrent dispatch requests from overselling stock, but requires deployment with `firebase deploy --only functions` by an authorized Firebase project administrator. Root-level transactions are atomic but read/serialize the complete RTDB root, so monitor database size and transaction contention.
3. Full end-to-end tests using the real Team Leader and Picker Firebase accounts, real records, Cloudinary uploads, and the deployed Preview have not been performed by CI. A successful Vite build verifies compilation only; it does not verify Firebase authorization or operational correctness.
4. Firebase Rules still need an administrator review for `master_options` and `member_roles` reads and narrowly scoped Team Leader writes. The callable uses Admin SDK and does not rely on client write permission for dispatch.
5. Dependency and vulnerability review, browser/device testing, and operational acceptance remain separate from the build check.

## Production protection
Do not merge this migration into `main` or change the production Cloudflare Pages project until the Firebase permission work, server-side stock integrity, and real-account acceptance tests are complete.
