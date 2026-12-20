<script setup>
import { computed, ref, watch } from 'vue'
import { push, ref as dbRef, update } from 'firebase/database'
import { db } from '../services/firebase'
import { useAuthStore } from '../stores/auth'
import { useWarehouseStore } from '../stores/warehouse'
import MaterialSearchSelect from '../components/MaterialSearchSelect.vue'

const auth=useAuthStore(), store=useWarehouseStore()
const building=ref('K1'), search=ref(''), showBlockForm=ref(false), editing=ref(null)
const blockCode=ref(''), blockName=ref(''), blockCatatan=ref(''), busy=ref(false)
const selectedBlock=ref(null), allocationMaterial=ref(''), allocationQty=ref(null)
const isController=computed(()=>auth.isStockController)
const legacyMigrationDone=ref(false)
// One-way, idempotent migration: copy legacy block_stock quantities into
// items/<itemId>/locations/<blockId>. Legacy data is deliberately retained
// until the new structure has been verified in production.
watch(()=>store.loading,async loading=>{
 if(loading||legacyMigrationDone.value||!isController.value)return
 legacyMigrationDone.value=true
 const blocks=store.warehouse_blocks||{}, legacy=store.block_stock||{}, changes={}
 const resolveId=key=>{
  if(store.items?.[key])return key
  const normalized=String(key||'').trim().toUpperCase()
  return store.itemList.find(item=>[item.id,item.material_no,item.item_uid,item.uid].some(value=>String(value||'').trim().toUpperCase()===normalized))?.id||null
 }
 const add=(blockId,itemKey,value)=>{
  if(!blocks[blockId])return
  const itemId=resolveId(itemKey),qty=Number(value?.qty??value?.quantity??value?.allocated_qty??value?.stock??value)
  if(!itemId||!Number.isFinite(qty)||qty<=0)return
  const current=Number(store.items?.[itemId]?.locations?.[blockId]?.qty??store.items?.[itemId]?.locations?.[blockId]??0)
  if(current!==qty)changes['items/'+itemId+'/locations/'+blockId]=qty
 }
 for(const [outerKey,records] of Object.entries(legacy)){
  if(!records||typeof records!=='object')continue
  const nested=records.items||records.allocations||records.stock||records
  if(blocks[outerKey]){
   for(const [itemKey,value] of Object.entries(nested))if(!['items','allocations','stock','updated_at'].includes(itemKey))add(outerKey,itemKey,value)
  }else{
   for(const [blockId,value] of Object.entries(nested))add(blockId,outerKey,value)
  }
 }
 if(!Object.keys(changes).length)return
 try{await update(dbRef(db),changes);console.info('Legacy warehouse allocations migrated into Material Master locations:',Object.keys(changes).length)}
 catch(error){legacyMigrationDone.value=false;console.warn('Legacy warehouse allocation migration failed:',error.message);alert('Warehouse allocation migration failed: '+error.message+'. Check Firebase Rules for write access to items/<itemId>/locations.')}
},{immediate:true})
// Normalize legacy keys and allocation layouts while keeping Material Master as the
// only source of material descriptions and stock totals.
const normalizeBuilding = value => {
 const key=String(value||'K1').trim().toUpperCase().replace(/\s+/g,'')
 return key==='H2'||key==='H'?'H2':key==='K1'?'K1':key
}
function resolveMasterMaterial(itemKey) {
 const key=String(itemKey||'').trim()
 if(!key)return null
 const direct=store.items?.[key]
 if(direct)return {...direct,id:key}
 const normalized=key.toUpperCase()
 return store.itemList.find(item=>[item.id,item.material_no,item.item_uid,item.uid].some(value=>String(value||'').trim().toUpperCase()===normalized))||null
}
function quantityValue(value) {
 if(value&&typeof value==='object')return Number(value.qty??value.quantity??value.allocated_qty??value.stock??0)||0
 return Number(value)||0
}
// Read all active allocations directly from Material Master records.
const normalizedAllocations=computed(()=>store.itemList.flatMap(item=>
 Object.entries(item.locations||{}).map(([blockId,value])=>({blockId,itemKey:item.id,qty:quantityValue(value)}))
  .filter(entry=>entry.qty>0)
))
const blocks=computed(()=>Object.entries(store.warehouse_blocks||{}).map(([id,b])=>({id,...b})).filter(b=>normalizeBuilding(b.building)===building.value).sort((a,b)=>(a.sort_order||0)-(b.sort_order||0)||String(a.code||'').localeCompare(String(b.code||''),undefined,{numeric:true})))
const items=computed(()=>store.itemList.filter(i=>{
 const category=String(i.category||'').toUpperCase()
 const isPackaging=['CARTON','INNER BOX'].includes(category)
 return building.value==='K1'?isPackaging:!isPackaging
}).filter(i=>[i.material_no,i.nama_id,i.brand].join(' ').toLowerCase().includes(search.value.trim().toLowerCase())).sort((a,b)=>String(a.material_no||'').localeCompare(String(b.material_no||''),undefined,{numeric:true})))
const blockRows=computed(()=>blocks.value.map(block=>{
 const lines=normalizedAllocations.value.filter(entry=>entry.blockId===block.id).map(entry=>({itemId:entry.itemKey,qty:entry.qty,item:resolveMasterMaterial(entry.itemKey)})).filter(x=>x.item)
 return {...block,lines,total:lines.reduce((sum,x)=>sum+x.qty,0),itemCount:lines.length}
}))
const selectedRows=computed(()=>selectedBlock.value?blockRows.value.find(b=>b.id===selectedBlock.value.id):null)
const allocatedByMaterial=computed(()=>{
 const result={}
 for(const entry of normalizedAllocations.value){
  const item=resolveMasterMaterial(entry.itemKey)
  if(item)result[item.id]=(result[item.id]||0)+entry.qty
 }
 return result
})
const availableMaterials=computed(()=>items.value.map(i=>({...i,allocated:allocatedByMaterial.value[i.id]||0,available:Math.max(0,Number(i.stok||0)-(allocatedByMaterial.value[i.id]||0))})).filter(i=>i.available>0))
const totalDitempatkan=computed(()=>blockRows.value.reduce((sum,b)=>sum+b.total,0))
const totalUnallocated=computed(()=>items.value.reduce((sum,i)=>sum+Math.max(0,Number(i.stok||0)-(allocatedByMaterial.value[i.id]||0)),0))
function resetBlock(){blockCode.value='';blockName.value='';blockCatatan.value='';editing.value=null}
function openCreate(){resetBlock();showBlockForm.value=true}
function openEdit(block){editing.value=block;blockCode.value=block.code||'';blockName.value=block.name||'';blockCatatan.value=block.notes||'';showBlockForm.value=true}
async function saveBlock(){
 if(!isController.value||busy.value)return
 const code=blockCode.value.trim().toUpperCase().replace(/\s+/g,'-')
 if(!code)return alert('Enter a block code.')
 if(blocks.value.some(b=>String(b.code).toUpperCase()===code&&b.id!==editing.value?.id))return alert('This block code already exists in this building.')
 busy.value=true
 try{
  const now=Date.now()
  if(editing.value) await update(dbRef(db,'warehouse_blocks/'+editing.value.id),{code,name:blockName.value.trim().toUpperCase(),notes:blockCatatan.value.trim(),building:normalizeBuilding(building.value),updated_at:now})
  else {const next=push(dbRef(db,'warehouse_blocks'));await update(dbRef(db),{['warehouse_blocks/'+next.key]:{code,name:blockName.value.trim().toUpperCase(),notes:blockCatatan.value.trim(),building:normalizeBuilding(building.value),sort_order:blocks.value.length,created_at:now,updated_at:now}})}
  showBlockForm.value=false;resetBlock()
 }catch(e){alert('Unable to save block: '+e.message)}finally{busy.value=false}
}
async function deleteBlock(block){
 if(!isController.value||busy.value)return
 const hasStock=normalizedAllocations.value.some(entry=>entry.blockId===block.id&&entry.qty>0)
 if(hasStock)return alert('This block still contains allocated stock. Move or remove its item quantities before deleting the block.')
 if(!confirm('Delete block '+block.code+'? This cannot be undone.'))return
 busy.value=true
 try{await update(dbRef(db),{['warehouse_blocks/'+block.id]:null});if(selectedBlock.value?.id===block.id)selectedBlock.value=null}
 catch(e){alert('Unable to delete block: '+e.message)}finally{busy.value=false}
}
async function saveAllocation(){
 if(!isController.value||!selectedBlock.value||busy.value)return
 const item=resolveMasterMaterial(allocationMaterial.value),qty=Number(allocationQty.value)
 if(!item||!item.id||!store.items?.[item.id])return alert('Cannot allocate stock: the selected material is not linked to a valid Material Master record. Refresh Material Master data and select the material again.')
  if(!Number.isFinite(qty)||qty<=0)return alert('Select an item and enter a quantity greater than zero.')
 const category=String(item.category||'').toUpperCase(),packaging=['CARTON','INNER BOX'].includes(category)
 if((building.value==='K1')!==packaging)return alert(building.value==='K1'?'Building K1 is reserved for CARTON and INNER BOX items.':'Building H2 is reserved for other item categories.')
 const old=normalizedAllocations.value.filter(entry=>entry.blockId===selectedBlock.value.id&&resolveMasterMaterial(entry.itemKey)?.id===item.id).reduce((sum,entry)=>sum+entry.qty,0)
 const other=Number(allocatedByMaterial.value[item.id]||0)-old
 if(other+qty>Number(item.stok||0))return alert('Ditempatkan quantity cannot exceed Material Master stock. Tersedia to allocate: '+(Number(item.stok||0)-other).toLocaleString('id-ID')+'.')
 busy.value=true
 try{await update(dbRef(db,'items/'+item.id+'/locations'),{[selectedBlock.value.id]:qty});allocationMaterial.value='';allocationQty.value=null}
 catch(e){alert('Unable to save item location in Material Master: '+e.message+'\\n\\nCheck Firebase Rules for items/$itemId/locations/$blockId and confirm you are signed in as manoramasnif@gmail.com.')}finally{busy.value=false}
}
async function removeAllocation(itemId){
 if(!isController.value||!selectedBlock.value||busy.value)return
 if(!confirm('Remove this item quantity from the block? Material Master total stock will remain unchanged and become unallocated.'))return
 busy.value=true
 try{await update(dbRef(db,'items/'+itemId+'/locations'),{[selectedBlock.value.id]:null})}
 catch(e){alert('Unable to remove block allocation: '+e.message)}finally{busy.value=false}
}
async function moveBlock(block,direction){
 if(!isController.value||busy.value)return
 const index=blocks.value.findIndex(b=>b.id===block.id),target=blocks.value[index+direction]
 if(index<0||!target)return
 busy.value=true
 try{await update(dbRef(db),{['warehouse_blocks/'+block.id+'/sort_order']:target.sort_order??index+direction,['warehouse_blocks/'+target.id+'/sort_order']:block.sort_order??index})}
 catch(e){alert('Unable to reorder blocks: '+e.message)}finally{busy.value=false}
}
</script>

