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
 <section class="panel">
  <div class="panel-head"><div><p class="eyebrow">MATERIAL REQUIREMENTS / J4</p><h3>Supply Planning</h3><p class="subtle">Manage production material demand by Paikong and consolidate outstanding demand by material.</p></div><button class="btn btn-light" @click="exportPlans">Export</button></div>
  <div class="catalog-summary">
   <div><span>PAIKONG</span><strong>{{paikongs.length}}</strong></div>
   <div><span>REQUIREMENT LINES</span><strong>{{filteredPlans.length}}</strong></div>
   <div><span>OUTSTANDING QTY</span><strong>{{fmt(filteredPlans.reduce((s,p)=>s+remainingOf(p),0))}}</strong></div>
   <div><span>COMPLETED</span><strong>{{paikongs.filter(p=>p.status==='COMPLETED').length}}</strong></div>
  </div>
 </section>
 <section v-if="auth.isTeamLeader" class="panel">
  <div class="panel-head"><div><p class="eyebrow">NEW DOCUMENT</p><h3>Create Paikong requirements</h3><p class="subtle">One Paikong can contain multiple ERP Codes, Work Notes and material lines.</p></div></div>
  <form class="planning-form" @submit.prevent="savePlan">
   <div class="form-grid">
    <label>Paikong reference<input v-model="form.plan_reference" class="field" placeholder="e.g. PK-001" required></label>
    <label>Plan entry date<input v-model="form.input_date" type="date" class="field" required></label>
    <label>Required date<input v-model="form.due_date" type="date" class="field" required></label>
    <label>Reminder lead time (days)<input v-model.number="form.reminder_hari" type="number" min="0" max="60" class="field"></label>
    <label>Destination<select v-model="form.destination" class="field"><option value="ASSEMBLING-B1">Assembling · B1</option><option value="ASSEMBLING-B2">Assembling · B2</option><option value="ASSEMBLING-B3">Assembling · B3</option><option value="FINISH GOODS">Finish Goods</option></select></label>
    <label class="span-all">Planning notes<input v-model="form.note" class="field" placeholder="Optional notes"></label>
   </div>
   <div class="plan-lines-heading"><div><p class="eyebrow">CHILD TABLE</p><h3>Material requirements <span class="count-pill">{{lines.length}}</span></h3></div><button type="button" class="btn btn-light" @click="addLine">＋ Add row</button></div>
   <div v-for="(line,index) in lines" :key="index" class="plan-line-card paikong-line-card">
    <div class="plan-line-number">{{String(index+1).padStart(2,'0')}}</div>
    <label>ERP Code<input v-model="line.erp_code" class="field" placeholder="ERP code" required></label>
    <label>Work Note No.<input v-model="line.work_no" class="field" placeholder="Work Note" required></label>
    <label class="plan-line-material">Material<ItemSearchSelect v-model="line.item_uid" :items="store.itemList" required show-stock placeholder="Search material number or name"/></label>
    <label>Required Qty<input v-model="line.qty" class="field" inputmode="decimal" placeholder="0" required></label>
    <button type="button" class="btn btn-light" :disabled="lines.length===1" @click="removeLine(index)">Remove</button>
   </div>
   <div class="editor-actions"><button class="btn btn-primary" :disabled="saving">{{saving?'Saving…':'Save Paikong'}}</button></div>
  </form>
 </section>
 <section class="panel">
  <div class="panel-head"><div><p class="eyebrow">DOCUMENT REGISTER</p><h3>Planning register</h3><p class="subtle">Switch between Paikong documents and consolidated material requirements.</p></div>
   <div class="row-actions"><button class="btn" :class="viewMode==='PAIKONG'?'btn-primary':'btn-light'" @click="viewMode='PAIKONG'">Paikong View</button><button class="btn" :class="viewMode==='MATERIAL'?'btn-primary':'btn-light'" @click="viewMode='MATERIAL'">Material View</button></div>
  </div>
  <div class="catalog-toolbar"><input v-model="search" class="field search-field" placeholder="Search Paikong, ERP, Work Note or material…"><select v-model="statusFilter" class="field"><option value="ALL">All statuses</option><option value="PENDING">Pending</option><option value="PARTIAL">Partial</option><option value="COMPLETED">Completed</option></select><button class="btn btn-light" @click="resetFilters">Reset</button></div>
  <template v-if="viewMode==='PAIKONG'">
   <div class="table-scroll"><table><thead><tr><th>Paikong</th><th>ERP Codes</th><th>Work Notes</th><th>Material lines</th><th>Required</th><th>Supplied</th><th>Outstanding</th><th>Due date</th><th>Status</th><th v-if="auth.isTeamLeader">Action</th></tr></thead><tbody>
    <tr v-for="g in paikongs" :key="g.id"><td><strong>{{g.id}}</strong></td><td>{{g.erp.length}}</td><td>{{g.work.length}}</td><td>{{g.rows.length}}</td><td>{{fmt(g.required)}}</td><td>{{fmt(g.supplied)}}</td><td><strong>{{fmt(g.remaining)}}</strong></td><td>{{g.due||'—'}}</td><td><span class="status-chip" :class="'status-'+(g.status==='COMPLETED'?'completed':g.status==='PARTIAL'?'in-progress':'not-started')">{{g.status}}</span></td><td v-if="auth.isTeamLeader"><button class="btn btn-danger" @click="deletePlanGroup(g)">Delete</button></td></tr>
    <tr v-if="!paikongs.length"><td :colspan="auth.isTeamLeader?10:9" class="empty-state">No Paikong documents found.</td></tr>
   </tbody></table></div>
   <div v-for="g in paikongs" :key="g.id+'-detail'" class="paikong-register-detail"><details><summary>{{g.id}} · View {{g.rows.length}} requirement lines</summary><div class="table-scroll"><table><thead><tr><th>ERP Code</th><th>Work Note</th><th>Material</th><th>Required</th><th>Supplied</th><th>Outstanding</th></tr></thead><tbody><tr v-for="p in g.rows" :key="p.id"><td>{{p.erp_code||'—'}}</td><td>{{p.work_no||'—'}}</td><td><strong>{{store.items[p.item_uid]?.material_no||p.item_uid}}</strong><small class="table-subtext">{{store.items[p.item_uid]?.nama_id||''}}</small></td><td>{{fmt(p.qty_plan)}}</td><td>{{fmt(actualOf(p))}}</td><td>{{fmt(remainingOf(p))}}</td></tr></tbody></table></div></details></div>
  </template>
  <template v-else>
   <div class="table-scroll"><table><thead><tr><th>Material</th><th>Paikong sources</th><th>Open lines</th><th>Total required</th><th>Supplied</th><th>Outstanding</th><th>UOM</th></tr></thead><tbody>
    <tr v-for="g in materialGroups" :key="g.item_uid"><td><strong>{{store.items[g.item_uid]?.material_no||g.item_uid}}</strong><small class="table-subtext">{{store.items[g.item_uid]?.nama_id||'Material'}}</small></td><td>{{g.paikongs.join(', ')}}</td><td>{{g.rows.length}}</td><td>{{fmt(g.required)}}</td><td>{{fmt(g.supplied)}}</td><td><strong>{{fmt(g.remaining)}}</strong></td><td>{{store.items[g.item_uid]?.uom||'—'}}</td></tr>
    <tr v-if="!materialGroups.length"><td colspan="7" class="empty-state">No outstanding material requirements.</td></tr>
   </tbody></table></div>
   <p class="subtle mt-3">Material View consolidates demand for review. Actual manual allocation is performed against source lines in Picking & Dispatch to preserve stock and dispatch audit history.</p>
  </template>
 </section>
</template>
