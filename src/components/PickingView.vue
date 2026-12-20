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
  if (!file?.type?.startsWith('image/')) throw new Error('Pilih file gambar.')
  if (file.size > 25 * 1024 * 1024) throw new Error('Ukuran foto asli maksimal 25 MB.')
  const bitmap = await createImageBitmap(file)
  try {
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const ctx = canvas.getContext('2d', { alpha: false })
    if (!ctx) throw new Error('Pemrosesan gambar tidak tersedia di peramban ini.')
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
    if (!blob) throw new Error('Kompresi foto gagal.')
    return new File([blob], (file.name || 'handover').replace(/\.[^.]+$/, '') + '-compressed.jpg', { type: 'image/jpeg' })
  } finally { bitmap.close?.() }
}
async function uploadProof(file) {
  if (!CLOUDINARY_CONFIG?.cloudName || !CLOUDINARY_CONFIG?.uploadPreset) throw new Error('Pengaturan Cloudinary belum lengkap.')
  const compressed = await compressImage(file)
  const body = new FormData()
  body.append('file', compressed)
  body.append('upload_preset', CLOUDINARY_CONFIG.uploadPreset)
  const response = await fetch('https://api.cloudinary.com/v1_1/' + CLOUDINARY_CONFIG.cloudName + '/image/upload', { method: 'POST', body })
  const data = await response.json()
  if (!response.ok || !data.secure_url) throw new Error(data.error?.message || 'Unggah foto gagal.')
  return data.secure_url
}
async function submit(group) {
  if (!auth.canPick || busy.value[group.id]) return
  const item = store.items[group.item_uid]
  if (!item) return alert('Data material tidak ditemukan.')
  const file = files.value[group.id]
  if (!file) return alert('Foto serah terima wajib diunggah sebelum menyimpan.')
  const qty = parseQty(quantities.value[group.id])
  if (!Number.isFinite(qty) || qty <= 0) return alert('Masukkan jumlah aktual lebih dari nol.')
  const stock = Number(item.stok || 0)
  if (qty > stock) return alert('Stok tidak mencukupi. Tersedia: ' + fmt(stock) + ' ' + (item.uom || ''))
  const excess = Math.max(0, Math.round((qty - group.remaining + Number.EPSILON) * 100) / 100)
  if (excess > 0 && !confirm('Jumlah aktual melebihi total rencana Work Note sebesar ' + fmt(excess) + '. Kelebihan jumlah akan dicatat sebagai saldo lebih. Lanjutkan?')) return
  busy.value[group.id] = true
  try {
    const proofUrl = await uploadProof(file)
    const note = String(notes.value[group.id] || '').trim().toUpperCase().slice(0, 1000)
    const transactionId = push(dbRef(db, 'transactions')).key
    const now = Date.now()
    const currentItem = store.items[group.item_uid]
    const currentRows = group.rows.map(row => {
      const live = store.supply_plans[row.id]
      if (!live || live.item_uid !== group.item_uid || normalizeKey(live.work_no) !== group.work_no) throw new Error('Salah satu Supply Plan sumber telah berubah. Muat ulang halaman sebelum melakukan pengiriman.')
      const planned = Number(live.qty_plan || 0)
      const actual = Number(live.qty_aktual ?? live.qty_actual ?? 0)
      const remaining = Number(live.sisa_kurang ?? Math.max(0, planned - actual))
      if (!Number.isFinite(planned) || planned <= 0 || !Number.isFinite(actual) || actual < 0 || !Number.isFinite(remaining) || remaining < 0) throw new Error('Salah satu Supply Plan sumber memiliki jumlah yang tidak valid.')
      return { id:row.id, live, planned, actual, remaining, destination:String(live.destination || '').trim().toUpperCase() }
    }).sort((a,b) => Number(a.live.created_at || 0) - Number(b.live.created_at || 0))
    const liveRemaining = currentRows.reduce((sum,row) => sum + row.remaining, 0)
    if (qty > liveRemaining + 0.000001) {
      const over = Math.round((qty - liveRemaining + Number.EPSILON) * 100) / 100
      if (!confirm('Sisa rencana terbaru lebih kecil daripada jumlah yang dimasukkan sebesar ' + fmt(over) + '. Lanjutkan dan catat selisihnya sebagai kelebihan pengiriman?')) throw new Error('Pengiriman dibatalkan karena sisa rencana telah berubah.')
    }
    const currentStock = Number(currentItem.stok || 0)
    if (!Number.isFinite(currentStock) || currentStock < qty) throw new Error('Stok tidak mencukupi. Tersedia: ' + (Number.isFinite(currentStock) ? currentStock : 0) + ' ' + (currentItem.uom || ''))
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
      const status = newActual >= row.planned ? 'SELESAI' : (newActual > 0 ? 'SEBAGIAN' : (row.live.status || 'TERBUKA'))
      const destination = row.destination
      simulated[row.id] = { ...row.live, qty_aktual:newActual, qty_actual:newActual, sisa_kurang:remaining, lebih_kirim:overDelivery, status }
      allocations.push({ plan_id:row.id, erp_code:row.live.erp_code || '', destination, qty:round2(applied + extra), qty_plan:row.planned, qty_actual_after:newActual, remaining_after:remaining, over_delivery:overDelivery })
    }
    if (toAllocate > 0.000001) throw new Error('Jumlah pengiriman tidak dapat dialokasikan seluruhnya ke baris perencanaan sumber.')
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
      type:'PICKING_AKTUAL', timestamp:now, work_no:group.work_no, plan_id:allocations[0]?.plan_id || '',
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
    alert('Pengiriman berhasil disimpan untuk Work Note ' + group.work_no + '. Jumlah terkirim: ' + fmt(qty) + '. Total sisa: ' + fmt(Math.max(0, liveRemaining - qty)) + '. Stok: ' + fmt(nextStock))
  } catch (error) {
    const code = String(error?.code || 'database-error').replace(/^database\//, '')
    const detail = error?.message || 'Kesalahan tidak diketahui'
    console.error('Realtime Database dispatch failed', { code, message:detail, workNote:group.work_no, itemUid:group.item_uid })
    alert('Pengiriman gagal disimpan (' + code + '): ' + detail + (code === 'PERMISSION_DENIED' || code === 'permission-denied' ? ' Periksa aturan Realtime Database terbaru.' : ''))
  } finally { busy.value[group.id] = false }
}
</script>

