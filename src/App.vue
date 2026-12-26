<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import {
  LayoutDashboard, Boxes, ClipboardList, Warehouse, Truck, History,
  PackageCheck, ChartNoAxesCombined, Settings, Menu, X, ChevronDown,
  LogOut, Wifi, WifiOff, CircleUserRound
} from 'lucide-vue-next'
import { useAuthStore } from './stores/auth'
import { useWarehouseStore } from './stores/warehouse'
import DashboardView from './views/DashboardView.vue'
import ItemsView from './views/ItemsView.vue'
import StockView from './views/StockView.vue'
import PlansView from './views/PlansView.vue'
import HistoryView from './views/HistoryView.vue'
import PickingView from './components/PickingView.vue'
import SettingsView from './views/SettingsView.vue'
import InventoryIntelligenceView from './views/InventoryIntelligenceView.vue'
import WarehouseMapView from './views/WarehouseMapView.vue'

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
    <div v-if="!auth.ready" class="boot-screen">
      <div class="boot-mark">J4<span> / OPS</span></div><div class="boot-progress"></div><p>INITIALIZING MATERIAL CONTROL</p>
    </div>
    <main v-else-if="!auth.user" class="login-layout">
      <section class="login-visual">
        <div class="login-brand"><img src="https://www.disnakerja.com/wp-content/uploads/2020/12/PT-Golden-Victory-Manufacturies.jpg" alt="Golden Victory"><span>J4 MATERIAL OPERATIONS</span></div>
        <div class="login-headline"><span class="eyebrow">RAW MATERIAL CONTROL SYSTEM</span><h1>CONTROL<br>THE FLOW.</h1><p>One operational view for materials, warehouse stock, production supply and dispatch.</p></div>
        <div class="login-foot"><span>GOLDEN VICTORY / J4</span><span>AUTHORIZED ACCESS ONLY</span></div>
      </section>
      <section class="login-panel"><div class="login-panel-inner"><span class="eyebrow">SECURE WORKSPACE</span><h2>Welcome back.</h2><p>Sign in with your authorized Google account to continue.</p><button class="auth-google-button" @click="auth.login()">Continue with Google <span>↗</span></button><p v-if="auth.error" class="auth-error">{{auth.error}}</p><small>ACCESS IS MONITORED AND ROLE-RESTRICTED.</small></div></section>
    </main>
    <div v-else class="ops-shell">
      <aside class="ops-sidebar" :class="{'is-open':mobileMenuOpen}">
        <div class="ops-brand">
          <img src="https://www.disnakerja.com/wp-content/uploads/2020/12/PT-Golden-Victory-Manufacturies.jpg" alt="Golden Victory">
          <div><strong>J4<span> / CONTROL</span></strong><small>RAW MATERIAL OPERATIONS</small></div>
          <button class="sidebar-close" aria-label="Close menu" @click="mobileMenuOpen=false"><X :size="18"/></button>
        </div>
        <div class="sidebar-site"><span class="site-pulse"></span><div><b>WAREHOUSE J4</b><small>PRODUCTION SUPPLY NETWORK</small></div><span class="site-code">01</span></div>
        <nav class="ops-navigation" aria-label="Main navigation">
          <div v-for="group in groups" :key="group.name" class="ops-nav-group">
            <div class="ops-nav-heading">{{group.name}}</div>
            <button v-for="item in group.items" :key="item.id" class="ops-nav-link" :class="{'is-active':active===item.id}" @click="active=item.id">
              <span class="ops-nav-icon"><component :is="item.icon" :size="17" :stroke-width="1.8"/></span><span>{{item.label}}</span><span v-if="active===item.id" class="ops-nav-active"></span>
            </button>
          </div>
        </nav>
        <div class="ops-sidebar-bottom">
          <div class="ops-connection"><span :class="['connection-light',warehouse.connected?'online':'']"></span><div><b>{{warehouse.connected?'DATABASE CONNECTED':'CONNECTING DATABASE'}}</b><small>{{warehouse.connected?'Realtime sync active':'Checking connection'}}</small></div></div>
          <div class="ops-account"><div class="ops-avatar">{{userLabel.slice(0,1).toUpperCase()}}</div><div class="ops-account-copy"><b>{{userLabel}}</b><small>Signed in</small></div><button class="ops-logout" title="Sign out" @click="auth.logout()"><LogOut :size="17"/></button></div>
        </div>
      </aside>
      <button v-if="mobileMenuOpen" class="ops-scrim" aria-label="Close navigation" @click="mobileMenuOpen=false"></button>
      <main class="ops-main">
        <header class="ops-topbar">
          <div class="ops-topbar-left"><button class="ops-mobile-menu" aria-label="Open navigation" @click="mobileMenuOpen=true"><Menu :size="20"/></button><div class="ops-crumb"><span>J4 OPERATIONS</span><b>/</b><strong>{{currentView.label}}</strong></div></div>
          <div class="ops-topbar-right"><div class="ops-live"><span :class="['connection-light',warehouse.connected?'online':'']"></span>{{warehouse.connected?'LIVE DATABASE':'SYNCING'}}</div><div class="ops-top-user"><span class="ops-top-avatar">{{userLabel.slice(0,1).toUpperCase()}}</span>{{userLabel}}</div></div>
        </header>
        <div class="ops-content">
          <div class="ops-page-heading"><div><div class="ops-kicker"><span>OPERATIONS CENTER</span><i></i>{{currentView.group}}</div><h1>{{currentView.label}}</h1><p>{{currentView.description}}</p></div><div class="ops-heading-meta"><span>FACILITY</span><b>J4 / INDONESIA</b><small>RAW MATERIAL CONTROL</small></div></div>
          <div v-if="auth.error && auth.user" class="system-notice"><strong>ACCOUNT NOTICE</strong><span>{{auth.error}}</span></div>
          <div v-if="warehouse.warnings.length" class="system-notice"><strong>DATA NOTICE</strong><span>{{warehouse.warnings.join(' · ')}}. Core inventory remains available; optional settings may not sync until Firebase Rules permit access.</span></div>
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
          <footer class="ops-footer"><span>© J4 RAW MATERIAL CONTROL</span><span>INVENTORY <i>·</i> STORAGE <i>·</i> SUPPLY <i>·</i> DISPATCH</span></footer>
        </div>
      </main>
    </div>
  </div>
</template>
