<script setup>
import { computed, defineAsyncComponent, onMounted, onUnmounted, ref, watch } from 'vue'
import { Activity, Bell, Boxes, ChevronDown, ClipboardCheck, ClipboardList, Command, Gauge, History, LayoutDashboard, LogOut, Map, Menu, PackageSearch, Search, Settings2, Truck, Wifi, WifiOff, X } from 'lucide-vue-next'
import { useAuthStore } from './stores/auth'
import { useWarehouseStore } from './stores/warehouse'

const DashboardView = defineAsyncComponent(() => import('./views/DashboardView.vue'))
const ItemsView = defineAsyncComponent(() => import('./views/ItemsView.vue'))
const PlansView = defineAsyncComponent(() => import('./views/PlansView.vue'))
const StockView = defineAsyncComponent(() => import('./views/StockView.vue'))
const PickingView = defineAsyncComponent(() => import('./components/PickingView.vue'))
const WarehouseMapView = defineAsyncComponent(() => import('./views/WarehouseMapView.vue'))
const HistoryView = defineAsyncComponent(() => import('./views/HistoryView.vue'))
const InventoryIntelligenceView = defineAsyncComponent(() => import('./views/InventoryIntelligenceView.vue'))
const SettingsView = defineAsyncComponent(() => import('./views/SettingsView.vue'))

const auth = useAuthStore()
const warehouse = useWarehouseStore()
const active = ref('dashboard')
const menuOpen = ref(false)
const quickSearch = ref('')
const navigation = [
  { section: 'WORKSPACE', items: [{ id:'dashboard', label:'Home', icon:LayoutDashboard, hint:'Operations overview' }] },
  { section: 'MATERIALS', items: [{ id:'items', label:'Material Catalogue', icon:Boxes, hint:'Item master and material records' }, { id:'plans', label:'Supply Planning', icon:ClipboardList, hint:'Paikong and material requirements' }, { id:'intelligence', label:'Stock Intelligence', icon:Activity, hint:'Inventory health and demand signals' }] },
  { section: 'WAREHOUSE', items: [{ id:'warehouse', label:'Warehouse Map', icon:Map, hint:'Storage locations and capacity' }, { id:'picking', label:'Picking & Dispatch', icon:Truck, hint:'Material allocation and dispatch' }, { id:'stock', label:'Stock Verification', icon:ClipboardCheck, hint:'Physical count and reconciliation' }] },
  { section: 'REPORTS', items: [{ id:'history', label:'Stock Ledger', icon:History, hint:'Material movement history' }] },
  { section: 'SETTINGS', items: [{ id:'settings', label:'System Settings', icon:Settings2, hint:'Workspace configuration' }] }
]
const allItems = computed(() => navigation.flatMap(group => group.items))
const allowed = computed(() => auth.role === 'STOCK CONTROLLER' ? allItems.value : auth.role === 'PICKER' ? allItems.value.filter(item => !['stock','settings'].includes(item.id)) : allItems.value.filter(item => !['picking','settings'].includes(item.id)))
const visibleNavigation = computed(() => navigation.map(group => ({...group, items:group.items.filter(item => allowed.value.some(a => a.id === item.id))})).filter(group => group.items.length))
const current = computed(() => allItems.value.find(item => item.id === active.value) || allItems.value[0])
const displayName = computed(() => auth.user?.displayName || auth.user?.email?.split('@')[0] || 'Warehouse user')
const initials = computed(() => displayName.value.split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase())
watch(allowed, items => { if (!items.some(item => item.id === active.value)) active.value = 'dashboard' }, {immediate:true})
watch(() => auth.user, user => user ? warehouse.start() : warehouse.stop(), {immediate:true})
watch(active, () => { menuOpen.value = false })
onMounted(() => auth.init())
onUnmounted(() => warehouse.stop())
</script>

