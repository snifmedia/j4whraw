<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import {
  Activity, Archive, Database, ArrowDownToLine, ArrowLeftRight, ArrowUpFromLine, BarChart3,
  Bell, Boxes, Building2, ChevronDown, ChevronLeft, ChevronRight, ClipboardCheck,
  ClipboardList, Command, Factory, FileClock, FileText, Gauge, Layers3, LogOut,
  MapPin, Menu, Package, PackageCheck, PackageSearch, PanelLeftClose, Plus,
  Search, Settings2, ShieldCheck, Truck, Users, Warehouse, X
} from 'lucide-vue-next'
import { useAuthStore } from './stores/auth'
import { useWarehouseStore } from './stores/warehouse'
import LegacyMasterView from './views/LegacyMasterView.vue'
import SchemaAuditView from './views/SchemaAuditView.vue'
import DashboardView from './views/DashboardView.vue'
import ItemsView from './views/ItemsView.vue'
import PlansView from './views/PlansView.vue'
import StockView from './views/StockView.vue'
import HistoryView from './views/HistoryView.vue'
import SettingsView from './views/SettingsView.vue'
import InventoryIntelligenceView from './views/InventoryIntelligenceView.vue'
import WarehouseMapView from './views/WarehouseMapView.vue'
import PickingView from './components/PickingView.vue'

const auth = useAuthStore()
const warehouseStore = useWarehouseStore()
const activePage = ref('overview')
const activeGroup = ref('Overview')
const sidebarOpen = ref(false)
const collapsed = ref(false)
const searchText = ref('')
const userMenuOpen = ref(false)

const userLabel = computed(() => auth.user?.displayName || auth.user?.email || 'Operator')
const initials = computed(() => userLabel.value.split(/[ @._-]/).filter(Boolean).slice(0,2).map(x => x[0]?.toUpperCase()).join('') || 'OP')
const itemCount = computed(() => Object.keys(warehouseStore.items || {}).length)
const planCount = computed(() => Object.keys(warehouseStore.supply_plans || {}).length)
const transactionRows = computed(() => Object.entries(warehouseStore.transactions || {}).map(([id, row]) => ({ id, ...row })).sort((a,b) => Number(b.timestamp || 0) - Number(a.timestamp || 0)).slice(0,8))
const allItemRows = computed(() => Object.entries(warehouseStore.items || {}).map(([id, row]) => ({ id, ...row })))
const allPlanRows = computed(() => Object.entries(warehouseStore.supply_plans || {}).map(([id, row]) => ({ id, ...row })))
const itemRows = computed(() => allItemRows.value.slice(0,8))
const planRows = computed(() => allPlanRows.value.slice(0,6))
const number = value => new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 }).format(Number(value || 0))
const dateTime = value => {
  const n = Number(value || 0)
  if (!n) return '—'
  const d = new Date(n < 1e12 ? n * 1000 : n)
  return new Intl.DateTimeFormat('en-GB', { day:'2-digit', month:'short', hour:'2-digit', minute:'2-digit' }).format(d)
}
const titleCase = value => String(value || '').replaceAll('_',' ').replace(/\b\w/g, c => c.toUpperCase())
const statusTone = value => {
  const s = String(value || '').toLowerCase()
  if (['completed','selesai','done','closed','success'].includes(s)) return 'success'
  if (['partial','in progress','process','pending'].includes(s)) return 'warning'
  if (['failed','cancelled','canceled','rejected'].includes(s)) return 'danger'
  return 'neutral'
}

