<script setup>
import { computed, reactive, ref } from 'vue'
import { update, ref as dbRef } from 'firebase/database'
import * as XLSX from 'xlsx'
import { db } from '../services/firebase'
import { useAuthStore } from '../stores/auth'
import { useWarehouseStore } from '../stores/warehouse'

const auth = useAuthStore()
const store = useWarehouseStore()
const search = ref('')
const statusFilter = ref('ALL')
const selectedGroupKey = ref('')
const selectedGroupPlans = computed(() => store.planList.filter(p => [p.work_no || '-', p.erp_code || '-'].join('::') === selectedGroupKey.value))
function openWorkDetail(p) { selectedGroupKey.value = [p.work_no || '-', p.erp_code || '-'].join('::') }
function closeWorkDetail() { selectedGroupKey.value = '' }
const saving = ref(false)
const localDate = (date = new Date()) => { const y = date.getFullYear(); const m = String(date.getMonth() + 1).padStart(2, '0'); const day = String(date.getDate()).padStart(2, '0'); return `${y}-${m}-${day}` }
const actualOf = p => Number(p.qty_aktual ?? p.qty_actual ?? 0)
const remainingOf = p => Number(p.sisa_kurang ?? Math.max(0, Number(p.qty_plan || 0) - actualOf(p)))
const today = localDate()
const tomorrowDate = new Date(); tomorrowDate.setDate(tomorrowDate.getDate() + 1)
const tomorrow = localDate(tomorrowDate)
const form = reactive({ work_no: '', erp_code: '', plan_reference: '', input_date: today, due_date: tomorrow, reminder_hari: 2, destination: 'ASSEMBLING-B1', note: '' })
const lines = ref([{ item_uid: '', qty: '' }])
const parseQty = value => {
  const n = Number(String(value ?? '').trim().replace(/\s/g, '').replace(',', '.'))
  return Number.isFinite(n) ? n : NaN
}
const filtered = computed(() => store.planList.filter(p => {
  const status = p.status === 'SELESAI' ? 'COMPLETED' : (p.status || 'OPEN')
  if (statusFilter.value !== 'ALL' && status !== statusFilter.value) return false
  const item = store.items[p.item_uid] || {}
  return [p.work_no, p.erp_code, p.plan_reference, p.destination, item.material_no, item.nama_id].join(' ').toLowerCase().includes(search.value.trim().toLowerCase())
}).sort((a,b) => String(a.due_date || '9999').localeCompare(String(b.due_date || '9999'))))
const grouped = computed(() => {
  const map = new Map()
  for (const p of filtered.value) {
    const key = [p.work_no || '-', p.erp_code || '-'].join('::')
    if (!map.has(key)) map.set(key, { key, work_no: p.work_no, erp_code: p.erp_code, rows: [], plan: 0, actual: 0, remaining: 0 })
    const g = map.get(key)
    g.rows.push(p)
    g.plan += Number(p.qty_plan || 0)
    g.actual += actualOf(p)
    g.remaining += Math.max(0, remainingOf(p))
  }
  return [...map.values()]
})
function exportPlans() {
  if (!auth.isTeamLeader) return
  const planRows = store.planList.map(p => ({
    PLAN_ID: p.id, NO_MATERIAL: p.work_no || '', ERP_CODE: p.erp_code || '',
    PAIKONG: p.plan_reference || '', INPUT_DATE: p.input_date || '',
    DUE_DATE: p.due_date || '', DESTINATION: String(p.destination || '').toUpperCase() === 'FG' ? 'FINISH GOODS' : (p.destination || ''),
    MATERIAL_NO: store.items[p.item_uid]?.material_no || p.item_uid,
    ITEM_NAME: store.items[p.item_uid]?.nama_id || '', QTY_PLAN: p.qty_plan ?? 0,
    QTY_ACTUAL: actualOf(p), REMAINING: remainingOf(p),
    OVER_DELIVERY: p.lebih_kirim ?? 0, STATUS: p.status || 'OPEN', NOTES: p.note || ''
  }))
  const balanceRows = Object.entries(store.balances).map(([key, b]) => {
    const [keyDestination, itemUid] = key.split('__')
    const destination = b.destination || keyDestination
    return {
      BALANCE_KEY: key, DESTINATION: destination,
      MATERIAL_NO: store.items[itemUid]?.material_no || itemUid,
      ITEM_NAME: store.items[itemUid]?.nama_id || '',
      NET_BALANCE: b.net_balance ?? b.qty ?? 0, TYPE: b.tipe || '',
      LAST_REFERENCE: b.ref_nota_terakhir || '', UPDATED_AT: b.updated_at || ''
    }
  })
  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(planRows), 'SUPPLY_PLANS')
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(balanceRows), 'BALANCES')
  XLSX.writeFile(workbook, 'SUPPLY_PLAN_WMS_' + localDate() + '.xlsx')
}
function addLine() { lines.value.push({ item_uid: '', qty: '' }) }
function removeLine(index) { if (lines.value.length > 1) lines.value.splice(index, 1) }
async function savePlan() {
  if (!auth.isTeamLeader || saving.value) return
  const workNo = form.work_no.trim().toUpperCase()
  if (!workNo) return alert('Enter Work Note No.')
  const normalized = lines.value.map(line => ({ item_uid: line.item_uid, qty: parseQty(line.qty) }))
  if (normalized.some(x => !x.item_uid || !Number.isFinite(x.qty) || x.qty <= 0)) return alert('Complete every material and quantity with a value greater than zero.')
  if (new Set(normalized.map(x => x.item_uid)).size !== normalized.length) return alert('A material can only appear once in this plan entry.')
  if (!form.input_date || !form.due_date) return alert('Enter both plan and required delivery dates.')
  if (form.due_date < form.input_date) return alert('Required delivery date cannot be earlier than the plan entry date.')
  const erp = form.erp_code.trim().toUpperCase()
  const duplicates = normalized.filter(line => store.planList.some(p => erp && String(p.erp_code || '').toUpperCase() === erp && p.item_uid === line.item_uid))
  if (duplicates.length && !confirm('This ERP Code and material combination already exists. Save as a new supply plan anyway?')) return
  const warnings = normalized.map(line => {
    const item = store.items[line.item_uid] || {}
    const reserved = store.planList.filter(p => p.item_uid === line.item_uid && !['SELESAI','COMPLETED','DONE'].includes(String(p.status || '').toUpperCase()))
      .reduce((sum,p) => sum + Math.max(0, remainingOf(p)), 0)
    const available = Number(item.stok || 0) - reserved
    return { material: item.material_no || line.item_uid, requested: line.qty, available, shortage: line.qty - available, uom: item.uom || '' }
  }).filter(x => x.shortage > 0)
  if (warnings.length) {
    const detail = warnings.map(x => x.material + ': planned ' + x.requested + ', available ' + x.available + ', short ' + x.shortage + ' ' + x.uom).join('\n')
    if (!confirm('Stock reservation warning\n' + detail + '\n\nSave this plan anyway?')) return
  }
  const now = Date.now()
  const updates = {}
  normalized.forEach((line, index) => {
    const id = 'plan_' + now + '_' + index + '_' + Math.random().toString(36).slice(2, 7)
    updates['supply_plans/' + id] = {
      work_no: workNo,
      erp_code: form.erp_code.trim().toUpperCase(),
      work_order_id: 'wo_' + workNo.replace(/[^A-Z0-9_-]/g, '_') + '_' + form.erp_code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '_'),
      plan_reference: form.plan_reference.trim().toUpperCase(),
      input_date: form.input_date,
      due_date: form.due_date,
      reminder_hari: Math.max(0, Number(form.reminder_hari || 0)),
      destination: form.destination,
      item_uid: line.item_uid,
      qty_plan: line.qty,
      qty_aktual: 0,
      qty_actual: 0,
      sisa_kurang: line.qty,
      lebih_kirim: 0,
      status: 'OPEN',
      note: form.note.trim().toUpperCase(),
      created_by: auth.user?.displayName || auth.user?.email || 'USER',
      created_at: now + index
    }
  })
  saving.value = true
  try {
    await update(dbRef(db), updates)
    Object.assign(form, { work_no: '', erp_code: '', plan_reference: '', input_date: today, due_date: tomorrow, reminder_hari: 2, destination: 'ASSEMBLING-B1', note: '' })
    lines.value = [{ item_uid: '', qty: '' }]
  } catch (error) {
    alert('Unable to save supply plan: ' + error.message)
  } finally { saving.value = false }
}
</script>

