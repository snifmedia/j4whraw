<script setup>
import { computed, defineAsyncComponent, onMounted, onUnmounted, ref, watch } from 'vue'
import {
  LayoutDashboard, Boxes, ClipboardList, Warehouse, Truck, History,
  PackageCheck, ChartNoAxesCombined, Settings, Menu, X, ChevronDown,
  LogOut, Wifi, WifiOff, CircleUserRound
} from 'lucide-vue-next'
import { useAuthStore } from './stores/auth'
import { useWarehouseStore } from './stores/warehouse'
const DashboardView = defineAsyncComponent(() => import('./views/DashboardView.vue'))
const ItemsView = defineAsyncComponent(() => import('./views/ItemsView.vue'))
const StockView = defineAsyncComponent(() => import('./views/StockView.vue'))
const PlansView = defineAsyncComponent(() => import('./views/PlansView.vue'))
const HistoryView = defineAsyncComponent(() => import('./views/HistoryView.vue'))
const PickingView = defineAsyncComponent(() => import('./components/PickingView.vue'))
const SettingsView = defineAsyncComponent(() => import('./views/SettingsView.vue'))
const InventoryIntelligenceView = defineAsyncComponent(() => import('./views/InventoryIntelligenceView.vue'))
const WarehouseMapView = defineAsyncComponent(() => import('./views/WarehouseMapView.vue'))

const auth = useAuthStore()
const warehouse = useWarehouseStore()
const active = ref('dashboard')
const mobileMenuOpen = ref(false)
const views = [
  { id:'dashboard', label:'Dashboard', icon:LayoutDashboard, group:'WORKSPACE', description:'Warehouse overview' },
  { id:'items', label:'Item Master', icon:Boxes, group:'MATERIALS', description:'Material directory' },
  { id:'plans', label:'Supply Plan', icon:ClipboardList, group:'MATERIALS', description:'Production requirements' },
  { id:'warehouse', label:'Warehouse Map', icon:Warehouse, group:'OPERATIONS', description:'Storage locations' },
  { id:'picking', label:'Picking & Dispatch', icon:Truck, group:'OPERATIONS', description:'Material movement' },
  { id:'stock', label:'Stock Control', icon:PackageCheck, group:'OPERATIONS', description:'Physical stock count' },
  { id:'history', label:'Transaction History', icon:History, group:'INSIGHTS', description:'Movement audit trail' },
  { id:'intelligence', label:'Inventory Intelligence', icon:ChartNoAxesCombined, group:'INSIGHTS', description:'Stock performance' },
  { id:'settings', label:'Master Settings', icon:Settings, group:'SYSTEM', description:'Master data & access' }
]
const allowedIds = computed(() => {
  if (auth.role === 'STOCK CONTROLLER') return views.map(v => v.id)
  if (auth.role === 'PICKER') return ['dashboard','items','plans','warehouse','picking','history','intelligence']
  return ['dashboard','items','plans','warehouse','history','stock','intelligence']
})
const visibleViews = computed(() => views.filter(v => allowedIds.value.includes(v.id)))
const groups = computed(() => [...new Set(visibleViews.value.map(v => v.group))].map(group => ({
  name: group,
  items: visibleViews.value.filter(v => v.group === group)
})))
const currentView = computed(() => views.find(v => v.id === active.value) || views[0])
const userLabel = computed(() => auth.user?.displayName || auth.user?.email?.split('@')[0] || 'Operator')
watch(visibleViews, allowed => {
  if (!allowed.some(v => v.id === active.value)) active.value = 'dashboard'
}, { immediate:true })
watch(() => auth.user, user => { if (user) warehouse.start(); else warehouse.stop() }, { immediate:true })
watch(active, () => { mobileMenuOpen.value = false })
onMounted(() => auth.init())
onUnmounted(() => warehouse.stop())
</script>

