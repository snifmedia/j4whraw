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
const viewMode = ref('PAIKONG')
const selectedPaikong = ref('')
const selectedPaikongDoc = computed(() => paikongs.value.find(g => g.id === selectedPaikong.value) || null)
const saving = ref(false)
const localDate = (date = new Date()) => {
  const y=date.getFullYear(), m=String(date.getMonth()+1).padStart(2,'0'), d=String(date.getDate()).padStart(2,'0')
  return y+'-'+m+'-'+d
}
const today=localDate()
const nextDate=new Date(); nextDate.setDate(nextDate.getDate()+1)
const tomorrow=localDate(nextDate)
const form=reactive({plan_reference:'',input_date:today,due_date:tomorrow,reminder_hari:2,destination:'ASSEMBLING-B1',note:''})
const lines=ref([{erp_code:'',work_no:'',item_uid:'',qty:''}])
const actualOf=p=>Number(p.qty_aktual ?? p.qty_actual ?? 0)
const remainingOf=p=>Math.max(0,Number(p.sisa_kurang ?? Number(p.qty_plan||0)-actualOf(p)))
const parseQty=value=>{
 const raw=String(value??'').trim().replace(/\s/g,'')
 if(!raw)return NaN
 const normalized=raw.includes(',')?raw.replace(/\./g,'').replace(',','.'): /^[-+]?\d{1,3}(\.\d{3})+$/.test(raw)?raw.replace(/\./g,''):raw
 const n=Number(normalized); return Number.isFinite(n)?n:NaN
}
const fmt=n=>Number(n||0).toLocaleString('id-ID',{maximumFractionDigits:2})
const statusOf=p=>remainingOf(p)<=0?'COMPLETED':actualOf(p)>0?'PARTIAL':'PENDING'
const matches=p=>{
 const item=store.items[p.item_uid]||{}
 const q=search.value.trim().toLowerCase()
 const status=statusOf(p)
 if(statusFilter.value!=='ALL'&&status!==statusFilter.value)return false
 return !q||[p.plan_reference,p.erp_code,p.work_no,p.destination,item.material_no,item.nama_id].join(' ').toLowerCase().includes(q)
}
const filteredPlans=computed(()=>store.planList.filter(matches))
const paikongs=computed(()=>{
 const map=new Map()
 for(const p of filteredPlans.value){
  const id=String(p.plan_reference||'').trim().toUpperCase()||'WITHOUT PAIKONG'
  if(!map.has(id))map.set(id,{id,rows:[],required:0,supplied:0,remaining:0,erp:new Set(),work:new Set(),materials:new Set(),due:[]})
  const g=map.get(id);g.rows.push(p);g.required+=Number(p.qty_plan||0);g.supplied+=actualOf(p);g.remaining+=remainingOf(p)
  if(p.erp_code)g.erp.add(p.erp_code);if(p.work_no)g.work.add(p.work_no);if(p.item_uid)g.materials.add(p.item_uid);if(p.due_date)g.due.push(p.due_date)
 }
 return [...map.values()].map(g=>({...g,erp:[...g.erp],work:[...g.work],materials:[...g.materials],due:g.due.sort()[0]||'',status:g.remaining<=0?'COMPLETED':g.supplied>0?'PARTIAL':'PENDING'})).sort((a,b)=>a.id.localeCompare(b.id))
})
const materialGroups=computed(()=>{
 const map=new Map()
 for(const p of filteredPlans.value){
  if(remainingOf(p)<=0)continue
  const key=p.item_uid||'UNKNOWN'
  if(!map.has(key))map.set(key,{item_uid:key,rows:[],required:0,supplied:0,remaining:0,paikongs:new Set()})
  const g=map.get(key);g.rows.push(p);g.required+=Number(p.qty_plan||0);g.supplied+=actualOf(p);g.remaining+=remainingOf(p);g.paikongs.add(p.plan_reference||'WITHOUT PAIKONG')
 }
 return [...map.values()].map(g=>({...g,paikongs:[...g.paikongs]})).sort((a,b)=>a.remaining-b.remaining)
})
function addLine(){lines.value.push({erp_code:'',work_no:'',item_uid:'',qty:''})}
function removeLine(i){if(lines.value.length>1)lines.value.splice(i,1)}
function resetFilters(){search.value='';statusFilter.value='ALL'}
async function savePlan(){
 if(!auth.isTeamLeader||saving.value)return
 const paikong=String(form.plan_reference||'').trim().toUpperCase()
 if(!paikong)return alert('Enter Paikong reference.')
 if(!form.input_date||!form.due_date||form.due_date<form.input_date)return alert('Check plan and required dates.')
 const normalized=lines.value.map(x=>({erp_code:String(x.erp_code||'').trim().toUpperCase(),work_no:String(x.work_no||'').trim().toUpperCase(),item_uid:x.item_uid,qty:parseQty(x.qty)}))
 if(normalized.some(x=>!x.erp_code||!x.work_no||!x.item_uid||!Number.isFinite(x.qty)||x.qty<=0))return alert('Complete ERP Code, Work Note, material and quantity for every line.')
 const now=Date.now(),updates={}
 normalized.forEach((line,index)=>{
  const id='plan_'+now+'_'+index+'_'+Math.random().toString(36).slice(2,7)
  updates['supply_plans/'+id]={
   work_no:line.work_no,erp_code:line.erp_code,
   work_order_id:'wo_'+line.work_no.replace(/[^A-Z0-9_-]/g,'_')+'_'+line.erp_code.replace(/[^A-Z0-9_-]/g,'_'),
   plan_reference:paikong,input_date:form.input_date,due_date:form.due_date,
   reminder_hari:Math.max(0,Number(form.reminder_hari||0)),destination:form.destination,
   item_uid:line.item_uid,qty_plan:line.qty,qty_aktual:0,qty_actual:0,sisa_kurang:line.qty,
   lebih_kirim:0,status:'OPEN',note:String(form.note||'').trim().toUpperCase(),
   created_by:auth.user?.displayName||auth.user?.email||'USER',created_at:now+index
  }
 })
 saving.value=true
 try{
  await update(dbRef(db),updates)
  Object.assign(form,{plan_reference:'',input_date:today,due_date:tomorrow,reminder_hari:2,destination:'ASSEMBLING-B1',note:''})
  lines.value=[{erp_code:'',work_no:'',item_uid:'',qty:''}]
  alert('Paikong requirements saved.')
 }catch(e){alert('Unable to save Paikong: '+e.message)}
 finally{saving.value=false}
}
async function deletePlanGroup(group){
 if(!auth.isTeamLeader||saving.value)return
 const hasHistory=group.rows.some(p=>actualOf(p)>0||store.transactionList.some(t=>t.plan_id===p.id||(t.source_plan_ids||[]).includes(p.id)))
 if(hasHistory)return alert('This Paikong has dispatch history. Keep its source records for audit integrity.')
 if(!confirm('Delete all '+group.rows.length+' requirement lines for '+group.id+'?'))return
 saving.value=true
 try{const updates={};group.rows.forEach(p=>updates['supply_plans/'+p.id]=null);await update(dbRef(db),updates)}
 catch(e){alert('Unable to delete Paikong: '+e.message)}
 finally{saving.value=false}
}
function exportPlans(){
 const rows=store.planList.map(p=>({PAIKONG:p.plan_reference||'',ERP_CODE:p.erp_code||'',WORK_NOTE:p.work_no||'',MATERIAL_NO:store.items[p.item_uid]?.material_no||p.item_uid,ITEM_NAME:store.items[p.item_uid]?.nama_id||'',DESTINATION:p.destination||'',DUE_DATE:p.due_date||'',REQUIRED_QTY:p.qty_plan||0,SUPPLIED_QTY:actualOf(p),OUTSTANDING:remainingOf(p),STATUS:statusOf(p)}))
 const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(rows),'PAIKONG_REQUIREMENTS');XLSX.writeFile(wb,'SUPPLY_PLANNING_'+today+'.xlsx')
}
</script>