<template>
  <section class="panel">
    <div class="panel-head"><div><p class="eyebrow">KESIAPAN PENGAMBILAN &amp; PENGIRIMAN</p><h3>Input Pengiriman Aktual · K1 ke H2</h3></div><span class="subtle">{{fmt(plans.length)}} kelompok Work Note + Material terbuka</span></div>
    <p class="subtle">Work Note No. dan material yang sama digabungkan meskipun berasal dari Kode ERP berbeda. Catatan Perencanaan Material asli tetap tersimpan sebagai riwayat; jumlah pengiriman dialokasikan kembali ke catatan sumber.</p>
    <div v-if="!auth.canPick" class="empty-state">Akses Anda hanya untuk melihat data. Proses Picking hanya tersedia bagi petugas gudang yang berwenang.</div>
    <div v-else-if="!plans.length" class="empty-state">Tidak ada material Work Note yang menunggu pengiriman.</div>
    <article v-for="g in plans" :key="g.id" class="panel mt-4">
      <div class="panel-head"><div><p class="eyebrow">{{g.destinations.join(' · ') || 'TUJUAN BELUM DIATUR'}} · BATAS WAKTU {{g.due_date || '—'}}</p><h3>WORK NOTE: {{g.work_no}}</h3><p class="subtle">SUMBER ERP: {{g.erp_codes.join(', ') || 'TANPA ERP'}}</p></div><span class="status-pill">{{g.remaining < g.qty_plan ? 'SEBAGIAN' : 'TERBUKA'}}</span></div>
      <div class="flex items-center gap-3">
        <img v-if="store.items[g.item_uid]?.foto_url" :src="store.items[g.item_uid].foto_url" class="item-photo" alt="Material">
        <div class="picking-material-copy"><span class="brand-label picking-brand" :class="(store.items[g.item_uid]?.brand || 'NIKE') === 'JORDAN' ? 'brand-jordan' : 'brand-nike'">{{store.items[g.item_uid]?.brand || 'NIKE'}}</span><strong>{{store.items[g.item_uid]?.material_no || g.item_uid}}</strong><p class="picking-item-name">{{store.items[g.item_uid]?.nama_id || ''}}</p><p class="subtle">{{store.items[g.item_uid]?.area === 'H' || store.items[g.item_uid]?.area === 'H2' ? 'GEDUNG H2' : 'GEDUNG K1'}}</p></div>
      </div>
      <div class="form-grid mt-3">
        <label>TOTAL JUMLAH RENCANA<input class="field" :value="fmt(g.qty_plan)" disabled></label>
        <label>SUDAH DIKIRIM<input class="field" :value="fmt(g.qty_actual)" disabled></label>
        <label>TOTAL SISA<input class="field" :value="fmt(g.remaining)" disabled></label>
        <label>STOK TERSEDIA<input class="field" :value="fmt(store.items[g.item_uid]?.stok) + ' ' + (store.items[g.item_uid]?.uom || '')" disabled></label>
        <label>JUMLAH PENGIRIMAN AKTUAL<input v-model="quantities[g.id]" class="field" inputmode="decimal" @blur="quantities[g.id] = fmt(parseQty(quantities[g.id]))" placeholder="MASUKKAN JUMLAH"></label>
        <label>FOTO SERAH TERIMA (WAJIB)<input class="field" type="file" accept="image/*" capture="environment" @change="setFile(g.id, $event)"></label>
        <label class="span-all">CATATAN PENGIRIMAN<input v-model="notes[g.id]" class="field" placeholder="CATATAN OPSIONAL"></label>
        <div class="span-all"><button class="btn btn-primary" :disabled="busy[g.id]" @click="submit(g)">{{busy[g.id] ? 'MENGUNGGAH & MENYIMPAN…' : 'KONFIRMASI PENGIRIMAN AKTUAL'}}</button></div>
      </div>
      <details class="mt-3"><summary>RIWAYAT INPUT SUMBER ({{g.rows.length}} CATATAN)</summary><div class="table-scroll mt-2"><table><thead><tr><th>KODE ERP</th><th>TANGGAL INPUT</th><th>RENCANA</th><th>AKTUAL</th><th>SISA</th><th>TUJUAN</th></tr></thead><tbody><tr v-for="source in g.rows" :key="source.id"><td>{{source.erp_code || '—'}}</td><td>{{source.input_date || '—'}}</td><td>{{fmt(source.qty_plan)}}</td><td>{{fmt(actualOf(source))}}</td><td>{{fmt(remainingOf(source))}}</td><td>{{source.destination || '—'}}</td></tr></tbody></table></div></details>
    </article>
  </section>
</template>
