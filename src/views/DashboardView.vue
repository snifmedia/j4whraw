<script setup>
import { computed } from 'vue'
import { useWarehouseStore } from '../stores/warehouse'
import ActivityChart from '../components/ActivityChart.vue'
const store=useWarehouseStore()
const plans=computed(()=>store.planList)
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
  <section class="hero-panel"><div><p class="eyebrow">PLANNING &amp; MATERIAL CONTROL</p><h3>Plan clearly.<br>Deliver on time.</h3><p>Monitor material readiness, supply plans, and warehouse stock from one workspace.</p></div><div class="hero-stat"><span>OPEN WORKLOAD</span><strong>{{openPlans.length}}</strong><small>active plans</small></div></section>
  <div class="metric-grid"><article v-for="m in metrics" :key="m.label" class="metric-card"><p>{{m.label}}</p><strong>{{m.value}}</strong><small>{{m.sub}}</small></article></div>
  <div class="content-grid"><section class="panel"><div class="panel-head"><div><p class="eyebrow">INVENTORY HEALTH</p><h3>Low Stock Alerts</h3></div><span class="count-pill">{{store.lowStockItems.length}} items</span></div><div v-if="!store.lowStockItems.length" class="empty-state">No items below their minimum stock level.</div><div v-for="item in store.lowStockItems.slice(0,8)" :key="item.id" class="list-row"><div><b>{{item.material_no||item.nama_id}}</b><small>{{item.nama_id}}</small></div><strong>{{item.stok||0}} / {{item.min_stock}}</strong></div></section><section class="panel"><div class="panel-head"><div><p class="eyebrow">MOVEMENT</p><h3>Recent Stock Activity</h3></div></div><ActivityChart/></section></div>
  <div class="content-grid mt-4"><section class="panel"><div class="panel-head"><div><p class="eyebrow">PLANNING ALERTS</p><h3>Due Date &amp; Overdue Plans</h3></div><span class="count-pill">{{urgentPlans.length}} priority</span></div><div v-for="p in urgentPlans" :key="p.id" class="list-row"><div><b>{{p.work_no}} · {{store.items[p.item_uid]?.material_no || p.item_uid}}</b><small>{{p.destination}} · Due {{p.due_date}}</small></div><strong :class="p.due_date<today?'text-red-600':''">{{p.due_date<today?'OVERDUE':p.due_date===today?'DUE TODAY':'UPCOMING'}}</strong></div><p v-if="!urgentPlans.length" class="empty-state">No urgent supply plan reminders.</p></section><section class="panel"><div class="panel-head"><div><p class="eyebrow">CARRY-OVER CONTROL</p><h3>Outstanding Balances</h3></div><span class="count-pill">{{activeBalances.length}} active</span></div><div v-for="b in activeBalances" :key="b.key" class="list-row"><div><b>{{b.item?.material_no || b.key.split('__')[1]}}</b><small>{{b.destination}} · Ref {{b.reference}}</small></div><strong>{{Math.abs(b.balance)}} {{b.item?.uom || ''}} · {{b.balance>0?'SHORTAGE':'CREDIT'}}</strong></div><p v-if="!activeBalances.length" class="empty-state">No outstanding carry-over balances.</p></section></div>
</template>