<template>
  <div class="erp-root erpnext-desk">
    <div v-if="!auth.ready" class="boot-screen"><div class="boot-mark">J4</div><span>Starting workspace…</span></div>
    <main v-else-if="!auth.user" class="login-layout">
      <section class="login-brand"><div class="login-brand-top"><span class="brand-symbol">J4</span><span>RAW MATERIAL CONTROL</span></div><div class="login-message"><p class="micro-label">WAREHOUSE OPERATIONS</p><h1>Materials.<br><em>In motion.</em></h1><p>One connected workspace for inventory accuracy, production supply and warehouse execution.</p></div><div class="login-bottom"><span>WH RAW MATERIAL — J4</span><span>CONTROL / TRACE / EXECUTE</span></div></section>
      <section class="login-panel"><div class="login-panel-inner"><div class="login-symbol"><Command :size="24"/></div><p class="micro-label">SECURE WORKSPACE</p><h2>Sign in to continue</h2><p class="login-copy">Use your authorized Google account to access warehouse operations.</p><button class="login-google" @click="auth.login()"><span class="google-g">G</span> Continue with Google <span class="login-arrow">↗</span></button><p v-if="auth.error" class="login-error">{{auth.error}}</p><div class="login-security"><span class="security-dot"></span> AUTHORIZED ACCOUNTS ONLY</div></div></section>
    </main>
    <div v-else class="erpnext-shell">
      <header class="erpnext-navbar">
        <div class="erpnext-navbar-brand"><button class="erpnext-mobile-toggle" @click="menuOpen=!menuOpen" aria-label="Toggle navigation"><Menu :size="19"/></button><span class="erpnext-brand-mark">J4</span><strong>WH Raw Material</strong></div>
        <div class="erpnext-global-search"><Search :size="16"/><input v-model="quickSearch" placeholder="Search or type a command (Ctrl + G)" @keydown.enter="active='items';quickSearch=''"><kbd>Ctrl G</kbd></div>
        <div class="erpnext-navbar-actions"><span class="erpnext-sync-state"><i :class="{online:warehouse.connected}"></i>{{warehouse.connected?'Synced':'Syncing'}}</span><button class="erpnext-nav-icon" title="Notifications"><Bell :size="17"/></button><button class="erpnext-user-menu"><span class="erpnext-user-avatar">{{initials}}</span><span>{{displayName}}</span><ChevronDown :size="14"/></button><button class="erpnext-nav-icon" title="Sign out" @click="auth.logout()"><LogOut :size="16"/></button></div>
      </header>
      <aside class="erpnext-sidebar" :class="{'is-open':menuOpen}">
        <div class="erpnext-sidebar-workspace"><span class="erpnext-workspace-icon">WH</span><span><strong>Warehouse J4</strong><small>Manufacturing</small></span><ChevronDown :size="14"/></div>
        <nav class="erpnext-module-nav">
          <div v-for="group in visibleNavigation" :key="group.section" class="erpnext-nav-group"><p>{{group.section}}</p><button v-for="item in group.items" :key="item.id" :class="{'active':active===item.id}" @click="active=item.id"><component :is="item.icon" :size="16" :stroke-width="1.8"/><span>{{item.label}}</span></button></div>
        </nav>
        <div class="erpnext-sidebar-bottom"><div class="erpnext-db-state"><span class="db-state-icon"><Wifi v-if="warehouse.connected" :size="15"/><WifiOff v-else :size="15"/></span><span><strong>{{warehouse.connected?'Database connected':'Connecting database'}}</strong><small>Firebase realtime data</small></span></div><div class="erpnext-sidebar-version">WH RAW MATERIAL · J4</div></div>
      </aside>
      <button v-if="menuOpen" class="erpnext-sidebar-scrim" @click="menuOpen=false" aria-label="Close navigation"></button>
      <main class="erpnext-workspace">
        <div class="erpnext-breadcrumb-bar"><div><span>Home</span><b>/</b><strong>{{current.label}}</strong></div><span class="erpnext-page-context">{{current.hint}}</span></div>
        <div class="erpnext-page-container">
          <div v-if="auth.error" class="notice notice-warning">{{auth.error}}</div><div v-if="warehouse.warnings.length" class="notice notice-warning">{{warehouse.warnings.join(' · ')}}</div>
          <section v-if="warehouse.loading" class="loading-state"><div class="loading-ring"></div><h2>Loading warehouse data</h2><p>Connecting inventory, supply plans and movement records.</p></section>
          <section v-else-if="warehouse.errors.length" class="loading-state error-state"><h2>Data connection unavailable</h2><p>{{warehouse.errors.join(' · ')}}</p></section>
          <template v-else><DashboardView v-if="active==='dashboard'"/><ItemsView v-else-if="active==='items'"/><PlansView v-else-if="active==='plans'"/><WarehouseMapView v-else-if="active==='warehouse'"/><PickingView v-else-if="active==='picking'"/><StockView v-else-if="active==='stock'"/><HistoryView v-else-if="active==='history'"/><InventoryIntelligenceView v-else-if="active==='intelligence'"/><SettingsView v-else-if="active==='settings'"/></template>
        </div>
      </main>
    </div>
  </div>
</template>