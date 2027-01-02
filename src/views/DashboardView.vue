<script setup>
import { computed, ref } from 'vue'
import { ClipboardList } from 'lucide-vue-next'
import { useWarehouseStore } from '../stores/warehouse'
import ActivityChart from '../components/ActivityChart.vue'
const store=useWarehouseStore()
const selectedWorkKey=ref('')
const selectedInfo=ref(null)
const visibleInfoRows=computed(()=>{if(!selectedInfo.value)return [];const headingValues=[selectedInfo.value.title,selectedInfo.value.subtitle].filter(Boolean).map(value=>String(value).trim().toLowerCase());return selectedInfo.value.rows.filter(row=>!headingValues.includes(String(row.value??'').trim().toLowerCase()))})
function openInfo(title,subtitle,rows, image=''){selectedInfo.value={title,subtitle,rows:rows.map(row=>({...row,image:row.image||(row.itemUid?store.items[row.itemUid]?.foto_url:'')})),image}}
function closeInfo(){selectedInfo.value=null}
function openPlanInfo(p){const item=store.items[p.item_uid]||{};openInfo('Supply Plan Detail',p.work_no||'Work Note No. not assigned',[{label:'ERP Code',value:p.erp_code||'—'},{label:'Brand',value:item.brand||'NIKE'},{label:'Item Name',value:item.nama_id||'—'},{label:'Material No.',value:item.material_no||p.item_uid||'—'},{label:'Destination',value:destinationOf(p)},{label:'Paikong',value:p.plan_reference||'—'},{label:'Plan Entry Date',value:p.input_date||'—'},{label:'Due Date',value:p.due_date||'—'},{label:'Planned Quantity',value:$fmtNumber(p.qty_plan??0)+' '+(item.uom||'')},{label:'Actual Quantity',value:$fmtNumber(actualOf(p))+' '+(item.uom||'')},{label:'Remaining Quantity',value:$fmtNumber(remainingOf(p))+' '+(item.uom||'')},{label:'Status',value:statusOf(p)},{label:'Planning Notes',value:p.note||'—'}],item.foto_url||'')}

const dashboardSearch=ref(''),dashboardBrand=ref('ALL'),dashboardDestination=ref('ALL'),dashboardStatus=ref('ALL')
const resetDashboardFilters=()=>{dashboardSearch.value='';dashboardBrand.value='ALL';dashboardDestination.value='ALL';dashboardStatus.value='ALL'}
const dashboardRows=computed(()=>[...plans.value].filter(p=>{const item=store.items[p.item_uid]||{},brand=String(item.brand||'NIKE').toUpperCase(),destination=String(destinationOf(p)).toUpperCase(),status=statusOf(p);if(dashboardBrand.value!=='ALL'&&brand!==dashboardBrand.value)return false;if(dashboardDestination.value!=='ALL'&&destination!==dashboardDestination.value)return false;if(dashboardStatus.value!=='ALL'&&status!==dashboardStatus.value)return false;const q=dashboardSearch.value.trim().toLowerCase();return !q||[p.work_no,p.erp_code,p.plan_reference,p.destination,item.material_no,item.nama_id].join(' ').toLowerCase().includes(q)}).sort((a,b)=>String(a.work_no||'').localeCompare(String(b.work_no||''))||String(a.due_date||'9999').localeCompare(String(b.due_date||'9999'))))
const destinationSummary=computed(()=>{const map=new Map();for(const p of plans.value){const name=String(p.destination||'UNASSIGNED').toUpperCase()==='FG'?'FINISH GOODS':String(p.destination||'UNASSIGNED').toUpperCase();if(!map.has(name))map.set(name,{name,lines:0,planned:0,actual:0});const d=map.get(name);d.lines++;d.planned+=Number(p.qty_plan||0);d.actual+=actualOf(p)}return [...map.values()].sort((a,b)=>b.lines-a.lines)})
const completedLines=computed(()=>plans.value.filter(p=>remainingOf(p)<=0||['DONE','SELESAI','COMPLETED'].includes(String(p.status||'').toUpperCase())).length)
const inProgressLines=computed(()=>plans.value.filter(p=>remainingOf(p)>0&&actualOf(p)>0).length)
const destinationOf=p=>String(p.destination||'').toUpperCase()==='FG'?'FINISH GOODS':(p.destination||'—')
const statusOf=p=>remainingOf(p)<=0||['DONE','SELESAI','COMPLETED'].includes(String(p.status||'').toUpperCase())?'COMPLETED':actualOf(p)>0?'IN PROGRESS':'NOT STARTED'

