<script setup>
import { computed, ref, watch } from 'vue'
import * as XLSX from 'xlsx'
import { CLOUDINARY_CONFIG } from '../../firebase-config.js'
import { push, ref as dbRef, runTransaction, update } from 'firebase/database'
import { db } from '../services/firebase'
import { useAuthStore } from '../stores/auth'
import { useWarehouseStore } from '../stores/warehouse'

const auth = useAuthStore()
const store = useWarehouseStore()
const query = ref('')
const area = ref('ALL')
const brandFilter = ref('ALL'), categoryFilter = ref('ALL'), stockFilter = ref('ALL')
const resetFilters = () => { query.value=''; area.value='ALL'; brandFilter.value='ALL'; categoryFilter.value='ALL'; stockFilter.value='ALL' }
function normalizeArea(value) {
  const key = String(value || 'K1').trim().toUpperCase().replace(/\s+/g, '')
  return key === 'K1' ? 'K1' : ['H', 'H2'].includes(key) ? 'H2' : key
}
const showForm = ref(false)
const saving = ref(false)
const selected = ref(null)
const importing = ref(false)
const importInput = ref(null)
const photoBusy = ref(false)
const legacyAreaMigrationDone = ref(false)
// One-time migration for legacy records created before the K1/H2 naming standard.
// Only the Stock Controller account runs this; new writes already use H2.
watch(() => store.loading, async loading => {
  if (loading || legacyAreaMigrationDone.value || !auth.isTeamLeader) return
  legacyAreaMigrationDone.value = true
  const changes = {}
  for (const [id, item] of Object.entries(store.items || {})) {
    if (String(item.area || '').trim().toUpperCase() === 'H') changes['items/' + id + '/area'] = 'H2'
  }
  for (const [id, block] of Object.entries(store.warehouse_blocks || {})) {
    if (String(block.building || '').trim().toUpperCase() === 'H') changes['warehouse_blocks/' + id + '/building'] = 'H2'
  }
  if (!Object.keys(changes).length) return
  try { await update(dbRef(db), changes) }
  catch (error) { console.warn('Legacy H to H2 migration was not completed:', error.message) }
}, { immediate: true })
const masterOptions = computed(() => store.master_options || {})
const categoryOptions = computed(() => [...new Set(['CARTON','INNER BOX','LABEL','STICKER','TAPE','HANGTAG', ...Object.keys(masterOptions.value.categories || {}).filter(k => masterOptions.value.categories[k] === true)])].sort())
const uomOptions = computed(() => [...new Set(['PCS','ROLL','SHEET','BOX','SET','KG','METER', ...Object.keys(masterOptions.value.uoms || {}).filter(k => masterOptions.value.uoms[k] === true)])].sort())
const form = ref({ brand: 'NIKE', material_no: '', nama_id: '', nama_cn: '', aliases: '', category: 'CARTON', area: 'K1', uom: 'PCS', stok: 0, min_stock: 0, kondisi: 'NORMAL', foto_url: '' })
function materialIndexKey(materialNo) {
  return encodeURIComponent(String(materialNo || '').trim().toUpperCase()).replace(/[.#$[\]]/g, char => '%' + char.charCodeAt(0).toString(16).toUpperCase())
}
async function reserveMaterialNo(materialNo, itemUid) {
  const key = materialIndexKey(materialNo)
  let created = false
  const result = await runTransaction(dbRef(db, 'material_no_index/' + key), current => {
    if (current === null) { created = true; return itemUid }
    if (current === itemUid) return itemUid
    return
  }, { applyLocally: false })
  if (!result.committed) throw new Error('Material No ' + materialNo + ' is already registered to another item.')
  return { key, created }
}
const filtered = computed(() => store.itemList.filter(i => {
  if (area.value !== 'ALL' && normalizeArea(i.area) !== area.value) return false
  if (brandFilter.value !== 'ALL' && String(i.brand || 'NIKE').toUpperCase() !== brandFilter.value) return false
  if (categoryFilter.value !== 'ALL' && String(i.category || '').toUpperCase() !== categoryFilter.value) return false
  const stock=Number(i.stok||0), minimum=Number(i.min_stock||0)
  if (stockFilter.value === 'LOW' && !(minimum > 0 && stock <= minimum)) return false
  if (stockFilter.value === 'AVAILABLE' && !(stock > minimum)) return false
  return [i.brand || 'NIKE', i.material_no, i.nama_id, i.nama_cn, i.category, itemLocationText(i), ...(Array.isArray(i.aliases) ? i.aliases : [])].join(' ').toLowerCase().includes(query.value.trim().toLowerCase())
}).sort((a,b) => String(a.material_no || '').localeCompare(String(b.material_no || ''), undefined, { numeric: true })))
function resolveMasterItem(itemKey) {
  const direct = store.items?.[itemKey]
  if (direct) return { id: itemKey, ...direct }
  return store.itemList.find(item => String(item.material_no || '').trim().toUpperCase() === String(itemKey || '').trim().toUpperCase()) || null
}
function normalizeBuilding(value) {
  const key=String(value||'K1').trim().toUpperCase().replace(/\s+/g,'')
  return key==='H2'||key==='H'?'H2':key==='K1'?'K1':key
}
// Resolve Item Master allocations against the current Warehouse Map master.
// Keep unmatched IDs visible instead of silently hiding stored location data.
function resolveWarehouseBlock(blockId) {
  const key = String(blockId || '').trim()
  if (!key) return null
  const direct = store.warehouse_blocks?.[key]
  if (direct) return { id:key, ...direct }
  const normalized = key.toUpperCase()
  return Object.entries(store.warehouse_blocks || {}).map(([id, block]) => ({ id, ...block })).find(block =>
    [block.code, block.block_code, block.name, block.id].some(value => String(value || '').trim().toUpperCase() === normalized)
  ) || null
}
function itemStorageLocations(item) {
  const source = item?.locations
  if (!source || typeof source !== 'object' || Array.isArray(source)) return []
  return Object.entries(source).map(([blockId, raw]) => {
    const block = resolveWarehouseBlock(blockId)
    const qty = Number(raw?.qty ?? raw?.quantity ?? raw?.allocated_qty ?? raw?.stock ?? raw)
    if (!Number.isFinite(qty) || qty <= 0) return null
    const building = block ? normalizeBuilding(block.building) : ''
    const itemBuilding = normalizeBuilding(item.area)
    return {
      id: blockId,
      code: block?.code || block?.block_code || (block ? block.name : blockId),
      building,
      qty,
      registered: Boolean(block),
      areaMatch: Boolean(block) && building === itemBuilding
    }
  }).filter(Boolean).sort((a,b) => String(a.building).localeCompare(String(b.building)) || String(a.code).localeCompare(String(b.code), undefined, { numeric:true }))
}
function itemLocationText(item) {
  const locations = itemStorageLocations(item)
  return locations.length ? locations.map(x => x.code + ' (' + Number(x.qty).toLocaleString('id-ID') + ')').join(', ') : 'NO LOCATION ASSIGNED'
}
const selectedItem = computed(() => selected.value ? (store.items[selected.value.id] ? { id:selected.value.id, ...store.items[selected.value.id] } : selected.value) : null)
const selectedItemLocations = computed(() => itemStorageLocations(selectedItem.value))
const itemHistory = computed(() => selectedItem.value ? store.transactionList.filter(t => t.item_uid === selectedItem.value.id) : [])
const itemHistoryPage = ref(1)
const itemHistoryPageSize = 30
const itemHistoryPageCount = computed(() => Math.max(1, Math.ceil(itemHistory.value.length / itemHistoryPageSize)))
const visibleItemHistory = computed(() => itemHistory.value.slice((itemHistoryPage.value - 1) * itemHistoryPageSize, itemHistoryPage.value * itemHistoryPageSize))
watch(() => selected.value?.id, () => { itemHistoryPage.value = 1 })
watch(itemHistoryPageCount, count => { if (itemHistoryPage.value > count) itemHistoryPage.value = count })
const transactionDate = value => { if (value === null || value === undefined || value === '') return '—'; const date = new Date(value); return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString() }
function resetForm() { form.value = { brand: 'NIKE', material_no: '', nama_id: '', nama_cn: '', aliases: '', category: 'CARTON', area: 'K1', uom: 'PCS', stok: 0, min_stock: 0, kondisi: 'NORMAL', foto_url: '' } }
function openItem(item) { selected.value = item }
async function save() {
  if (!auth.isTeamLeader || saving.value) return
  const material = form.value.material_no.trim().toUpperCase()
  const name = form.value.nama_id.trim().toUpperCase()
  const stock = Number(form.value.stok), minimum = Number(form.value.min_stock)
  if (!material || !name || !Number.isFinite(stock) || stock < 0 || !Number.isFinite(minimum) || minimum < 0) return alert('Check material number, item name, and stock values.')
  if (store.itemList.some(i => String(i.material_no || '').trim().toUpperCase() === material && i.id !== form.value.id)) return alert('This Material No already exists.')
  const data = { brand: String(form.value.brand || 'NIKE').trim().toUpperCase() === 'JORDAN' ? 'JORDAN' : 'NIKE', material_no: material, nama_id: name, nama_cn: form.value.nama_cn.trim().toUpperCase(), aliases: String(form.value.aliases || '').split(/[;,]/).map(x => x.trim().toUpperCase()).filter(Boolean), category: String(form.value.category || 'CARTON').trim().toUpperCase(), area: normalizeArea(form.value.area), uom: String(form.value.uom || 'PCS').trim().toUpperCase(), stok: stock, min_stock: minimum, foto_url: form.value.foto_url.trim(), updated_at: Date.now() }
  saving.value = true
  let reservedKey = ''
  let reservationCreated = false
  const itemUid = form.value.id || push(dbRef(db, 'items')).key
  const oldMaterial = form.value.id ? String(store.items[form.value.id]?.material_no || '').trim().toUpperCase() : ''
  try {
    const reservation = await reserveMaterialNo(material, itemUid)
    reservedKey = reservation.key
    reservationCreated = reservation.created
    const changes = { ['items/' + itemUid]: { ...data, ...(form.value.id ? {} : { created_at: Date.now() }) }, ['material_no_index/' + reservedKey]: itemUid }
    if (oldMaterial && oldMaterial !== material) changes['material_no_index/' + materialIndexKey(oldMaterial)] = null
    await update(dbRef(db), changes)
    showForm.value = false
    resetForm()
  } catch (error) {
    if (reservedKey && reservationCreated) {
      await runTransaction(dbRef(db, 'material_no_index/' + reservedKey), current => current === itemUid ? null : current, { applyLocally: false }).catch(() => {})
    }
    alert('Unable to save item: ' + error.message)
  }
  finally { saving.value = false }
}
async function deleteItem(item) {
  if (!auth.isStockController || saving.value) return
  const linkedPlans = store.planList.filter(p => p.item_uid === item.id)
  const planIds = new Set(linkedPlans.map(p => p.id))
  const linkedTransactions = store.transactionList.filter(t => t.item_uid === item.id || (t.plan_id && planIds.has(t.plan_id)))
  const linkedBalances = Object.entries(store.balances || {}).filter(([key, balance]) =>
    key.endsWith('__' + item.id) || balance?.item_uid === item.id
  )
  const summary = 'Delete item ' + (item.material_no || item.id) + '?\\n' +
    linkedPlans.length + ' linked Supply Plan(s) and ' + linkedBalances.length + ' active balance(s) will be removed.\\n' +
    linkedTransactions.length + ' transaction(s) will be retained as archived audit records with their original item and plan details.\\n\\n' +
    'This action cannot be undone.'
  if (!confirm(summary)) return
  saving.value = true
  try {
    const now = Date.now()
    const changes = { ['items/' + item.id]: null, ['material_no_index/' + materialIndexKey(item.material_no)]: null }
    for (const plan of linkedPlans) changes['supply_plans/' + plan.id] = null
    for (const [key] of linkedBalances) changes['balances/' + key] = null
    for (const tx of linkedTransactions) {
      const plan = linkedPlans.find(p => p.id === tx.plan_id) || {}
      const base = 'transactions/' + tx.id + '/'
      changes[base + 'deleted_item_uid'] = item.id
      changes[base + 'brand'] = tx.brand || item.brand || 'NIKE'
      changes[base + 'item_uid'] = null
      changes[base + 'item_name'] = tx.item_name || item.nama_id || ''
      changes[base + 'material_no'] = tx.material_no || item.material_no || ''
      changes[base + 'foto_url'] = tx.foto_url || item.foto_url || ''
      changes[base + 'uom'] = tx.uom || item.uom || ''
      changes[base + 'erp_code'] = tx.erp_code || plan.erp_code || ''
      changes[base + 'plan_reference'] = tx.plan_reference || plan.plan_reference || ''
      changes[base + 'work_no'] = tx.work_no || plan.work_no || ''
      changes[base + 'destination'] = tx.destination || plan.destination || ''
      changes[base + 'archived_item'] = true
      changes[base + 'archived_at'] = now
    }
    await update(dbRef(db), changes)
    selected.value = null
    showForm.value = false
    alert('Item deleted. Linked plans and active balances were removed; transaction history was preserved as archived audit records.')
  } catch (error) { alert('Unable to delete item and archive its history: ' + error.message) }
  finally { saving.value = false }
}
function editItem(item) {
  form.value = { ...item, area: normalizeArea(item.area), brand: item.brand || 'NIKE', aliases: (item.aliases || []).join('; '), id: item.id }
  selected.value = null
  showForm.value = true
}

async function uploadItemPhoto(event) {
  const file=event.target.files?.[0]
  if(!file)return
  if(!file.type.startsWith('image/')||file.size>25*1024*1024){alert('Choose an image up to 25 MB.');return}
  if(!CLOUDINARY_CONFIG?.cloudName||!CLOUDINARY_CONFIG?.uploadPreset){alert('Cloudinary configuration is incomplete.');return}
  photoBusy.value=true
  try{
    const bitmap=await createImageBitmap(file)
    const scale=Math.min(1,900/Math.max(bitmap.width,bitmap.height))
    const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale))
    const ctx=canvas.getContext('2d');if(!ctx)throw new Error('Image processing is unavailable in this browser.');ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close?.()
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',0.72))
    if(!blob)throw new Error('Photo compression failed.')
    const body=new FormData();body.append('file',blob,'item.jpg');body.append('upload_preset',CLOUDINARY_CONFIG.uploadPreset)
    const res=await fetch('https://api.cloudinary.com/v1_1/'+CLOUDINARY_CONFIG.cloudName+'/image/upload',{method:'POST',body})
    const data=await res.json();if(!res.ok||!data.secure_url)throw new Error(data.error?.message||'Upload failed.')
    form.value.foto_url=data.secure_url
  }catch(e){alert('Item photo upload failed: '+e.message)}finally{photoBusy.value=false;event.target.value=''}
}
function exportItems(){
 if(!auth.isTeamLeader)return
 const rows=store.itemList.map(i=>({ITEM_UID:i.id,BRAND:i.brand || 'NIKE',MATERIAL_NO:i.material_no,NAMA_LAIN:(i.aliases||[]).join('; '),CATEGORY:i.category,ITEM_NAME:i.nama_id,NAMA_CN:i.nama_cn,AREA:i.area,LOCATION:itemLocationText(i),UOM:i.uom,STOCK:i.stok,MIN_STOCK:i.min_stock,FOTO_URL:i.foto_url}))
 const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(rows),'ITEM_MASTER');XLSX.writeFile(wb,'ITEM_MASTER_WMS_'+new Date().toISOString().slice(0,10)+'.xlsx')
}
function downloadTemplate(){
 if(!auth.isTeamLeader)return
 const rows=[{ITEM_UID:'',BRAND:'NIKE',MATERIAL_NO:'NKG0600236',NAMA_LAIN:'',CATEGORY:'CARTON',ITEM_NAME:'SAMPLE MATERIAL',NAMA_CN:'',AREA:'K1',LOCATION:'RACK A',UOM:'PCS',STOCK:0,MIN_STOCK:0,FOTO_URL:''}]
 const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(rows),'ITEM_TEMPLATE');XLSX.writeFile(wb,'WMS_ITEM_MASTER_TEMPLATE.xlsx')
}
async function rebuildMaterialIndex() {
 if (!auth.isStockController || importing.value) return
 const materials = new Map()
 const duplicates = []
 for (const item of store.itemList) {
  const material = String(item.material_no || '').trim().toUpperCase()
  if (!material) { duplicates.push('Item '+item.id+' has no MATERIAL_NO'); continue }
  if (materials.has(material) && materials.get(material) !== item.id) duplicates.push(material+' is used by '+materials.get(material)+' and '+item.id)
  else materials.set(material, item.id)
 }
 if (duplicates.length) return alert('Index migration stopped. Resolve duplicate or empty Material No values first:\n'+duplicates.slice(0,15).join('\n'))
 if (!confirm('Build / verify the unique Material No index for all '+materials.size+' existing materials? No item records will be changed or deleted.')) return
 importing.value = true
 const created = []
 try {
  for (const [material, uid] of materials) {
   const reservation = await reserveMaterialNo(material, uid)
   if (reservation.created) created.push({ key: reservation.key, uid })
  }
  alert('Material No index verified for '+materials.size+' existing materials.')
 } catch (error) {
  for (const entry of created) await runTransaction(dbRef(db,'material_no_index/'+entry.key), value => value === entry.uid ? null : value, { applyLocally:false }).catch(() => {})
  alert('Material No index migration stopped: '+error.message)
 } finally { importing.value = false }
}
async function importItems(event){
 const file=event.target.files?.[0]
 if(!file)return
 if(!auth.isTeamLeader||importing.value)return
 importing.value=true
 try{
  const wb=XLSX.read(await file.arrayBuffer(),{type:'array',cellDates:false})
  const sheet=wb.Sheets[wb.SheetNames[0]]
  const rows=XLSX.utils.sheet_to_json(sheet,{defval:'',raw:true})
  if(!rows.length)throw new Error('The selected worksheet is empty.')

  const normalizeHeader=value=>String(value??'').trim().toUpperCase().replace(/[\s_.\-/()]+/g,'').replace(/[^A-Z0-9]/g,'')
  const isBlank=value=>value===null||value===undefined||String(value).trim()===''
  const parseImportNumber=value=>{
   if(isBlank(value))return null
   if(typeof value==='number')return Number.isFinite(value)?value:null
   let raw=String(value).trim().replace(/\s/g,'')
   if(raw.includes(',')&&raw.includes('.')){
    raw=raw.lastIndexOf(',')>raw.lastIndexOf('.')?raw.replace(/\./g,'').replace(',','.'):raw.replace(/,/g,'')
   }else if(raw.includes(',')){
    raw=raw.replace(',','.')
   }else if(/^[-+]?\d{1,3}(\.\d{3})+$/.test(raw)){
    raw=raw.replace(/\./g,'')
   }
   const number=Number(raw)
   return Number.isFinite(number)?number:null
  }
  const existingItems=store.items||{}
  const existingByMaterial=new Map(store.itemList.map(item=>[String(item.material_no||'').trim().toUpperCase(),item]))
  const updates={}
  const seen=new Set()
  const errors=[]

  rows.forEach((row,index)=>{
   try{
    const get=(...names)=>{
     const wanted=new Set(names.map(normalizeHeader))
     const key=Object.keys(row).find(header=>wanted.has(normalizeHeader(header)))
     return key===undefined?'':row[key]
    }
    const material=String(get('MATERIAL_NO','MATERIAL NO','MATERIAL NUMBER','NO MATERIAL')).trim().toUpperCase()
    if(!material)throw new Error('MATERIAL_NO is empty')
    if(seen.has(material))throw new Error('Duplicate MATERIAL_NO in this file')
    seen.add(material)

    const matched=existingByMaterial.get(material)
    const suppliedUid=String(get('ITEM_UID','UID')).trim()
    let uid=matched?.id||suppliedUid
    if(!uid)uid=push(dbRef(db,'items')).key
    const uidRecord=existingItems[uid]
    if(uidRecord&&String(uidRecord.material_no||'').trim().toUpperCase()!==material){
     if(matched)uid=matched.id
     else uid=push(dbRef(db,'items')).key
    }
    const prior=existingItems[uid]||matched||{}
    const itemName=String(get('ITEM_NAME','NAMA_ID','NAMA')||prior.nama_id||'').trim().toUpperCase()
    if(!itemName)throw new Error('ITEM_NAME is empty')

    const stockRaw=get('STOCK','STOK','CURRENT STOCK','JUMLAH STOK','JUMLAH STOCK','QTY STOCK','STOCK QTY','ON HAND')
    const minRaw=get('MIN_STOCK','MINIMUM_STOCK','MIN STOCK','MINIMUM STOCK','STOK MINIMUM')
    const stock=isBlank(stockRaw)?Number(prior.stok??0):parseImportNumber(stockRaw)
    const minimum=isBlank(minRaw)?Number(prior.min_stock??0):parseImportNumber(minRaw)
    if(!Number.isFinite(stock)||stock<0)throw new Error('STOCK must be a non-negative number')
    if(!Number.isFinite(minimum)||minimum<0)throw new Error('MIN_STOCK must be a non-negative number')

    const areaInput=String(get('AREA','WAREHOUSE AREA','BUILDING','WAREHOUSE')||prior.area||'K1').trim().toUpperCase().replace(/[_-]+/g,' ').replace(/\s+/g,' ')
    const areaMap={
     'K1':'K1','K1 BUILDING':'K1','BUILDING K1':'K1','WAREHOUSE K1':'K1',
     'H':'H2','H2':'H2','H BUILDING':'H2','BUILDING H':'H2','BUILDING H2':'H2','WAREHOUSE H2':'H2'
    }
    const normalizedArea=areaMap[areaInput]
    if(!normalizedArea)throw new Error('AREA "'+areaInput+'" is invalid. Use K1 or H2.')

    const uom=String(get('UOM','UNIT','UNIT OF MEASURE')||prior.uom||'PCS').trim().toUpperCase()
    if(!uom)throw new Error('UOM is empty')
    const aliasesRaw=get('NAMA_LAIN','ALIASES','OTHER_NAMES')
    const aliases=isBlank(aliasesRaw)?(prior.aliases||[]):String(aliasesRaw).split(/[;,]/).map(value=>value.trim().toUpperCase()).filter(Boolean)
    const brand=String(get('BRAND')||prior.brand||'NIKE').trim().toUpperCase()==='JORDAN'?'JORDAN':'NIKE'
    const category=String(get('CATEGORY')||prior.category||'CARTON').trim().toUpperCase()
    const namaCn=String(get('NAMA_CN')||prior.nama_cn||'').trim().toUpperCase()
    const fotoUrl=String(get('FOTO_URL')||prior.foto_url||'').trim()

    updates[uid]={
     ...prior,
     brand,
     material_no:material,
     aliases,
     category,
     nama_id:itemName,
     nama_cn:namaCn,
     area:normalizedArea,
     uom,
     stok:stock,
     min_stock:minimum,
     foto_url:fotoUrl,
     updated_at:Date.now(),
     created_at:prior.created_at||Date.now()
    }
   }catch(error){
    errors.push('Row '+(index+2)+': '+error.message)
   }
  })

  if(errors.length)throw new Error('Import cancelled. Fix these rows first:\n'+errors.slice(0,12).join('\n')+(errors.length>12?'\n…and '+(errors.length-12)+' more errors.':''))
  const count=Object.keys(updates).length
  if(!count)throw new Error('No valid item rows found. Check the worksheet headers.')
  if(!confirm('Import '+count+' item records? Existing materials will be updated by MATERIAL_NO. No records will be deleted.'))return

  // Keep the multi-location update at the database root so Firebase evaluates
  // the per-item write and validation rules for each items/<uid> record.
  const paths={}
  for(const [uid,data] of Object.entries(updates))paths['items/'+uid]=data
  const reservedIndexes = []
  try {
   for (const [uid, data] of Object.entries(updates)) {
    const reservation = await reserveMaterialNo(data.material_no, uid)
    reservedIndexes.push({ ...reservation, uid })
    paths['material_no_index/' + reservation.key] = uid
   }
   await update(dbRef(db),paths)
  } catch (writeError) {
   for (const entry of reservedIndexes.filter(entry => entry.created)) {
    await runTransaction(dbRef(db,'material_no_index/'+entry.key), value => value === entry.uid ? null : value, { applyLocally:false }).catch(() => {})
   }
   throw writeError
  }
  alert(count+' item records imported successfully.\nExisting records were matched by MATERIAL_NO; H2 was saved as H2.')
 }catch(error){
  const message=String(error?.message||error)
  const permissionHint=message.includes('PERMISSION_DENIED')
   ? '\n\nFirebase Rules rejected this import. Verify that you are signed in as manoramasnif@gmail.com, that items/$itemId allows writes for this account, and that its area validation accepts both K1 and H2 (not only K1 and H). Do not remove validation rules blindly; check whether an items/.validate rule conflicts with the imported item structure.'
   : ''
  alert('Import failed: '+message+permissionHint)
 }finally{
  importing.value=false
  event.target.value=''
 }
}

