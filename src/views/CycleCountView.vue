<script setup>
import { computed, ref } from 'vue'
import { push, ref as dbRef, update } from 'firebase/database'
import { db } from '../services/firebase'
import { useAuthStore } from '../stores/auth'
import { useWarehouseStore } from '../stores/warehouse'

const auth = useAuthStore()
const store = useWarehouseStore()
const area = ref('K1')
const blockId = ref('ALL')
const activeSessionId = ref('')
const busy = ref(false)
const search = ref('')
const sessions = computed(() => Object.entries(store.cycle_counts || {}).map(([id, value]) => ({ id, ...value })).sort((a,b) => Number(b.created_at || 0) - Number(a.created_at || 0)))
const blocks = computed(() => Object.entries(store.warehouse_blocks || {}).map(([id, value]) => ({ id, ...value })).filter(b => String(b.building || '').toUpperCase() === area.value || (area.value === 'H2' && String(b.building || '').toUpperCase() === 'H')).sort((a,b) => String(a.code || '').localeCompare(String(b.code || ''), undefined, { numeric:true })))
const activeSession = computed(() => store.cycle_counts?.[activeSessionId.value] ? { id: activeSessionId.value, ...store.cycle_counts[activeSessionId.value] } : null)
const countRows = computed(() => Object.entries(activeSession.value?.items || {}).map(([id, row]) => ({ id, ...row })).sort((a,b) => String(a.material_no || '').localeCompare(String(b.material_no || ''), undefined, { numeric:true })))
const filteredRows = computed(() => countRows.value.filter(row => [row.material_no,row.item_name,row.brand].join(' ').toLowerCase().includes(search.value.trim().toLowerCase())))
const counted = computed(() => countRows.value.filter(row => row.physical_count !== null && row.physical_count !== undefined && row.physical_count !== '').length)
const varianceCount = computed(() => countRows.value.filter(row => row.physical_count !== null && row.physical_count !== undefined && row.physical_count !== '' && Number(row.physical_count) !== Number(row.system_stock)).length)
const fmt = value => Number(value || 0).toLocaleString('id-ID')
const dateTime = value => value ? new Date(value).toLocaleString('id-ID', { dateStyle:'medium', timeStyle:'short' }) : '—'
const sessionStatus = status => ({ IN_PROGRESS:'IN PROGRESS', PENDING_REVIEW:'PENDING REVIEW', COMPLETED:'COMPLETED', NO_ADJUSTMENT:'NO ADJUSTMENT' }[status] || status || '—')