const plans=computed(()=>store.planList)
const actualOf=p=>Number(p.qty_aktual ?? p.qty_actual ?? 0)
const remainingOf=p=>Number(p.sisa_kurang ?? Math.max(0,Number(p.qty_plan||0)-actualOf(p)))
const workGroups=computed(()=>{
 const groups=new Map()
 for(const p of plans.value){
  const workNo=String(p.work_no||'').trim()
  const key=workNo ? 'work:'+workNo.toUpperCase() : 'unassigned:'+p.id
  if(!groups.has(key))groups.set(key,{key,workNo:workNo||'No Material not assigned',erpCode:p.erp_code||'',rows:[],planned:0,actual:0,remaining:0,processed:0,notStarted:0,completed:0})
  const g=groups.get(key),actualQty=actualOf(p),remainingQty=remainingOf(p)
  g.rows.push(p);g.planned+=Number(p.qty_plan||0);g.actual+=actualQty;g.remaining+=remainingQty
  if(remainingQty<=0 || ['DONE','SELESAI','COMPLETED'].includes(String(p.status||'').toUpperCase()))g.completed++
  else if(actualQty>0)g.processed++
  else g.notStarted++
 }
 return [...groups.values()].sort((a,b)=>a.workNo.localeCompare(b.workNo))
})
const selectedWork=computed(()=>workGroups.value.find(g=>g.key===selectedWorkKey.value)||null)
function workStatus(g){if(g.rows.length&&g.completed===g.rows.length)return 'COMPLETED';if(g.processed||g.completed)return 'IN PROGRESS';return 'NOT STARTED'}
const openPlans=computed(()=>plans.value.filter(p=>!['DONE','SELESAI','COMPLETED'].includes(String(p.status||'').toUpperCase())))
const planned=computed(()=>plans.value.reduce((s,p)=>s+Number(p.qty_plan||0),0))
const actual=computed(()=>plans.value.reduce((s,p)=>s+Number(p.qty_actual||p.qty_aktual||0),0))
const rate=computed(()=>planned.value?Math.min(100,Math.round(actual.value/planned.value*100)):0)
const activeBalances=computed(()=>Object.entries(store.balances||{}).filter(([,b])=>Math.abs(Number(b.net_balance ?? b.qty ?? 0))>0).map(([key,b])=>{const [destination,itemId]=key.split('__');return {key,destination:destination==='FG'?'FINISH GOODS':destination,item:store.items[itemId],balance:Number(b.net_balance ?? b.qty ?? 0),reference:b.ref_nota_terakhir||'—'}}))
const today=computed(()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')})
const urgentPlans=computed(()=>openPlans.value.filter(p=>p.due_date&& (p.due_date<=(()=>{const d=new Date();d.setDate(d.getDate()+Number(p.reminder_hari||0));return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')})())).sort((a,b)=>String(a.due_date).localeCompare(String(b.due_date))).slice(0,8))
const metrics=computed(()=>[
 {label:'ACTIVE MATERIALS',value:store.itemList.length,sub:'Registered material items'},
 {label:'OPEN SUPPLY PLANS',value:openPlans.value.length,sub:'Awaiting fulfillment'},
 {label:'LOW STOCK ITEMS',value:store.lowStockItems.length,sub:store.criticalStockItems.length+' critical alerts'},
 {label:'FULFILLMENT RATE',value:rate.value+'%',sub:'Actual quantity vs planned'}
])
</script>
<template>
  <section class="ops-summary">
    <div class="ops-summary-copy"><p class="eyebrow">LIVE OPERATIONS / J4</p><h2>Warehouse at a glance</h2><p>Material readiness, production demand and fulfilment status in one view.</p></div>
    <div class="summary-progress"><span>OVERALL FULFILMENT</span><strong>{{rate}}%</strong><div class="progress-track"><i :style="{width:rate+'%'}"></i></div><small>{{$fmtNumber(actual)}} / {{$fmtNumber(planned)}} planned units</small></div>
  </section>
  <div class="metric-grid">
    <article v-for="metric in metrics" :key="metric.label" class="metric-card"><div class="metric-topline"><span>{{metric.label}}</span><span class="metric-bullet"></span></div><strong>{{metric.value}}</strong><small>{{metric.sub}}</small></article>
  </div>
  <div class="dashboard-grid">
    <section class="panel dashboard-main-panel">
      <div class="panel-head"><div><p class="eyebrow">PRODUCTION CONTROL</p><h3>Work note register</h3><p class="subtle">Each Work Note groups its material lines across multiple ERP Codes.</p></div><span class="count-pill">{{workGroups.length}} WORK NOTES</span></div>
      <div class="toolbar"><input v-model="dashboardSearch" class="field search-field" placeholder="Search work note, ERP code or material…"><select v-model="dashboardStatus" class="field"><option value="ALL">All statuses</option><option>NOT STARTED</option><option>IN PROGRESS</option><option>COMPLETED</option></select><button class="btn btn-light" @click="resetDashboardFilters">Reset</button></div>
      <div class="work-note-list">
        <button v-for="group in workGroups.filter(g=>{const q=dashboardSearch.trim().toLowerCase();const status=workStatus(g);return (!q||[g.workNo,...g.rows.map(p=>p.erp_code),...g.rows.map(p=>store.items[p.item_uid]?.nama_id)].join(' ').toLowerCase().includes(q))&&(dashboardStatus==='ALL'||status===dashboardStatus)})" :key="group.key" class="work-note-row" :class="{'selected':selectedWorkKey===group.key}" @click="selectedWorkKey=group.key">
          <span class="work-note-icon"><ClipboardList :size="17"/></span><span class="work-note-info"><strong>{{group.workNo}}</strong><small>{{group.rows.length}} material lines · {{[...new Set(group.rows.map(p=>p.erp_code).filter(Boolean))].length}} ERP codes</small></span>
          <span class="work-note-qty"><strong>{{$fmtNumber(group.remaining)}}</strong><small>remaining</small></span>
          <span class="status-chip" :class="'status-'+workStatus(group).toLowerCase().replaceAll(' ','-')">{{workStatus(group)}}</span><span class="row-chevron">›</span>
        </button>
        <div v-if="!workGroups.length" class="empty-state">No work notes have been registered.</div>
      </div>
    </section>
    <section class="panel dashboard-side-panel"><div class="panel-head"><div><p class="eyebrow">WAREHOUSE HEALTH</p><h3>Stock alerts</h3></div></div>
      <div class="alert-number"><strong>{{store.lowStockItems.length}}</strong><span>materials at or below minimum stock</span></div>
      <div v-for="item in store.lowStockItems.slice(0,6)" :key="item.id" class="alert-material"><span class="alert-dot" :class="{'critical':Number(item.stok)<=Number(item.min_stock)*.5}"></span><span><strong>{{item.material_no}}</strong><small>{{item.nama_id}}</small></span><b>{{$fmtNumber(item.stok)}} {{item.uom}}</b></div>
      <p v-if="!store.lowStockItems.length" class="empty-state">No low-stock alerts.</p>
    </section>
  </div>
  <section class="panel"><div class="panel-head"><div><p class="eyebrow">MOVEMENT ACTIVITY</p><h3>Dispatch activity</h3></div></div><ActivityChart/></section>
  <div v-if="selectedWork" class="modal-backdrop" @click.self="selectedWorkKey=''"><section class="panel detail-modal work-detail"><div class="panel-head"><div><p class="eyebrow">WORK NOTE DETAIL</p><h3>{{selectedWork.workNo}}</h3><p class="subtle">{{selectedWork.rows.length}} material lines across ERP Codes</p></div><button class="btn btn-light" @click="selectedWorkKey=''">Close</button></div>
    <div class="work-detail-stats"><div><span>Planned</span><strong>{{$fmtNumber(selectedWork.planned)}}</strong></div><div><span>Dispatched</span><strong>{{$fmtNumber(selectedWork.actual)}}</strong></div><div><span>Remaining</span><strong>{{$fmtNumber(selectedWork.remaining)}}</strong></div></div>
    <div class="table-scroll"><table><thead><tr><th>ERP Code</th><th>Material No.</th><th>Item Name</th><th>Paikong</th><th>Planned</th><th>Actual</th><th>Status</th></tr></thead><tbody><tr v-for="p in selectedWork.rows" :key="p.id"><td>{{p.erp_code||'—'}}</td><td>{{store.items[p.item_uid]?.material_no||'—'}}</td><td>{{store.items[p.item_uid]?.nama_id||'—'}}</td><td>{{p.plan_reference||'—'}}</td><td>{{$fmtNumber(p.qty_plan)}} {{store.items[p.item_uid]?.uom}}</td><td>{{$fmtNumber(actualOf(p))}} {{store.items[p.item_uid]?.uom}}</td><td><span class="status-chip" :class="'status-'+statusOf(p).toLowerCase().replaceAll(' ','-')">{{statusOf(p)}}</span></td></tr></tbody></table></div>
  </section></div>
</template>