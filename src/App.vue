<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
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
import CycleCountView from './views/CycleCountView.vue'
const auth = useAuthStore(), warehouse = useWarehouseStore()
const active = ref('dashboard')
const views = [
  ['dashboard','Dashboard'],['items','Item Master'],['plans','Supply Plan'],
  ['warehouse','Warehouse Map'],['picking','Picking & Dispatch'],['cycle-count','Cycle Count'],['history','Transaction History'],['stock','Stock Control'],['intelligence','Inventory Intelligence'],['settings','Master Settings']
]
const menuGroups = [
  { id:'overview', label:'Overview', items:['dashboard'] },
  { id:'materials', label:'Materials', items:['items'] },
  { id:'planning', label:'Planning', items:['plans'] },
  { id:'warehouse', label:'Warehouse Operations', items:['warehouse','picking','cycle-count','stock'] },
  { id:'analytics', label:'Analytics', items:['intelligence','history'] },
  { id:'settings', label:'Master Settings', items:['settings'] }
]
const allowedIds = computed(() => {
  if (auth.role === 'STOCK CONTROLLER') return views.map(v=>v[0])
  if (auth.role === 'PICKER') return ['dashboard','items','plans','warehouse','picking','history','intelligence']
  return ['dashboard','items','plans','warehouse','history','stock','intelligence']
})
const visibleGroups = computed(() => menuGroups.map(group => ({
  ...group,
  items: group.items.filter(id => allowedIds.value.includes(id))
})).filter(group => group.items.length))
const expandedGroup = ref('overview')
const visibleViews = computed(() => views.filter(v => allowedIds.value.includes(v[0])))
const pageTitle = computed(()=>views.find(v=>v[0]===active.value)?.[1] || 'Dashboard')
const groupFor = id => menuGroups.find(group => group.items.includes(id))?.id || 'overview'
const openGroup = group => { expandedGroup.value = expandedGroup.value === group ? '' : group }
watch(visibleViews, allowed => { if (!allowed.some(v => v[0] === active.value)) active.value = 'dashboard'; expandedGroup.value = groupFor(active.value) }, { immediate: true })
watch(() => auth.user, user => { if (user) warehouse.start(); else warehouse.stop() }, { immediate: true })
onMounted(()=>auth.init())
onUnmounted(()=>warehouse.stop())
</script>

<template>
  <div class="min-h-screen">
    <header class="topbar">
      <div class="brand-lockup">
        <img class="company-logo" src="https://www.disnakerja.com/wp-content/uploads/2020/12/PT-Golden-Victory-Manufacturies.jpg" alt="GOLDEN VICTORY LOGO">
        <div><p class="eyebrow">WAREHOUSE MANAGEMENT SYSTEM</p><h1>RAW MATERIAL CONTROL - J4</h1><p class="subtle">INVENTORY · STORAGE · SUPPLY · DISPATCH</p></div>
      </div>
      <div class="flex items-center gap-3 flex-wrap">
        <span class="status-pill"><i :class="auth.user && warehouse.connected?'online':''"></i>{{!auth.ready?'CHECKING':!auth.user?'READY TO SIGN IN':warehouse.connected?'ONLINE':'OFFLINE'}}</span>
        <template v-if="auth.user"><span class="user-email">{{auth.user.displayName || auth.user.email?.split("@")[0]}}</span><button class="btn btn-light" @click="auth.logout()">Sign Out</button></template>
      </div>
    </header>
    <template v-if="!auth.ready"><main class="page-wrap"><div class="panel">Checking authentication…</div></main></template>
    <template v-else-if="!auth.user">
      <main class="login-wrap"><section class="login-card"><img class="company-logo login-company-logo" src="https://www.disnakerja.com/wp-content/uploads/2020/12/PT-Golden-Victory-Manufacturies.jpg" alt="GOLDEN VICTORY LOGO"><p class="eyebrow">MATERIAL OPERATIONS</p><h2>RAW MATERIAL CONTROL</h2><p class="subtle">INVENTORY · STORAGE · SUPPLY · DISPATCH</p><button class="btn btn-primary w-full mt-6" @click="auth.login()">Continue with Google</button><p v-if="auth.error" class="error-text">{{auth.error}}</p></section></main>
    </template>
    <template v-else>
      <nav class="nav-shell" aria-label="Main navigation">
        <div class="nav-groups">
          <button v-for="group in visibleGroups" :key="group.id" class="nav-group" :class="{active:group.items.includes(active),expanded:expandedGroup===group.id}" @click="openGroup(group.id)">
            <span>{{group.label}}</span><span class="nav-chevron">{{expandedGroup===group.id?'−':'+'}}</span>
          </button>
        </div>
        <div v-if="visibleGroups.find(group=>group.id===expandedGroup)" class="nav-submenu">
          <button v-for="id in visibleGroups.find(group=>group.id===expandedGroup).items" :key="id" :class="{active:active===id}" @click="active=id">{{views.find(v=>v[0]===id)?.[1]}}</button>
        </div>
      </nav>
      <main class="page-wrap">
        <section v-if="auth.error && auth.user" class="panel mb-3"><p class="error-text">{{auth.error}}</p><p class="subtle">Built-in authorized accounts can continue. Custom member roles remain unavailable until Firebase read access is configured.</p></section>
        <section v-if="warehouse.warnings.length" class="panel mb-3"><p class="eyebrow">OPTIONAL SETTINGS UNAVAILABLE</p><p class="subtle">{{warehouse.warnings.join(' · ')}}. Core inventory remains available; optional Master Settings, Warehouse Map, or Cycle Count data may not sync until Firebase Rules permit access.</p></section>
        <div class="page-heading"><div><p class="eyebrow">RAW MATERIAL OPERATIONS</p><h2>{{pageTitle}}</h2></div></div>
        <section v-if="warehouse.loading" class="panel"><p class="eyebrow">DATA SYNCHRONIZATION</p><h3>Loading warehouse records…</h3><p class="subtle">Waiting for Item Master, Supply Plans, Stock Balances, Transactions, and Master Settings.</p></section>
        <section v-else-if="warehouse.errors.length" class="panel"><p class="eyebrow">DATABASE CONNECTION</p><h3>Some warehouse data could not be loaded</h3><p class="error-text">{{warehouse.errors.join(' · ')}}</p><p class="subtle">Check Firebase Realtime Database access rules and your connection. Do not create stock movements while data is incomplete.</p></section>
        <template v-else>
          <DashboardView v-if="active==='dashboard'"/>
          <ItemsView v-else-if="active==='items'"/>
          <PlansView v-else-if="active==='plans'"/>
          <WarehouseMapView v-else-if="active==='warehouse'"/>
          <PickingView v-else-if="active==='picking'"/>
          <CycleCountView v-else-if="active==='cycle-count'"/>
          <HistoryView v-else-if="active==='history'"/>
          <StockView v-else-if="active==='stock'"/>
          <InventoryIntelligenceView v-else-if="active==='intelligence'"/>
          <SettingsView v-else-if="active==='settings'"/>
        </template>
      </main>
    </template>
    <div v-if="warehouse.errors.length" class="toast-error">{{warehouse.errors.join(' · ')}}</div>
  </div>
</template>
