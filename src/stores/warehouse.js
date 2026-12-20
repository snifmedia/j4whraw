import { defineStore } from 'pinia'
import { onValue, ref } from 'firebase/database'
import { db } from '../services/firebase'

const paths = ['items','supply_plans','balances','transactions','master_options','warehouse_blocks','block_stock']
const optionalPaths = new Set(['master_options','warehouse_blocks','block_stock'])
export const useWarehouseStore = defineStore('warehouse', {
  state: () => ({ items:{}, supply_plans:{}, balances:{}, transactions:{}, master_options:{}, warehouse_blocks:{}, block_stock:{}, connected:false, loading:true, loadedPaths:[], errors:[], warnings:[], stops:[] }),
  getters: {
    itemList: s => Object.entries(s.items).map(([id,item]) => ({ id, ...item })).sort((a,b)=>String(a.material_no||'').localeCompare(String(b.material_no||''),undefined,{numeric:true,sensitivity:'base'})),
    planList: s => Object.entries(s.supply_plans).map(([id,plan]) => ({ id, ...plan })),
    transactionList: s => Object.entries(s.transactions).map(([id,tx]) => ({ id, ...tx })).sort((a,b)=>(b.timestamp||0)-(a.timestamp||0)),
    lowStockItems: s => Object.entries(s.items).map(([id,item])=>({id,...item})).filter(i=>Number(i.min_stock||0)>0 && Number(i.stok||0)<=Number(i.min_stock||0)).sort((a,b)=>String(a.material_no||'').localeCompare(String(b.material_no||''),undefined,{numeric:true,sensitivity:'base'})),
    criticalStockItems() { return this.lowStockItems.filter(i=>Number(i.stok||0)<=Number(i.min_stock||0)*0.5) }
  },
  actions: {
    start() {
      if (this.stops.length) return
      this.loadedPaths=[]
      this.errors=[]
      this.warnings=[]
      this.loading=true
      this.stops.push(onValue(ref(db,'.info/connected'),s=>{this.connected=s.val()===true}))
      for (const path of paths) this.stops.push(onValue(ref(db,path),s=>{this[path]=s.val()||{};this.errors=this.errors.filter(message=>!message.startsWith(path+':'));this.warnings=this.warnings.filter(message=>!message.startsWith(path+':'));if(!this.loadedPaths.includes(path))this.loadedPaths.push(path);this.loading=this.loadedPaths.length<paths.length},e=>{const message=path+': '+e.message;const target=optionalPaths.has(path)?this.warnings:this.errors;if(!target.includes(message))target.push(message);if(!this.loadedPaths.includes(path))this.loadedPaths.push(path);this.loading=this.loadedPaths.length<paths.length}))
    },
    stop() { this.stops.forEach(fn=>fn()); this.stops=[]; this.items={}; this.supply_plans={}; this.balances={}; this.transactions={}; this.master_options={}; this.warehouse_blocks={}; this.block_stock={}; this.connected=false; this.loading=true; this.loadedPaths=[]; this.errors=[]; this.warnings=[] }
  }
})