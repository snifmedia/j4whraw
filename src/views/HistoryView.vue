<script setup>
import { computed, ref } from 'vue'
import { useWarehouseStore } from '../stores/warehouse'

const store = useWarehouseStore()
const query = ref('')
const movement = ref('ALL')
const planFor = transaction => store.planList.find(p => p.id === transaction.plan_id) || {}
const destinationFor = transaction => {
  const plan = planFor(transaction)
  const destination = transaction.destination || plan.destination || ''
  return String(destination).toUpperCase() === 'FG' ? 'FINISH GOODS' : (destination || '—')
}
const rows = computed(() => store.transactionList.filter(t => {
  const type = String(t.type || 'PICKING_ACTUAL').toUpperCase()
  if (movement.value !== 'ALL' && type !== movement.value) return false
  const item = store.items[t.item_uid] || {}
  const plan = planFor(t)
  const haystack = [t.work_no, t.reference, t.material_no, item.material_no, item.nama_id, t.operator, t.note, destinationFor(t), t.erp_code || plan.erp_code, t.plan_reference || plan.plan_reference].join(' ').toLowerCase()
  return haystack.includes(query.value.trim().toLowerCase())
}).sort((a,b) => {
  const aPlan = planFor(a), bPlan = planFor(b)
  const workCompare = String(a.work_no || a.reference || '').localeCompare(String(b.work_no || b.reference || ''), undefined, {numeric:true,sensitivity:'base'})
  if (workCompare) return workCompare
  const destinationCompare = destinationFor(a).localeCompare(destinationFor(b), undefined, {numeric:true,sensitivity:'base'})
  if (destinationCompare) return destinationCompare
  return Number(b.timestamp ?? b.at ?? 0) - Number(a.timestamp ?? a.at ?? 0)
}).slice(0, 250))
const dateLabel = value => {
  if (value === null || value === undefined || value === '') return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString(undefined, { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
}
</script>

<template>
  <section class="panel">
    <div class="panel-head">
      <div><p class="eyebrow">AUDIT &amp; TRACEABILITY</p><h3>Transaction History</h3></div>
      <span class="subtle">{{ rows.length }} records</span>
    </div>
    <div class="toolbar wrap">
      <input v-model="query" class="field search-field" type="search" placeholder="Search Work Note, ERP Code, Paikong, item, destination…">
      <select v-model="movement" class="field">
        <option value="ALL">All movements</option>
        <option value="PICKING_ACTUAL">Picking dispatch</option>
        <option value="STOCK_OPNAME">Stock adjustment</option>
      </select>
    </div>
    <div class="table-scroll mt-4">
      <table>
        <thead><tr><th>No Work Note</th><th>ERP Code</th><th>Paikong</th><th>Line / Destination</th><th>Date &amp; Time</th><th>Material No.</th><th>Item Name</th><th>Quantity</th><th>Status / Type</th><th>Operator</th><th>Handover Photo</th><th>Notes</th></tr></thead>
        <tbody>
          <tr v-for="t in rows" :key="t.id">
            <td><strong>{{ t.work_no || t.reference || '—' }}</strong></td>
            <td>{{ t.erp_code || planFor(t).erp_code || '—' }}</td>
            <td>{{ t.plan_reference || planFor(t).plan_reference || '—' }}</td>
            <td>{{ t.type === 'STOCK_OPNAME' ? 'STOCK ADJUSTMENT' : destinationFor(t) }}</td>
            <td>{{ dateLabel(t.timestamp ?? t.at) }}</td>
            <td>{{ t.material_no || store.items[t.item_uid]?.material_no || '—' }}</td>
            <td>
              <div class="item-cell">
                <img v-if="t.foto_url || store.items[t.item_uid]?.foto_url" :src="t.foto_url || store.items[t.item_uid]?.foto_url" class="item-photo" alt="Material">
                <span>{{ store.items[t.item_uid]?.nama_id || t.item_name || '—' }}</span>
              </div>
            </td>
            <td>{{ t.qty ?? '—' }} {{ t.uom || '' }}</td>
            <td>{{ t.type === 'STOCK_OPNAME' ? 'STOCK OPNAME' : (t.status_after || t.type || '—') }}</td>
            <td>{{ t.operator || '—' }}</td>
            <td>
              <a v-if="t.proof_url" :href="t.proof_url" target="_blank" rel="noopener noreferrer">
                <img :src="t.proof_url" class="item-photo" alt="Handover proof">
              </a>
              <span v-else class="subtle">No photo</span>
            </td>
            <td>{{ t.note || '—' }}</td>
          </tr>
          <tr v-if="!rows.length"><td colspan="12" class="empty-state">No transactions match this filter.</td></tr>
        </tbody>
      </table>
    </div>
    <p class="migration-note">Showing up to 250 newest records. Handover photos are opened from their stored Cloudinary URL.</p>
  </section>
</template>