async function createSession() {
  if (!auth.isStockController || busy.value) return
  const selectedBlocks = blockId.value === 'ALL' ? null : blocks.value.find(b => b.id === blockId.value)
  const items = {}
  for (const item of store.itemList) {
    if (String(item.area || '').toUpperCase() !== area.value && !(area.value === 'H2' && String(item.area || '').toUpperCase() === 'H')) continue
    let systemStock = Number(item.stok || 0)
    if (selectedBlocks) {
      const allocation = item.locations?.[selectedBlocks.id]
      systemStock = Number(typeof allocation === 'object' ? (allocation.qty ?? allocation.quantity ?? allocation.allocated_qty ?? allocation.stock ?? 0) : allocation || 0)
      if (systemStock <= 0) continue
    }
    items[item.id] = {
      item_uid:item.id, material_no:String(item.material_no || ''), item_name:String(item.nama_id || ''),
      brand:String(item.brand || 'NIKE'), uom:String(item.uom || ''), area:area.value,
      system_stock:systemStock, item_total_stock:Number(item.stok || 0),
      physical_count:null, variance:null, count_note:'', counted_at:null,
      block_id:selectedBlocks?.id || '', block_code:selectedBlocks?.code || '',
      status:'NOT_COUNTED'
    }
  }
  if (!Object.keys(items).length) return alert('No material found in this count scope.')
  busy.value = true
  try {
    const next = push(dbRef(db, 'cycle_counts'))
    const now = Date.now()
    await update(dbRef(db), { ['cycle_counts/'+next.key]: {
      session_no:'CC-'+new Date(now).toISOString().replace(/[-:TZ.]/g,'').slice(0,14),
      area:area.value, block_id:selectedBlocks?.id || '', block_code:selectedBlocks?.code || 'ALL BLOCKS',
      status:'IN_PROGRESS', items, created_at:now, updated_at:now,
      created_by:String(auth.user?.displayName || auth.user?.email || 'USER')
    }})
    activeSessionId.value = next.key
    search.value = ''
  } catch (error) { alert('Unable to create Cycle Count: '+error.message) }
  finally { busy.value = false }
}
async function saveCount(row, value) {
  if (!auth.isStockController || !activeSession.value || activeSession.value.status === 'COMPLETED' || activeSession.value.status === 'NO_ADJUSTMENT' || busy.value) return
  const raw = String(value ?? '').trim()
  if (raw === '') return
  const physical = Number(raw)
  if (!Number.isFinite(physical) || physical < 0) return alert('Enter a valid physical quantity.')
  const variance = physical - Number(row.system_stock || 0)
  busy.value = true
  try {
    const now = Date.now()
    await update(dbRef(db, 'cycle_counts/'+activeSessionId.value), {
      ['items/'+row.id+'/physical_count']:physical,
      ['items/'+row.id+'/variance']:variance,
      ['items/'+row.id+'/status']:'COUNTED',
      ['items/'+row.id+'/counted_at']:now,
      updated_at:now
    })
  } catch (error) { alert('Unable to save count: '+error.message) }
  finally { busy.value = false }
}
async function saveNote(row, value) {
  if (!auth.isStockController || !activeSession.value || ['COMPLETED','NO_ADJUSTMENT'].includes(activeSession.value.status)) return
  try { await update(dbRef(db, 'cycle_counts/'+activeSessionId.value+'/items/'+row.id), { count_note:value, updated_at:Date.now() }) }
  catch (error) { alert('Unable to save note: '+error.message) }
}
async function markPending() {
  if (!auth.isStockController || !activeSession.value || busy.value) return
  if (counted.value !== countRows.value.length) return alert('Count all materials before keeping this result. Uncounted: '+(countRows.value.length-counted.value)+'.')
  busy.value = true
  try { await update(dbRef(db, 'cycle_counts/'+activeSessionId.value), { status:'PENDING_REVIEW', updated_at:Date.now() }) }
  catch (error) { alert('Unable to keep count result: '+error.message) }
  finally { busy.value = false }
}
async function confirmAdjustment() {
  const session = activeSession.value
  if (!auth.isStockController || !session || !['IN_PROGRESS','PENDING_REVIEW'].includes(session.status) || busy.value) return
  if (counted.value !== countRows.value.length) return alert('All materials must be counted before adjustment.')
  const variances = countRows.value.filter(row => Number(row.variance || 0) !== 0)
  if (!confirm('CONFIRM '+variances.length+' STOCK ADJUSTMENT(S)? This will update Item Master stock and the counted block allocation.')) return
  // Refuse the whole confirmation if any source stock changed after this count was opened.
  for (const row of countRows.value) {
    const current = Number(store.items?.[row.id]?.stok || 0)
    const locationValue = store.items?.[row.id]?.locations?.[row.block_id]
    const currentLocation = row.block_id ? Number((typeof locationValue === 'object' ? (locationValue?.qty ?? locationValue?.quantity ?? locationValue?.allocated_qty ?? locationValue?.stock ?? 0) : locationValue) || 0) : current
    if (current !== Number(row.item_total_stock || 0) || (row.block_id && currentLocation !== Number(row.system_stock || 0))) return alert('Stock changed after this count started for '+row.material_no+'. Recount this session before confirming. No stock was changed.')
  }
  busy.value = true
  try {
    const now = Date.now(), changes = {}
    for (const row of countRows.value) {
      const item = store.items?.[row.id]
      if (!item) throw new Error('Item '+row.material_no+' no longer exists. No adjustment was written.')
      const variance = Number(row.physical_count) - Number(row.system_stock || 0)
      const before = Number(item.stok || 0), after = before + variance
      if (after < 0) throw new Error('Adjustment would create negative stock for '+row.material_no+'.')
      changes['items/'+row.id+'/stok'] = after
      changes['items/'+row.id+'/updated_at'] = now
      if (row.block_id) changes['items/'+row.id+'/locations/'+row.block_id] = Number(row.physical_count)
      const tx = push(dbRef(db, 'transactions'))
      changes['transactions/'+tx.key] = {
        type:variance === 0 ? 'CYCLE_COUNT' : 'CYCLE_COUNT_ADJUSTMENT',
        item_uid:row.id, brand:row.brand, material_no:row.material_no, item_name:row.item_name,
        uom:row.uom, qty:variance, stock_before:before, stock_after:after,
        counted_system_stock:Number(row.system_stock || 0), physical_count:Number(row.physical_count),
        reference:session.session_no, cycle_count_id:session.id, block_code:row.block_code || '',
        note:row.count_note || 'Cycle Count confirmed', operator:String(auth.user?.displayName || auth.user?.email || 'USER'),
        timestamp:now, at:new Date(now).toISOString()
      }
    }
    changes['cycle_counts/'+session.id+'/status'] = variances.length ? 'COMPLETED' : 'NO_ADJUSTMENT'
    changes['cycle_counts/'+session.id+'/completed_at'] = now
    changes['cycle_counts/'+session.id+'/updated_at'] = now
    changes['cycle_counts/'+session.id+'/adjustment_count'] = variances.length
    await update(dbRef(db), changes)
  } catch (error) { alert('Unable to confirm Cycle Count: '+error.message) }
  finally { busy.value = false }
}
</script>

