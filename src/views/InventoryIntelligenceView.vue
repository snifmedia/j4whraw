<script setup>
import { computed, ref } from 'vue'
import { useWarehouseStore } from '../stores/warehouse'
const store=useWarehouseStore()
const search=ref('')
const filter=ref('ALL')
const selected=ref('')
const now=Date.now(), hari=86400000
const stamp=v=>{const n=typeof v==='number'?v:Date.parse(v||'');return Number.isFinite(n)?(n<1e12?n*1000:n):0}
const date=v=>v?new Date(v).toLocaleDateString('en-GB',{hari:'2-digit',month:'short',year:'numeric'}):'—'
const rows=computed(()=>store.itemList.map(item=>{
 const tx=store.transactionList.filter(t=>t.item_uid===item.id&&String(t.type).toUpperCase()==='PICKING_ACTUAL'&&Number(t.qty)>0).map(t=>({...t,time:stamp(t.timestamp??t.at)})).filter(t=>t.time>0&&t.time<=now&&t.time>=now-365*hari)
 const recent=tx.filter(t=>t.time>=now-30*hari),history=tx.filter(t=>t.time>=now-90*hari)
 const qty30=recent.reduce((s,t)=>s+Number(t.qty),0),qty90=history.reduce((s,t)=>s+Number(t.qty),0)
 const active=new Set(history.map(t=>new Date(t.time).toISOString().slice(0,10))).size
 const last=tx.reduce((m,t)=>Math.max(m,t.time),0),age=item.created_at?Math.max(0,(now-stamp(item.created_at))/hari):0
 let movement='DATA BELUM CUKUP'
 if(age>=90&&(!last||last<now-90*hari))movement='STOK TIDAK BERGERAK'
 else if(last&&now-last>30*hari)movement='PERPUTARAN LAMBAT'
 else if(age>=30&&qty90>0)movement=active>=5&&qty30/30>=qty90/90*1.25?'PERPUTARAN CEPAT':active>=5?'PERPUTARAN NORMAL':'PERPUTARAN LAMBAT'
 const stock=Math.max(0,Number(item.stok)||0),avg=qty30>0?qty30/30:qty90/90,haris=avg>0?stock/avg:null
 const demand=store.planList.filter(p=>p.item_uid===item.id&&!['DONE','SELESAI','COMPLETED'].includes(String(p.status||'').toUpperCase())).reduce((s,p)=>s+Math.max(0,Number(p.sisa_kurang??(Number(p.qty_plan||0)-Number(p.qty_aktual??p.qty_actual??0)))||0),0)
 let risk='HEALTHY'
 if(demand>stock)risk='PLAN SHORTAGE';else if(stock===0)risk='OUT OF STOCK';else if(haris!==null&&haris<=7)risk='CRITICAL';else if(haris!==null&&haris<=14)risk='REORDER';else if(Number(item.min_stock||0)>0&&stock<=Number(item.min_stock))risk='BELOW MINIMUM'
 return {...item,stock,qty30,qty90,avg,haris,last,demand,movement,risk,depletion:haris===null?0:now+Math.ceil(haris)*hari}
}))
const filtered=computed(()=>rows.value.filter(i=>(filter.value==='ALL'||i.movement===filter.value)&&[i.material_no,i.nama_id,i.brand,i.area].join(' ').toLowerCase().includes(search.value.toLowerCase())))
const current=computed(()=>rows.value.find(i=>i.id===selected.value))
const total=v=>rows.value.filter(i=>i.movement===v).length
</script>
<template>
<section class="inventory-intel-hero"><div><p class="eyebrow">KINERJA MATERIAL</p><h3>ANALISIS PERSEDIAAN.</h3><p>Tren pemakaian, cakupan stok, dan risiko kekurangan.</p></div><div class="intel-hero-stat"><span>MATERIAL BERISIKO</span><strong>{{rows.filter(i=>['PLAN SHORTAGE','OUT OF STOCK','CRITICAL'].includes(i.risk)).length}}</strong></div></section>
<div class="intel-kpi-grid"><article class="intel-kpi"><span>PERPUTARAN CEPAT</span><strong>{{total('PERPUTARAN CEPAT')}}</strong></article><article class="intel-kpi"><span>PERPUTARAN NORMAL</span><strong>{{total('PERPUTARAN NORMAL')}}</strong></article><article class="intel-kpi"><span>PERPUTARAN LAMBAT</span><strong>{{total('PERPUTARAN LAMBAT')}}</strong></article><article class="intel-kpi"><span>STOK TIDAK BERGERAK</span><strong>{{total('STOK TIDAK BERGERAK')}}</strong></article></div>
<section class="panel intel-register"><div class="panel-head"><div><p class="eyebrow">PEMANTAUAN STOK</p><h3>Daftar Kondisi Persediaan</h3><p class="subtle">Berdasarkan pemakaian pengiriman. Pemeriksaan stok tidak dihitung.</p></div><span class="intel-result-count">{{filtered.length}} / {{rows.length}} MATERIAL</span></div>
<div class="intel-filters"><input v-model="search" class="field" placeholder="Search material, item or area…" aria-label="Search inventory"><select v-model="filter" class="field" aria-label="Filter movement"><option value="ALL">Semua Kategori Pergerakan</option><option>PERPUTARAN CEPAT</option><option>PERPUTARAN NORMAL</option><option>PERPUTARAN LAMBAT</option><option>STOK TIDAK BERGERAK</option><option>DATA BELUM CUKUP</option></select></div>
<div class="table-scroll mt-4 intel-table-wrap"><table class="intel-table"><thead><tr><th>Material</th><th>Pergerakan</th><th>Stok / Pemakaian</th><th>Cakupan / Perkiraan Habis</th><th>Kebutuhan Rencana</th><th>Risiko</th></tr></thead><tbody><tr v-for="i in filtered" :key="i.id"><td data-label="Material"><button class="table-link intel-material-link" @click="selected=i.id">{{i.material_no||'—'}}</button><small>{{i.brand||'NIKE'}} · {{i.nama_id||'Unnamed item'}}<template v-if="i.area"> · {{i.area}}</template></small></td><td data-label="Pergerakan"><span class="intel-tag" :class="'move-'+i.movement.toLowerCase().replaceAll(' ','-')">{{i.movement}}</span></td><td data-label="Stok / Pemakaian"><strong>{{$fmtNumber(i.stock)}} {{i.uom}}</strong><small>Rata-rata {{$fmtNumber(i.avg||0)}} {{i.uom}}/hari</small></td><td data-label="Cakupan / Perkiraan Habis"><strong>{{i.haris===null?'Belum dapat diprediksi':Math.floor(i.haris)+' haris'}}</strong><small>Perkiraan habis: {{date(i.depletion)}}</small></td><td data-label="Kebutuhan Rencana"><strong>{{$fmtNumber(i.demand)}} {{i.uom}}</strong><small>Perencanaan terbuka</small></td><td data-label="Risiko"><span class="intel-tag" :class="'risk-'+i.risk.toLowerCase().replaceAll(' ','-')">{{i.risk}}</span></td></tr><tr v-if="!filtered.length"><td colspan="6" class="empty-state">Material tidak ditemukan.</td></tr></tbody></table></div>
<p class="migration-note intel-footnote">Pergerakan is based on actual dispatch history. Dead stock requires no dispatch for 90+ haris and item age of at least 90 haris. Forecast is an estimate from recent usage; actual depletion may change with demand.</p></section>
<div v-if="current" class="modal-backdrop" @click.self="selected=''"><section class="panel detail-modal intel-detail unified-detail-modal" role="dialog" aria-modal="true" aria-labelledby="intel-detail-title"><div class="panel-head"><div><p class="eyebrow">KINERJA MATERIAL</p><h3 id="intel-detail-title">{{current.material_no}} · {{current.nama_id}}</h3></div><button class="btn btn-light" @click="selected=''">Close</button></div><div class="intel-detail-grid"><div><span>Stok Saat Ini</span><strong>{{$fmtNumber(current.stock)}} {{current.uom}}</strong></div><div><span>Pemakaian 30 Hari</span><strong>{{$fmtNumber(current.qty30)}} {{current.uom}}</strong></div><div><span>Pemakaian 90 Hari</span><strong>{{$fmtNumber(current.qty90)}} {{current.uom}}</strong></div><div><span>Pengiriman Terakhir</span><strong>{{date(current.last)}}</strong></div><div><span>Cakupan Stok</span><strong>{{current.haris===null?'Belum dapat diprediksi':Math.floor(current.haris)+' haris'}}</strong></div><div><span>Perkiraan Tanggal Habis</span><strong>{{date(current.depletion)}}</strong></div><div><span>Open Kebutuhan Rencana</span><strong>{{$fmtNumber(current.demand)}} {{current.uom}}</strong></div><div><span>Stok Setelah Rencana</span><strong>{{$fmtNumber(current.stock-current.demand)}} {{current.uom}}</strong></div></div><div class="intel-recommendation"><p class="eyebrow">TINDAKAN YANG DISARANKAN</p><strong>{{current.risk==='PLAN SHORTAGE'?'Review open Supply Plans; demand exceeds available stock.':current.risk==='OUT OF STOCK'?'Check urgent material requirements and replenish stock.':current.risk==='CRITICAL'?'Prioritize replenishment and confirm incoming supply.':current.movement==='STOK TIDAK BERGERAK'?'Review transfer, reuse, return or disposal options.':current.movement==='PERPUTARAN LAMBAT'?'Review excess stock and reduce replenishment quantity.':'Monitor usage and replenish according to demand.'}}</strong></div></section></div>
</template>
