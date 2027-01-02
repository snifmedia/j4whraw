<script setup>
import { computed, ref, watch } from 'vue'
import { Map } from 'lucide-vue-next'
import { push, ref as dbRef, update } from 'firebase/database'
import { db } from '../services/firebase'
import { useAuthStore } from '../stores/auth'
import { useWarehouseStore } from '../stores/warehouse'
import ItemSearchSelect from '../components/ItemSearchSelect.vue'

const auth=useAuthStore(), store=useWarehouseStore()
const building=ref('K1'), search=ref(''), itemBrandFilter=ref('ALL'), itemCategoryFilter=ref('ALL'), showBlockForm=ref(false), editing=ref(null)
const resetMapFilters=()=>{search.value='';itemBrandFilter.value='ALL';itemCategoryFilter.value='ALL'}
const blockCode=ref(''), blockName=ref(''), blockNotes=ref(''), busy=ref(false)
const selectedBlock=ref(null), allocationItem=ref(''), allocationQty=ref(null)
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
 try{await update(dbRef(db),changes);console.info('Legacy warehouse allocations migrated into Item Master locations:',Object.keys(changes).length)}
 catch(error){legacyMigrationDone.value=false;console.warn('Legacy warehouse allocation migration failed:',error.message);alert('Warehouse allocation migration failed: '+error.message+'. Check Firebase Rules for write access to items/<itemId>/locations.')}
},{immediate:true})
// Normalize legacy keys and allocation layouts while keeping Item Master as the
// only source of material descriptions and stock totals.
const normalizeBuilding = value => {
 const key=String(value||'K1').trim().toUpperCase().replace(/\s+/g,'')
 return key==='H2'||key==='H'?'H2':key==='K1'?'K1':key
}
function resolveMasterItem(itemKey) {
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
// Read all active allocations directly from Item Master records.
const normalizedAllocations=computed(()=>store.itemList.flatMap(item=>
 Object.entries(item.locations||{}).map(([blockId,value])=>({blockId,itemKey:item.id,qty:quantityValue(value)}))
  .filter(entry=>entry.qty>0)
))
const blocks=computed(()=>Object.entries(store.warehouse_blocks||{}).map(([id,b])=>({id,...b})).filter(b=>normalizeBuilding(b.building)===building.value).sort((a,b)=>(a.sort_order||0)-(b.sort_order||0)||String(a.code||'').localeCompare(String(b.code||''),undefined,{numeric:true})))
const items=computed(()=>store.itemList.filter(i=>{
 const category=String(i.category||'').toUpperCase()
 const isPackaging=['CARTON','INNER BOX'].includes(category)
 return building.value==='K1'?isPackaging:!isPackaging
}).filter(i=>{if(itemBrandFilter.value!=='ALL'&&String(i.brand||'NIKE').toUpperCase()!==itemBrandFilter.value)return false;if(itemCategoryFilter.value!=='ALL'&&String(i.category||'').toUpperCase()!==itemCategoryFilter.value)return false;return [i.material_no,i.nama_id,i.brand,i.category].join(' ').toLowerCase().includes(search.value.trim().toLowerCase())}).sort((a,b)=>String(a.material_no||'').localeCompare(String(b.material_no||''),undefined,{numeric:true})))
const blockRows=computed(()=>blocks.value.map(block=>{
 const lines=normalizedAllocations.value.filter(entry=>entry.blockId===block.id).map(entry=>({itemId:entry.itemKey,qty:entry.qty,item:resolveMasterItem(entry.itemKey)})).filter(x=>x.item)
 return {...block,lines,total:lines.reduce((sum,x)=>sum+x.qty,0),itemCount:lines.length}
}))
const selectedRows=computed(()=>selectedBlock.value?blockRows.value.find(b=>b.id===selectedBlock.value.id):null)
const allocatedByItem=computed(()=>{
 const result={}
 for(const entry of normalizedAllocations.value){
  const item=resolveMasterItem(entry.itemKey)
  if(item)result[item.id]=(result[item.id]||0)+entry.qty
 }
 return result
})
const availableItems=computed(()=>items.value.map(i=>({...i,allocated:allocatedByItem.value[i.id]||0,available:Math.max(0,Number(i.stok||0)-(allocatedByItem.value[i.id]||0))})).filter(i=>i.available>0))
const totalAllocated=computed(()=>blockRows.value.reduce((sum,b)=>sum+b.total,0))
const totalUnallocated=computed(()=>items.value.reduce((sum,i)=>sum+Math.max(0,Number(i.stok||0)-(allocatedByItem.value[i.id]||0)),0))
function resetBlock(){blockCode.value='';blockName.value='';blockNotes.value='';editing.value=null}
function openCreate(){resetBlock();showBlockForm.value=true}
function openEdit(block){editing.value=block;blockCode.value=block.code||'';blockName.value=block.name||'';blockNotes.value=block.notes||'';showBlockForm.value=true}
async function saveBlock(){
 if(!isController.value||busy.value)return
 const code=blockCode.value.trim().toUpperCase().replace(/\s+/g,'-')
 if(!code)return alert('Enter a block code.')
 if(blocks.value.some(b=>String(b.code).toUpperCase()===code&&b.id!==editing.value?.id))return alert('This block code already exists in this building.')
 busy.value=true
 try{
  const now=Date.now()
  if(editing.value) await update(dbRef(db,'warehouse_blocks/'+editing.value.id),{code,name:blockName.value.trim().toUpperCase(),notes:blockNotes.value.trim(),building:normalizeBuilding(building.value),updated_at:now})
  else {const next=push(dbRef(db,'warehouse_blocks'));await update(dbRef(db),{['warehouse_blocks/'+next.key]:{code,name:blockName.value.trim().toUpperCase(),notes:blockNotes.value.trim(),building:normalizeBuilding(building.value),sort_order:blocks.value.length,created_at:now,updated_at:now}})}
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
 const item=resolveMasterItem(allocationItem.value),qty=Number(allocationQty.value)
 if(!item||!item.id||!store.items?.[item.id])return alert('Cannot allocate stock: the selected material is not linked to a valid Item Master record. Refresh Item Master data and select the material again.')
  if(!Number.isFinite(qty)||qty<=0)return alert('Select an item and enter a quantity greater than zero.')
 const category=String(item.category||'').toUpperCase(),packaging=['CARTON','INNER BOX'].includes(category)
 if((building.value==='K1')!==packaging)return alert(building.value==='K1'?'Building K1 is reserved for CARTON and INNER BOX items.':'Building H2 is reserved for other item categories.')
 const old=normalizedAllocations.value.filter(entry=>entry.blockId===selectedBlock.value.id&&resolveMasterItem(entry.itemKey)?.id===item.id).reduce((sum,entry)=>sum+entry.qty,0)
 const other=Number(allocatedByItem.value[item.id]||0)-old
 if(other+qty>Number(item.stok||0))return alert('Allocated quantity cannot exceed Item Master stock. Available to allocate: '+(Number(item.stok||0)-other).toLocaleString('id-ID')+'.')
 busy.value=true
 try{await update(dbRef(db,'items/'+item.id+'/locations'),{[selectedBlock.value.id]:qty});allocationItem.value='';allocationQty.value=null}
 catch(e){alert('Unable to save item location in Item Master: '+e.message+'\\n\\nCheck Firebase Rules for items/$itemId/locations/$blockId and confirm you are signed in as manoramasnif@gmail.com.')}finally{busy.value=false}
}
async function removeAllocation(itemId){
 if(!isController.value||!selectedBlock.value||busy.value)return
 if(!confirm('Remove this item quantity from the block? Item Master total stock will remain unchanged and become unallocated.'))return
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
  <section class="map-heading"><div><p class="eyebrow">WAREHOUSE CONFIGURATION / STORAGE MASTER</p><h2>Storage locations</h2><p>Maintain block layout and connect material allocations directly to Item Master.</p></div><div class="building-selector"><button :class="{active:building==='K1'}" @click="building='K1';selectedBlock=null;search=''">K1 <small>Carton & Inner Box</small></button><button :class="{active:building==='H2'}" @click="building='H2';selectedBlock=null;search=''">H2 <small>Other materials</small></button></div></section>
  <div class="warehouse-kpis"><article><small>REGISTERED BLOCKS</small><strong>{{blocks.length}}</strong></article><article><small>ITEM TYPES ALLOCATED</small><strong>{{blockRows.reduce((n,b)=>n+b.itemCount,0)}}</strong></article><article><small>TOTAL ALLOCATED</small><strong>{{$fmtNumber(totalAllocated)}}</strong></article><article><small>AVAILABLE TO ALLOCATE</small><strong>{{$fmtNumber(totalUnallocated)}}</strong></article></div>
  <div class="map-layout">
    <section class="panel map-register"><div class="panel-head"><div><p class="eyebrow">BLOCK DIRECTORY / {{building}}</p><h3>Warehouse blocks</h3><p class="subtle">Select a block to inspect or manage its material allocation.</p></div><button v-if="isController" class="btn btn-primary" @click="openCreate">＋ Add block</button></div>
      <div v-if="blockRows.length" class="warehouse-block-grid"><article v-for="(block,index) in blockRows" :key="block.id" class="warehouse-block-card" :class="{selected:selectedBlock?.id===block.id,empty:!block.itemCount}" @click="selectedBlock=block"><div class="warehouse-block-card-head"><span>{{String(index+1).padStart(2,'0')}}</span><span>{{block.itemCount?'IN USE':'EMPTY'}}</span><span v-if="isController" class="warehouse-order-actions"><button type="button" :disabled="index===0" @click.stop="moveBlock(block,-1)">↑</button><button type="button" :disabled="index===blockRows.length-1" @click.stop="moveBlock(block,1)">↓</button></span></div><strong class="warehouse-block-code">{{block.code}}</strong><span class="warehouse-block-name">{{block.name||'Storage block'}}</span><div class="warehouse-block-stat"><b>{{$fmtNumber(block.total)}}</b><small>UNITS ALLOCATED</small></div><div class="warehouse-block-foot"><span>{{block.itemCount}} ITEM TYPES</span><span>{{selectedBlock?.id===block.id?'SELECTED':'OPEN DETAILS →'}}</span></div></article></div><div v-else class="warehouse-empty"><strong>No blocks registered</strong><span>Start by creating a block for {{building}}.</span><button v-if="isController" class="btn btn-primary" @click="openCreate">Create first block</button></div>
    </section>
    <section v-if="selectedRows" class="panel map-detail"><div class="panel-head"><div><p class="eyebrow">SELECTED LOCATION / {{building}}</p><h3>{{selectedRows.code}} <span v-if="selectedRows.name">· {{selectedRows.name}}</span></h3><p class="subtle">{{selectedRows.notes||'No additional notes.'}}</p></div><div class="row-actions"><button v-if="isController" class="btn btn-light" @click="openEdit(selectedRows)">Edit</button><button v-if="isController" class="btn btn-danger" @click="deleteBlock(selectedRows)">Delete</button><button class="btn btn-light" @click="selectedBlock=null">Close</button></div></div>
      <div class="map-detail-total"><span>ALLOCATED QUANTITY</span><strong>{{$fmtNumber(selectedRows.total)}}</strong><small>{{selectedRows.itemCount}} material types</small></div>
      <form v-if="isController" class="map-allocation" @submit.prevent="saveAllocation"><label>Material<ItemSearchSelect v-model="allocationItem" :items="availableItems" placeholder="Search available material…"/></label><label>Quantity<input v-model.number="allocationQty" type="number" min="0.01" step="any" class="field" placeholder="Quantity"></label><button class="btn btn-primary" :disabled="busy||!allocationItem||!allocationQty">{{busy?'Saving…':'Allocate'}}</button></form>
      <div class="table-scroll"><table><thead><tr><th>Material</th><th>Brand</th><th>Category</th><th>Allocated qty</th><th v-if="isController">Action</th></tr></thead><tbody><tr v-for="line in selectedRows.lines" :key="line.itemId"><td><div class="ledger-material"><strong>{{line.item?.material_no||'—'}}</strong><small>{{line.item?.nama_id||'Archived item'}}</small></div></td><td>{{line.item?.brand||'NIKE'}}</td><td>{{line.item?.category||'—'}}</td><td><strong>{{$fmtNumber(line.qty)}} {{line.item?.uom||''}}</strong></td><td v-if="isController"><button class="btn btn-danger" @click="removeAllocation(line.itemId)">Remove</button></td></tr><tr v-if="!selectedRows.lines.length"><td :colspan="isController?5:4" class="empty-state">No material is allocated to this block.</td></tr></tbody></table></div>
    </section>
    <section v-else class="panel map-empty-detail"><div class="map-empty-icon"><Map :size="23"/></div><h3>Select a storage block</h3><p>Block details, allocated materials and quantities will appear here.</p></section>
  </div>
  <section v-if="showBlockForm" class="panel map-editor"><div class="panel-head"><div><p class="eyebrow">LOCATION MASTER</p><h3>{{editing?'Edit storage block':'Create storage block'}}</h3></div><button class="btn btn-light" @click="showBlockForm=false;resetBlock()">Cancel</button></div><form class="form-grid" @submit.prevent="saveBlock"><label>Block code<input v-model="blockCode" class="field" placeholder="A01" required></label><label>Block name<input v-model="blockName" class="field" placeholder="North storage"></label><label class="span-all">Notes<input v-model="blockNotes" class="field" placeholder="Optional description"></label><div class="span-all"><button class="btn btn-primary" :disabled="busy">{{busy?'Saving…':editing?'Update block':'Save block'}}</button></div></form></section>
  <section class="panel"><div class="panel-head"><div><p class="eyebrow">ITEM MASTER / LOCATION RECONCILIATION</p><h3>Material allocation register</h3><p class="subtle">Available quantity is calculated from Item Master stock minus all block allocations.</p></div></div><div class="catalog-toolbar"><input v-model="search" class="field search-field" placeholder="Search material or item…"><select v-model="itemBrandFilter" class="field"><option value="ALL">All brands</option><option value="NIKE">Nike</option><option value="JORDAN">Jordan</option></select><select v-model="itemCategoryFilter" class="field"><option value="ALL">All categories</option><option v-for="category in [...new Set(store.itemList.map(i=>String(i.category||'UNCATEGORIZED').toUpperCase()))].sort()" :key="category">{{category}}</option></select><button class="btn btn-light" @click="resetMapFilters">Reset</button></div><div class="table-scroll"><table><thead><tr><th>Material</th><th>Category</th><th>Item Master stock</th><th>Allocated</th><th>Available</th></tr></thead><tbody><tr v-for="item in items" :key="item.id"><td><div class="ledger-material"><strong>{{item.material_no}}</strong><small>{{item.nama_id}}</small></div></td><td>{{item.category}}</td><td>{{$fmtNumber(item.stok||0)}}</td><td>{{$fmtNumber(allocatedByItem[item.id]||0)}}</td><td><strong>{{$fmtNumber(Math.max(0,Number(item.stok||0)-(allocatedByItem[item.id]||0)))}}</strong></td></tr><tr v-if="!items.length"><td colspan="5" class="empty-state">No items in this building.</td></tr></tbody></table></div></section>
</template>