<template>
 <div class="erpnext-page">
  <div class="erpnext-page-toolbar">
   <div class="erpnext-breadcrumb"><span>Material Control</span><b>/</b><strong>Supply Planning</strong></div>
   <div class="erpnext-toolbar-actions"><button class="btn btn-light" @click="exportPlans">Export</button></div>
  </div>
  <div class="erpnext-page-title">
   <div><h2>Supply Planning</h2><p>Manage Paikong demand, track fulfilment and consolidate material requirements.</p></div>
   <span class="erpnext-doc-count">{{paikongs.length}} Paikong documents</span>
  </div>
  <div class="erpnext-stat-strip">
   <div><span>PAIKONG DOCUMENTS</span><strong>{{paikongs.length}}</strong></div>
   <div><span>REQUIREMENT LINES</span><strong>{{filteredPlans.length}}</strong></div>
   <div><span>OUTSTANDING QTY</span><strong>{{fmt(filteredPlans.reduce((s,p)=>s+remainingOf(p),0))}}</strong></div>
   <div><span>COMPLETED</span><strong>{{paikongs.filter(p=>p.status==='COMPLETED').length}}</strong></div>
  </div>

  <section v-if="auth.isTeamLeader" class="erpnext-card erpnext-create">
   <div class="erpnext-card-heading"><div><h3>New Paikong</h3><p>Create a supply document with multiple material requirement rows.</p></div><span class="erpnext-section-tag">NEW DOCUMENT</span></div>
   <form class="erpnext-document-form" @submit.prevent="savePlan">
    <div class="erpnext-form-section"><h4>Document details</h4><div class="erpnext-form-grid">
     <label>Paikong reference<input v-model="form.plan_reference" class="field" placeholder="e.g. PK-001" required></label>
     <label>Posting date<input v-model="form.input_date" type="date" class="field" required></label>
     <label>Required date<input v-model="form.due_date" type="date" class="field" required></label>
     <label>Reminder lead time (days)<input v-model.number="form.reminder_hari" type="number" min="0" max="60" class="field"></label>
     <label>Destination<select v-model="form.destination" class="field"><option value="ASSEMBLING-B1">Assembling · B1</option><option value="ASSEMBLING-B2">Assembling · B2</option><option value="ASSEMBLING-B3">Assembling · B3</option><option value="FINISH GOODS">Finish Goods</option></select></label>
     <label>Remarks<input v-model="form.note" class="field" placeholder="Optional planning notes"></label>
    </div></div>
    <div class="erpnext-form-section">
     <div class="erpnext-child-heading"><div><h4>Material requirements</h4><p>Child table · {{lines.length}} rows</p></div><button type="button" class="btn btn-light" @click="addLine">＋ Add row</button></div>
     <div class="table-scroll erpnext-child-table"><table><thead><tr><th style="width:44px">No.</th><th>ERP Code</th><th>Work Note No.</th><th>Material</th><th>Required Qty</th><th style="width:75px">Action</th></tr></thead><tbody>
      <tr v-for="(line,index) in lines" :key="index"><td>{{index+1}}</td><td><input v-model="line.erp_code" class="field" placeholder="ERP Code" required></td><td><input v-model="line.work_no" class="field" placeholder="Work Note" required></td><td><ItemSearchSelect v-model="line.item_uid" :items="store.itemList" required show-stock placeholder="Search material"/></td><td><input v-model="line.qty" class="field" inputmode="decimal" placeholder="0" required></td><td><button type="button" class="erpnext-remove-row" :disabled="lines.length===1" @click="removeLine(index)">Remove</button></td></tr>
     </tbody></table></div>
    </div>
    <div class="erpnext-form-footer"><span>Document is saved as an open supply requirement.</span><button class="btn btn-primary" :disabled="saving">{{saving?'Saving…':'Save Paikong'}}</button></div>
   </form>
  </section>

  <section class="erpnext-card erpnext-register">
   <div class="erpnext-card-heading"><div><h3>Paikong register</h3><p>Browse documents or switch to a consolidated material-demand view.</p></div><div class="erpnext-view-switch"><button :class="{active:viewMode==='PAIKONG'}" @click="viewMode='PAIKONG'">Paikong</button><button :class="{active:viewMode==='MATERIAL'}" @click="viewMode='MATERIAL'">Material</button></div></div>
   <div class="erpnext-list-toolbar"><input v-model="search" class="field" placeholder="⌕  Search Paikong, ERP, Work Note or material…"><select v-model="statusFilter" class="field"><option value="ALL">All statuses</option><option value="PENDING">Pending</option><option value="PARTIAL">Partial</option><option value="COMPLETED">Completed</option></select><button class="btn btn-light" @click="resetFilters">Clear filters</button></div>
   <div v-if="viewMode==='PAIKONG'" class="table-scroll erpnext-register-table"><table><thead><tr><th>Paikong ID</th><th>ERP codes</th><th>Work notes</th><th>Lines</th><th>Required qty</th><th>Supplied</th><th>Outstanding</th><th>Required date</th><th>Status</th><th></th></tr></thead><tbody>
    <tr v-for="g in paikongs" :key="g.id" :class="{ 'erpnext-selected-row':selectedPaikong===g.id }"><td><button class="erpnext-doc-link" @click="selectedPaikong=selectedPaikong===g.id?'':g.id">{{g.id}}</button></td><td>{{g.erp.length}}</td><td>{{g.work.length}}</td><td>{{g.rows.length}}</td><td>{{fmt(g.required)}}</td><td>{{fmt(g.supplied)}}</td><td><strong>{{fmt(g.remaining)}}</strong></td><td>{{g.due||'—'}}</td><td><span class="status-chip" :class="'status-'+(g.status==='COMPLETED'?'completed':g.status==='PARTIAL'?'in-progress':'not-started')">{{g.status}}</span></td><td><button v-if="auth.isTeamLeader" class="erpnext-remove-row" @click="deletePlanGroup(g)">Delete</button></td></tr>
    <tr v-if="!paikongs.length"><td colspan="10" class="empty-state">No Paikong documents found.</td></tr>
   </tbody></table></div>
   <div v-else class="table-scroll erpnext-register-table"><table><thead><tr><th>Material</th><th>Paikong sources</th><th>Open lines</th><th>Total required</th><th>Supplied</th><th>Outstanding</th><th>UOM</th></tr></thead><tbody>
    <tr v-for="g in materialGroups" :key="g.item_uid"><td><strong>{{store.items[g.item_uid]?.material_no||g.item_uid}}</strong><small class="table-subtext">{{store.items[g.item_uid]?.nama_id||'Material'}}</small></td><td>{{g.paikongs.join(', ')}}</td><td>{{g.rows.length}}</td><td>{{fmt(g.required)}}</td><td>{{fmt(g.supplied)}}</td><td><strong>{{fmt(g.remaining)}}</strong></td><td>{{store.items[g.item_uid]?.uom||'—'}}</td></tr>
    <tr v-if="!materialGroups.length"><td colspan="7" class="empty-state">No outstanding material requirements.</td></tr>
   </tbody></table></div>
   <section v-if="viewMode==='PAIKONG'&&selectedPaikongDoc" class="erpnext-document-detail">
    <div class="erpnext-detail-top"><div><span class="erpnext-section-tag">SUPPLY DOCUMENT</span><h3>{{selectedPaikongDoc.id}}</h3><p>{{selectedPaikongDoc.rows[0]?.input_date||'—'}} · {{selectedPaikongDoc.due||'No due date'}} · {{selectedPaikongDoc.rows[0]?.destination||'No destination'}}</p></div><span class="status-chip" :class="'status-'+(selectedPaikongDoc.status==='COMPLETED'?'completed':selectedPaikongDoc.status==='PARTIAL'?'in-progress':'not-started')">{{selectedPaikongDoc.status}}</span></div>
    <div class="erpnext-detail-metrics"><div><span>REQUIRED</span><strong>{{fmt(selectedPaikongDoc.required)}}</strong></div><div><span>SUPPLIED</span><strong>{{fmt(selectedPaikongDoc.supplied)}}</strong></div><div><span>OUTSTANDING</span><strong>{{fmt(selectedPaikongDoc.remaining)}}</strong></div></div>
    <div class="table-scroll"><table><thead><tr><th>ERP Code</th><th>Work Note</th><th>Material</th><th>Required</th><th>Supplied</th><th>Outstanding</th></tr></thead><tbody><tr v-for="p in selectedPaikongDoc.rows" :key="p.id"><td>{{p.erp_code||'—'}}</td><td>{{p.work_no||'—'}}</td><td><strong>{{store.items[p.item_uid]?.material_no||p.item_uid}}</strong><small class="table-subtext">{{store.items[p.item_uid]?.nama_id||''}}</small></td><td>{{fmt(p.qty_plan)}}</td><td>{{fmt(actualOf(p))}}</td><td>{{fmt(remainingOf(p))}}</td></tr></tbody></table></div>
   </section>
   <p v-if="viewMode==='MATERIAL'" class="erpnext-footnote">Material view consolidates outstanding demand across Paikongs. Dispatch allocation remains manually assigned to each source requirement line to preserve traceability.</p>
  </section>
 </div>
</template>
