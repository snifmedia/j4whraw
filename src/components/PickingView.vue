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
const allocationQtys = ref({})
const notes = ref({})
const busy = ref({})
const normalizeKey = value => String(value || '').trim().toUpperCase()
const plans = computed(() => {
  const groups = new Map()
  for (const p of store.planList) {
    if (!p.work_no || !p.item_uid) continue
    const key = p.item_uid
    if (!groups.has(key)) groups.set(key, { id:key, key, work_no:'', work_nos:new Set(), item_uid:p.item_uid, rows:[], qty_plan:0, qty_actual:0, remaining:0, destinations:new Set(), erp_codes:new Set(), due_dates:[] })
    const g = groups.get(key)
    g.rows.push(p)
    g.qty_plan += Number(p.qty_plan || 0)
    g.qty_actual += Number(p.qty_aktual ?? p.qty_actual ?? 0)
    g.remaining += Math.max(0, Number(p.sisa_kurang ?? Math.max(0, Number(p.qty_plan || 0) - Number(p.qty_aktual ?? p.qty_actual ?? 0))))
    if (p.work_no) g.work_nos.add(normalizeKey(p.work_no))
    if (p.destination) g.destinations.add(String(p.destination).trim().toUpperCase())
    if (p.erp_code) g.erp_codes.add(String(p.erp_code).trim().toUpperCase())
    if (p.due_date) g.due_dates.push(p.due_date)
  }
  return [...groups.values()]
    .filter(g => g.remaining > 0)
    .map(g => ({ ...g, work_nos:[...g.work_nos], work_no:[...g.work_nos].join(', '), rows:g.rows.sort((a,b) => Number(a.created_at || 0) - Number(b.created_at || 0)), destinations:[...g.destinations], erp_codes:[...g.erp_codes], due_date:g.due_dates.sort()[0] || '' }))
    .sort((a,b) => String(a.due_date || '9999').localeCompare(String(b.due_date || '9999')))
})
const fmt = n => Number(n || 0).toLocaleString('id-ID', { maximumFractionDigits: 2 })
const actualOf = p => Number(p.qty_aktual ?? p.qty_actual ?? 0)
const remainingOf = p => Number(p.sisa_kurang ?? Math.max(0, Number(p.qty_plan || 0) - actualOf(p)))
function setFile(id, event) { files.value[id] = event.target.files?.[0] || null }
function setAllocation(groupId, rowId, value) { allocationQtys.value[groupId] = { ...(allocationQtys.value[groupId] || {}), [rowId]: value } }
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
  const selectedAllocations = allocationQtys.value[group.id] || {}
  const qty = group.rows.reduce((sum,row)=>sum+Math.max(0,parseQty(selectedAllocations[row.id])||0),0)
  if (!Number.isFinite(qty) || qty <= 0) return alert('Enter an allocation quantity for at least one source row.')
  const stock = Number(item.stok || 0)
  if (qty > stock) return alert('Insufficient stock. Available: ' + fmt(stock) + ' ' + (item.uom || ''))
  busy.value[group.id] = true
  try {
    const proofUrl = await uploadProof(file)
    const note = String(notes.value[group.id] || '').trim().toUpperCase().slice(0, 1000)
    const transactionId = push(dbRef(db, 'transactions')).key
    const now = Date.now()
    const currentItem = store.items[group.item_uid]
    const currentRows = group.rows.map(row => {
      const live = store.supply_plans[row.id]
      if (!live || live.item_uid !== group.item_uid) throw new Error('A source Supply Plan changed. Refresh the page before dispatching.')
      const planned = Number(live.qty_plan || 0)
      const actual = Number(live.qty_aktual ?? live.qty_actual ?? 0)
      const remaining = Number(live.sisa_kurang ?? Math.max(0, planned - actual))
      if (!Number.isFinite(planned) || planned <= 0 || !Number.isFinite(actual) || actual < 0 || !Number.isFinite(remaining) || remaining < 0) throw new Error('A source Supply Plan contains invalid quantities.')
      return { id:row.id, live, planned, actual, remaining, destination:String(live.destination || '').trim().toUpperCase() }
    }).sort((a,b) => Number(a.live.created_at || 0) - Number(b.live.created_at || 0))
    const liveRemaining = currentRows.reduce((sum,row) => sum + row.remaining, 0)
    for (const row of currentRows) { const n=parseQty(selectedAllocations[row.id] ?? 0); const requested=Number.isFinite(n)?n:0; if(requested<0||requested>row.remaining) throw new Error('Allocation exceeds outstanding quantity for '+(row.live.plan_reference||'Paikong')+' / '+(row.live.erp_code||'ERP')+'.') }
    if(qty>liveRemaining+0.000001) throw new Error('Total allocation exceeds current outstanding quantity.')
    const currentStock = Number(currentItem.stok || 0)
    if (!Number.isFinite(currentStock) || currentStock < qty) throw new Error('Insufficient stock. Available: ' + (Number.isFinite(currentStock) ? currentStock : 0) + ' ' + (currentItem.uom || ''))
    const round2 = value => Math.round((Number(value) + Number.EPSILON) * 100) / 100
    const allocations = []
    const simulated = { ...store.supply_plans }
    for (const row of currentRows) {
      const n=parseQty(selectedAllocations[row.id] ?? 0)
      const applied=Number.isFinite(n)?round2(n):0
      if(applied<=0)continue
      if(applied>row.remaining)throw new Error('Allocation exceeds outstanding quantity for source row '+row.id+'.')
      const newActual=round2(row.actual+applied)
      const remaining=Math.max(0,round2(row.planned-newActual))
      const status=remaining<=0?'SELESAI':(newActual>0?'PARTIAL':(row.live.status||'OPEN'))
      simulated[row.id]={...row.live,qty_aktual:newActual,qty_actual:newActual,sisa_kurang:remaining,lebih_kirim:0,status}
      allocations.push({plan_id:row.id,paikong:row.live.plan_reference||'',work_no:row.live.work_no||'',erp_code:row.live.erp_code||'',destination:row.destination,qty:applied,qty_plan:row.planned,qty_actual_after:newActual,remaining_after:remaining,over_delivery:0})
    }
    if(Math.abs(allocations.reduce((sum,a)=>sum+a.qty,0)-qty)>0.000001)throw new Error('Allocation total does not match dispatch quantity.')
    if(!allocations.length)throw new Error('No source allocation selected.')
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
    allocationQtys.value[group.id] = {}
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
    return !q || [g.work_no, ...g.work_nos, ...g.erp_codes, ...g.destinations, item.material_no, item.nama_id].some(value => String(value || '').toLowerCase().includes(q))
  })
})
const selectedPlan = computed(() => filteredPlans.value.find(g => g.id === selectedId.value) || filteredPlans.value[0] || null)
function selectPlan(id) { selectedId.value = id }
</script>
<template>
  <section class="panel picking-overview"><div><p class="eyebrow">WAREHOUSE EXECUTION</p><h2>Picking & dispatch</h2><p class="subtle">Select a material across Paikongs, manually allocate source requirement lines, then attach handover proof.</p></div><div class="picking-overview-stat"><strong>{{fmt(plans.length)}}</strong><span>OPEN MATERIAL JOBS</span></div></section>
  <div class="picking-kpis"><div><span>OPEN WORK NOTE LINES</span><strong>{{fmt(plans.length)}}</strong></div><div><span>REMAINING QUANTITY</span><strong>{{fmt(plans.reduce((sum,g)=>sum+g.remaining,0))}}</strong></div><div><span>UNIQUE MATERIALS</span><strong>{{fmt(new Set(plans.map(g=>g.item_uid)).size)}}</strong></div></div>
  <div v-if="!auth.canPick" class="panel empty-state">Your access is read-only. Picking is available to authorized warehouse operators.</div><div v-else-if="!plans.length" class="panel empty-state">There are no open Work Note lines to dispatch.</div>
  <div v-else class="picking-layout picking-layout-new">
    <aside class="panel picking-queue-new"><div class="panel-head"><div><p class="eyebrow">WORK QUEUE</p><h3>Awaiting dispatch</h3></div><span class="count-pill">{{filteredPlans.length}} / {{plans.length}}</span></div>
      <input v-model="searchText" class="field search-field" placeholder="Search material, Paikong, Work Note or ERP…">
      <div class="picking-quick-filters"><select v-model="brandFilter" class="field"><option value="ALL">All brands</option><option value="NIKE">Nike</option><option value="JORDAN">Jordan</option></select><select v-model="destinationFilter" class="field"><option value="ALL">All destinations</option><option value="ASSEMBLING-B1">Assembling B1</option><option value="ASSEMBLING-B2">Assembling B2</option><option value="ASSEMBLING-B3">Assembling B3</option><option value="FINISH GOODS">Finish Goods</option></select><select v-model="buildingFilter" class="field"><option value="ALL">All buildings</option><option value="K1">K1</option><option value="H2">H2</option></select><select v-model="dueFilter" class="field"><option value="ALL">All due dates</option><option value="OVERDUE">Overdue</option><option value="UPCOMING">Upcoming</option></select></div>
      <div class="picking-queue-list"><button v-for="g in filteredPlans" :key="g.id" class="picking-queue-item" :class="{active:selectedPlan?.id===g.id}" @click="selectPlan(g.id)"><span class="queue-item-top"><b>{{store.items[g.item_uid]?.material_no||g.item_uid}}</b><small>{{g.due_date||'NO DUE DATE'}}</small></span><span class="queue-item-name">{{store.items[g.item_uid]?.material_no||g.item_uid}} · {{store.items[g.item_uid]?.nama_id||'Material'}}</span><span class="queue-item-bottom"><span>{{g.destinations.join(', ')||'NO DESTINATION'}}</span><b>{{fmt(g.remaining)}} {{store.items[g.item_uid]?.uom||''}} LEFT</b></span></button><p v-if="!filteredPlans.length" class="empty-state">No matching work note.</p></div>
    </aside>
    <section v-if="selectedPlan" class="panel picking-detail-new"><div class="panel-head"><div><p class="eyebrow">DISPATCH TASK / {{selectedPlan.destinations.join(' · ')||'DESTINATION NOT SET'}}</p><h3>{{selectedPlan.work_no}}</h3><p class="subtle">Work Notes {{selectedPlan.work_no||'—'}} · ERP {{selectedPlan.erp_codes.join(', ')||'—'}} · Due {{selectedPlan.due_date||'—'}}</p></div><span class="status-chip" :class="selectedPlan.remaining<selectedPlan.qty_plan?'status-in-progress':'status-not-started'">{{selectedPlan.remaining<selectedPlan.qty_plan?'PARTIAL':'OPEN'}}</span></div>
      <div class="dispatch-material"><img v-if="store.items[selectedPlan.item_uid]?.foto_url" :src="store.items[selectedPlan.item_uid].foto_url" alt="Material"><div><span class="brand-label" :class="store.items[selectedPlan.item_uid]?.brand==='JORDAN'?'brand-jordan':'brand-nike'">{{store.items[selectedPlan.item_uid]?.brand||'NIKE'}}</span><strong>{{store.items[selectedPlan.item_uid]?.material_no||selectedPlan.item_uid}}</strong><h4>{{store.items[selectedPlan.item_uid]?.nama_id||'Material'}}</h4><small>{{store.items[selectedPlan.item_uid]?.area==='H2'?'BUILDING H2':'BUILDING K1'}} · {{store.items[selectedPlan.item_uid]?.uom||''}}</small></div></div>
      <div class="work-detail-stats"><div><span>Planned</span><strong>{{fmt(selectedPlan.qty_plan)}}</strong></div><div><span>Dispatched</span><strong>{{fmt(selectedPlan.qty_actual)}}</strong></div><div><span>Remaining</span><strong>{{fmt(selectedPlan.remaining)}}</strong></div><div><span>Available stock</span><strong>{{fmt(store.items[selectedPlan.item_uid]?.stok)}} {{store.items[selectedPlan.item_uid]?.uom||''}}</strong></div></div>
      <div class="panel-head"><div><p class="eyebrow">MANUAL SOURCE ALLOCATION</p><h3>Allocate dispatch quantity</h3><p class="subtle">Set quantity per source Paikong, ERP and Work Note. Automatic FIFO is disabled.</p></div></div>
      <div class="table-scroll"><table><thead><tr><th>Paikong</th><th>ERP Code</th><th>Work Note</th><th>Outstanding</th><th>Allocate Qty</th></tr></thead><tbody><tr v-for="source in selectedPlan.rows" :key="source.id"><td>{{source.plan_reference||'—'}}</td><td>{{source.erp_code||'—'}}</td><td>{{source.work_no||'—'}}</td><td>{{fmt(remainingOf(source))}}</td><td><input class="field allocation-qty-input" type="number" min="0" :max="remainingOf(source)" step="any"  :value="allocationQtys[selectedPlan.id]?.[source.id] || ''" @input="setAllocation(selectedPlan.id,source.id,$event.target.value)" placeholder="0"></td></tr></tbody></table></div>
      <div class="dispatch-form"><label>Total allocated<input class="field" :value="fmt(selectedPlan.rows.reduce((sum,row)=>sum+Math.max(0,parseQty(allocationQtys[selectedPlan.id]?.[row.id])||0),0))" readonly></label><label>Handover photo <span class="required-mark">REQUIRED</span><input class="field" type="file" accept="image/*" capture="environment" @change="setFile(selectedPlan.id,$event)"></label><label class="dispatch-notes">Dispatch notes<input v-model="notes[selectedPlan.id]" class="field" placeholder="Optional notes"></label></div>
      <div class="dispatch-submit-row"><span>Photo proof is required to save dispatch.</span><button class="btn btn-primary" :disabled="busy[selectedPlan.id]" @click="submit(selectedPlan)">{{busy[selectedPlan.id]?'Uploading & saving…':'Confirm dispatch'}}</button></div>
      <details class="picking-source"><summary>Source plan breakdown <span>{{selectedPlan.rows.length}} records</span></summary><div class="table-scroll mt-2"><table><thead><tr><th>ERP code</th><th>Input date</th><th>Planned</th><th>Actual</th><th>Remaining</th><th>Destination</th></tr></thead><tbody><tr v-for="source in selectedPlan.rows" :key="source.id"><td>{{source.erp_code||'—'}}</td><td>{{source.input_date||'—'}}</td><td>{{fmt(source.qty_plan)}}</td><td>{{fmt(actualOf(source))}}</td><td>{{fmt(remainingOf(source))}}</td><td>{{source.destination||'—'}}</td></tr></tbody></table></div></details>
    </section>
  </div>
</template>