<template>
 <section class="warehouse-map">
  <div class="warehouse-map-hero"><div><p class="eyebrow">OPERASIONAL GUDANG / DAFTAR LOKASI</p><h3>GUDANG<br>PETA<span>.</span></h3><p>Manage storage blocks and track material quantities by building. Block capacity can be added later when the physical limits are confirmed.</p></div><div class="warehouse-map-total"><small>{{building==='K1'?'CARTON & INNER BOX':'ACCESSORIES & SMALL PARTS'}}</small><strong>{{blocks.length}}</strong><span>BLOK TERDAFTAR</span></div></div>
  <div class="warehouse-building-switch"><button :class="{active:building==='K1'}" @click="building='K1';selectedBlock=null;search=''">GEDUNG K1 <small>KARTON / INNER BOX</small></button><button :class="{active:building==='H2'}" @click="building='H2';selectedBlock=null;search=''">GEDUNG H2 <small>MATERIAL LAINNYA</small></button></div>
  <div class="warehouse-kpis"><article><small>BLOK TERDAFTAR</small><strong>{{blocks.length}}</strong></article><article><small>JENIS MATERIAL DALAM BLOK</small><strong>{{blockRows.reduce((n,b)=>n+b.itemCount,0)}}</strong></article><article><small>STOK TERTEMPAT</small><strong>{{$fmtNumber(totalDitempatkan)}}</strong></article><article><small>UNSTOK TERTEMPAT</small><strong>{{$fmtNumber(totalUnallocated)}}</strong></article></div>
  <section class="panel warehouse-block-panel">
   <div class="panel-head"><div><p class="eyebrow">TATA LETAK PENYIMPANAN</p><h3>{{building==='K1'?'Building K1':'Building H2'}} / Daftar Blok</h3><p class="subtle">Pilih blok untuk melihat isi dan jumlah stok.</p></div><button v-if="isController" class="btn btn-primary" @click="openCreate">＋ TAMBAH BLOK</button></div>
   <div v-if="blockRows.length" class="warehouse-block-grid">
    <article v-for="(block,index) in blockRows" :key="block.id" class="warehouse-block-card" :class="{selected:selectedBlock?.id===block.id,empty:!block.itemCount}" @click="selectedBlock=block">
     <div class="warehouse-block-card-head"><span class="warehouse-block-index">{{String(index+1).padStart(2,'0')}}</span><span class="warehouse-block-status">{{block.itemCount?'TERISI':'KOSONG'}}</span><span v-if="isController" class="warehouse-order-actions"><button type="button" title="Move block up" :disabled="index===0" @click.stop="moveBlock(block,-1)">↑</button><button type="button" title="Move block down" :disabled="index===blockRows.length-1" @click.stop="moveBlock(block,1)">↓</button></span></div>
     <strong class="warehouse-block-code">{{block.code}}</strong><span class="warehouse-block-name">{{block.name||'STORAGE BLOCK'}}</span>
     <div class="warehouse-block-stat"><b>{{$fmtNumber(block.total)}}</b><small>UNIT DITEMPATKAN</small></div>
     <div class="warehouse-block-foot"><span>{{block.itemCount}} JENIS MATERIAL</span><span>LIHAT RINCIAN ↗</span></div>
    </article>
   </div>
   <div v-else class="warehouse-empty"><strong>BELUM ADA BLOK TERDAFTAR</strong><span>Create your first block to start mapping {{building==='K1'?'carton and inner box':'material'}} storage.</span><button v-if="isController" class="btn btn-primary" @click="openCreate">BUAT BLOK PERTAMA</button></div>
  </section>
  <section v-if="showBlockForm" class="panel warehouse-editor">
   <div class="panel-head"><div><p class="eyebrow">PENGATURAN BLOK</p><h3>{{editing?'UBAH BLOK':'BUAT BLOK'}}</h3></div><button class="btn btn-light" @click="showBlockForm=false;resetBlock()">BATAL</button></div>
   <form class="form-grid" @submit.prevent="saveBlock"><label>Kode Blok<input v-model="blockCode" class="field" placeholder="A01" required></label><label>Nama Blok<input v-model="blockName" class="field" placeholder="NORTH STORAGE"></label><label class="span-all">Catatan<input v-model="blockCatatan" class="field" placeholder="Optional description"></label><div class="span-all"><button class="btn btn-primary" :disabled="busy">{{busy?'MENYIMPAN…':editing?'PERBARUI BLOK':'SIMPAN BLOK'}}</button></div></form>
  </section>
  <section v-if="selectedRows" class="panel warehouse-detail">
   <div class="panel-head"><div><p class="eyebrow">ISI BLOK / {{building==='K1'?'GEDUNG K1':'GEDUNG H2'}}</p><h3>{{selectedRows.code}} <span v-if="selectedRows.name">/ {{selectedRows.name}}</span></h3><p class="subtle">{{selectedRows.notes||'No additional block notes.'}}</p></div><div class="warehouse-detail-actions"><button v-if="isController" class="btn btn-light" @click="openEdit(selectedRows)">UBAH BLOK</button><button v-if="isController" class="btn btn-light" @click="deleteBlock(selectedRows)">HAPUS</button><button class="btn btn-light" @click="selectedBlock=null">TUTUP</button></div></div>
   <div class="warehouse-detail-total"><span>TOTAL STOK DALAM BLOK</span><strong>{{$fmtNumber(selectedRows.total)}}</strong><small>Kapasitas belum diatur</small></div>
   <div v-if="isController" class="warehouse-allocation-form"><label>Material<MaterialSearchSelect v-model="allocationMaterial" :items="availableMaterials" placeholder="Search available material…" /></label><label>Jumlah<input v-model.number="allocationQty" type="number" min="0.01" step="any" class="field" placeholder="Enter quantity"></label><button class="btn btn-primary" :disabled="busy||!allocationMaterial||!allocationQty" @click="saveAllocation">{{busy?'MENYIMPAN…':'TEMPATKAN STOK'}}</button></div>
   <div class="table-scroll warehouse-block-table"><table><thead><tr><th>Merek</th><th>Nomor Material</th><th>Material Name</th><th>Kategori</th><th>Jumlah</th><th v-if="isController">Tindakan</th></tr></thead><tbody><tr v-for="line in selectedRows.lines" :key="line.itemId"><td><span class="brand-label" :class="line.item?.brand==='JORDAN'?'brand-jordan':'brand-nike'">{{line.item?.brand||'NIKE'}}</span></td><td>{{line.item?.material_no||'—'}}</td><td class="item-name-cell">{{line.item?.nama_id||'Archived item'}}</td><td>{{line.item?.category||'—'}}</td><td><strong>{{$fmtNumber(line.qty)}}</strong></td><td v-if="isController"><button class="btn btn-light" @click="removeAllocation(line.itemId)">KELUARKAN</button></td></tr><tr v-if="!selectedRows.lines.length"><td :colspan="isController?6:5" class="empty-state">Belum ada stok yang ditempatkan di blok ini.</td></tr></tbody></table></div>
  </section>
  <section class="panel warehouse-stock-register"><div class="panel-head"><div><p class="eyebrow">DAFTAR MATERIAL</p><h3>Unallocated & Tersedia Stock</h3></div><input v-model="search" class="field search-field" placeholder="Search material or item name"></div><div class="table-scroll"><table><thead><tr><th>Merek</th><th>Nomor Material</th><th>Material Name</th><th>Kategori</th><th>Material Master Stock</th><th>Ditempatkan</th><th>Tersedia</th></tr></thead><tbody><tr v-for="item in items.filter(i=>[i.material_no,i.nama_id,i.brand].join(' ').toLowerCase().includes(search.trim().toLowerCase()))" :key="item.id"><td><span class="brand-label" :class="item.brand==='JORDAN'?'brand-jordan':'brand-nike'">{{item.brand||'NIKE'}}</span></td><td>{{item.material_no}}</td><td class="item-name-cell">{{item.nama_id}}</td><td>{{item.category}}</td><td>{{$fmtNumber(item.stok||0)}}</td><td>{{$fmtNumber(allocatedByMaterial[item.id]||0)}}</td><td><strong>{{$fmtNumber(Math.max(0,Number(item.stok||0)-(allocatedByMaterial[item.id]||0)))}}</strong></td></tr><tr v-if="!items.length"><td colspan="7" class="empty-state">Tidak ada material pada kategori gedung ini.</td></tr></tbody></table></div><p class="subtle warehouse-disclaimer">Block allocations are location records and do not change Material Master total stock. Move quantities between blocks by removing the old allocation and assigning the quantity to the destination block. Total allocated quantity cannot exceed Material Master stock.</p></section>
 </section>
</template>
