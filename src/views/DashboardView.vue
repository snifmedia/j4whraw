<script setup>
import { computed, ref } from 'vue'
import { useWarehouseStore } from '../stores/warehouse'
import ActivityChart from '../components/ActivityChart.vue'
const store=useWarehouseStore()
const selectedWorkKey=ref('')

const dashboardRows=computed(()=>[...plans.value].sort((a,b)=>String(a.work_no||'').localeCompare(String(b.work_no||''))||String(a.due_date||'9999').localeCompare(String(b.due_date||'9999'))))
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
  <section class="hero-panel"><div><p class="eyebrow">PLANNING &amp; MATERIAL CONTROL</p><h3>Work order visibility.<br>From plan to delivery.</h3><p>Track every Nota Kerja / No Material and see which materials have been processed, are in progress, or have not started.</p></div><div class="hero-stat"><span>ACTIVE WORK ORDERS</span><strong>{{workGroups.length}}</strong><small>Nota Kerja / No Material</small></div></section>
  <div class="metric-grid"><article class="metric-card"><p>NOTA KERJA / NO MATERIAL</p><strong>{{workGroups.length}}</strong><small>Registered work orders</small></article><article class="metric-card"><p>MATERIAL LINES</p><strong>{{plans.length}}</strong><small>All planned materials</small></article><article class="metric-card"><p>PROCESSED / IN PROGRESS</p><strong>{{workGroups.reduce((n,g)=>n+g.processed+g.completed,0)}}</strong><small>Material lines with actual delivery</small></article><article class="metric-card"><p>NOT STARTED</p><strong>{{workGroups.reduce((n,g)=>n+g.notStarted,0)}}</strong><small>Material lines awaiting dispatch</small></article></div>
  <section class="panel">
    <div class="panel-head"><div><p class="eyebrow">PRIMARY PLANNING REGISTER</p><h3>Material Requirements Overview</h3><p class="subtle">No Material, Item Name, Destination, and Paikong are the primary planning information.</p></div><span class="count-pill">{{dashboardRows.length}} item lines</span></div>
    <div class="table-scroll mt-4"><table>
      <thead><tr><th>No Material</th><th>Item Name</th><th>Destination</th><th>Paikong</th><th>Planned Qty</th><th>Actual Qty</th><th>Remaining</th><th>Status</th></tr></thead>
      <tbody><tr v-for="p in dashboardRows" :key="p.id">
        <td><button type="button" class="table-link" @click="selectedWorkKey='work:'+String(p.work_no||'').toUpperCase()">{{p.work_no||'—'}}</button></td>
        <td><div class="item-cell"><img v-if="store.items[p.item_uid]?.foto_url" :src="store.items[p.item_uid].foto_url" class="item-photo" :alt="store.items[p.item_uid]?.nama_id||'Item photo'"><div><b>{{store.items[p.item_uid]?.nama_id||'—'}}</b><small class="subtle">{{store.items[p.item_uid]?.material_no||'—'}}</small></div></div></td>
        <td>{{destinationOf(p)}}</td><td>{{p.plan_reference||'—'}}</td><td>{{p.qty_plan??0}} {{store.items[p.item_uid]?.uom||''}}</td><td>{{actualOf(p)}} {{store.items[p.item_uid]?.uom||''}}</td><td>{{remainingOf(p)}} {{store.items[p.item_uid]?.uom||''}}</td><td><span class="work-order-status" :class="statusOf(p).toLowerCase().replaceAll(' ','-')">{{statusOf(p)}}</span></td>
      </tr><tr v-if="!dashboardRows.length"><td colspan="8" class="empty-state">No supply plan records found. Create a Supply Plan to populate this dashboard.</td></tr></tbody>
    </table></div>
  </section>
  <div class="content-grid mt-4">
    <section class="panel"><div class="panel-head"><div><p class="eyebrow">DESTINATION MONITORING</p><h3>Material Distribution by Destination</h3></div><span class="count-pill">{{destinationSummary.length}} destinations</span></div>
      <div v-if="!destinationSummary.length" class="empty-state">No destination data available.</div>
      <div v-for="d in destinationSummary" :key="d.name" class="list-row"><div><b>{{d.name}}</b><small>{{d.lines}} item lines · {{d.actual}} / {{d.planned}} dispatched</small></div><strong>{{d.planned?Math.round(d.actual/d.planned*100):0}}%</strong></div>
    </section>
    <section class="panel"><div class="panel-head"><div><p class="eyebrow">LINE STATUS</p><h3>Planning Fulfillment</h3></div></div>
      <div class="list-row"><div><b>Not Started</b><small>Awaiting first dispatch</small></div><strong>{{workGroups.reduce((n,g)=>n+g.notStarted,0)}}</strong></div>
      <div class="list-row"><div><b>In Progress</b><small>Partially dispatched</small></div><strong>{{inProgressLines}}</strong></div>
      <div class="list-row"><div><b>Completed</b><small>Fully fulfilled</small></div><strong>{{completedLines}}</strong></div>
    </section>
  </div>
  <section class="panel work-order-panel"><div class="panel-head"><div><p class="eyebrow">WORK ORDER TRACKER</p><h3>Nota Kerja / No Material Overview</h3><p class="subtle">Select a work order to inspect every material line and its processing progress.</p></div><span class="count-pill">{{workGroups.length}} work orders</span></div>
   <div v-if="!workGroups.length" class="empty-state">No Nota Kerja / No Material records found yet.</div>
   <div v-else class="work-order-grid"><button v-for="g in workGroups" :key="g.key" type="button" class="work-order-card" @click="selectedWorkKey=g.key"><div class="work-order-card-head"><span class="work-order-id">{{g.workNo}}</span><span class="work-order-status" :class="workStatus(g).toLowerCase().replaceAll(' ','-')">{{workStatus(g)}}</span></div><p v-if="g.erpCode" class="subtle">ERP Code · {{g.erpCode}}</p><div class="work-order-numbers"><span><b>{{g.rows.length}}</b><small>Materials</small></span><span><b>{{g.completed}}</b><small>Completed</small></span><span><b>{{g.processed}}</b><small>In progress</small></span><span><b>{{g.notStarted}}</b><small>Not started</small></span></div><div class="progress-track"><i :style="{width:(g.planned?Math.min(100,g.actual/g.planned*100):0)+'%'}"></i></div><div class="work-order-foot"><span>{{g.actual}} / {{g.planned}} processed</span><span>{{g.planned?Math.round(g.actual/g.planned*100):0}}%</span></div></button></div>
  </section>
  <div v-if="selectedWork" class="modal-backdrop" @click.self="selectedWorkKey=''"><section class="panel detail-modal work-order-detail" role="dialog" aria-modal="true" aria-label="Work order material progress"><div class="panel-head"><div><p class="eyebrow">WORK ORDER MATERIAL BREAKDOWN</p><h3>{{selectedWork.workNo}}</h3><p class="subtle">ERP Code · {{selectedWork.erpCode || '—'}} · {{selectedWork.rows.length}} material lines</p></div><button class="btn btn-light" type="button" @click="selectedWorkKey=''">Close</button></div><div class="work-order-summary"><span><b>{{selectedWork.planned}}</b><small>Planned Qty</small></span><span><b>{{selectedWork.actual}}</b><small>Actual Qty</small></span><span><b>{{selectedWork.remaining}}</b><small>Remaining Qty</small></span></div><div class="table-scroll mt-4"><table><thead><tr><th>Item</th><th>Plan</th><th>Actual</th><th>Remaining</th><th>Progress</th><th>Status</th><th>Due Date</th></tr></thead><tbody><tr v-for="p in selectedWork.rows" :key="p.id"><td><div class="item-cell"><img v-if="store.items[p.item_uid]?.foto_url" :src="store.items[p.item_uid].foto_url" class="item-photo" :alt="store.items[p.item_uid]?.nama_id || 'Material'"><div><b>{{store.items[p.item_uid]?.material_no || p.item_uid}}</b><small class="subtle">{{store.items[p.item_uid]?.nama_id || '—'}}</small></div></div></td><td>{{p.qty_plan ?? 0}} {{store.items[p.item_uid]?.uom || ''}}</td><td>{{actualOf(p)}} {{store.items[p.item_uid]?.uom || ''}}</td><td>{{remainingOf(p)}} {{store.items[p.item_uid]?.uom || ''}}</td><td><div class="mini-progress"><i :style="{width:(Number(p.qty_plan)?Math.min(100,actualOf(p)/Number(p.qty_plan)*100):0)+'%'}"></i></div>{{Number(p.qty_plan)?Math.round(actualOf(p)/Number(p.qty_plan)*100):0}}%</td><td><span class="work-order-status" :class="(remainingOf(p)<=0 || ['DONE','SELESAI','COMPLETED'].includes(String(p.status||'').toUpperCase()))?'completed':actualOf(p)>0?'in-progress':'not-started'">{{(remainingOf(p)<=0 || ['DONE','SELESAI','COMPLETED'].includes(String(p.status||'').toUpperCase()))?'COMPLETED':actualOf(p)>0?'IN PROGRESS':'NOT STARTED'}}</span></td><td>{{p.due_date || '—'}}</td></tr></tbody></table></div></section></div>
  <div class="content-grid"><section class="panel"><div class="panel-head"><div><p class="eyebrow">INVENTORY HEALTH</p><h3>Low Stock Alerts</h3></div><span class="count-pill">{{store.lowStockItems.length}} items</span></div><div v-if="!store.lowStockItems.length" class="empty-state">No items below their minimum stock level.</div><div v-for="item in store.lowStockItems.slice(0,8)" :key="item.id" class="list-row"><div><b>{{item.material_no||item.nama_id}}</b><small>{{item.nama_id}}</small></div><strong>{{item.stok||0}} / {{item.min_stock}}</strong></div></section><section class="panel"><div class="panel-head"><div><p class="eyebrow">MOVEMENT</p><h3>Recent Stock Activity</h3></div></div><ActivityChart/></section></div>
  <div class="content-grid mt-4"><section class="panel"><div class="panel-head"><div><p class="eyebrow">PLANNING ALERTS</p><h3>Due Date &amp; Overdue Plans</h3></div><span class="count-pill">{{urgentPlans.length}} priority</span></div><div v-for="p in urgentPlans" :key="p.id" class="list-row"><div><b>{{p.work_no}} · {{store.items[p.item_uid]?.material_no || p.item_uid}}</b><small>{{p.destination}} · Due {{p.due_date}}</small></div><strong :class="p.due_date<today?'text-red-600':''">{{p.due_date<today?'OVERDUE':p.due_date===today?'DUE TODAY':'UPCOMING'}}</strong></div><p v-if="!urgentPlans.length" class="empty-state">No urgent supply plan reminders.</p></section><section class="panel"><div class="panel-head"><div><p class="eyebrow">CARRY-OVER CONTROL</p><h3>Outstanding Balances</h3></div><span class="count-pill">{{activeBalances.length}} active</span></div><div v-for="b in activeBalances" :key="b.key" class="list-row"><div><b>{{b.item?.material_no || b.key.split('__')[1]}}</b><small>{{b.destination}} · Ref {{b.reference}}</small></div><strong>{{Math.abs(b.balance)}} {{b.item?.uom || ''}} · {{b.balance>0?'SHORTAGE':'CREDIT'}}</strong></div><p v-if="!activeBalances.length" class="empty-state">No outstanding carry-over balances.</p></section></div>
</template>