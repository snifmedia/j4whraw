<script setup>
import LegacyRegister from '../components/LegacyRegister.vue'
defineProps({
  mode: { type: String, required: true },
  title: { type: String, required: true },
  masterOptions: { type: Object, default: () => ({}) },
  warehouseBlocks: { type: Object, default: () => ({}) },
  blockStock: { type: Object, default: () => ({}) },
  transactions: { type: Object, default: () => ({}) }
})
</script>
<template>
  <div class="page-heading"><div><div class="eyebrow">MASTER DATA / J4</div><h1>{{ title }}</h1><p>Read-only inspection of existing Firebase records. No live data is changed.</p></div></div>
  <div v-if="mode==='locations' || mode==='stock-location'" class="alert alert-warning"><span><strong>Location mapping is not certified.</strong> Legacy block records are not automatically treated as valid rack, shelf, or bin locations. Do not use this view to authorize stock movements.</span></div>
  <template v-if="mode==='categories' || mode==='units'">
    <LegacyRegister :title="mode==='categories' ? 'Legacy Master Options' : 'Existing Unit / Option Values'" description="Current option records from the existing Firebase path." :records="masterOptions" source-path="master_options" note="The live field structure has not yet been profiled. No category or UoM writes are enabled." />
  </template>
  <template v-else-if="mode==='warehouses'">
    <LegacyRegister title="Warehouse Blocks" description="Existing warehouse structure records." :records="warehouseBlocks" source-path="warehouse_blocks" note="Original keys and fields are preserved; no new location semantics are assigned." />
  </template>
  <template v-else-if="mode==='locations'">
    <LegacyRegister title="Warehouse Block Records" description="Existing warehouse structure from Firebase." :records="warehouseBlocks" source-path="warehouse_blocks" />
    <div style="height:14px"></div>
    <LegacyRegister title="Block Stock Records" description="Existing stock records associated with warehouse blocks." :records="blockStock" source-path="block_stock" note="Reconcile item IDs, quantities, and location keys before using this as a location inventory ledger." />
  </template>
  <template v-else-if="mode==='stock-location'">
    <LegacyRegister title="Legacy Block Stock" description="Current block stock records, shown with original keys and fields." :records="blockStock" source-path="block_stock" />
  </template>
  <template v-else-if="mode==='movements'">
    <LegacyRegister title="Legacy Transaction Ledger" description="Existing transaction records retained without mutation." :records="transactions" source-path="transactions" note="New location-ledger postings will use a separate versioned model after compatibility review." />
  </template>
</template>
