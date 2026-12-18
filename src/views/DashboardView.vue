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
</template>