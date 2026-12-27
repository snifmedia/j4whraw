<script setup>
import { computed, ref } from 'vue'
import { useWarehouseStore } from '../stores/warehouse'

const store=useWarehouseStore()
const search=ref('')
const filter=ref('ALL')
const selected=ref('')
const now=Date.now(), day=86400000
const stamp=v=>{const n=typeof v==='number'?v:Date.parse(v||'');return Number.isFinite(n)?(n<1e12?n*1000:n):0}
const date=v=>v?new Date(v).toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric'}):'—'
const completedStatuses=new Set(['DONE','SELESAI','COMPLETED'])

// Aggregate dispatch activity once instead of scanning the full transaction history
// separately for every material.
const activityByItem=computed(()=>{
 const result=new Map()
 for(const [id,t] of Object.entries(store.transactions||{})){
  if(String(t.type).toUpperCase()!=='PICKING_ACTUAL'||Number(t.qty)<=0||!t.item_uid)continue
  const time=stamp(t.timestamp??t.at)
  if(!time||time>now||time<now-365*day)continue
  if(!result.has(t.item_uid))result.set(t.item_uid,{recent:[],history:[],last:0})
  const activity=result.get(t.item_uid)
  activity.last=Math.max(activity.last,time)
  if(time>=now-90*day)activity.history.push({time,qty:Number(t.qty)})
  if(time>=now-30*day)activity.recent.push(Number(t.qty))
 }
 return result
})