<template>
  <section class="cycle-count-page">
    <div class="cycle-count-hero">
      <div><p class="eyebrow">INVENTORY ACCURACY / DIGITAL COUNTING</p><h3>CYCLE COUNT<span>.</span></h3><p>Count stock directly from your phone or computer. Keep differences for review before changing live inventory.</p></div>
      <div class="cycle-count-hero-stat"><small>ACTIVE SESSION</small><strong>{{sessions.filter(s=>['IN_PROGRESS','PENDING_REVIEW'].includes(s.status)).length}}</strong><span>OPEN COUNT(S)</span></div>
    </div>
    <section class="panel">
      <div class="panel-head"><div><p class="eyebrow">NEW COUNT SESSION</p><h3>Start Physical Count</h3><p class="subtle">Choose a building and optionally limit the count to one storage block.</p></div></div>
      <div class="cycle-count-create">
        <label>Warehouse Area<select v-model="area" class="field" @change="blockId='ALL'"><option value="K1">BUILDING K1</option><option value="H2">BUILDING H2</option></select></label>
        <label>Storage Block<select v-model="blockId" class="field"><option value="ALL">ALL BLOCKS / TOTAL STOCK</option><option v-for="block in blocks" :key="block.id" :value="block.id">{{block.code}} — {{block.name || block.building}}</option></select></label>
        <button class="btn btn-primary" :disabled="busy" @click="createSession">{{busy?'CREATING…':'＋ START COUNT'}}</button>
      </div>
    </section>
    <section class="panel">
      <div class="panel-head"><div><p class="eyebrow">SAVED COUNT SESSIONS</p><h3>Cycle Count Register</h3></div></div>
      <div class="table-scroll"><table><thead><tr><th>Session</th><th>Area / Block</th><th>Created</th><th>Status</th><th>Items</th><th>Action</th></tr></thead><tbody>
        <tr v-for="session in sessions" :key="session.id"><td><strong>{{session.session_no}}</strong></td><td>{{session.area}} / {{session.block_code}}</td><td>{{dateTime(session.created_at)}}</td><td><span class="cycle-count-status" :class="session.status?.toLowerCase()">{{sessionStatus(session.status)}}</span></td><td>{{Object.keys(session.items || {}).length}}</td><td><button class="btn btn-light" @click="activeSessionId=session.id">{{activeSessionId===session.id?'OPEN':'VIEW / CONTINUE'}}</button></td></tr>
        <tr v-if="!sessions.length"><td colspan="6" class="empty-state">No Cycle Count sessions yet.</td></tr>
      </tbody></table></div>
    </section>
    <section v-if="activeSession" class="panel cycle-count-workspace">
      <div class="panel-head"><div><p class="eyebrow">COUNT WORKSPACE / {{activeSession.session_no}}</p><h3>{{activeSession.area}} — {{activeSession.block_code}}</h3><p class="subtle">System stock is a snapshot. Saved physical counts never change live stock until Confirm Adjustment.</p></div><button class="btn btn-light" @click="activeSessionId=''">CLOSE</button></div>
      <div class="cycle-count-kpis"><article><small>ITEMS</small><strong>{{countRows.length}}</strong></article><article><small>COUNTED</small><strong>{{counted}}</strong></article><article><small>VARIANCES</small><strong>{{varianceCount}}</strong></article><article><small>PROGRESS</small><strong>{{countRows.length?Math.round(counted/countRows.length*100):0}}%</strong></article></div>
      <div class="cycle-count-progress"><span :style="{width:(countRows.length?counted/countRows.length*100:0)+'%'}"></span></div>
      <div class="toolbar"><input v-model="search" class="field search-field" placeholder="Search Material No. or Item Name"><span class="subtle">{{sessionStatus(activeSession.status)}}</span></div>
      <div class="cycle-count-list">
        <article v-for="row in filteredRows" :key="row.id" class="cycle-count-row">
          <div class="cycle-count-identity"><b>{{row.material_no}}</b><span>{{row.item_name}}</span><small>{{row.brand}} · {{row.uom}} <template v-if="row.block_code">· {{row.block_code}}</template></small></div>
          <div class="cycle-count-quantities"><div><small>SYSTEM</small><strong>{{fmt(row.system_stock)}}</strong></div><div><small>PHYSICAL COUNT</small><input class="field" type="number" min="0" step="any" :value="row.physical_count ?? ''" :disabled="['COMPLETED','NO_ADJUSTMENT'].includes(activeSession.status)" placeholder="Enter qty" @change="saveCount(row,$event.target.value)"></div><div><small>VARIANCE</small><strong :class="Number(row.variance||0)<0?'negative':Number(row.variance||0)>0?'positive':''">{{row.variance===null?'—':(Number(row.variance)>0?'+':'')+fmt(row.variance)}}</strong></div></div>
          <label class="cycle-count-note">Count note<input class="field" :value="row.count_note || ''" :disabled="['COMPLETED','NO_ADJUSTMENT'].includes(activeSession.status)" placeholder="Optional note" @change="saveNote(row,$event.target.value)"></label>
        </article>
      </div>
      <div class="cycle-count-actions"><span class="subtle">Live stock remains unchanged until you confirm.</span><button class="btn btn-light" :disabled="busy||['COMPLETED','NO_ADJUSTMENT'].includes(activeSession.status)" @click="markPending">KEEP COUNT RESULT</button><button class="btn btn-primary" :disabled="busy||['COMPLETED','NO_ADJUSTMENT'].includes(activeSession.status)||counted!==countRows.length" @click="confirmAdjustment">{{busy?'PROCESSING…':'CONFIRM ADJUSTMENT'}}</button></div>
    </section>
  </section>
</template>