const navGroups = [
  { label:'Overview', items:[{ id:'overview', label:'Executive Overview', icon:Gauge }, { id:'operations', label:'Operational Monitor', icon:Activity }] },
  { label:'Master Data', items:[{ id:'materials', label:'Material Master', icon:Package }, { id:'categories', label:'Material Categories', icon:Layers3 }, { id:'locations', label:'Storage Locations', icon:MapPin }, { id:'warehouses', label:'Warehouse Structure', icon:Warehouse }, { id:'units', label:'Units of Measure', icon:Boxes }] },
  { label:'Inbound', items:[{ id:'receiving', label:'Goods Receiving', icon:ArrowDownToLine }, { id:'inspection', label:'Receiving Inspection', icon:ClipboardCheck }, { id:'putaway', label:'Putaway', icon:PackageCheck }, { id:'inbound-history', label:'Inbound History', icon:FileClock }] },
  { label:'Inventory', items:[{ id:'stock-overview', label:'Stock Overview', icon:Boxes }, { id:'stock-location', label:'Stock by Location', icon:MapPin }, { id:'movements', label:'Stock Movements', icon:ArrowLeftRight }, { id:'cycle-count', label:'Cycle Count', icon:ClipboardList }, { id:'traceability', label:'Material Traceability', icon:PackageSearch }] },
  { label:'Planning', items:[{ id:'supply-plans', label:'Supply Planning', icon:ClipboardList }, { id:'requirements', label:'Material Requirements', icon:BarChart3 }, { id:'reservations', label:'Reservations', icon:ShieldCheck }, { id:'shortages', label:'Shortage Monitor', icon:Activity }] },
  { label:'Outbound', items:[{ id:'picking', label:'Picking', icon:PackageCheck }, { id:'dispatch', label:'Material Dispatch', icon:Truck }, { id:'dispatch-history', label:'Dispatch History', icon:FileClock }] },
  { label:'Reports', items:[{ id:'reports', label:'Reports & Analytics', icon:BarChart3 }] },
  { label:'System', items:[{ id:'users', label:'User & Access', icon:Users }, { id:'audit', label:'Activity Log', icon:FileText }, { id:'schema-audit', label:'Database Schema Audit', icon:Database }, { id:'settings', label:'System Settings', icon:Settings2 }] }
]
const currentItem = computed(() => navGroups.flatMap(g => g.items).find(i => i.id === activePage.value) || navGroups[0].items[0])
const pageTitle = computed(() => currentItem.value.label)
const filteredNav = computed(() => {
  const q = searchText.value.trim().toLowerCase()
  if (!q) return navGroups
  return navGroups.map(group => ({ ...group, items: group.items.filter(item => item.label.toLowerCase().includes(q) || group.label.toLowerCase().includes(q)) })).filter(group => group.items.length)
})
const selectPage = item => {
  activePage.value = item.id
  activeGroup.value = navGroups.find(g => g.items.some(i => i.id === item.id))?.label || ''
  sidebarOpen.value = false
}
const goOverview = () => selectPage(navGroups[0].items[0])
const legacyView = computed(() => ({ overview: DashboardView, materials: ItemsView, 'supply-plans': PlansView, 'stock-overview': StockView, movements: HistoryView, picking: PickingView, dispatch: PickingView, 'dispatch-history': HistoryView, traceability: InventoryIntelligenceView, reports: InventoryIntelligenceView, warehouses: WarehouseMapView, settings: SettingsView }[activePage.value] || null))

watch(() => auth.user, user => {
  if (user) warehouseStore.start()
  else warehouseStore.stop()
}, { immediate: true })
onMounted(() => auth.init())
onUnmounted(() => warehouseStore.stop())
</script>

