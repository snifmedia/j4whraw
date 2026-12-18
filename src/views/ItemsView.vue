<script setup>
import { computed, ref } from 'vue'
import { push, ref as dbRef, set, update } from 'firebase/database'
import { db } from '../services/firebase'
import { useAuthStore } from '../stores/auth'
import { useWarehouseStore } from '../stores/warehouse'

const auth = useAuthStore()
const store = useWarehouseStore()
const query = ref('')
const area = ref('ALL')
const showForm = ref(false)
const saving = ref(false)
const selected = ref(null)
const form = ref({ material_no: '', nama_id: '', nama_cn: '', aliases: '', category: 'CARTON', area: 'K1', location: '', uom: 'PCS', stok: 0, min_stock: 0, kondisi: 'NORMAL', foto_url: '' })
const filtered = computed(() => store.itemList.filter(i => {
  if (area.value !== 'ALL' && i.area !== area.value) return false
  return [i.material_no, i.nama_id, i.nama_cn, i.category, i.location, ...(Array.isArray(i.aliases) ? i.aliases : [])].join(' ').toLowerCase().includes(query.value.toLowerCase())
}).sort((a,b) => String(a.material_no || '').localeCompare(String(b.material_no || ''), undefined, { numeric: true })))
const itemHistory = computed(() => selected.value ? store.transactionList.filter(t => t.item_uid === selected.value.id).slice(0, 30) : [])
function resetForm() { form.value = { material_no: '', nama_id: '', nama_cn: '', aliases: '', category: 'CARTON', area: 'K1', location: '', uom: 'PCS', stok: 0, min_stock: 0, kondisi: 'NORMAL', foto_url: '' } }
function openItem(item) { selected.value = item }
async function save() {
  if (!auth.isTeamLeader || saving.value) return
  const material = form.value.material_no.trim().toUpperCase()
  const name = form.value.nama_id.trim().toUpperCase()
  const stock = Number(form.value.stok), minimum = Number(form.value.min_stock)
  if (!material || !name || !Number.isFinite(stock) || stock < 0 || !Number.isFinite(minimum) || minimum < 0) return alert('Check material number, item name, and stock values.')
  if (store.itemList.some(i => i.material_no?.toUpperCase() === material && i.id !== form.value.id)) return alert('This Material No already exists.')
  const data = { material_no: material, nama_id: name, nama_cn: form.value.nama_cn.trim().toUpperCase(), aliases: String(form.value.aliases || '').split(/[;,]/).map(x => x.trim().toUpperCase()).filter(Boolean), category: form.value.category.trim().toUpperCase(), area: form.value.area, location: form.value.location.trim().toUpperCase(), uom: form.value.uom.trim().toUpperCase(), stok: stock, min_stock: minimum, kondisi: form.value.kondisi, foto_url: form.value.foto_url.trim(), updated_at: Date.now() }
  saving.value = true
  try {
    if (form.value.id) await update(dbRef(db, 'items/' + form.value.id), data)
    else await set(push(dbRef(db, 'items')), { ...data, created_at: Date.now() })
    showForm.value = false
    resetForm()
  } catch (error) { alert('Unable to save item: ' + error.message) }
  finally { saving.value = false }
}
function editItem(item) {
  form.value = { ...item, aliases: (item.aliases || []).join('; '), id: item.id }
  selected.value = null
  showForm.value = true
}
</script>

