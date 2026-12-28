<script setup>
import { computed, ref } from 'vue'
import { ref as dbRef, push, update } from 'firebase/database'
import { db } from '../services/firebase'
import { CLOUDINARY_CONFIG } from '../../firebase-config.js'
import { useAuthStore } from '../stores/auth'
import { useWarehouseStore } from '../stores/warehouse'

const auth = useAuthStore()
const store = useWarehouseStore()
const files = ref({})
const quantities = ref({})
const notes = ref({})
const busy = ref({})
const normalizeKey = value => String(value || '').trim().toUpperCase()
const plans = computed(() => {
  const groups = new Map()
  for (const p of store.planList) {
    if (!p.work_no || !p.item_uid) continue
    const key = normalizeKey(p.work_no) + '::' + p.item_uid
    if (!groups.has(key)) groups.set(key, { id:key, key, work_no:normalizeKey(p.work_no), item_uid:p.item_uid, rows:[], qty_plan:0, qty_actual:0, remaining:0, destinations:new Set(), erp_codes:new Set(), due_dates:[] })
    const g = groups.get(key)
    g.rows.push(p)
    g.qty_plan += Number(p.qty_plan || 0)
    g.qty_actual += Number(p.qty_aktual ?? p.qty_actual ?? 0)
    g.remaining += Math.max(0, Number(p.sisa_kurang ?? Math.max(0, Number(p.qty_plan || 0) - Number(p.qty_aktual ?? p.qty_actual ?? 0))))
    if (p.destination) g.destinations.add(String(p.destination).trim().toUpperCase())
    if (p.erp_code) g.erp_codes.add(String(p.erp_code).trim().toUpperCase())
    if (p.due_date) g.due_dates.push(p.due_date)
  }
  return [...groups.values()]
    .filter(g => g.remaining > 0)
    .map(g => ({ ...g, rows:g.rows.sort((a,b) => Number(a.created_at || 0) - Number(b.created_at || 0)), destinations:[...g.destinations], erp_codes:[...g.erp_codes], due_date:g.due_dates.sort()[0] || '' }))
    .sort((a,b) => String(a.due_date || '9999').localeCompare(String(b.due_date || '9999')))
})
const fmt = n => Number(n || 0).toLocaleString('id-ID', { maximumFractionDigits: 2 })
const actualOf = p => Number(p.qty_aktual ?? p.qty_actual ?? 0)
const remainingOf = p => Number(p.sisa_kurang ?? Math.max(0, Number(p.qty_plan || 0) - actualOf(p)))
function setFile(id, event) { files.value[id] = event.target.files?.[0] || null }
function parseQty(value) { const n = Number(String(value ?? '').trim().replace(/\s/g, '').includes(',') ? String(value ?? '').trim().replace(/\s/g, '').replace(/\./g, '').replace(',', '.') : /^-?\d{1,3}(\.\d{3})+$/.test(String(value ?? '').trim()) ? String(value ?? '').trim().replace(/\./g, '') : String(value ?? '').trim()); return Number.isFinite(n) ? n : NaN }
async function compressImage(file) {
  if (!file?.type?.startsWith('image/')) throw new Error('Select an image file.')
  if (file.size > 25 * 1024 * 1024) throw new Error('Original photo must be 25 MB or smaller.')
  const bitmap = await createImageBitmap(file)
  try {
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const ctx = canvas.getContext('2d', { alpha: false })
    if (!ctx) throw new Error('Image processing is unavailable in this browser.')
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    let quality = 0.78
    let blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', quality))
    while (blob && blob.size > 1.2 * 1024 * 1024 && quality > 0.5) {
      quality = Math.max(0.5, quality - 0.1)
      blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', quality))
    }
    if (blob && blob.size > 1.2 * 1024 * 1024) {
      canvas.width = Math.max(1, Math.round(canvas.width * 0.82))
      canvas.height = Math.max(1, Math.round(canvas.height * 0.82))
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.65))
    }
    if (!blob) throw new Error('Photo compression failed.')
    return new File([blob], (file.name || 'handover').replace(/\.[^.]+$/, '') + '-compressed.jpg', { type: 'image/jpeg' })
  } finally { bitmap.close?.() }
}
async function uploadProof(file) {
  if (!CLOUDINARY_CONFIG?.cloudName || !CLOUDINARY_CONFIG?.uploadPreset) throw new Error('Cloudinary configuration is incomplete.')
  const compressed = await compressImage(file)
  const body = new FormData()
  body.append('file', compressed)
  body.append('upload_preset', CLOUDINARY_CONFIG.uploadPreset)
  const response = await fetch('https://api.cloudinary.com/v1_1/' + CLOUDINARY_CONFIG.cloudName + '/image/upload', { method: 'POST', body })
  const data = await response.json()
  if (!response.ok || !data.secure_url) throw new Error(data.error?.message || 'Photo upload failed.')
  return data.secure_url
}
async function submit(group) {
  if (!auth.canPick || busy.value[group.id]) return
  const item = store.items[group.item_uid]
  if (!item) return alert('Material record not found.')
  const file = files.value[group.id]
  if (!file) return alert('Handover photo is required before saving.')
  const qty = parseQty(quantities.value[group.id])
  if (!Number.isFinite(qty) || qty <= 0) return alert('Enter an actual quantity greater than zero.')
  const stock = Number(item.stok || 0)
  if (qty > stock) return alert('Insufficient stock. Available: ' + fmt(stock) + ' ' + (item.uom || ''))
  const excess = Math.max(0, Math.round((qty - group.remaining + Number.EPSILON) * 100) / 100)
  if (excess > 0 && !confirm('Actual quantity exceeds the combined Work Note plan by ' + fmt(excess) + '. The extra quantity will be recorded as a credit. Continue?')) return
  busy.value[group.id] = true
  try {
    const proofUrl = await uploadProof(file)
    const note = String(notes.value[group.id] || '').trim().toUpperCase().slice(0, 1000)
    const transactionId = push(dbRef(db, 'transactions')).key
    const now = Date.now()
    const currentItem = store.items[group.item_uid]
    const currentRows = group.rows.map(row => {
      const live = store.supply_plans[row.id]
      if (!live || live.item_uid !== group.item_uid || normalizeKey(live.work_no) !== group.work_no) throw new Error('A source Supply Plan changed. Refresh the page before dispatching.')
      const planned = Number(live.qty_plan || 0)
      const actual = Number(live.qty_aktual ?? live.qty_actual ?? 0)
      const remaining = Number(live.sisa_kurang ?? Math.max(0, planned - actual))
      if (!Number.isFinite(planned) || planned <= 0 || !Number.isFinite(actual) || actual < 0 || !Number.isFinite(remaining) || remaining < 0) throw new Error('A source Supply Plan contains invalid quantities.')
      return { id:row.id, live, planned, actual, remaining, destination:String(live.destination || '').trim().toUpperCase() }
    }).sort((a,b) => Number(a.live.created_at || 0) - Number(b.live.created_at || 0))
    const liveRemaining = currentRows.reduce((sum,row) => sum + row.remaining, 0)
    if (qty > liveRemaining + 0.000001) {
      const over = Math.round((qty - liveRemaining + Number.EPSILON) * 100) / 100
      if (!confirm('The latest remaining plan is lower than the entered quantity by ' + fmt(over) + '. Continue and record the difference as over-delivery?')) throw new Error('Dispatch cancelled because the remaining plan changed.')
    }
    const currentStock = Number(currentItem.stok || 0)
    if (!Number.isFinite(currentStock) || currentStock < qty) throw new Error('Insufficient stock. Available: ' + (Number.isFinite(currentStock) ? currentStock : 0) + ' ' + (currentItem.uom || ''))
    const round2 = value => Math.round((Number(value) + Number.EPSILON) * 100) / 100
    let toAllocate = qty
    const allocations = []
    const simulated = { ...store.supply_plans }
    for (let index = 0; index < currentRows.length; index++) {
      const row = currentRows[index]
      const applied = Math.min(toAllocate, row.remaining)
      toAllocate = round2(toAllocate - applied)
      const extra = index === currentRows.length - 1 ? toAllocate : 0
      const newActual = round2(row.actual + applied + extra)
      const remaining = Math.max(0, round2(row.planned - newActual))
      const overDelivery = Math.max(0, round2(newActual - row.planned))
      const status = newActual >= row.planned ? 'SELESAI' : (newActual > 0 ? 'PARTIAL' : (row.live.status || 'OPEN'))
      const destination = row.destination
      simulated[row.id] = { ...row.live, qty_aktual:newActual, qty_actual:newActual, sisa_kurang:remaining, lebih_kirim:overDelivery, status }
      allocations.push({ plan_id:row.id, erp_code:row.live.erp_code || '', destination, qty:round2(applied + extra), qty_plan:row.planned, qty_actual_after:newActual, remaining_after:remaining, over_delivery:overDelivery })
    }
    if (toAllocate > 0.000001) throw new Error('Unable to allocate the full dispatch quantity to source plan rows.')
    const nextStock = round2(currentStock - qty)
    const updates = { ['items/' + group.item_uid + '/stok']:nextStock }
    for (const allocation of allocations) {
      const row = simulated[allocation.plan_id]
      updates['supply_plans/' + allocation.plan_id + '/qty_aktual'] = row.qty_aktual
      updates['supply_plans/' + allocation.plan_id + '/qty_actual'] = row.qty_actual
      updates['supply_plans/' + allocation.plan_id + '/sisa_kurang'] = row.sisa_kurang
      updates['supply_plans/' + allocation.plan_id + '/lebih_kirim'] = row.lebih_kirim
      updates['supply_plans/' + allocation.plan_id + '/status'] = row.status
    }
    const balancePairs = new Set(allocations.filter(a => a.destination).map(a => a.destination + '::' + group.item_uid))
    for (const pair of balancePairs) {
      const [destination, itemUid] = pair.split('::')
      const net = Object.values(simulated).filter(p => p.item_uid === itemUid && normalizeKey(p.destination) === destination)
        .reduce((sum,p) => sum + Math.max(0, Number(p.sisa_kurang ?? 0)) - Math.max(0, Number(p.lebih_kirim ?? 0)), 0)
      let balanceKey = destination + '__' + itemUid
      for (const [key,value] of Object.entries(store.balances || {})) {
        const [keyDestination,keyItem] = key.split('__')
        const valueDestination = normalizeKey(value && typeof value === 'object' ? value.destination : keyDestination || '')
        if (keyItem === itemUid && valueDestination === destination) { balanceKey = key; break }
      }
      if (Math.abs(net) < 0.000001) updates['balances/' + balanceKey] = null
      else updates['balances/' + balanceKey] = { net_balance:round2(net), tipe:net > 0 ? 'KURANG' : 'LEBIH', ref_nota_terakhir:group.work_no, updated_at:now }
    }
    updates['transactions/' + transactionId] = {
      type:'PICKING_ACTUAL', timestamp:now, work_no:group.work_no, plan_id:allocations[0]?.plan_id || '',
      source_plan_ids:allocations.map(a => a.plan_id), allocations,
      erp_codes:[...new Set(allocations.map(a => a.erp_code).filter(Boolean))],
      destination:[...new Set(allocations.map(a => a.destination).filter(Boolean))].join(', '),
      item_uid:group.item_uid, brand:String(currentItem.brand || 'NIKE').toUpperCase(), material_no:currentItem.material_no || '', foto_url:currentItem.foto_url || '',
      proof_url:proofUrl, qty, stock_before:currentStock, stock_after:nextStock,
      reference:group.work_no, uom:currentItem.uom || '', status_after:allocations.every(a => a.remaining_after <= 0) ? 'SELESAI' : 'PARTIAL',
      note, operator:String(auth.user?.displayName || auth.user?.email || 'WAREHOUSE OPERATOR').toUpperCase()
    }
    await update(dbRef(db), updates)
    files.value[group.id] = null
    quantities.value[group.id] = ''
    notes.value[group.id] = ''
    alert('Dispatch saved for Work Note ' + group.work_no + '. Dispatched: ' + fmt(qty) + '. Combined remaining: ' + fmt(Math.max(0, liveRemaining - qty)) + '. Stock: ' + fmt(nextStock))
  } catch (error) {
    const code = String(error?.code || 'database-error').replace(/^database\//, '')
    const detail = error?.message || 'Unknown error'
    console.error('Realtime Database dispatch failed', { code, message:detail, workNote:group.work_no, itemUid:group.item_uid })
    alert('Dispatch was not saved (' + code + '): ' + detail + (code === 'PERMISSION_DENIED' || code === 'permission-denied' ? ' Check the updated Realtime Database Rules.' : ''))
  } finally { busy.value[group.id] = false }
}

const searchText = ref('')
const brandFilter = ref('ALL'), destinationFilter = ref('ALL'), buildingFilter = ref('ALL'), dueFilter = ref('ALL')
const resetQueueFilters = () => { searchText.value=''; brandFilter.value='ALL'; destinationFilter.value='ALL'; buildingFilter.value='ALL'; dueFilter.value='ALL' }
const selectedId = ref('')
const filteredPlans = computed(() => {
  const q = searchText.value.trim().toLowerCase()
  const today = new Date().toISOString().slice(0,10)
  return plans.value.filter(g => {
    const item = store.items[g.item_uid] || {}
    const brand = String(item.brand || 'NIKE').toUpperCase()
    const building = ['H','H2'].includes(String(item.area || '').toUpperCase()) ? 'H2' : 'K1'
    if (brandFilter.value !== 'ALL' && brand !== brandFilter.value) return false
    if (buildingFilter.value !== 'ALL' && building !== buildingFilter.value) return false
    if (destinationFilter.value !== 'ALL' && !g.destinations.includes(destinationFilter.value)) return false
    if (dueFilter.value === 'OVERDUE' && !(g.due_date && g.due_date < today)) return false
    if (dueFilter.value === 'UPCOMING' && !(g.due_date && g.due_date >= today)) return false
    return !q || [g.work_no, ...g.erp_codes, ...g.destinations, item.material_no, item.nama_id].some(value => String(value || '').toLowerCase().includes(q))
  })
})
const selectedPlan = computed(() => filteredPlans.value.find(g => g.id === selectedId.value) || filteredPlans.value[0] || null)
function selectPlan(id) { selectedId.value = id }
</script>

<template>
  <section class="picking-workspace">
    <header class="picking-heading"><div><p class="eyebrow">WAREHOUSE EXECUTION / J4</p><h2>Picking &amp; Dispatch</h2><p class="subtle">Select a Work Note, enter actual quantity, and confirm handover.</p></div><div class="picking-count"><strong>{{fmt(plans.length)}}</strong><span>OPEN JOBS</span></div></header>
    <div class="picking-kpis"><div><span>OPEN WORK NOTES</span><strong>{{fmt(plans.length)}}</strong></div><div><span>PLANNED QTY REMAINING</span><strong>{{fmt(plans.reduce((sum,g)=>sum+g.remaining,0))}}</strong></div><div><span>GROUPED MATERIALS</span><strong>{{fmt(new Set(plans.map(g=>g.item_uid)).size)}}</strong></div></div>
    <div v-if="!auth.canPick" class="empty-state">Your access level is read-only. Picking is available to authorized warehouse operators.</div><div v-else-if="!plans.length" class="empty-state">There are no open Work Note lines to dispatch.</div>
    <div v-else class="picking-layout">
      <aside class="picking-queue"><div class="picking-queue-head"><div><p class="eyebrow">DISPATCH QUEUE</p><strong>Work Note List</strong></div><span>{{filteredPlans.length}} / {{plans.length}}</span></div><div class="picking-filter-stack"><input v-model="searchText" class="field picking-search" placeholder="Search Work Note, ERP, material… " aria-label="Search dispatch queue"><div class="toolbar wrap"><select v-model="brandFilter" class="field"><option value="ALL">All Brands</option><option value="NIKE">Nike</option><option value="JORDAN">Jordan</option></select><select v-model="destinationFilter" class="field"><option value="ALL">All Destinations</option><option value="ASSEMBLING-B1">Assembling B1</option><option value="ASSEMBLING-B2">Assembling B2</option><option value="ASSEMBLING-B3">Assembling B3</option><option value="FINISH GOODS">Finish Goods</option></select><select v-model="buildingFilter" class="field"><option value="ALL">All Buildings</option><option value="K1">Building K1</option><option value="H2">Building H2</option></select><select v-model="dueFilter" class="field"><option value="ALL">All Due Dates</option><option value="OVERDUE">Overdue</option><option value="UPCOMING">Upcoming</option></select><button type="button" class="btn btn-light" @click="resetQueueFilters">Reset</button></div></div>
        <div class="picking-queue-list"><button v-for="g in filteredPlans" :key="g.id" type="button" class="picking-queue-item" :class="{active:selectedPlan?.id===g.id}" @click="selectPlan(g.id)"><span class="queue-item-top"><b>{{g.work_no}}</b><small>{{g.due_date || 'NO DUE DATE'}}</small></span><span class="queue-item-name">{{store.items[g.item_uid]?.material_no || g.item_uid}} · {{store.items[g.item_uid]?.nama_id || 'Material'}}</span><span class="queue-item-bottom"><span>{{g.destinations.join(', ') || 'NO DESTINATION'}}</span><b>{{fmt(g.remaining)}} {{store.items[g.item_uid]?.uom || ''}} LEFT</b></span></button><div v-if="!filteredPlans.length" class="empty-state">No matching Work Note.</div></div>
      </aside>
      <article v-if="selectedPlan" class="picking-detail"><div class="picking-detail-head"><div><p class="eyebrow">SELECTED DISPATCH / {{selectedPlan.destinations.join(' · ') || 'DESTINATION NOT SET'}}</p><h3>{{selectedPlan.work_no}}</h3><p class="subtle">ERP SOURCE: {{selectedPlan.erp_codes.join(', ') || 'NO ERP'}} · DUE {{selectedPlan.due_date || '—'}}</p></div><span class="status-pill">{{selectedPlan.remaining < selectedPlan.qty_plan ? 'PARTIAL' : 'OPEN'}}</span></div>
        <div class="picking-material-strip"><img v-if="store.items[selectedPlan.item_uid]?.foto_url" :src="store.items[selectedPlan.item_uid].foto_url" class="item-photo" alt="Material"><div class="picking-material-copy"><span class="brand-label" :class="(store.items[selectedPlan.item_uid]?.brand || 'NIKE') === 'JORDAN' ? 'brand-jordan' : 'brand-nike'">{{store.items[selectedPlan.item_uid]?.brand || 'NIKE'}}</span><strong>{{store.items[selectedPlan.item_uid]?.material_no || selectedPlan.item_uid}}</strong><p class="picking-item-name">{{store.items[selectedPlan.item_uid]?.nama_id || ''}}</p><p class="subtle">{{store.items[selectedPlan.item_uid]?.area === 'H' || store.items[selectedPlan.item_uid]?.area === 'H2' ? 'BUILDING H2' : 'BUILDING K1'}}</p></div></div>
        <div class="picking-qty-grid"><div><span>PLANNED</span><strong>{{fmt(selectedPlan.qty_plan)}}</strong></div><div><span>DISPATCHED</span><strong>{{fmt(selectedPlan.qty_actual)}}</strong></div><div><span>REMAINING</span><strong>{{fmt(selectedPlan.remaining)}}</strong></div><div><span>AVAILABLE STOCK</span><strong>{{fmt(store.items[selectedPlan.item_uid]?.stok)}} <small>{{store.items[selectedPlan.item_uid]?.uom || ''}}</small></strong></div></div>
        <div class="picking-form"><label>ACTUAL DISPATCH QTY<input v-model="quantities[selectedPlan.id]" class="field" inputmode="decimal" @blur="quantities[selectedPlan.id] = fmt(parseQty(quantities[selectedPlan.id]))" placeholder="Enter quantity"></label><label>HANDOVER PHOTO <span class="required-mark">REQUIRED</span><input class="field" type="file" accept="image/*" capture="environment" @change="setFile(selectedPlan.id, $event)"></label><label class="picking-note-field">DISPATCH NOTES<input v-model="notes[selectedPlan.id]" class="field" placeholder="Optional notes"></label></div>
        <div class="picking-actions"><span class="subtle">Photo proof is required to complete dispatch.</span><button class="btn btn-primary" :disabled="busy[selectedPlan.id]" @click="submit(selectedPlan)">{{busy[selectedPlan.id] ? 'UPLOADING & SAVING…' : 'CONFIRM DISPATCH'}}</button></div>
        <details class="picking-source"><summary>View source plan breakdown <span>{{selectedPlan.rows.length}} source records</span></summary><div class="table-scroll mt-2"><table><thead><tr><th>ERP CODE</th><th>INPUT DATE</th><th>PLANNED</th><th>ACTUAL</th><th>REMAINING</th><th>DESTINATION</th></tr></thead><tbody><tr v-for="source in selectedPlan.rows" :key="source.id"><td>{{source.erp_code || '—'}}</td><td>{{source.input_date || '—'}}</td><td>{{fmt(source.qty_plan)}}</td><td>{{fmt(actualOf(source))}}</td><td>{{fmt(remainingOf(source))}}</td><td>{{source.destination || '—'}}</td></tr></tbody></table></div></details>
      </article>
    </div>
  </section>
</template>
<style>
.picking-workspace{display:flex;flex-direction:column;gap:16px;min-width:0}.picking-heading{display:flex;justify-content:space-between;align-items:center;gap:16px}.picking-heading h2{margin:3px 0;font-size:clamp(22px,2.4vw,30px);font-weight:900;letter-spacing:-.05em}.picking-count{display:flex;flex-direction:column;align-items:flex-end;padding:9px 13px;border:1px solid #e5e5e5;border-radius:8px;background:#fff}.picking-count strong{font-size:24px;line-height:1.1}.picking-count span,.picking-kpis span,.picking-qty-grid span{font-size:9px;letter-spacing:.1em;font-weight:800;color:#858580}.picking-kpis{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}.picking-kpis>div{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:12px 15px;border:1px solid #e7e7e4;border-radius:8px;background:#fff}.picking-kpis strong{font-size:19px;letter-spacing:-.04em}.picking-layout{display:grid;grid-template-columns:minmax(250px,.78fr) minmax(0,1.6fr);gap:14px;align-items:start;min-width:0}.picking-queue,.picking-detail{min-width:0;background:#fff;border:1px solid #e7e7e4;border-radius:9px;padding:15px}.picking-queue-head{display:flex;justify-content:space-between;align-items:center;margin-bottom:10px}.picking-queue-head strong{font-size:15px}.picking-queue-head>span{font-size:10px;color:#888}.picking-search{width:100%;margin-bottom:9px}.picking-filter-stack .toolbar{gap:6px}.picking-filter-stack .field{min-width:0;flex:1 1 110px;font-size:11px}.picking-queue-list{display:flex;flex-direction:column;gap:6px;max-height:490px;overflow:auto;padding-right:2px}.picking-queue-item{display:flex;flex-direction:column;gap:6px;width:100%;padding:11px;text-align:left;border:1px solid #ededeb;border-radius:7px;background:#fff;color:#222;cursor:pointer}.picking-queue-item.active{border-color:#171717;background:#f5f5f3;box-shadow:inset 3px 0 #e21b2d}.queue-item-top,.queue-item-bottom{display:flex;justify-content:space-between;gap:8px;align-items:center}.queue-item-top b{font-size:12px}.queue-item-top small,.queue-item-bottom span{font-size:9px;color:#858580}.queue-item-name{font-size:10px;color:#555;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.queue-item-bottom b{font-size:9px;white-space:nowrap}.picking-detail-head{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;padding-bottom:13px;border-bottom:1px solid #eee}.picking-detail-head h3{margin:3px 0;font-size:21px;font-weight:900;letter-spacing:-.04em}.picking-material-strip{display:flex;align-items:center;gap:12px;padding:13px 0}.picking-material-strip .item-photo{width:60px;height:60px;object-fit:cover;border-radius:6px}.picking-material-copy{display:flex;flex-direction:column;gap:3px;min-width:0}.picking-material-copy>strong{font-size:13px}.picking-material-copy .picking-item-name{font-size:11px;color:#555;margin:0;overflow-wrap:anywhere}.picking-qty-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:7px;margin:4px 0 14px}.picking-qty-grid>div{display:flex;flex-direction:column;gap:5px;padding:10px;border-radius:6px;background:#f5f5f3;min-width:0}.picking-qty-grid strong{font-size:17px;letter-spacing:-.04em;overflow-wrap:anywhere}.picking-qty-grid strong small{font-size:9px;color:#777}.picking-form{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:11px}.picking-form label{display:flex;flex-direction:column;gap:6px;min-width:0}.picking-form .field{width:100%;min-width:0}.picking-note-field{grid-column:1/-1}.required-mark{color:#c62828;font-size:8px;font-weight:900;margin-left:5px}.picking-actions{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-top:13px}.picking-source{margin-top:14px;padding-top:12px;border-top:1px solid #eee}.picking-source summary{display:flex;justify-content:space-between;gap:8px;cursor:pointer;font-size:10px;font-weight:800}.picking-source summary span{color:#888;font-weight:500}@media(max-width:900px){.picking-layout{grid-template-columns:minmax(0,1fr)}.picking-queue-list{max-height:220px;display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}.picking-detail{min-width:0}}@media(max-width:560px){.picking-kpis{grid-template-columns:1fr}.picking-kpis>div{padding:9px 12px}.picking-queue-list{grid-template-columns:1fr;max-height:190px}.picking-detail{padding:12px}.picking-qty-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.picking-form{grid-template-columns:1fr}.picking-note-field{grid-column:auto}.picking-actions{align-items:stretch;flex-direction:column}.picking-actions .btn{width:100%;min-height:44px}.picking-heading h2{font-size:23px}}
</style>