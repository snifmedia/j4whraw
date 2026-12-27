# J4 Manufacturing Raw Material ERP Architecture

## 1. Decisions

- Domain: manufacturing raw-material warehouse for J4.
- UX: hybrid ERP. SAP/Oracle-style process discipline and navigation with a modern, responsive operational interface.
- Inventory dimension: warehouse + storage location + material + unit of measure.
- Authentication: existing Firebase Google Authentication.
- Authorization: existing Stock Controller, Picker, and View role resolution; permissions must also be enforced by database rules / callable backend operations.
- System of record: existing Firebase Realtime Database. No replacement project, database reset, or live data migration is part of this implementation.

## 2. Current live foundation (legacy paths)

The current application subscribes to these existing paths:

| Existing path | Current purpose | Migration treatment |
|---|---|---|
| `items` | Material master and legacy aggregate stock field(s) | Read through adapter; do not rename or delete |
| `supply_plans` | Material supply plans | Preserve identifiers and existing fields |
| `balances` | Existing plan/destination balance records | Keep separate from physical location stock |
| `transactions` | Existing movement / picking history | Preserve as legacy audit history |
| `master_options` | Existing master option values | Read and map only after schema inspection |
| `warehouse_blocks` | Existing warehouse block structure | Candidate source for location mapping; do not assume every record is a valid bin |
| `block_stock` | Existing block stock data | Candidate source for location mapping; reconcile before use |

The legacy `dispatchPicking` callable function is retained. It currently updates the legacy item stock and legacy plan/balance/transaction paths. It must not be silently repurposed to write the new location ledger until a tested compatibility plan is approved.

## 3. Target logical modules

1. Overview: executive KPIs, warehouse status, operational exceptions.
2. Master Data: materials, categories, UoM, warehouses, storage locations, users and roles.
3. Inbound: receiving order, receipt confirmation, inspection, putaway.
4. Inventory: stock by location, movement ledger, transfer, adjustment, cycle count, traceability.
5. Planning: supply plan, material requirement, reservation, shortage monitoring.
6. Outbound: picking wave/task, pick confirmation, dispatch, handover confirmation.
7. Reports: stock, movement, receiving, picking, accuracy, material consumption.
8. System: role permissions, audit log, configuration.

## 4. Target entity model

The target entities are logical contracts, not a command to create or migrate live RTDB data now.

| Entity | Key relationships / responsibility |
|---|---|
| `materials` | Stable material ID, material number, ERP code, name, category, base UoM, status |
| `warehouses` | Building / warehouse identity and status |
| `storage_locations` | Warehouse ID, location code, zone, type, capacity and status |
| `inventory_balances` | Material + location + UoM balance; derived/maintained from posted movements |
| `inventory_movements` | Immutable stock ledger: source, destination, quantity, reference, actor, timestamp, idempotency key |
| `receiving_orders` | Supplier / source reference and expected receipt lines |
| `receiving_lines` | Material, expected and received quantity, inspection status |
| `putaway_tasks` | Receipt line to destination location |
| `supply_plans` | Manufacturing work note / demand, destination and required material lines |
| `reservations` | Material quantity reserved from a specific location for a demand line |
| `picking_tasks` | Reservation-backed picker task and confirmed picked quantity |
| `dispatch_orders` | Posted handover / issue to manufacturing destination |
| `stock_counts` | Count session, location scope, counted quantity and variance approval |
| `audit_logs` | Actor, role, action, entity, before/after reference and timestamp |

### Inventory invariants

- On-hand is location-specific; a warehouse total is the sum of its active locations.
- Available = on-hand - reserved - blocked/quality-hold quantity.
- A transfer is one atomic business operation with a source decrement and destination increment.
- A posted movement is immutable. Corrections use reversal / adjustment movements, never silent edits.
- Every stock-changing request needs authorization, positive quantity validation, a unique idempotency key, and a server-side atomic transaction.
- A material can exist in multiple locations; a location can hold multiple materials subject to location rules.
- Reservations are not physical issues. Stock decreases only when the corresponding outbound posting is committed.
- Stock count variances require approval and create adjustment movements with an audit trail.