<template>
  <section class="panel">
    <div class="panel-head"><div><p class="eyebrow">INVENTORY FOUNDATION</p><h3>Item Master</h3></div><button v-if="auth.isTeamLeader" class="btn btn-primary" @click="resetForm(); showForm=!showForm">＋ Add Item</button></div>
    <div class="toolbar wrap"><input v-model="query" class="field search-field" placeholder="Search material number, name, category, location…"><select v-model="area" class="field"><option value="ALL">All Areas</option><option value="K1">Building K1</option><option value="H">Building H2</option></select></div>
    <form v-if="showForm && auth.isTeamLeader" class="form-grid mt-4" @submit.prevent="save">
      <label>Material No<input v-model="form.material_no" class="field" required></label>
      <label>Item Name<input v-model="form.nama_id" class="field" required></label>
      <label>Chinese Name<input v-model="form.nama_cn" class="field"></label>
      <label>Category<input v-model="form.category" class="field" list="itemCategories"><datalist id="itemCategories"><option>CARTON</option><option>INNER BOX</option><option>LABEL</option><option>STICKER</option><option>TAPE</option><option>HANGTAG</option></datalist></label>
      <label>Other Names (separate with ;)<input v-model="form.aliases" class="field"></label>
      <label>Item Location<input v-model="form.location" class="field" placeholder="Rack / Row / Slot"></label>
      <label>Warehouse Area<select v-model="form.area" class="field"><option value="K1">Building K1</option><option value="H">Building H2</option></select></label>
      <label>Unit of Measure<input v-model="form.uom" class="field" required></label>
      <label>Current Stock<input v-model.number="form.stok" type="number" min="0" step="0.01" class="field"></label>
      <label>Minimum Stock Alert<input v-model.number="form.min_stock" type="number" min="0" step="0.01" class="field"></label>
      <label>Condition<select v-model="form.kondisi" class="field"><option>NORMAL</option><option>DAMAGED</option></select></label>
      <label>Photo URL<input v-model="form.foto_url" type="url" class="field" placeholder="Cloudinary URL"></label>
      <div class="span-all"><button class="btn btn-primary" :disabled="saving">{{saving ? 'Saving…' : (form.id ? 'Update Item' : 'Save Item')}}</button><button type="button" class="btn btn-light ml-2" @click="showForm=false; resetForm()">Cancel</button></div>
    </form>
    <div class="table-scroll mt-4"><table><thead><tr><th>Photo</th><th>Material No</th><th>Item Name</th><th>Category</th><th>Area</th><th>Location</th><th>Stock</th><th>Min. Stock</th><th>UoM</th><th>Action</th></tr></thead>
      <tbody><tr v-for="i in filtered" :key="i.id" class="cursor-pointer" @click="openItem(i)"><td><img v-if="i.foto_url" :src="i.foto_url" class="item-photo" alt="Material"><span v-else>—</span></td><td>{{i.material_no}}</td><td>{{i.nama_id}}</td><td>{{i.category || '—'}}</td><td>{{i.area === 'H' ? 'Building H2' : 'Building K1'}}</td><td>{{i.location || '—'}}</td><td>{{i.stok ?? 0}}</td><td>{{i.min_stock || 0}}</td><td>{{i.uom}}</td><td><button v-if="auth.isTeamLeader" class="btn btn-light" @click.stop="editItem(i)">Edit</button><button class="btn btn-light ml-1" @click.stop="openItem(i)">Details</button></td></tr><tr v-if="!filtered.length"><td colspan="10" class="empty-state">No materials found.</td></tr></tbody>
    </table></div>
  </section>
  <div v-if="selected" class="modal-backdrop" @click.self="selected=null">
    <section class="panel item-detail-panel">
      <div class="panel-head"><div><p class="eyebrow">ITEM MASTER · DETAIL</p><h3>{{selected.material_no}}</h3></div><button class="btn btn-light" @click="selected=null">Close</button></div>
      <img v-if="selected.foto_url" :src="selected.foto_url" class="item-detail-photo" alt="Material photo">
      <div class="form-grid mt-3"><div><b>Item Name</b><p>{{selected.nama_id}}</p></div><div><b>Chinese Name</b><p>{{selected.nama_cn || '—'}}</p></div><div><b>Category</b><p>{{selected.category || '—'}}</p></div><div><b>Other Names</b><p>{{(selected.aliases || []).join(', ') || '—'}}</p></div><div><b>Warehouse Area</b><p>{{selected.area === 'H' ? 'Building H2' : 'Building K1'}}</p></div><div><b>Location</b><p>{{selected.location || '—'}}</p></div><div><b>Stock</b><p>{{selected.stok ?? 0}} {{selected.uom}}</p></div><div><b>Minimum Stock</b><p>{{selected.min_stock || 0}} {{selected.uom}}</p></div></div>
      <div class="panel mt-4"><h3>Recent Item Transactions</h3><div class="table-scroll"><table><thead><tr><th>Date</th><th>Reference</th><th>Movement</th><th>Quantity</th><th>Operator</th></tr></thead><tbody><tr v-for="t in itemHistory" :key="t.id"><td>{{new Date(t.timestamp || 0).toLocaleString()}}</td><td>{{t.work_no || t.reference || '—'}}</td><td>{{t.type}}</td><td>{{t.qty}} {{t.uom || selected.uom}}</td><td>{{t.operator || '—'}}</td></tr><tr v-if="!itemHistory.length"><td colspan="5" class="empty-state">No item transactions recorded.</td></tr></tbody></table></div></div>
      <button v-if="auth.isTeamLeader" class="btn btn-primary" @click="editItem(selected)">Edit Item</button>
    </section>
  </div>
</template>