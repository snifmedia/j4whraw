# WH Raw Material - J4 · Vue Migration

This branch is the Vue 3 migration workspace. The production Vanilla JS application remains on `main` while feature parity is completed and tested.

## Stack
- Vue 3 + Vite
- Pinia
- Firebase Authentication + Realtime Database
- Tailwind CSS
- Apache ECharts
- SheetJS (XLSX)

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

Vite outputs the production site to `dist/`.

## Cloudflare Pages
For a separate preview project/branch deployment, use:
- Build command: `npm run build`
- Build output directory: `dist`
- Node.js: 22

Do not change the existing production Pages project until feature parity, Firebase permissions, and real-device tests are complete.

## Data compatibility
The migration reuses the existing Firebase project and Realtime Database paths:
`items`, `supply_plans`, `balances`, `transactions`, `master_options`, and `member_roles`.

No database migration or deletion is part of this frontend migration. Existing Firebase Rules remain unchanged and must be tested against the migrated workflows.

## Migration status
The Vue application shell, Google sign-in, realtime data stores, initial dashboard, item list/create, stock alert, stock opname, movement ledger, plan register, and transaction list have been scaffolded. Full parity is not yet complete: plan creation/editing, balance carry-over workflows, picking dispatch, Cloudinary proof-photo capture/compression, item detail/history, Excel import/export, master settings/member management, and end-to-end permission testing remain to be ported and verified.
