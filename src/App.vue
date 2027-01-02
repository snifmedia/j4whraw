<script setup>
import { computed, defineAsyncComponent, onMounted, onUnmounted, ref, watch } from 'vue'
import { LayoutDashboard, Boxes, ClipboardList, Warehouse, Truck, History, PackageCheck, ChartNoAxesCombined, Settings, Menu, X, LogOut, CircleUserRound, ChevronRight } from 'lucide-vue-next'
import { useAuthStore } from './stores/auth'
import { useWarehouseStore } from './stores/warehouse'
const DashboardView=defineAsyncComponent(()=>import('./views/DashboardView.vue'))
const ItemsView=defineAsyncComponent(()=>import('./views/ItemsView.vue'))
const StockView=defineAsyncComponent(()=>import('./views/StockView.vue'))
const PlansView=defineAsyncComponent(()=>import('./views/PlansView.vue'))
const HistoryView=defineAsyncComponent(()=>import('./views/HistoryView.vue'))
const PickingView=defineAsyncComponent(()=>import('./components/PickingView.vue'))
const SettingsView=defineAsyncComponent(()=>import('./views/SettingsView.vue'))
const InventoryIntelligenceView=defineAsyncComponent(()=>import('./views/InventoryIntelligenceView.vue'))
const WarehouseMapView=defineAsyncComponent(()=>import('./views/WarehouseMapView.vue'))
const auth=useAuthStore(),warehouse=useWarehouseStore()
const active=ref('dashboard'),mobileMenuOpen=ref(false)
const views=[
{id:'dashboard',label:'Dashboard',icon:LayoutDashboard,group:'Overview',description:'Warehouse performance at a glance'},
{id:'items',label:'Item Master',icon:Boxes,group:'Materials',description:'Material catalogue and stock records'},
{id:'plans',label:'Supply Plan',icon:ClipboardList,group:'Materials',description:'Production material requirements'},
{id:'warehouse',label:'Warehouse Map',icon:Warehouse,group:'Operations',description:'Storage blocks and material locations'},
{id:'picking',label:'Picking & Dispatch',icon:Truck,group:'Operations',description:'Pick, verify and dispatch materials'},
{id:'stock',label:'Stock Control',icon:PackageCheck,group:'Operations',description:'Physical count and stock adjustments'},
{id:'history',label:'Transaction History',icon:History,group:'Analytics',description:'Material movement audit trail'},
{id:'intelligence',label:'Inventory Intelligence',icon:ChartNoAxesCombined,group:'Analytics',description:'Stock health and inventory insights'},
{id:'settings',label:'Master Settings',icon:Settings,group:'Administration',description:'Master data and access management'}]
const allowedIds=computed(()=>auth.role==='STOCK CONTROLLER'?views.map(v=>v.id):auth.role==='PICKER'?['dashboard','items','plans','warehouse','picking','history','intelligence']:['dashboard','items','plans','warehouse','history','stock','intelligence'])
const visibleViews=computed(()=>views.filter(v=>allowedIds.value.includes(v.id)))
const groups=computed(()=>[...new Set(visibleViews.value.map(v=>v.group))].map(name=>({name,items:visibleViews.value.filter(v=>v.group===name)})))
const currentView=computed(()=>views.find(v=>v.id===active.value)||views[0])
const userLabel=computed(()=>auth.user?.displayName||auth.user?.email?.split('@')[0]||'Operator')
watch(visibleViews,allowed=>{if(!allowed.some(v=>v.id===active.value))active.value='dashboard'},{immediate:true})
watch(()=>auth.user,user=>{if(user)warehouse.start();else warehouse.stop()},{immediate:true})
watch(active,()=>{mobileMenuOpen.value=false})
onMounted(()=>auth.init())
onUnmounted(()=>warehouse.stop())
</script>
<template>
<div class="app-frame">
 <template v-if="!auth.ready"><div class="auth-loading"><span class="loading-mark">J4</span><p>Preparing warehouse workspace</p></div></template>
 <template v-else-if="!auth.user">
  <main class="auth-screen"><section class="auth-card">
   <img class="auth-logo" src="https://www.disnakerja.com/wp-content/uploads/2020/12/PT-Golden-Victory-Manufacturies.jpg" alt="Golden Victory">
   <div class="auth-brand-line">WH RAW MATERIAL · J4</div><h1>Material<br>Control.</h1>
   <p>One workspace to manage materials, inventory, supply planning and dispatch.</p>
   <button class="auth-google-button" @click="auth.login()">Continue with Google <span>↗</span></button>
   <p v-if="auth.error" class="auth-error">{{auth.error}}</p><div class="auth-foot">SECURE WORKSPACE · AUTHORIZED ACCESS ONLY</div>
  </section><div class="auth-side-note">WAREHOUSE OPERATIONS<br>MADE CLEAR.</div></main>
 </template>
 <template v-else>
  <div class="workspace">
   <aside class="sidebar" :class="{'sidebar-open':mobileMenuOpen}">
    <div class="sidebar-brand"><img src="https://www.disnakerja.com/wp-content/uploads/2020/12/PT-Golden-Victory-Manufacturies.jpg" alt="Golden Victory"><div><strong>WH RAW MATERIAL</strong><small>J4 · OPERATIONS</small></div><button class="sidebar-close" aria-label="Close menu" @click="mobileMenuOpen=false"><X :size="19"/></button></div>
    <div class="sidebar-context"><span class="context-dot"></span><span>WORKSPACE</span><span class="context-code">J4</span></div>
    <nav class="side-navigation" aria-label="Main navigation">
     <div v-for="group in groups" :key="group.name" class="side-group"><p class="side-group-label">{{group.name}}</p>
      <button v-for="item in group.items" :key="item.id" class="side-link" :class="{selected:active===item.id}" @click="active=item.id">
       <component :is="item.icon" :size="17" :stroke-width="1.8"/><span>{{item.label}}</span><ChevronRight v-if="active===item.id" class="nav-chevron" :size="14"/>
      </button>
     </div>
    </nav>
    <div class="sidebar-bottom"><div class="sidebar-status"><span :class="['status-indicator',warehouse.connected?'connected':'']"></span><div><strong>{{warehouse.connected?'SYSTEM ONLINE':'CONNECTING'}}</strong><small>{{warehouse.connected?'Live database connection':'Checking database connection'}}</small></div></div>
     <div class="sidebar-user"><div class="user-avatar"><CircleUserRound :size="18"/></div><div class="user-copy"><strong>{{userLabel}}</strong><small>Signed in</small></div><button class="logout-button" title="Sign out" @click="auth.logout()"><LogOut :size="16"/></button></div>
    </div>
   </aside>
   <button v-if="mobileMenuOpen" class="sidebar-scrim" aria-label="Close navigation" @click="mobileMenuOpen=false"></button>
   <main class="main-workspace">
    <header class="workspace-topbar"><div class="topbar-left"><button class="mobile-menu-button" aria-label="Open navigation" @click="mobileMenuOpen=true"><Menu :size="20"/></button><div class="breadcrumb"><span>J4 WORKSPACE</span><b>/</b><strong>{{currentView.label}}</strong></div></div>
     <div class="topbar-right"><div class="live-state"><span :class="['status-indicator',warehouse.connected?'connected':'']"></span>{{warehouse.connected?'LIVE SYNC':'SYNCING'}}</div><div class="topbar-user"><span class="topbar-avatar">{{userLabel.slice(0,1).toUpperCase()}}</span><span>{{userLabel}}</span></div></div>
    </header>
    <div class="page-canvas"><div class="page-intro"><div><div class="page-overline">{{currentView.group}} <span>/</span> J4</div><h1>{{currentView.label}}</h1><p>{{currentView.description}}</p></div><div class="page-date-stamp"><span>WORKSPACE</span><strong>RAW MATERIAL CONTROL</strong></div></div>
     <section v-if="auth.error&&auth.user" class="system-notice"><strong>ACCOUNT NOTICE</strong><span>{{auth.error}}</span></section>
     <section v-if="warehouse.warnings.length" class="system-notice"><strong>DATA NOTICE</strong><span>{{warehouse.warnings.join(' · ')}}. Core inventory remains available; optional settings may not sync until Firebase Rules permit access.</span></section>
     <section v-if="warehouse.loading" class="system-state"><div class="state-spinner"></div><h3>Loading warehouse records</h3><p>Syncing materials, supply plans, stock balances and transactions.</p></section>
     <section v-else-if="warehouse.errors.length" class="system-state system-state-error"><h3>Warehouse data unavailable</h3><p>{{warehouse.errors.join(' · ')}}</p><small>Check Firebase Realtime Database access rules and connection before recording stock movements.</small></section>
     <template v-else><DashboardView v-if="active==='dashboard'"/><ItemsView v-else-if="active==='items'"/><PlansView v-else-if="active==='plans'"/><WarehouseMapView v-else-if="active==='warehouse'"/><PickingView v-else-if="active==='picking'"/><HistoryView v-else-if="active==='history'"/><StockView v-else-if="active==='stock'"/><InventoryIntelligenceView v-else-if="active==='intelligence'"/><SettingsView v-else-if="active==='settings'"/></template>
     <footer class="workspace-footer"><span>WH RAW MATERIAL — J4</span><span>INVENTORY · STORAGE · SUPPLY · DISPATCH</span></footer>
    </div>
   </main>
  </div>
 </template>
</div>
</template>