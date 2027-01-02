<script setup>
import { computed, ref, watch } from 'vue'
import { update, ref as dbRef } from 'firebase/database'
import { db } from '../services/firebase'
import { useAuthStore } from '../stores/auth'
import { useWarehouseStore } from '../stores/warehouse'

const store = useWarehouseStore()
const auth = useAuthStore()
const deleting = ref('')
async function deleteStockOpname(transaction) {
  if (!auth.isTeamLeader || transaction.type !== 'STOCK_OPNAME' || deleting.value) return
  const item = store.items[transaction.item_uid]
  if (!item) return alert('Linked item not found. This transaction cannot be safely reversed.')
  const before = Number(transaction.stock_before), after = Number(transaction.stock_after)
  if (!Number.isFinite(before) || !Number.isFinite(after)) return alert('Stock snapshot is incomplete. This transaction cannot be safely reversed.')
  if (Number(item.stok || 0) !== after) return alert('Current stock has changed since this stock count. Reverse later stock movements first; no data was changed.')
  if (!confirm('Delete this stock count and restore stock from '+after+' to '+before+'?')) return
  deleting.value = transaction.id
  try {
    const changes = {}
    changes['items/'+transaction.item_uid+'/stok'] = before
    changes['items/'+transaction.item_uid+'/updated_at'] = Date.now()
    changes['transactions/'+transaction.id] = null
    await update(dbRef(db), changes)
    alert('Stock count deleted and stock restored.')
  } catch (error) { alert('Unable to reverse stock count: '+error.message) }
  finally { deleting.value = '' }
}
const query = ref('')
const movement = ref('ALL')
const brandFilter=ref('ALL'),destinationFilter=ref('ALL'),fromDate=ref(''),toDate=ref('')
const resetHistoryFilters=()=>{query.value='';movement.value='ALL';brandFilter.value='ALL';destinationFilter.value='ALL';fromDate.value='';toDate.value=''}
const page = ref(1)
const pageSize = 50
const planIndex = computed(() => new Map(store.planList.map(plan => [plan.id, plan])))
const brandFor = transaction => String(transaction.brand || store.items[transaction.item_uid]?.brand || 'NIKE').toUpperCase() === 'JORDAN' ? 'JORDAN' : 'NIKE'
const planFor = transaction => planIndex.value.get(transaction.plan_id) || { work_no: transaction.work_no, erp_code: transaction.erp_code, plan_reference: transaction.plan_reference, destination: transaction.destination }
const destinationFor = transaction => {
  const plan = planFor(transaction)
  const destination = transaction.destination || plan.destination || ''
  return String(destination).toUpperCase() === 'FG' ? 'FINISH GOODS' : (destination || '—')
}
const filteredRows = computed(() => {
  const search = query.value.trim().toLowerCase()
  return store.transactionList.filter(t => {
    const type = String(t.type || 'PICKING_ACTUAL').toUpperCase()
    if (movement.value !== 'ALL' && type !== movement.value) return false
    const item = store.items[t.item_uid] || {}
    const plan = planFor(t)
    const brand=brandFor(t),destination=destinationFor(t),stamp=Number(t.timestamp??Date.parse(t.at||''))||0,date=stamp?new Date(stamp).toISOString().slice(0,10):''
    if(brandFilter.value!=='ALL'&&brand!==brandFilter.value)return false
    if(destinationFilter.value!=='ALL'&&String(destination).toUpperCase()!==destinationFilter.value)return false
    if(fromDate.value&&(!date||date<fromDate.value))return false
    if(toDate.value&&(!date||date>toDate.value))return false
    if (!search) return true
    const haystack = [t.work_no, t.reference, t.material_no, t.item_name, item.material_no, item.nama_id, t.operator, t.note, destinationFor(t), t.erp_code || plan.erp_code, t.plan_reference || plan.plan_reference].join(' ').toLowerCase()
    return haystack.includes(search)
  }).sort((a,b) => {
    const workCompare = String(a.work_no || a.reference || '').localeCompare(String(b.work_no || b.reference || ''), undefined, {numeric:true,sensitivity:'base'})
    if (workCompare) return workCompare
    const destinationCompare = destinationFor(a).localeCompare(destinationFor(b), undefined, {numeric:true,sensitivity:'base'})
    if (destinationCompare) return destinationCompare
    return Number(b.timestamp ?? b.at ?? 0) - Number(a.timestamp ?? a.at ?? 0)
  })
})
const pageCount = computed(() => Math.max(1, Math.ceil(filteredRows.value.length / pageSize)))
const rows = computed(() => filteredRows.value.slice((page.value - 1) * pageSize, page.value * pageSize))
watch([query, movement], () => { page.value = 1 })
watch(pageCount, count => { if (page.value > count) page.value = count })
const statusTypeLabel = value => {
  const label = String(value || '—').trim()
  if (label.toLowerCase() === 'selesai') return 'Completed'
  return label
}
const dateLabel = value => {
  if (value === null || value === undefined || value === '') return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString(undefined, { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
}
</script>
<template>
  <section class="panel">
    <div class="panel-head"><div><p class="eyebrow">AUDIT TRAIL / TRACEABILITY</p><h3>Movement ledger</h3><p class="subtle">A searchable record of dispatch and stock verification activity.</p></div><span class="count-pill">{{filteredRows.length}} RECORDS</span></div>
    <div class="ledger-filters"><input v-model="query" class="field search-field" placeholder="Search work note, ERP, material, operator…"><select v-model="movement" class="field"><option value="ALL">All movement types</option><option value="PICKING_ACTUAL">Picking dispatch</option><option value="STOCK_OPNAME">Stock verification</option></select><select v-model="brandFilter" class="field"><option value="ALL">All brands</option><option value="NIKE">Nike</option><option value="JORDAN">Jordan</option></select><select v-model="destinationFilter" class="field"><option value="ALL">All destinations</option><option value="ASSEMBLING-B1">Assembling B1</option><option value="ASSEMBLING-B2">Assembling B2</option><option value="ASSEMBLING-B3">Assembling B3</option><option value="FINISH GOODS">Finish Goods</option></select><label>From <input v-model="fromDate" class="field" type="date"></label><label>To <input v-model="toDate" class="field" type="date"></label><button class="btn btn-light" @click="resetHistoryFilters">Clear filters</button></div>
    <div class="table-scroll"><table class="ledger-table"><thead><tr><th>Date / time</th><th>Work note</th><th>ERP code</th><th>Material</th><th>Destination</th><th>Quantity</th><th>Movement</th><th>Operator</th><th>Proof</th><th v-if="auth.isTeamLeader">Action</th></tr></thead><tbody>
      <tr v-for="t in rows" :key="t.id"><td>{{dateLabel(t.timestamp??t.at)}}</td><td><strong>{{t.work_no||t.reference||'—'}}</strong></td><td>{{t.erp_code||planFor(t).erp_code||'—'}}</td><td><div class="ledger-material"><strong>{{t.material_no||store.items[t.item_uid]?.material_no||'—'}}</strong><small>{{t.item_name||store.items[t.item_uid]?.nama_id||'—'}}</small></div></td><td>{{destinationFor(t)}}</td><td><strong>{{$fmtNumber(t.qty??'—')}} {{t.uom||''}}</strong></td><td><span class="status-chip" :class="t.type==='STOCK_OPNAME'?'status-completed':'status-in-progress'">{{t.type==='STOCK_OPNAME'?'STOCK COUNT':'DISPATCH'}}</span></td><td>{{t.operator||'—'}}</td><td><a v-if="t.proof_url" :href="t.proof_url" target="_blank" rel="noopener noreferrer">View photo ↗</a><span v-else class="subtle">—</span></td><td v-if="auth.isTeamLeader"><button v-if="t.type==='STOCK_OPNAME'" class="btn btn-light" :disabled="!!deleting" @click="deleteStockOpname(t)">{{deleting===t.id?'Deleting…':'Reverse'}}</button><span v-else class="subtle">Protected</span></td></tr>
      <tr v-if="!rows.length"><td :colspan="auth.isTeamLeader?10:9" class="empty-state">No matching movement records.</td></tr>
    </tbody></table></div>
    <div class="pagination-row"><span>Showing {{filteredRows.length?((page-1)*pageSize+1):0}}–{{Math.min(page*pageSize,filteredRows.length)}} of {{$fmtNumber(filteredRows.length)}}</span><div><button class="btn btn-light" :disabled="page<=1" @click="page--">Previous</button><strong>Page {{page}} / {{pageCount}}</strong><button class="btn btn-light" :disabled="page>=pageCount" @click="page++">Next</button></div></div>
  </section>
</template>