<template>
  <div class="app-frame">
    <template v-if="!auth.ready">
      <div class="auth-loading"><span class="loading-mark">J4</span><p>Preparing warehouse workspace</p></div>
    </template>
    <template v-else-if="!auth.user">
      <main class="auth-screen">
        <section class="auth-card">
          <img class="auth-logo" src="https://www.disnakerja.com/wp-content/uploads/2020/12/PT-Golden-Victory-Manufacturies.jpg" alt="Golden Victory">
          <div class="auth-brand-line">J4 / MATERIAL OPERATIONS</div>
          <h1>RAW MATERIAL<br>CONTROL.</h1>
          <p>One workspace for inventory, storage, supply planning and dispatch.</p>
          <button class="auth-google-button" @click="auth.login()">Continue with Google <span>↗</span></button>
          <p v-if="auth.error" class="auth-error">{{auth.error}}</p>
          <div class="auth-foot">AUTHORIZED ACCESS ONLY <span>·</span> J4 WAREHOUSE</div>
        </section>
        <div class="auth-side-note">PRECISION IN EVERY<br>MATERIAL MOVEMENT.</div>
      </main>
    </template>
    <template v-else>
      <div class="workspace">
        <aside class="sidebar" :class="{ 'sidebar-open':mobileMenuOpen }">
          <div class="sidebar-brand">
            <img src="https://www.disnakerja.com/wp-content/uploads/2020/12/PT-Golden-Victory-Manufacturies.jpg" alt="Golden Victory">
            <div><strong>RAW MATERIAL</strong><small>CONTROL / J4</small></div>
            <button class="sidebar-close" aria-label="Close menu" @click="mobileMenuOpen=false"><X :size="19"/></button>
          </div>
          <div class="sidebar-context"><span class="context-dot"></span><span>WAREHOUSE WORKSPACE</span><span class="context-code">J4</span></div>
          <nav class="side-navigation" aria-label="Main navigation">
            <div v-for="group in groups" :key="group.name" class="side-group">
              <p class="side-group-label">{{group.name}}</p>
              <button v-for="item in group.items" :key="item.id" class="side-link" :class="{selected:active===item.id}" @click="active=item.id">
                <component :is="item.icon" :size="18" :stroke-width="1.8"/>
                <span>{{item.label}}</span>
                <span v-if="active===item.id" class="selected-marker"></span>
              </button>
            </div>
          </nav>
          <div class="sidebar-bottom">
            <div class="sidebar-status"><span :class="['status-indicator',warehouse.connected?'connected':'']"></span><div><strong>{{warehouse.connected?'CONNECTED':'SYNC STATUS'}}</strong><small>{{warehouse.connected?'Database synchronized':'Checking connection'}}</small></div></div>
            <div class="sidebar-user"><div class="user-avatar"><CircleUserRound :size="19"/></div><div class="user-copy"><strong>{{userLabel}}</strong><small>Signed in</small></div><button class="logout-button" title="Sign out" @click="auth.logout()"><LogOut :size="17"/></button></div>
          </div>
        </aside>
        <button v-if="mobileMenuOpen" class="sidebar-scrim" aria-label="Close navigation" @click="mobileMenuOpen=false"></button>
        <main class="main-workspace">
          <header class="workspace-topbar">
            <div class="topbar-left">
              <button class="mobile-menu-button" aria-label="Open navigation" @click="mobileMenuOpen=true"><Menu :size="21"/></button>
              <div class="breadcrumb"><span>J4 WAREHOUSE</span><b>/</b><strong>{{currentView.label}}</strong></div>
            </div>
            <div class="topbar-right">
              <div class="live-state"><span :class="['status-indicator',warehouse.connected?'connected':'']"></span>{{warehouse.connected?'LIVE DATA':'SYNCING'}}</div>
              <div class="topbar-user"><span class="topbar-avatar">{{userLabel.slice(0,1).toUpperCase()}}</span><span>{{userLabel}}</span></div>
            </div>
          </header>
          <div class="page-canvas">
            <div class="page-intro">
              <div><div class="page-overline">{{currentView.group}} <span>/</span> J4 OPERATIONS</div><h1>{{currentView.label}}</h1><p>{{currentView.description}}</p></div>
              <div class="page-date-stamp"><span>WORKSPACE</span><strong>J4 / 01</strong></div>
            </div>
            <section v-if="auth.error && auth.user" class="system-notice"><strong>ACCOUNT NOTICE</strong><span>{{auth.error}}</span></section>
            <section v-if="warehouse.warnings.length" class="system-notice"><strong>OPTIONAL DATA NOTICE</strong><span>{{warehouse.warnings.join(' · ')}}. Core inventory remains available; optional settings may not sync until Firebase Rules permit access.</span></section>
            <section v-if="warehouse.loading" class="system-state"><div class="state-spinner"></div><h3>Loading warehouse records</h3><p>Syncing materials, supply plans, stock balances and transactions.</p></section>
            <section v-else-if="warehouse.errors.length" class="system-state system-state-error"><h3>Warehouse data unavailable</h3><p>{{warehouse.errors.join(' · ')}}</p><small>Check Firebase Realtime Database access rules and connection before recording stock movements.</small></section>
            <template v-else>
              <DashboardView v-if="active==='dashboard'"/>
              <ItemsView v-else-if="active==='items'"/>
              <PlansView v-else-if="active==='plans'"/>
              <WarehouseMapView v-else-if="active==='warehouse'"/>
              <PickingView v-else-if="active==='picking'"/>
              <HistoryView v-else-if="active==='history'"/>
              <StockView v-else-if="active==='stock'"/>
              <InventoryIntelligenceView v-else-if="active==='intelligence'"/>
              <SettingsView v-else-if="active==='settings'"/>
            </template>
            <footer class="workspace-footer"><span>RAW MATERIAL CONTROL — J4</span><span>INVENTORY / STORAGE / SUPPLY / DISPATCH</span></footer>
          </div>
        </main>
      </div>
    </template>
  </div>
</template>
