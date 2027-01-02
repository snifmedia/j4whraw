<script setup>
import { computed, defineAsyncComponent, onMounted, onUnmounted, ref, watch } from 'vue'
import { Activity, Boxes, ClipboardCheck, ClipboardList, Command, Gauge, History, LayoutDashboard, LogOut, Map, Menu, PackageSearch, Settings2, Truck, Wifi, WifiOff, X } from 'lucide-vue-next'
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
const navigation = [
  { section: 'OVERVIEW', items: [{ id:'dashboard', label:'Overview', icon:LayoutDashboard, hint:'Operations summary' }] },
  { section: 'MATERIAL CONTROL', items: [{ id:'items', label:'Material catalogue', icon:Boxes }, { id:'plans', label:'Supply planning', icon:ClipboardList }, { id:'intelligence', label:'Stock intelligence', icon:Activity }] },
  { section: 'WAREHOUSE', items: [{ id:'warehouse', label:'Storage locations', icon:Map }, { id:'picking', label:'Picking & dispatch', icon:Truck }, { id:'stock', label:'Stock verification', icon:ClipboardCheck }] },
  { section: 'RECORDS', items: [{ id:'history', label:'Movement ledger', icon:History }] },
  { section: 'CONFIGURATION', items: [{ id:'settings', label:'System settings', icon:Settings2 }] }
]
const allItems = computed(() => navigation.flatMap(group => group.items))
const allowed = computed(() => auth.role === 'STOCK CONTROLLER'
  ? allItems.value
  : auth.role === 'PICKER'
    ? allItems.value.filter(item => !['stock','settings'].includes(item.id))
    : allItems.value.filter(item => !['picking','settings'].includes(item.id)))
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
  <div class="erp-root">
    <div v-if="!auth.ready" class="boot-screen"><div class="boot-mark">J4</div><span>Starting warehouse workspace</span></div>
    <main v-else-if="!auth.user" class="login-layout">
      <section class="login-brand">
        <div class="login-brand-top"><span class="brand-symbol">J4</span><span>RAW MATERIAL CONTROL</span></div>
        <div class="login-message"><p class="micro-label">WAREHOUSE OPERATIONS PLATFORM</p><h1>Materials.<br><em>In motion.</em></h1><p>One connected workspace for inventory accuracy, production supply and warehouse execution.</p></div>
        <div class="login-bottom"><span>WH RAW MATERIAL — J4</span><span>CONTROL / TRACE / EXECUTE</span></div>
      </section>
      <section class="login-panel">
        <div class="login-panel-inner">
          <div class="login-symbol"><Command :size="24"/></div>
          <p class="micro-label">SECURE WORKSPACE</p><h2>Sign in to continue</h2><p class="login-copy">Use your authorized Google account to access warehouse operations.</p>
          <button class="login-google" @click="auth.login()"><span class="google-g">G</span> Continue with Google <span class="login-arrow">↗</span></button>
          <p v-if="auth.error" class="login-error">{{auth.error}}</p>
          <div class="login-security"><span class="security-dot"></span> AUTHORIZED ACCOUNTS ONLY</div>
        </div>
      </section>
    </main>
    <div v-else class="erp-layout">
      <aside class="erp-sidebar" :class="{'is-open':menuOpen}">
        <div class="sidebar-head"><div class="brand-symbol">J4</div><div class="brand-copy"><strong>RAW MATERIAL</strong><small>CONTROL SYSTEM</small></div><button class="icon-button sidebar-close" @click="menuOpen=false" aria-label="Close menu"><X :size="19"/></button></div>
        <div class="workspace-switch"><span class="workspace-avatar">WH</span><span><strong>Warehouse J4</strong><small>Manufacturing · Materials</small></span><span class="switch-chevron">⌄</span></div>
        <nav class="erp-nav">
          <div v-for="group in visibleNavigation" :key="group.section" class="nav-section">
            <p class="nav-section-label">{{group.section}}</p>
            <button v-for="item in group.items" :key="item.id" class="nav-item" :class="{'is-active':active===item.id}" @click="active=item.id">
              <component :is="item.icon" :size="18" :stroke-width="1.8"/><span>{{item.label}}</span><span v-if="active===item.id" class="nav-active-dot"></span>
            </button>
          </div>
        </nav>
        <div class="sidebar-bottom">
          <div class="connection-card"><span class="connection-icon"><Wifi v-if="warehouse.connected" :size="16"/><WifiOff v-else :size="16"/></span><span><strong>{{warehouse.connected?'Database connected':'Connecting database'}}</strong><small>{{warehouse.connected?'Live data synchronisation':'Checking connection status'}}</small></span><i :class="{'online':warehouse.connected}"></i></div>
          <div class="account-row"><div class="account-avatar">{{initials}}</div><div class="account-copy"><strong>{{displayName}}</strong><small>Signed in</small></div><button class="icon-button" title="Sign out" @click="auth.logout()"><LogOut :size="17"/></button></div>
        </div>
      </aside>
      <button v-if="menuOpen" class="mobile-scrim" aria-label="Close menu" @click="menuOpen=false"></button>
      <main class="erp-main">
        <header class="erp-topbar">
          <div class="topbar-leading"><button class="icon-button mobile-menu-trigger" @click="menuOpen=true" aria-label="Open menu"><Menu :size="21"/></button><div class="crumbs"><span>WORKSPACE</span><b>/</b><strong>{{current.label}}</strong></div></div>
          <div class="topbar-trailing"><span class="live-pill"><i :class="{'online':warehouse.connected}"></i>{{warehouse.connected?'LIVE':'SYNCING'}}</span><span class="topbar-divider"></span><span class="topbar-date">{{new Date().toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric'})}}</span><div class="topbar-initial">{{initials}}</div></div>
        </header>
        <div class="erp-content">
          <div class="content-heading"><div><p class="micro-label">WAREHOUSE MANAGEMENT / J4</p><h1>{{current.label}}</h1><p>{{current.hint || 'Manage warehouse materials and operations.'}}</p></div><div class="heading-context"><span class="context-square"><PackageSearch :size="19"/></span><span><strong>RAW MATERIALS</strong><small>OPERATIONS CONSOLE</small></span></div></div>
          <div v-if="auth.error" class="notice notice-warning">{{auth.error}}</div>
          <div v-if="warehouse.warnings.length" class="notice notice-warning">{{warehouse.warnings.join(' · ')}}</div>
          <section v-if="warehouse.loading" class="loading-state"><div class="loading-ring"></div><h2>Loading warehouse data</h2><p>Connecting inventory, supply plans and movement records.</p></section>
          <section v-else-if="warehouse.errors.length" class="loading-state error-state"><h2>Data connection unavailable</h2><p>{{warehouse.errors.join(' · ')}}</p></section>
          <template v-else>
            <DashboardView v-if="active==='dashboard'"/>
            <ItemsView v-else-if="active==='items'"/>
            <PlansView v-else-if="active==='plans'"/>
            <WarehouseMapView v-else-if="active==='warehouse'"/>
            <PickingView v-else-if="active==='picking'"/>
            <StockView v-else-if="active==='stock'"/>
            <HistoryView v-else-if="active==='history'"/>
            <InventoryIntelligenceView v-else-if="active==='intelligence'"/>
            <SettingsView v-else-if="active==='settings'"/>
          </template>
          <footer class="erp-footer"><span>WH RAW MATERIAL — J4</span><span>INVENTORY CONTROL SYSTEM <b>•</b> v2</span></footer>
        </div>
      </main>
    </div>
  </div>
</template>