<template>
  <section v-if="auth.isTeamLeader" class="panel">
    <div class="panel-head"><div><p class="eyebrow">PRODUCTION SUPPLY CONTROL</p><h3>Create Supply Plan</h3></div></div>
    <form class="form-grid" @submit.prevent="savePlan">
      <label>Work Note No.<input v-model="form.work_no" class="field" required placeholder="e.g. NK-20261218-01"></label>
      <label>ERP Code<input v-model="form.erp_code" class="field"></label>
      <label>Paikong<input v-model="form.plan_reference" class="field"></label>
      <label>Plan Entry Date<input v-model="form.input_date" class="field" type="date" required></label>
      <label>Required Delivery Date<input v-model="form.due_date" class="field" type="date" required></label>
      <label>Reminder Lead Time (Days)<input v-model.number="form.reminder_hari" class="field" type="number" min="0" max="60"></label>
      <label>Destination<select v-model="form.destination" class="field"><option value="ASSEMBLING-B1">ASSEMBLING · LINE B1</option><option value="ASSEMBLING-B2">ASSEMBLING · LINE B2</option><option value="ASSEMBLING-B3">ASSEMBLING · LINE B3</option><option value="FINISH GOODS">FINISH GOODS</option></select></label>
      <label class="span-all">Planning Notes<input v-model="form.note" class="field"></label>
      <div class="span-all"><div class="panel-head"><strong>Material Lines</strong><button type="button" class="btn btn-light" @click="addLine">＋ Add Material</button></div>
        <div v-for="(line,index) in lines" :key="index" class="form-grid mt-2">
          <label>Item Name<select v-model="line.item_uid" class="field" required><option value="">Select item</option><option v-for="item in store.itemList" :key="item.id" :value="item.id">{{item.material_no}} · {{item.nama_id}} (Stock: {{item.stok ?? 0}} {{item.uom}})</option></select></label>
          <label>Planned Quantity<input v-model="line.qty" class="field" inputmode="decimal" placeholder="e.g. 120 or 1,5" required></label>
          <div class="flex items-end"><button type="button" class="btn btn-light" :disabled="lines.length===1" @click="removeLine(index)">Remove</button></div>
        </div>
      </div>
      <div class="span-all"><button class="btn btn-primary" :disabled="saving">{{saving ? 'Saving…' : 'Save Supply Plan'}}</button></div>
    </form>
  </section>
  <section class="panel mt-4">
    <div class="panel-head"><div><p class="eyebrow">PRODUCTION SUPPLY CONTROL</p><h3>Supply Plan Overview</h3></div><button v-if="auth.isTeamLeader" class="btn btn-light" @click="exportPlans">Export Plans &amp; Balances</button></div>
    <div class="toolbar wrap"><input v-model="search" class="field search-field" placeholder="Search No Material, ERP, Paikong, material…"><select v-model="statusFilter" class="field"><option value="ALL">All Status</option><option value="OPEN">Open</option><option value="PARTIAL">Partial</option><option value="COMPLETED">Completed</option></select></div>
    <div class="table-scroll mt-4"><table><thead><tr><th>Work Note No.</th><th>ERP Code</th><th>Paikong</th><th>Item Name</th><th>Destination</th><th>Due Date</th><th>Plan</th><th>Actual</th><th>Remaining</th><th>Status</th></tr></thead>
      <tbody><tr v-for="p in filtered" :key="p.id"><td><button type="button" class="table-link" @click="openWorkDetail(p)">{{p.work_no || '—'}}</button></td><td>{{p.erp_code || '—'}}</td><td>{{p.plan_reference || '—'}}</td><td><div class="item-cell"><img v-if="store.items[p.item_uid]?.foto_url" :src="store.items[p.item_uid].foto_url" class="item-photo" :alt="store.items[p.item_uid]?.nama_id || 'Material'"><div><b>{{store.items[p.item_uid]?.material_no || p.item_uid}}</b><small class="subtle">{{store.items[p.item_uid]?.nama_id || ''}}</small></div></div></td><td>{{String(p.destination || '').toUpperCase()==='FG' ? 'FINISH GOODS' : p.destination}}</td><td>{{p.due_date || '—'}}</td><td>{{p.qty_plan ?? 0}}</td><td>{{actualOf(p)}}</td><td>{{remainingOf(p)}}</td><td>{{p.status === 'SELESAI' ? 'COMPLETED' : p.status || 'OPEN'}}</td></tr><tr v-if="!filtered.length"><td colspan="10" class="empty-state">No supply plans found.</td></tr></tbody>
    </table></div>
    <p class="migration-note">{{grouped.length}} Work Note groups · Plan creation supports multiple material lines.</p>
  </section>
  <div v-if="selectedGroupKey" class="modal-backdrop" @click.self="closeWorkDetail">
    <section class="detail-modal panel" role="dialog" aria-modal="true" aria-label="No Material details">
      <div class="panel-head"><div><p class="eyebrow">SUPPLY PLAN · WORK NOTE DETAIL</p><h3>{{selectedGroupPlans[0]?.work_no || 'Work Note No.'}}</h3><p class="subtle">ERP Code: {{selectedGroupPlans[0]?.erp_code || '—'}} · {{selectedGroupPlans.length}} item lines</p></div><button class="btn btn-light" type="button" @click="closeWorkDetail">Close</button></div>
      <div class="table-scroll"><table><thead><tr><th>Material No.</th><th>Item Name</th><th>Paikong</th><th>Destination</th><th>Due Date</th><th>Plan</th><th>Actual</th><th>Remaining</th><th>Status</th></tr></thead><tbody>
        <tr v-for="line in selectedGroupPlans" :key="line.id"><td><div class="item-cell"><img v-if="store.items[line.item_uid]?.foto_url" :src="store.items[line.item_uid].foto_url" class="item-photo" :alt="store.items[line.item_uid]?.nama_id || 'Material'"><b>{{store.items[line.item_uid]?.material_no || line.item_uid}}</b></div></td><td>{{store.items[line.item_uid]?.nama_id || '—'}}</td><td>{{line.plan_reference || '—'}}</td><td>{{String(line.destination || '').toUpperCase()==='FG'?'FINISH GOODS':line.destination || '—'}}</td><td>{{line.due_date || '—'}}</td><td>{{line.qty_plan ?? 0}} {{store.items[line.item_uid]?.uom || ''}}</td><td>{{actualOf(line)}}</td><td>{{remainingOf(line)}}</td><td>{{line.status==='SELESAI'?'COMPLETED':line.status || 'OPEN'}}</td></tr>
      </tbody></table></div>
      <p v-if="selectedGroupPlans[0]?.note" class="migration-note">Planning Notes: {{selectedGroupPlans[0].note}}</p>
    </section>
  </div>
</template>