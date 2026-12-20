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
const plans = computed(() => store.planList.filter(p => p.status !== 'SELESAI' && remainingOf(p) > 0).sort((a,b) => String(a.due_date || '9999').localeCompare(String(b.due_date || '9999'))))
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
async function submit(plan) {
  if (!auth.canPick || busy.value[plan.id]) return
  const item = store.items[plan.item_uid]
  if (!item) return alert('Material record not found.')
  const file = files.value[plan.id]
  if (!file) return alert('Handover photo is required before saving.')
  const qty = parseQty(quantities.value[plan.id])
  if (!Number.isFinite(qty) || qty <= 0) return alert('Enter an actual quantity greater than zero.')
  const stock = Number(item.stok || 0)
  if (qty > stock) return alert('Insufficient stock. Available: ' + fmt(stock) + ' ' + (item.uom || ''))
  const oldActual = actualOf(plan)
  const planned = Number(plan.qty_plan || 0)
  const excess = Math.max(0, Math.round((oldActual + qty - planned + Number.EPSILON) * 100) / 100)
  if (excess > 0 && !confirm('Actual quantity exceeds the plan by ' + fmt(excess) + '. The plan will be completed and the excess recorded as a credit. Continue?')) return
  busy.value[plan.id] = true
  try {
    const proofUrl = await uploadProof(file)
    const note = String(notes.value[plan.id] || '').trim().toUpperCase().slice(0, 1000)
    const transactionId = push(dbRef(db, 'transactions')).key
    const now = Date.now()
    const currentPlan = store.supply_plans[plan.id]
    const currentItem = store.items[currentPlan?.item_uid]
    if (!currentPlan || !currentItem) throw new Error('Supply Plan or linked item is no longer available. Refresh the page.')
    const oldActual = Number(currentPlan.qty_aktual ?? currentPlan.qty_actual ?? 0)
    const planned = Number(currentPlan.qty_plan || 0)
    const oldRemaining = Number(currentPlan.sisa_kurang ?? Math.max(0, planned - oldActual))
    const currentStock = Number(currentItem.stok || 0)
    if (!Number.isFinite(oldActual) || oldActual < 0 || !Number.isFinite(planned) || planned <= 0 || !Number.isFinite(oldRemaining)) throw new Error('Supply Plan quantities are invalid.')
    if (['SELESAI', 'COMPLETED', 'DONE'].includes(String(currentPlan.status || '').toUpperCase()) || oldRemaining <= 0) throw new Error('This Supply Plan is already completed.')
    if (!Number.isFinite(currentStock) || currentStock < qty) throw new Error('Insufficient stock. Available: ' + (Number.isFinite(currentStock) ? currentStock : 0) + ' ' + (currentItem.uom || ''))
    const round2 = value => Math.round((Number(value) + Number.EPSILON) * 100) / 100
    const newActual = round2(oldActual + qty)
    const remaining = Math.max(0, round2(planned - newActual))
    const excess = Math.max(0, round2(newActual - planned))
    const nextStock = round2(currentStock - qty)
    const status = newActual >= planned ? 'SELESAI' : 'PARTIAL'
    const destination = String(currentPlan.destination || '').trim().toUpperCase()
    let balanceKey = destination + '__' + currentPlan.item_uid
    for (const [key, value] of Object.entries(store.balances || {})) {
      const [keyDestination, keyItem] = key.split('__')
      const valueDestination = String(value && typeof value === 'object' ? value.destination : keyDestination || '').trim().toUpperCase()
      if (keyItem === currentPlan.item_uid && valueDestination === destination) { balanceKey = key; break }
    }
    const nextBalance = remaining > 0 ? remaining : excess > 0 ? -excess : 0
    const updates = {
      ['items/' + currentPlan.item_uid + '/stok']: nextStock,
      ['supply_plans/' + plan.id + '/qty_aktual']: newActual,
      ['supply_plans/' + plan.id + '/qty_actual']: newActual,
      ['supply_plans/' + plan.id + '/sisa_kurang']: remaining,
      ['supply_plans/' + plan.id + '/lebih_kirim']: excess,
      ['supply_plans/' + plan.id + '/status']: status,
      ['transactions/' + transactionId]: {
        type: 'PICKING_ACTUAL', timestamp: now, work_no: currentPlan.work_no || '', plan_id: plan.id,
        destination: destination === 'FG' ? 'FINISH GOODS' : currentPlan.destination,
        item_uid: currentPlan.item_uid, brand: String(currentItem.brand || 'NIKE').toUpperCase(), material_no: currentItem.material_no || '', foto_url: currentItem.foto_url || '',
        proof_url: proofUrl, qty, stock_before: currentStock, stock_after: nextStock,
        reference: currentPlan.work_no || '', uom: currentItem.uom || '', status_after: status,
        note, operator: String(auth.user?.displayName || auth.user?.email || 'Warehouse Operator').toUpperCase()
      }
    }
    if (nextBalance === 0) updates['balances/' + balanceKey] = null
    else updates['balances/' + balanceKey] = { net_balance: nextBalance, tipe: nextBalance > 0 ? 'KURANG' : 'LEBIH', ref_nota_terakhir: String(currentPlan.work_no || '').trim().toUpperCase(), updated_at: now }
    await update(dbRef(db), updates)
    files.value[plan.id] = null
    quantities.value[plan.id] = ''
    notes.value[plan.id] = ''
    alert(status === 'SELESAI' ? 'Supply plan completed. Remaining plan quantity: 0. Stock: ' + fmt(nextStock) : 'Dispatch saved. Remaining plan quantity: ' + fmt(remaining) + '. Stock: ' + fmt(nextStock))
  } catch (error) {
    const code = String(error?.code || 'database-error').replace(/^database\//, '')
    const detail = error?.message || 'Unknown error'
    console.error('Realtime Database dispatch failed', { code, message: detail, planId: plan.id })
    alert('Dispatch was not saved (' + code + '): ' + detail + (code === 'PERMISSION_DENIED' || code === 'permission-denied' ? ' Check the updated Realtime Database Rules.' : ''))
  } finally { busy.value[plan.id] = false }
}
</script>

<template>
  <section class="panel">
    <div class="panel-head"><div><p class="eyebrow">PICKING &amp; DISPATCH READINESS</p><h3>Actual Dispatch Entry · K1 to H2</h3></div><span class="subtle">{{$fmtNumber(plans.length)}} open lines</span></div>
    <p class="subtle">Enter actual picked quantity and attach a handover photo. The photo is compressed before upload. Dispatch is blocked when stock is insufficient.</p>
    <div v-if="!auth.canPick" class="empty-state">Your access level is read-only. Picking is available to Team Leaders and Pickers.</div>
    <div v-else-if="!plans.length" class="empty-state">There are no open supply plan lines to dispatch.</div>
    <article v-for="p in plans" :key="p.id" class="panel mt-4">
      <div class="panel-head"><div><p class="eyebrow">{{p.destination || '—'}} · DUE {{p.due_date || '—'}}</p><h3>{{p.work_no}} <span class="subtle">· {{p.erp_code || 'No ERP'}}</span></h3></div><span class="status-pill">{{p.status || 'OPEN'}}</span></div>
      <div class="flex items-center gap-3">
        <img v-if="store.items[p.item_uid]?.foto_url" :src="store.items[p.item_uid].foto_url" class="item-photo" alt="Material">
        <div class="picking-material-copy"><span class="brand-label picking-brand" :class="(store.items[p.item_uid]?.brand || 'NIKE') === 'JORDAN' ? 'brand-jordan' : 'brand-nike'">{{store.items[p.item_uid]?.brand || 'NIKE'}}</span><strong>{{store.items[p.item_uid]?.material_no || p.item_uid}}</strong><p class="picking-item-name">{{store.items[p.item_uid]?.nama_id || ''}}</p><p class="subtle">{{store.items[p.item_uid]?.area === 'H' ? 'Building H2' : 'Building K1'}}</p></div>
      </div>
      <div class="form-grid mt-3">
        <label>Planned Quantity<input class="field" :value="fmt(p.qty_plan)" disabled></label>
        <label>Previously Dispatched<input class="field" :value="fmt(actualOf(p))" disabled></label>
        <label>Remaining Quantity<input class="field" :value="fmt(remainingOf(p))" disabled></label>
        <label>Available Stock<input class="field" :value="fmt(store.items[p.item_uid]?.stok) + ' ' + (store.items[p.item_uid]?.uom || '')" disabled></label>
        <label>Actual Dispatch Quantity<input v-model="quantities[p.id]" class="field" inputmode="decimal" @blur="quantities[p.id] = fmt(parseQty(quantities[p.id]))" placeholder="Enter quantity"></label>
        <label>Handover Photo (Required)<input class="field" type="file" accept="image/*" capture="environment" @change="setFile(p.id, $event)"></label>
        <label class="span-all">Dispatch Notes<input v-model="notes[p.id]" class="field" placeholder="Optional notes"></label>
        <div class="span-all"><button class="btn btn-primary" :disabled="busy[p.id]" @click="submit(p)">{{busy[p.id] ? 'Uploading & Saving…' : 'Confirm Actual Dispatch'}}</button></div>
      </div>
    </article>
  </section>
</template>