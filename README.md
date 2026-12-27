# RAW MATERIAL CONTROL | GOLDEN VICTORY

Clean foundation for rebuilding the J4 raw-material ERP workspace.

## Preserved foundation
- Firebase project configuration and Realtime Database connection.
- Google Authentication and existing role-resolution logic.
- Existing warehouse database subscriptions and data paths.
- Existing callable Cloud Function for atomic Picking dispatch.
- Vue 3, Vite, Pinia, Tailwind CSS and required dependencies.
- Firebase CLI, Cloudflare Pages and GitHub Actions configuration.
- Golden Victory brand asset.

## Local development
```bash
npm install
npm run dev
```

## Production build
```bash
npm run build
```

Vite outputs to `dist/`. Cloudflare Pages uses `npm run build` with `dist` as the output directory and Node.js 22.

## Firebase
The frontend uses the existing Firebase project configured in `firebase-config.js`. Do not replace the live Realtime Database or deploy new Rules without reviewing the current access policy.

Existing data paths subscribed by the retained warehouse store:
`items`, `supply_plans`, `balances`, `transactions`, `master_options`, `warehouse_blocks`, and `block_stock`.

The existing `dispatchPicking` Cloud Function remains in `functions/`. Deploy it only through an authorized Firebase account.

## Architecture
See [J4 Manufacturing Raw Material ERP Architecture](docs/J4_ERP_ARCHITECTURE.md) for the target module structure, inventory invariants, role matrix, legacy-path mapping, and safe rollout plan.

## Rebuild status
The previous UI pages, view components, charts, map UI, legacy scripts and old styles have been removed from the active application tree. The current App.vue is a minimal Firebase-connected foundation, ready for the new ERP interface to be implemented.
