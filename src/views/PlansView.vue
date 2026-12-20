<script setup>
import { computed, reactive, ref } from 'vue'
import { update, remove, ref as dbRef } from 'firebase/database'
import * as XLSX from 'xlsx'
import { db } from '../services/firebase'
import { useAuthStore } from '../stores/auth'
import { useWarehouseStore } from '../stores/warehouse'
import ItemSearchSelect from '../components/ItemSearchSelect.vue'

const auth = useAuthStore()
const store = useWarehouseStore()
const search = ref('')
const statusFilter = ref('ALL')
const saving = ref(false)
const localDate = (date = new Date()) => { const y = date.getFullYear(); const m = String(date.getMonth() + 1).padStart(2, '0'); const day = String(date.getDate()).padStart(2, '0'); return `${y}-${m}-${day}` }
const actualOf = p => Number(p.qty_aktual ?? p.qty_actual ?? 0)
const remainingOf = p => Number(p.sisa_kurang ?? Math.max(0, Number(p.qty_plan || 0) - actualOf(p)))
const today = localDate()
const tomorrowDate = new Date(); tomorrowDate.setDate(tomorrowDate.getDate() + 1)
const tomorrow = localDate(tomorrowDate)
const form = reactive({ erp_code: '', plan_reference: '', input_date: today, due_date: tomorrow, reminder_hari: 2, destination: 'ASSEMBLING-B1', note: '' })
const lines = ref([{ item_uid: '', work_no: '', qty: '' }])
const parseQty = value => {
  const raw = String(value ?? '').trim().replace(/\s/g, '')
  if (!raw) return NaN
  // Indonesian display format uses dots for thousands and commas for decimals.
  const normalized = raw.includes(',')
    ? raw.replace(/\./g, '').replace(',', '.')
    : /^[-+]?\d{1,3}(\.\d{3})+$/.test(raw) ? raw.replace(/\./g, '') : raw
  const number = Number(normalized)
  return Number.isFinite(number) ? number : NaN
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
    const key = [String(p.work_no || '').trim().toUpperCase(), p.item_uid || '-'].join('::')
    if (!map.has(key)) map.set(key, { key, work_no:p.work_no, item_uid:p.item_uid, rows:[], erp_codes:new Set(), plan:0, actual:0, remaining:0 })
    const g = map.get(key)
    g.rows.push(p)
    if (p.erp_code) g.erp_codes.add(String(p.erp_code).trim().toUpperCase())
    g.plan += Number(p.qty_plan || 0)
    g.actual += actualOf(p)
    g.remaining += Math.max(0, remainingOf(p))
  }
  return [...map.values()]
})
async function deleteRencana(plan) {
  if (!auth.isTeamLeader || saving.value) return
  const actual = actualOf(plan)
  const related = store.transactionList.filter(t => t.plan_id === plan.id)
  if (actual > 0 || related.length) return alert('Perencanaan ini memiliki riwayat pengiriman ('+actual+' jumlah aktual, '+related.length+'). Perencanaan tidak dapat dihapus dari sini agar stok dan catatan audit tetap konsisten.')
  if (!confirm('Hapus permanen Supply Plan '+(plan.work_no || plan.id)+' untuk '+(store.items[plan.item_uid]?.material_no || plan.item_uid)+'?')) return
  saving.value = true
  try { await remove(dbRef(db, 'supply_plans/' + plan.id)); alert('Supply Plan berhasil dihapus.') }
  catch (error) { alert('Gagal menghapus Supply Plan: ' + error.message) }
  finally { saving.value = false }
}
function exportRencanas() {
  if (!auth.isTeamLeader) return
  const planRows = store.planList.map(p => ({
    PLAN_ID: p.id, NO_MATERIAL: p.work_no || '', ERP_CODE: p.erp_code || '',
    PAIKONG: p.plan_reference || '', INPUT_DATE: p.input_date || '',
    DUE_DATE: p.due_date || '', DESTINATION: String(p.destination || '').toUpperCase() === 'FG' ? 'BARANG JADI' : (p.destination || ''),
    MATERIAL_NO: store.items[p.item_uid]?.material_no || p.item_uid,
    ITEM_NAME: store.items[p.item_uid]?.nama_id || '', QTY_PLAN: p.qty_plan ?? 0,
    QTY_ACTUAL: actualOf(p), REMAINING: remainingOf(p),
    OVER_DELIVERY: p.lebih_kirim ?? 0, STATUS: p.status || 'OPEN', NOTES: p.note || ''
  }))
  const balanceRows = Object.entries(store.balances).map(([key, b]) => {
    const [keyTujuan, itemUid] = key.split('__')
    const destination = b.destination || keyTujuan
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
function addLine() { lines.value.push({ item_uid: '', work_no: '', qty: '' }) }
function removeLine(index) { if (lines.value.length > 1) lines.value.splice(index, 1) }
async function saveRencana() {
  if (!auth.isTeamLeader || saving.value) return
  const normalized = lines.value.map(line => ({ item_uid: line.item_uid, work_no: String(line.work_no || '').trim().toUpperCase(), qty: parseQty(line.qty) }))
  if (normalized.some(x => !x.item_uid || !x.work_no || !Number.isFinite(x.qty) || x.qty <= 0)) return alert('Lengkapi Work Note No., Nama Material, dan Jumlah Rencana pada setiap baris material.')
  // Repeated materials are allowed: each Work Note + item source line is retained independently.
  if (!form.input_date || !form.due_date) return alert('Isi tanggal input rencana dan tanggal kebutuhan.')
  if (form.due_date < form.input_date) return alert('Tanggal kebutuhan tidak boleh lebih awal dari tanggal input rencana.')
  const erp = form.erp_code.trim().toUpperCase()
  const duplicates = normalized.filter(line => store.planList.some(p => erp && String(p.erp_code || '').toUpperCase() === erp && p.item_uid === line.item_uid))
  if (duplicates.length && !confirm('Kombinasi ERP Code dan material ini sudah ada. Tetap simpan sebagai Supply Plan baru?')) return
  const requestedByItem = new Map()
  for (const line of normalized) requestedByItem.set(line.item_uid, (requestedByItem.get(line.item_uid) || 0) + line.qty)
  const warnings = [...requestedByItem.entries()].map(([itemUid, requested]) => {
    const item = store.items[itemUid] || {}
    const reserved = store.planList.filter(p => p.item_uid === itemUid && !['SELESAI','COMPLETED','DONE'].includes(String(p.status || '').toUpperCase()))
      .reduce((sum,p) => sum + Math.max(0, remainingOf(p)), 0)
    const available = Number(item.stok || 0) - reserved
    return { material:item.material_no || itemUid, requested, available, shortage:requested - available, uom:item.uom || '' }
  }).filter(x => x.shortage > 0)
  if (warnings.length) {
    const detail = warnings.map(x => x.material + ': planned ' + x.requested + ', available ' + x.available + ', short ' + x.shortage + ' ' + x.uom).join('\n')
    if (!confirm('Peringatan alokasi stok\n' + detail + '\n\nTetap simpan perencanaan ini?')) return
  }
  const now = Date.now()
  const updates = {}
  normalized.forEach((line, index) => {
    const id = 'plan_' + now + '_' + index + '_' + Math.random().toString(36).slice(2, 7)
    updates['supply_plans/' + id] = {
      work_no: line.work_no,
      erp_code: form.erp_code.trim().toUpperCase(),
      work_order_id: 'wo_' + line.work_no.replace(/[^A-Z0-9_-]/g, '_') + '_' + form.erp_code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '_'),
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
    Object.assign(form, { erp_code: '', plan_reference: '', input_date: today, due_date: tomorrow, reminder_hari: 2, destination: 'ASSEMBLING-B1', note: '' })
    lines.value = [{ item_uid: '', work_no: '', qty: '' }]
  } catch (error) {
    alert('Gagal menyimpan perencanaan: ' + error.message)
  } finally { saving.value = false }
}
</script>

<template>
  <section v-if="auth.isTeamLeader" class="panel">
    <div class="panel-head"><div><p class="eyebrow">PENGENDALIAN KEBUTUHAN PRODUKSI</p><h3>Buat Perencanaan Material</h3></div></div>
    <form class="form-grid" @submit.prevent="saveRencana">
      <label>ERP Code<input v-model="form.erp_code" class="field"></label>
      <label>Paikong<input v-model="form.plan_reference" class="field"></label>
      <label>Tanggal Input Rencana<input v-model="form.input_date" class="field" type="date" required></label>
      <label>Tanggal Dibutuhkan<input v-model="form.due_date" class="field" type="date" required></label>
      <label>Pengingat (Hari Sebelumnya)<input v-model.number="form.reminder_hari" class="field" type="number" min="0" max="60"></label>
      <label>Tujuan<select v-model="form.destination" class="field"><option value="ASSEMBLING-B1">ASSEMBLING · LINE B1</option><option value="ASSEMBLING-B2">ASSEMBLING · LINE B2</option><option value="ASSEMBLING-B3">ASSEMBLING · LINE B3</option><option value="FINISH GOODS">FINISH GOODS</option></select></label>
      <label class="span-all">Catatan Perencanaan<input v-model="form.note" class="field"></label>
      <div class="span-all"><div class="panel-head"><strong>Daftar Material</strong><button type="button" class="btn btn-light" @click="addLine">＋ Tambah Material</button></div>
        <div v-for="(line,index) in lines" :key="index" class="form-grid mt-2">
          <label>Work Note No.<input v-model="line.work_no" class="field" required placeholder="Masukkan Work Note No."></label>
          <label>Nama Material<ItemSearchSelect v-model="line.item_uid" :items="store.itemList" required show-stock placeholder="Cari Nomor Material atau Nama Material…" /></label>
          <label>Jumlah Rencana<input v-model="line.qty" class="field" inputmode="decimal" @blur="line.qty = String($fmtNumber($parseNumber(line.qty)))" placeholder="Contoh: 1.000 atau 1.000,5" required></label>
          <div class="flex items-end"><button type="button" class="btn btn-light" :disabled="lines.length===1" @click="removeLine(index)">Hapus</button></div>
        </div>
      </div>
      <div class="span-all"><button class="btn btn-primary" :disabled="saving">{{saving ? 'Menyimpan…' : 'Simpan Perencanaan'}}</button></div>
    </form>
  </section>
  <section class="panel mt-4">
    <div class="panel-head"><div><p class="eyebrow">PENGENDALIAN KEBUTUHAN PRODUKSI</p><h3>Daftar Perencanaan Material</h3></div><button v-if="auth.isTeamLeader" class="btn btn-light" @click="exportRencanas">Ekspor Rencana &amp; Saldo</button></div>
    <div class="toolbar wrap"><input v-model="search" class="field search-field" placeholder="Cari Work Note, ERP Code, Paikong, atau material…"><select v-model="statusFilter" class="field"><option value="ALL">Semua Status</option><option value="OPEN">Terbuka</option><option value="PARTIAL">Sebagian</option><option value="COMPLETED">Selesai</option></select></div>
    <div class="table-scroll mt-4"><table><thead><tr><th>Work Note No.</th><th>ERP Code</th><th>Paikong</th><th>Merek</th><th>Nomor Material</th><th>Nama Material</th><th>Tujuan</th><th>Tanggal Kebutuhan</th><th>Rencana</th><th>Realisasi</th><th>Sisa</th><th>Status</th><th v-if="auth.isTeamLeader">Tindakan</th></tr></thead>
      <tbody><tr v-for="p in filtered" :key="p.id"><td><strong class="plan-work-no">{{p.work_no || '—'}}</strong></td><td>{{p.erp_code || '—'}}</td><td>{{p.plan_reference || '—'}}</td><td><span class="brand-label" :class="(store.items[p.item_uid]?.brand || 'NIKE') === 'JORDAN' ? 'brand-jordan' : 'brand-nike'">{{store.items[p.item_uid]?.brand || 'NIKE'}}</span></td><td>{{store.items[p.item_uid]?.material_no || p.item_uid}}</td><td class="item-name-cell">{{store.items[p.item_uid]?.nama_id || '—'}}</td><td>{{String(p.destination || '').toUpperCase()==='FG' ? 'FINISH GOODS' : p.destination}}</td><td>{{p.due_date || '—'}}</td><td>{{$fmtNumber(p.qty_plan ?? 0)}}</td><td>{{$fmtNumber(actualOf(p))}}</td><td>{{$fmtNumber(remainingOf(p))}}</td><td>{{p.status === 'SELESAI' || p.status === 'COMPLETED' ? 'SELESAI' : p.status === 'OPEN' ? 'TERBUKA' : p.status === 'PARTIAL' ? 'SEBAGIAN' : p.status || '—'}}</td><td v-if="auth.isTeamLeader"><button type="button" class="btn btn-light" @click="deleteRencana(p)">Hapus</button></td></tr><tr v-if="!filtered.length"><td  :colspan="auth.isTeamLeader ? 13 : 12" class="empty-state">Belum ada perencanaan material.</td></tr></tbody>
    </table></div>
    <p class="migration-note">{{$fmtNumber(grouped.length)}} kelompok gabungan Work Note + material dari berbagai ERP Code · Catatan input sumber tetap disimpan.</p>
  </section>

</template>