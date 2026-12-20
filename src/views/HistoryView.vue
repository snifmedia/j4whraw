<script setup>
import { computed, ref } from 'vue'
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
    alert('Penyesuaian Stok deleted and stock restored.')
  } catch (error) { alert('Unable to reverse stock count: '+error.message) }
  finally { deleting.value = '' }
}
const query = ref('')
const movement = ref('ALL')
const brandFor = transaction => String(transaction.brand || store.items[transaction.item_uid]?.brand || 'NIKE').toUpperCase() === 'JORDAN' ? 'JORDAN' : 'NIKE'
const planFor = transaction => store.planList.find(p => p.id === transaction.plan_id) || { work_no: transaction.work_no, erp_code: transaction.erp_code, plan_reference: transaction.plan_reference, destination: transaction.destination }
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
  const haystack = [t.work_no, t.reference, t.material_no, t.item_name, item.material_no, item.nama_id, t.operator, t.note, destinationFor(t), t.erp_code || plan.erp_code, t.plan_reference || plan.plan_reference].join(' ').toLowerCase()
  return haystack.includes(query.value.trim().toLowerCase())
}).sort((a,b) => {
  const aPlan = planFor(a), bPlan = planFor(b)
  const workCompare = String(a.work_no || a.reference || '').localeCompare(String(b.work_no || b.reference || ''), undefined, {numeric:true,sensitivity:'base'})
  if (workCompare) return workCompare
  const destinationCompare = destinationFor(a).localeCompare(destinationFor(b), undefined, {numeric:true,sensitivity:'base'})
  if (destinationCompare) return destinationCompare
  return Number(b.timestamp ?? b.at ?? 0) - Number(a.timestamp ?? a.at ?? 0)
}).slice(0, 250))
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
    <div class="panel-head">
      <div><p class="eyebrow">AUDIT &amp; PENELUSURAN</p><h3>Riwayat Transaksi</h3></div>
      <span class="subtle">{{ $fmtNumber(rows.length) }} catatan</span>
    </div>
    <div class="toolbar wrap">
      <input v-model="query" class="field search-field" type="search" placeholder="Search Work Note, ERP Code, Paikong, item, destination…">
      <select v-model="movement" class="field">
        <option value="ALL">Semua Pergerakan</option>
        <option value="PICKING_ACTUAL">Pengiriman Picking</option>
        <option value="STOCK_OPNAME">Penyesuaian Stok</option>
      </select>
    </div>
    <div class="table-scroll mt-4">
      <table>
        <thead><tr><th>Work Note No.</th><th>ERP Code</th><th>Paikong</th><th>Lini / Tujuan</th><th>Tanggal &amp; Waktu</th><th>Merek</th><th>Nomor Material</th><th>Nama Material</th><th>Jumlah</th><th>Status / Jenis</th><th>Petugas</th><th>Foto Serah Terima</th><th>Catatan</th><th v-if="auth.isTeamLeader">Tindakan</th></tr></thead>
        <tbody>
          <tr v-for="t in rows" :key="t.id">
            <td><strong>{{ t.work_no || t.reference || '—' }}</strong></td>
            <td>{{ t.erp_code || planFor(t).erp_code || '—' }}</td>
            <td>{{ t.plan_reference || planFor(t).plan_reference || '—' }}</td>
            <td>{{ t.type === 'STOCK_OPNAME' ? 'STOCK ADJUSTMENT' : destinationFor(t) }}</td>
            <td>{{ dateLabel(t.timestamp ?? t.at) }}</td>
            <td><span class="brand-label" :class="brandFor(t) === 'JORDAN' ? 'brand-jordan' : 'brand-nike'">{{brandFor(t)}}</span></td><td>{{ t.material_no || store.items[t.item_uid]?.material_no || '—' }}</td>
            <td class="item-name-cell">
              <div class="item-cell">
                <img v-if="t.foto_url || store.items[t.item_uid]?.foto_url" :src="t.foto_url || store.items[t.item_uid]?.foto_url" class="item-photo" alt="Material">
                <span>{{ t.item_name || store.items[t.item_uid]?.nama_id || '—' }}</span>
              </div>
            </td>
            <td>{{ $fmtNumber(t.qty ?? '—') }} {{ t.uom || '' }}</td>
            <td>{{ t.type === 'STOCK_OPNAME' ? 'STOCK COUNT' : statusTypeLabel(t.status_after || t.type || '—') }}</td>
            <td>{{ String(t.operator || '—').toUpperCase() }}</td>
            <td>
              <a v-if="t.proof_url" :href="t.proof_url" target="_blank" rel="noopener noreferrer">
                <img :src="t.proof_url" class="item-photo" alt="Handover proof">
              </a>
              <span v-else class="subtle">Tidak ada foto</span>
            </td>
            <td>{{ t.note || '—' }}</td><td v-if="auth.isTeamLeader"><button v-if="t.type === 'STOCK_OPNAME'" class="btn btn-light" :disabled="!!deleting" @click="deleteStockOpname(t)">{{deleting===t.id?'Menghapus…':'Delete'}}</button><span v-else class="subtle">Terlindungi</span></td>
          </tr>
          <tr v-if="!rows.length"><td colspan="14" class="empty-state">Tidak ada transaksi yang sesuai filter.</td></tr>
        </tbody>
      </table>
    </div>
    <p class="migration-note">Pengiriman Picking catatan are protected to preserve stock and audit consistency. Team Leaders can reverse a stock count only when no later stock movement has changed its resulting balance.</p>
  </section>
</template>