## 5. Backward-compatible RTDB rollout

New records must be namespaced under a versioned branch (proposed `erp_v2`) until the live legacy schema and security rules have been reviewed.

Proposed namespace:

```text
erp_v2/
  masters/materials/
  masters/warehouses/
  masters/storage_locations/
  inventory/balances/
  inventory/movements/
  inbound/receiving_orders/
  inbound/putaway_tasks/
  planning/supply_plans/
  planning/reservations/
  outbound/picking_tasks/
  outbound/dispatch_orders/
  inventory/stock_counts/
  audit/logs/
```

Rollout gates:
1. Inspect and export a verified backup of the live RTDB data and current rules.
2. Profile existing `items`, `warehouse_blocks`, `block_stock`, `balances`, `supply_plans`, and `transactions` records; document real keys and field shapes.
3. Define deterministic ID mapping and a read-only legacy adapter. Do not infer location assignments from names or labels.
4. Deploy security rules for the new namespace only after review and explicit approval.
5. Backfill into a staging namespace, reconcile totals by material and warehouse, and test rollback.
6. Run shadow/read-only comparison before enabling any new stock writes.
7. Enable one controlled workflow at a time. Keep old paths readable until reconciliation and sign-off are complete.

No step above is performed automatically by this UI foundation.

## 6. Access model

| Role | Intended capability |
|---|---|
| Stock Controller | Master data administration, receiving/putaway approval, stock adjustments, cycle count approval, planning control, dispatch approval, reports |
| Picker | Read material and supply plan data; execute assigned picking and handover tasks; no master data edits or stock adjustment |
| View | Read-only dashboards, material and inventory views, reports |

UI visibility is not a security boundary. All writes must be validated by Firebase rules or trusted callable backend functions. Existing role mapping is retained as a starting point and must be reconciled with the deployed rules before enabling new writes.

## 7. Implementation phases

- Phase 1 — ERP shell, navigation, auth integration, read-only live dashboard. (Current branch)
- Phase 2 — Data profiling, master data screens, warehouse/location master, access matrix.
- Phase 3 — Receiving, inspection and putaway.
- Phase 4 — Location stock ledger, transfer, adjustment and cycle count.
- Phase 5 — Supply plan, demand reservation and shortage monitoring.
- Phase 6 — Picking, dispatch and handover.
- Phase 7 — Traceability, reports, audit and reconciliation.
- Phase 8 — Production hardening, mobile field testing and controlled rollout.

## 8. Explicit non-goals for Phase 1

- No Firebase project/config replacement.
- No RTDB rules deployment or modification.
- No writes, deletion, migration, or bulk backfill of live warehouse records.
- No change to the existing `dispatchPicking` business logic.
- No claim that placeholder module navigation is an operational workflow.


## 9. Phase 2 implementation status (read-only)

The current feature branch adds schema-neutral inspection screens for:
- `master_options` (shown as raw options; not yet classified into categories or UoM),
- `warehouse_blocks` (shown as existing block records; not yet certified as storage bins),
- `block_stock` (shown as existing block stock records; not yet reconciled as the authoritative location ledger),
- `transactions` (shown as legacy movement history).
- `member_roles` (included in the schema audit as field names and value types only).

A dedicated **Database Schema Audit** page profiles the subscribed legacy paths by top-level record count, object/primitive record counts, observed field names, field coverage, and value types. It intentionally does not display record values or infer business meaning. This helps prepare a repeatable schema review without exposing material or member payloads.

Material Master and Supply Planning registers display all records returned by their existing subscriptions. Dashboard preview lists remain intentionally limited for readability.

These screens are read-only. They do not create, edit, delete, rename, or migrate any RTDB records. Field labels and location semantics must not be inferred from this generic inspection view. The next gate is a verified export / schema sample from the live database and current security rules, followed by a reviewed field mapping and reconciliation report.