</script>

<template>
  <section class="panel">
    <div class="panel-head"><div><p class="eyebrow">INVENTORY FOUNDATION</p><h3>Item Master</h3></div><div v-if="auth.isTeamLeader" class="flex items-center gap-2 flex-wrap"><button v-if="auth.isStockController" class="btn btn-light" :disabled="importing" @click="rebuildMaterialIndex">Build / Verify Index</button><button class="btn btn-light" @click="downloadTemplate">Excel Template</button><button class="btn btn-light" @click="importInput?.click()">{{importing ? "Importing…" : "Import Excel"}}</button><input ref="importInput" type="file" accept=".xlsx,.xls,.csv" class="hidden" @change="importItems"><button class="btn btn-light" @click="exportItems">Export Excel</button><button class="btn btn-primary" @click="resetForm(); showForm=!showForm">＋ Add Item</button></div></div>
    <div class="toolbar wrap"><input v-model="query" class="field search-field" placeholder="Search material, item, alias, location…"><select v-model="brandFilter" class="field"><option value="ALL">All Brands</option><option value="NIKE">Nike</option><option value="JORDAN">Jordan</option></select><select v-model="area" class="field"><option value="ALL">All Buildings</option><option value="K1">Building K1</option><option value="H2">Building H2</option></select><select v-model="categoryFilter" class="field"><option value="ALL">All Categories</option><option v-for="category in categoryOptions" :key="category" :value="category">{{category}}</option></select><select v-model="stockFilter" class="field"><option value="ALL">All Stock Status</option><option value="LOW">Low / Minimum</option><option value="AVAILABLE">Above Minimum</option></select><button type="button" class="btn btn-light" @click="resetFilters">Reset</button><span class="subtle">{{filtered.length}} / {{store.itemList.length}} items</span></div>
    <form v-if="showForm && auth.isTeamLeader" class="form-grid mt-4" @submit.prevent="save">
      <label>Brand<select v-model="form.brand" class="field"><option value="NIKE">NIKE</option><option value="JORDAN">JORDAN</option></select></label>
      <label>Material No<input v-model="form.material_no" class="field" required></label>
      <label>Item Name<input v-model="form.nama_id" class="field" required></label>
      <label>Chinese Name<input v-model="form.nama_cn" class="field"></label>
      <label>Category<input v-model="form.category" class="field" list="itemCategories"><datalist id="itemCategories"><option v-for="v in categoryOptions" :key="v" :value="v"></option></datalist></label>
      <label>Other Names (separate with ;)<input v-model="form.aliases" class="field"></label>
      
      <label>Warehouse Area<select v-model="form.area" class="field"><option value="K1">Building K1</option><option value="H2">Building H2</option></select></label>
      <label>Unit of Measure<input v-model="form.uom" class="field" list="itemUoms" required><datalist id="itemUoms"><option v-for="v in uomOptions" :key="v" :value="v"></option></datalist></label>
      <label>Current Stock<input  :value="$fmtNumber(form.stok)" @input="form.stok=$parseNumber($event.target.value)" @blur="$event.target.value=$fmtNumber(form.stok)" type="text" inputmode="decimal" class="field"></label>
      <label>Minimum Stock Alert<input  :value="$fmtNumber(form.min_stock)" @input="form.min_stock=$parseNumber($event.target.value)" @blur="$event.target.value=$fmtNumber(form.min_stock)" type="text" inputmode="decimal" class="field"></label>
      <label>Photo URL<input v-model="form.foto_url" type="url" class="field" placeholder="Cloudinary URL"></label><label>Upload Item Photo<input type="file" accept="image/*" class="field" :disabled="photoBusy" @change="uploadItemPhoto"><small class="subtle">{{photoBusy ? "Compressing and uploading…" : "Photo is compressed before Cloudinary upload."}}</small></label>
      <div class="span-all"><button class="btn btn-primary" :disabled="saving">{{saving ? 'Saving…' : (form.id ? 'Update Item' : 'Save Item')}}</button><button type="button" class="btn btn-light ml-2" @click="showForm=false; resetForm()">Cancel</button></div>
    </form>
    <div class="table-scroll mt-4"><table><thead><tr><th>Photo</th><th>Brand</th><th>Material No</th><th>Item Name</th><th>Category</th><th>Area</th><th>Item Location / Block</th><th>Stock</th><th>Min. Stock</th><th>UoM</th><th>Action</th></tr></thead>
      <tbody><tr v-for="i in filtered" :key="i.id" class="cursor-pointer" @click="openItem(i)"><td><img v-if="i.foto_url" :src="i.foto_url" class="item-photo" alt="Material"><span v-else>—</span></td><td><span class="brand-label" :class="(i.brand || 'NIKE') === 'JORDAN' ? 'brand-jordan' : 'brand-nike'">{{i.brand || 'NIKE'}}</span></td><td>{{i.material_no}}</td><td class="item-name-cell">{{i.nama_id || '—'}}</td><td>{{i.category || '—'}}</td><td>{{normalizeArea(i.area) === 'H2' ? 'Building H2' : 'Building K1'}}</td><td class="item-location-cell">{{itemLocationText(i)}}</td><td>{{$fmtNumber(i.stok ?? 0)}}</td><td>{{$fmtNumber(i.min_stock || 0)}}</td><td>{{i.uom}}</td><td><button v-if="auth.isTeamLeader" class="btn btn-light" @click.stop="editItem(i)">Edit</button><button v-if="auth.isTeamLeader" class="btn btn-light ml-1" @click.stop="deleteItem(i)">Delete</button><button class="btn btn-light ml-1" @click.stop="openItem(i)">Details</button></td></tr><tr v-if="!filtered.length"><td colspan="11" class="empty-state">No materials found.</td></tr></tbody>
    </table></div>
  </section>
  <div v-if="selectedItem" class="modal-backdrop item-modal-backdrop" @click.self="selected=null">
    <section class="panel item-detail-panel item-detail-redesign unified-detail-modal" role="dialog" aria-modal="true" aria-label="Item Master Detail">
      <div class="item-detail-topbar"><div><p class="eyebrow">ITEM MASTER / INVENTORY PROFILE</p><h3>Item Master Detail</h3><span class="item-detail-code">{{selectedItem.material_no}}</span></div><div class="item-detail-actions"><button v-if="auth.isTeamLeader" class="btn btn-danger" type="button" @click="deleteItem(selectedItem)">Delete Item</button><button v-if="auth.isTeamLeader" class="btn btn-primary" type="button" @click="editItem(selected)">Edit Item</button><button class="btn btn-light" type="button" @click="selected=null">Close</button></div></div>
      <div class="item-profile-hero">
        <div class="item-profile-visual"><img v-if="selectedItem.foto_url" :src="selectedItem.foto_url" :alt="selectedItem.nama_id || 'Item photo'"><div v-else class="item-profile-no-photo"><span>NO PHOTO</span></div></div>
        <div class="item-profile-summary"><span class="item-profile-kicker">{{selectedItem.category || 'MATERIAL ITEM'}}</span><span class="brand-label item-brand-label" :class="(selectedItem.brand || 'NIKE') === 'JORDAN' ? 'brand-jordan' : 'brand-nike'">{{selectedItem.brand || 'NIKE'}}</span><h4>{{selectedItem.nama_id || 'Unnamed Item'}}</h4><p v-if="selectedItem.nama_cn" class="item-profile-cn">{{selectedItem.nama_cn}}</p><div class="item-profile-tags"><span>{{normalizeArea(selectedItem.area) === 'H2' ? 'BUILDING H2' : 'BUILDING K1'}}</span><span>{{selectedItem.uom || 'UNIT'}}</span></div><div class="item-stock-highlight"><div><small>CURRENT STOCK</small><strong>{{$fmtNumber(selectedItem.stok ?? 0)}} <em>{{selectedItem.uom || ''}}</em></strong></div><div><small>MINIMUM STOCK</small><strong>{{$fmtNumber(selectedItem.min_stock ?? 0)}} <em>{{selectedItem.uom || ''}}</em></strong></div><span class="item-stock-state" :class="Number(selectedItem.stok||0)<=Number(selectedItem.min_stock||0)?'is-low':'is-safe'">{{Number(selectedItem.stok||0)<=Number(selectedItem.min_stock||0)?'LOW STOCK':'STOCK HEALTHY'}}</span></div></div>
      </div>
      <div class="item-detail-section-heading"><div><p class="eyebrow">ITEM SPECIFICATION</p><h4>Basic Information</h4></div></div>
      <div class="item-spec-grid">
        <article class="item-spec-card"><span>Chinese Name</span><strong>{{selectedItem.nama_cn || '—'}}</strong></article>
        <article class="item-spec-card"><span>Category</span><strong>{{selectedItem.category || '—'}}</strong></article>
        <article class="item-spec-card"><span>Other Names</span><strong>{{(selectedItem.aliases || []).join(', ') || '—'}}</strong></article>
        <article class="item-spec-card"><span>Warehouse Area</span><strong>{{normalizeArea(selectedItem.area) === 'H2' ? 'Building H2' : 'Building K1'}}</strong></article>
        <article class="item-spec-card item-storage-spec-card"><span>Storage Location</span><div v-if="selectedItemLocations.length" class="item-storage-location-list"><div v-for="location in selectedItemLocations" :key="location.id" class="item-storage-location-row"><strong>{{location.code}}</strong><span v-if="location.registered" class="item-location-building">{{location.building}}</span><span v-else class="item-location-warning">BLOCK NOT REGISTERED</span><small>QTY: {{$fmtNumber(location.qty)}} {{selectedItem.uom || ''}}</small><span v-if="location.registered && !location.areaMatch" class="item-location-warning">BUILDING DOES NOT MATCH ITEM AREA</span></div></div><strong v-else class="item-location-empty">NO LOCATION ASSIGNED — CHECK WAREHOUSE MAP</strong></article>
      </div>
      <section class="item-history-section"><div class="item-detail-section-heading"><div><p class="eyebrow">AUDIT TRAIL</p><h4>Transaction History</h4></div><span class="count-pill">{{$fmtNumber(itemHistory.length)}} records</span></div><div class="table-scroll"><table><thead><tr><th>Date &amp; Time</th><th>Work Note No.</th><th>Movement</th><th>Quantity</th><th>Operator</th></tr></thead><tbody><tr v-for="t in visibleItemHistory" :key="t.id"><td>{{transactionDate(t.timestamp ?? t.at)}}</td><td>{{t.work_no || t.reference || '—'}}</td><td>{{t.type || '—'}}</td><td>{{$fmtNumber(t.qty ?? '—')}} {{t.uom || selectedItem.uom}}</td><td>{{String(t.operator || '—').toUpperCase()}}</td></tr><tr v-if="!itemHistory.length"><td colspan="5" class="empty-state">No item transactions recorded.</td></tr></tbody></table></div><div v-if="itemHistory.length > itemHistoryPageSize" class="toolbar justify-between mt-3"><span class="subtle">Showing {{(itemHistoryPage-1)*itemHistoryPageSize+1}}–{{Math.min(itemHistoryPage*itemHistoryPageSize,itemHistory.length)}} of {{$fmtNumber(itemHistory.length)}} transactions</span><div class="flex gap-2"><button type="button" class="btn btn-light" :disabled="itemHistoryPage===1" @click="itemHistoryPage--">Previous</button><button type="button" class="btn btn-light" :disabled="itemHistoryPage>=itemHistoryPageCount" @click="itemHistoryPage++">Next</button></div></div></section>
    </section>
  </div>
</template>