<template>
  <div v-if="!auth.ready" class="boot-screen">
    <div class="boot-mark"><Factory :size="23" /></div>
    <strong>J4 MATERIAL CONTROL</strong>
    <span>Preparing secure workspace</span>
  </div>

  <main v-else-if="!auth.user" class="login-screen">
    <div class="login-brand">
      <img src="https://www.disnakerja.com/wp-content/uploads/2020/12/PT-Golden-Victory-Manufacturies.jpg" alt="PT Golden Victory Manufacturies">
      <div><strong>PT GOLDEN VICTORY</strong><span>MANUFACTURING OPERATIONS</span></div>
    </div>
    <section class="login-card">
      <div class="login-symbol"><Factory :size="27" /></div>
      <p class="eyebrow">J4 · RAW MATERIAL CONTROL</p>
      <h1>Warehouse workspace</h1>
      <p class="login-copy">Sign in with your authorized Google account to access manufacturing material operations.</p>
      <button class="btn btn-primary login-action" @click="auth.login()"> <span class="google-g">G</span> Continue with Google </button>
      <p v-if="auth.error" class="inline-error">{{ auth.error }}</p>
      <div class="login-foot"><ShieldCheck :size="15" /> Secure access · Authorized members only</div>
    </section>
    <div class="login-bottom">RAW MATERIAL CONTROL <span>•</span> J4 MANUFACTURING</div>
  </main>

  <div v-else class="erp-shell" :class="{ 'sidebar-collapsed': collapsed }">
    <div v-if="sidebarOpen" class="mobile-scrim" @click="sidebarOpen=false"></div>
    <aside class="sidebar" :class="{ 'mobile-open': sidebarOpen }">
      <div class="brand-lockup">
        <div class="brand-logo"><img src="https://www.disnakerja.com/wp-content/uploads/2020/12/PT-Golden-Victory-Manufacturies.jpg" alt="Golden Victory"></div>
        <div class="brand-copy"><strong>J4 MATERIAL</strong><span>CONTROL SYSTEM</span></div>
        <button class="icon-button sidebar-close" aria-label="Close menu" @click="sidebarOpen=false"><X :size="18" /></button>
      </div>
      <div class="site-context"><span class="context-dot"></span><span>MANUFACTURING</span><span class="context-code">J4</span></div>
      <div class="nav-search"><Search :size="15" /><input v-model="searchText" placeholder="Search menu..." aria-label="Search menu"><kbd>/</kbd></div>
      <nav class="main-nav">
        <section v-for="group in filteredNav" :key="group.label" class="nav-group">
          <p class="nav-heading">{{ group.label }}</p>
          <button v-for="item in group.items" :key="item.id" class="nav-item" :class="{ active: activePage===item.id }" @click="selectPage(item)">
            <component :is="item.icon" :size="17" :stroke-width="1.8" />
            <span>{{ item.label }}</span>
            <span v-if="item.id==='supply-plans' && planCount" class="nav-count">{{ planCount }}</span>
          </button>
        </section>
        <div v-if="!filteredNav.length" class="nav-empty">No matching menu</div>
      </nav>
      <div class="sidebar-bottom">
        <div class="system-state"><span class="state-led" :class="{ online: warehouseStore.connected }"></span><div><strong>{{ warehouseStore.connected ? 'Database connected' : 'Connecting database' }}</strong><small>Firebase Realtime Database</small></div></div>
        <div class="sidebar-footer"><span>WH RAW MATERIAL · J4</span><span>v2.1</span></div>
      </div>
    </aside>

    <section class="workspace">
      <header class="topbar">
        <div class="topbar-left">
          <button class="icon-button mobile-menu" aria-label="Open menu" @click="sidebarOpen=true"><Menu :size="20" /></button>
          <button class="icon-button collapse-toggle" aria-label="Toggle sidebar" @click="collapsed=!collapsed"><PanelLeftClose :size="18" /></button>
          <div class="breadcrumbs"><span>J4 Workspace</span><ChevronRight :size="14" /><strong>{{ pageTitle }}</strong></div>
        </div>
        <div class="topbar-right">
          <div class="connection-pill"><span :class="{ online: warehouseStore.connected }"></span>{{ warehouseStore.connected ? 'Live' : 'Connecting' }}</div>
          <button class="icon-button notification-button" aria-label="Notifications"><Bell :size="18" /><i></i></button>
          <div class="user-wrap">
            <button class="user-button" @click="userMenuOpen=!userMenuOpen">
              <span class="avatar">{{ initials }}</span><span class="user-meta"><strong>{{ userLabel }}</strong><small>Warehouse operator</small></span><ChevronDown :size="15" />
            </button>
            <div v-if="userMenuOpen" class="user-dropdown"><div class="dropdown-user">{{ userLabel }}</div><button @click="auth.logout();userMenuOpen=false"><LogOut :size="15" /> Sign out</button></div>
          </div>
        </div>
      </header>

      <main class="page-content">
        <component v-if="legacyView" :is="legacyView" />
        <template v-else-if="activePage==='overview'">
          <div class="page-heading">
            <div><div class="eyebrow">MANUFACTURING RESOURCE OPERATIONS <span class="heading-separator">/</span> J4</div><h1>Executive Overview</h1><p>Live visibility across raw material warehouse operations.</p></div>
            <div class="heading-actions"><span class="date-chip"><Activity :size="15" /> Live database view</span></div>
          </div>
          <div v-if="warehouseStore.errors.length" class="alert alert-danger"><ShieldCheck :size="17" /><div><strong>Some data paths are restricted</strong><span>{{ warehouseStore.errors.join(' · ') }}</span></div></div>
          <div v-if="warehouseStore.warnings.length" class="alert alert-warning"><Bell :size="17" /><div><strong>Optional data unavailable</strong><span>{{ warehouseStore.warnings.join(' · ') }}</span></div></div>
          <div class="metric-grid">
            <article class="metric-card"><div class="metric-top"><span class="metric-icon blue"><Package :size="19" /></span><span class="metric-label">MATERIAL MASTER</span><span class="metric-trend">LIVE</span></div><div class="metric-value">{{ number(itemCount) }}</div><div class="metric-foot">Registered material records</div></article>
            <article class="metric-card"><div class="metric-top"><span class="metric-icon violet"><ClipboardList :size="19" /></span><span class="metric-label">SUPPLY PLANS</span><span class="metric-trend">LIVE</span></div><div class="metric-value">{{ number(planCount) }}</div><div class="metric-foot">Planning records in database</div></article>
            <article class="metric-card"><div class="metric-top"><span class="metric-icon teal"><ArrowLeftRight :size="19" /></span><span class="metric-label">TRANSACTIONS</span><span class="metric-trend">LIVE</span></div><div class="metric-value">{{ number(Object.keys(warehouseStore.transactions || {}).length) }}</div><div class="metric-foot">Recorded material movements</div></article>
            <article class="metric-card"><div class="metric-top"><span class="metric-icon amber"><MapPin :size="19" /></span><span class="metric-label">STOCK LOCATIONS</span><span class="metric-trend">STRUCTURE</span></div><div class="metric-value">{{ number(Object.keys(warehouseStore.warehouse_blocks || {}).length) }}</div><div class="metric-foot">Existing warehouse block records</div></article>
          </div>

          <div class="dashboard-grid">
            <section class="panel recent-panel">
              <div class="panel-header"><div><h2>Recent Material Movements</h2><p>Latest transactions recorded in the live database</p></div><button class="text-action" @click="selectPage({id:'movements',label:'Stock Movements'})">View movements <ChevronRight :size="15" /></button></div>
              <div v-if="warehouseStore.loading" class="loading-state">Loading transaction records…</div>
              <div v-else-if="!transactionRows.length" class="empty-state"><div class="empty-icon"><ArrowLeftRight :size="22" /></div><strong>No movements recorded</strong><span>New receiving, picking, and stock movements will appear here.</span></div>
              <div v-else class="table-wrap"><table><thead><tr><th>ACTIVITY</th><th>MATERIAL / REFERENCE</th><th>QUANTITY</th><th>DATE & TIME</th><th>STATUS</th></tr></thead><tbody><tr v-for="row in transactionRows" :key="row.id"><td><span class="activity-type">{{ titleCase(row.type || row.tipe || 'Movement') }}</span></td><td><strong class="cell-primary">{{ row.material_no || row.item_name || row.reference || '—' }}</strong><small class="cell-secondary">{{ row.work_no || row.reference || row.destination || '—' }}</small></td><td class="qty-cell">{{ number(row.qty ?? row.quantity) }} <small>{{ row.uom || '' }}</small></td><td class="date-cell">{{ dateTime(row.timestamp || row.created_at) }}</td><td><span class="status-tag" :class="statusTone(row.status_after || row.status)">{{ titleCase(row.status_after || row.status || 'Recorded') }}</span></td></tr></tbody></table></div>
            </section>
            <section class="panel plan-panel">
              <div class="panel-header"><div><h2>Supply Plan Snapshot</h2><p>Current planning records</p></div><button class="icon-button" aria-label="Open supply planning" @click="selectPage({id:'supply-plans',label:'Supply Planning'})"><ChevronRight :size="18" /></button></div>
              <div v-if="!planRows.length" class="empty-state compact"><div class="empty-icon"><ClipboardList :size="21" /></div><strong>No supply plans yet</strong><span>Planning records will appear when available.</span></div>
              <div v-else class="plan-list"><div v-for="plan in planRows" :key="plan.id" class="plan-row"><div class="plan-symbol"><ClipboardList :size="17" /></div><div class="plan-info"><strong>{{ plan.work_no || plan.material_no || 'Supply Plan' }}</strong><span>{{ plan.destination || 'Destination not set' }} · {{ plan.item_name || plan.material_name || 'Material record' }}</span></div><span class="status-tag" :class="statusTone(plan.status)">{{ titleCase(plan.status || 'Open') }}</span></div></div>
            </section>
          </div>

          <div class="bottom-grid">
            <section class="panel materials-panel"><div class="panel-header"><div><h2>Material Register</h2><p>Recently available material records</p></div><button class="text-action" @click="selectPage({id:'materials',label:'Material Master'})">Open master <ChevronRight :size="15" /></button></div>
              <div v-if="!itemRows.length" class="empty-state compact"><div class="empty-icon"><Package :size="21" /></div><strong>No material records</strong><span>Material master records will be listed here.</span></div>
              <div v-else class="table-wrap"><table><thead><tr><th>MATERIAL</th><th>ERP CODE</th><th>UOM</th><th>ON-HAND</th></tr></thead><tbody><tr v-for="item in itemRows" :key="item.id"><td><strong class="cell-primary">{{ item.nama || item.item_name || item.name || 'Unnamed material' }}</strong><small class="cell-secondary">{{ item.material_no || item.id }}</small></td><td>{{ item.erp_code || '—' }}</td><td>{{ item.uom || '—' }}</td><td class="qty-cell">{{ number(item.stok) }}</td></tr></tbody></table></div>
            </section>
            <section class="panel architecture-panel"><div class="panel-header"><div><h2>Warehouse Control Model</h2><p>Target operating structure</p></div><span class="soft-tag">LOCATION-BASED</span></div>
              <div class="architecture-flow"><div class="flow-node"><Building2 :size="18" /><div><strong>Warehouse</strong><span>Building / area</span></div></div><div class="flow-connector"></div><div class="flow-node"><MapPin :size="18" /><div><strong>Storage Location</strong><span>Rack / bin / position</span></div></div><div class="flow-connector"></div><div class="flow-node"><Package :size="18" /><div><strong>Material Balance</strong><span>Material × location × UoM</span></div></div></div>
              <p class="architecture-note">Location-level inventory will be introduced through a controlled, backward-compatible data layer. Existing live stock records remain unchanged during this foundation phase.</p>
            </section>
          </div>
          <div class="page-footnote"><ShieldCheck :size="15" /> Dashboard values are read from existing Firebase paths. No live inventory data has been migrated or overwritten.</div>
        </template>

        <template v-else-if="['categories','units','locations','warehouses','stock-location','movements'].includes(activePage)">
          <LegacyMasterView :mode="activePage" :title="pageTitle" :master-options="warehouseStore.master_options" :warehouse-blocks="warehouseStore.warehouse_blocks" :block-stock="warehouseStore.block_stock" :transactions="warehouseStore.transactions" />
        </template>
        <template v-else-if="activePage==='schema-audit'">
          <SchemaAuditView :datasets="{ items: warehouseStore.items, supply_plans: warehouseStore.supply_plans, balances: warehouseStore.balances, transactions: warehouseStore.transactions, master_options: warehouseStore.master_options, warehouse_blocks: warehouseStore.warehouse_blocks, block_stock: warehouseStore.block_stock, member_roles: auth.memberRoles }" />
        </template>
        <template v-else-if="activePage==='materials'">
          <div class="page-heading"><div><div class="eyebrow">MASTER DATA / J4</div><h1>Material Master</h1><p>Central register of manufacturing raw materials.</p></div><span class="date-chip"><Package :size="15" /> {{ number(itemCount) }} records</span></div>
          <section class="panel"><div class="panel-header"><div><h2>Registered Materials</h2><p>Read-only view of the existing live material records.</p></div></div>
            <div v-if="!itemRows.length" class="empty-state"><div class="empty-icon"><Package :size="22" /></div><strong>No material records available</strong><span>Records will appear here when present in the current Firebase material path.</span></div>
            <div v-else class="table-wrap"><table><thead><tr><th>MATERIAL NAME</th><th>MATERIAL NO.</th><th>ERP CODE</th><th>CATEGORY</th><th>UOM</th><th>LEGACY STOCK QTY</th></tr></thead><tbody><tr v-for="item in allItemRows" :key="item.id"><td><strong class="cell-primary">{{ item.nama || item.item_name || item.name || 'Unnamed material' }}</strong></td><td>{{ item.material_no || item.id }}</td><td>{{ item.erp_code || '—' }}</td><td>{{ item.category || '—' }}</td><td>{{ item.uom || '—' }}</td><td class="qty-cell">{{ number(item.stok) }}</td></tr></tbody></table></div>
          </section>
        </template>

        <template v-else-if="activePage==='supply-plans'">
          <div class="page-heading"><div><div class="eyebrow">PLANNING / J4</div><h1>Supply Planning</h1><p>Manufacturing material requirements and supply execution plan.</p></div><span class="date-chip"><ClipboardList :size="15" /> {{ number(planCount) }} plans</span></div>
          <section class="panel"><div class="panel-header"><div><h2>Supply Plan Register</h2><p>Existing planning records from Firebase.</p></div></div>
            <div v-if="!allPlanRows.length" class="empty-state"><div class="empty-icon"><ClipboardList :size="22" /></div><strong>No supply plans available</strong><span>Supply plan workflows will be enabled in a later implementation phase.</span></div>
            <div v-else class="table-wrap"><table><thead><tr><th>WORK NOTE NO.</th><th>MATERIAL</th><th>DESTINATION</th><th>PLANNED QTY</th><th>ACTUAL QTY</th><th>STATUS</th></tr></thead><tbody><tr v-for="plan in allPlanRows" :key="plan.id"><td><strong class="cell-primary">{{ plan.work_no || '—' }}</strong></td><td>{{ plan.material_no || plan.item_name || plan.item_uid || '—' }}</td><td>{{ plan.destination || '—' }}</td><td class="qty-cell">{{ number(plan.qty_plan) }}</td><td class="qty-cell">{{ number(plan.qty_aktual ?? plan.qty_actual) }}</td><td><span class="status-tag" :class="statusTone(plan.status)">{{ titleCase(plan.status || 'Open') }}</span></td></tr></tbody></table></div>
          </section>
        </template>

        <template v-else>
          <div class="page-heading"><div><div class="eyebrow">{{ activeGroup.toUpperCase() }} / J4</div><h1>{{ pageTitle }}</h1><p>Manufacturing warehouse process workspace.</p></div><span class="date-chip"><Command :size="15" /> ERP MODULE</span></div>
          <section class="panel module-intro"><div class="module-icon"><component :is="currentItem.icon" :size="24" /></div><div><span class="soft-tag">IMPLEMENTATION ROADMAP</span><h2>{{ pageTitle }}</h2><p>This module is included in the J4 manufacturing ERP architecture. Its operational workflow, validation rules, and location-level stock integration will be implemented in sequence without changing existing live records in this phase.</p></div></section>
          <div class="module-info-grid"><article class="panel"><span class="metric-label">SYSTEM FOUNDATION</span><h3>Firebase connected</h3><p>Existing authentication and Realtime Database subscriptions are retained.</p></article><article class="panel"><span class="metric-label">INVENTORY PRINCIPLE</span><h3>Location-level control</h3><p>Warehouse, storage location, material, and unit of measure form the target stock dimensions.</p></article><article class="panel"><span class="metric-label">ACCESS CONTROL</span><h3>Role-based operation</h3><p>Stock Controller, Picker, and View permissions remain enforced through the existing access foundation.</p></article></div>
        </template>
      </main>
      <footer class="workspace-footer"><span>© PT Golden Victory Manufacturies · J4</span><span>RAW MATERIAL CONTROL <i></i> MANUFACTURING ERP</span></footer>
    </section>
  </div>
</template>