// Aggregate open plan demand once, avoiding a full Supply Plan scan per item.
const demandByItem=computed(()=>{
 const result=new Map()
 for(const p of Object.values(store.supply_plans||{})){
  if(!p.item_uid||completedStatuses.has(String(p.status||'').toUpperCase()))continue
  const remaining=Math.max(0,Number(p.sisa_kurang??(Number(p.qty_plan||0)-Number(p.qty_aktual??p.qty_actual??0)))||0)
  if(remaining)result.set(p.item_uid,(result.get(p.item_uid)||0)+remaining)
 }
 return result
})
const rows=computed(()=>store.itemList.map(item=>{
 const activity=activityByItem.value.get(item.id)||{recent:[],history:[],last:0}
 const qty30=activity.recent.reduce((sum,qty)=>sum+qty,0)
 const qty90=activity.history.reduce((sum,t)=>sum+t.qty,0)
 const activeDays=new Set(activity.history.map(t=>new Date(t.time).toISOString().slice(0,10))).size
 const last=activity.last
 const age=item.created_at?Math.max(0,(now-stamp(item.created_at))/day):0
 let movement='INSUFFICIENT DATA'
 if(age>=90&&(!last||last<now-90*day))movement='DEAD STOCK'
 else if(last&&now-last>30*day)movement='SLOW MOVING'
 else if(age>=30&&qty90>0)movement=activeDays>=5&&qty30/30>=qty90/90*1.25?'FAST MOVING':activeDays>=5?'NORMAL MOVING':'SLOW MOVING'
 const stock=Math.max(0,Number(item.stok)||0)
 const avg=qty30>0?qty30/30:qty90/90
 const days=avg>0?stock/avg:null
 const demand=demandByItem.value.get(item.id)||0
 let risk='HEALTHY'
 if(demand>stock)risk='PLAN SHORTAGE'
 else if(stock===0)risk='OUT OF STOCK'
 else if(days!==null&&days<=7)risk='CRITICAL'
 else if(days!==null&&days<=14)risk='REORDER'
 else if(Number(item.min_stock||0)>0&&stock<=Number(item.min_stock))risk='BELOW MINIMUM'
 return {...item,stock,qty30,qty90,avg,days,last,demand,movement,risk,depletion:days===null?0:now+Math.ceil(days)*day}
}))
const filtered=computed(()=>{
 const term=search.value.trim().toLowerCase()
 return rows.value.filter(i=>(filter.value==='ALL'||i.movement===filter.value)&&(!term||[i.material_no,i.nama_id,i.brand,i.area].join(' ').toLowerCase().includes(term)))
})
const current=computed(()=>rows.value.find(i=>i.id===selected.value))
const atRiskCount=computed(()=>rows.value.filter(i=>['PLAN SHORTAGE','OUT OF STOCK','CRITICAL'].includes(i.risk)).length)
const total=v=>rows.value.filter(i=>i.movement===v).length
</script>
<template>
<section class="inventory-intel-hero"><div><p class="eyebrow">J4 / MATERIAL PERFORMANCE</p><h3>INVENTORY INTELLIGENCE.</h3><p>Movement trends, stock coverage and supply risk.</p></div><div class="intel-hero-stat"><span>AT-RISK MATERIALS</span><strong>{{atRiskCount}}</strong></div></section>
<div class="intel-kpi-grid"><article class="intel-kpi"><span>FAST MOVING</span><strong>{{total('FAST MOVING')}}</strong></article><article class="intel-kpi"><span>NORMAL MOVING</span><strong>{{total('NORMAL MOVING')}}</strong></article><article class="intel-kpi"><span>SLOW MOVING</span><strong>{{total('SLOW MOVING')}}</strong></article><article class="intel-kpi"><span>DEAD STOCK</span><strong>{{total('DEAD STOCK')}}</strong></article></div>
<section class="panel intel-register"><div class="panel-head"><div><p class="eyebrow">STOCK MONITORING</p><h3>Inventory Health Register</h3><p class="subtle">Dispatch usage only. Stock Opname is excluded.</p></div><span class="intel-result-count">{{filtered.length}} / {{rows.length}} ITEMS</span></div>
<div class="intel-filters"><input v-model="search" class="field" placeholder="Search material, item or area…" aria-label="Search inventory"><select v-model="filter" class="field" aria-label="Filter movement"><option value="ALL">All movement classes</option><option>FAST MOVING</option><option>NORMAL MOVING</option><option>SLOW MOVING</option><option>DEAD STOCK</option><option>INSUFFICIENT DATA</option></select></div>
<div class="table-scroll mt-4 intel-table-wrap"><table class="intel-table"><thead><tr><th>Material</th><th>Movement</th><th>Stock / Usage</th><th>Coverage / ETA</th><th>Plan Demand</th><th>Risk</th></tr></thead><tbody><tr v-for="i in filtered" :key="i.id"><td data-label="Material"><button class="table-link intel-material-link" @click="selected=i.id">{{i.material_no||'—'}}</button><small>{{i.brand||'NIKE'}} · {{i.nama_id||'Unnamed item'}}<template v-if="i.area"> · {{i.area}}</template></small></td><td data-label="Movement"><span class="intel-tag" :class="'move-'+i.movement.toLowerCase().replaceAll(' ','-')">{{i.movement}}</span></td><td data-label="Stock / Usage"><strong>{{$fmtNumber(i.stock)}} {{i.uom}}</strong><small>Avg. {{$fmtNumber(i.avg||0)}} {{i.uom}}/day</small></td><td data-label="Coverage / ETA"><strong>{{i.days===null?'No forecast':Math.floor(i.days)+' days'}}</strong><small>Est. empty: {{date(i.depletion)}}</small></td><td data-label="Plan Demand"><strong>{{$fmtNumber(i.demand)}} {{i.uom}}</strong><small>Open supply plans</small></td><td data-label="Risk"><span class="intel-tag" :class="'risk-'+i.risk.toLowerCase().replaceAll(' ','-')">{{i.risk}}</span></td></tr><tr v-if="!filtered.length"><td colspan="6" class="empty-state">No matching material found.</td></tr></tbody></table></div>
<p class="migration-note intel-footnote">Movement is based on actual dispatch history. Dead stock requires no dispatch for 90+ days and item age of at least 90 days. Forecast is an estimate from recent usage; actual depletion may change with demand.</p></section>
<div v-if="current" class="modal-backdrop" @click.self="selected=''"><section class="panel detail-modal intel-detail unified-detail-modal" role="dialog" aria-modal="true" aria-labelledby="intel-detail-title"><div class="panel-head"><div><p class="eyebrow">MATERIAL PERFORMANCE</p><h3 id="intel-detail-title">{{current.material_no}} · {{current.nama_id}}</h3></div><button class="btn btn-light" @click="selected=''">Close</button></div><div class="intel-detail-grid"><div><span>Current Stock</span><strong>{{$fmtNumber(current.stock)}} {{current.uom}}</strong></div><div><span>30-Day Usage</span><strong>{{$fmtNumber(current.qty30)}} {{current.uom}}</strong></div><div><span>90-Day Usage</span><strong>{{$fmtNumber(current.qty90)}} {{current.uom}}</strong></div><div><span>Last Dispatch</span><strong>{{date(current.last)}}</strong></div><div><span>Stock Coverage</span><strong>{{current.days===null?'No forecast':Math.floor(current.days)+' days'}}</strong></div><div><span>Estimated Empty Date</span><strong>{{date(current.depletion)}}</strong></div><div><span>Open Plan Demand</span><strong>{{$fmtNumber(current.demand)}} {{current.uom}}</strong></div><div><span>Stock After Plans</span><strong>{{$fmtNumber(current.stock-current.demand)}} {{current.uom}}</strong></div></div><div class="intel-recommendation"><p class="eyebrow">RECOMMENDED ACTION</p><strong>{{current.risk==='PLAN SHORTAGE'?'Review open Supply Plans; demand exceeds available stock.':current.risk==='OUT OF STOCK'?'Check urgent material requirements and replenish stock.':current.risk==='CRITICAL'?'Prioritize replenishment and confirm incoming supply.':current.movement==='DEAD STOCK'?'Review transfer, reuse, return or disposal options.':current.movement==='SLOW MOVING'?'Review excess stock and reduce replenishment quantity.':'Monitor usage and replenish according to demand.'}}</strong></div></section></div>
</template>
