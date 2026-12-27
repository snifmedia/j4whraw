<script setup>
import { computed, onMounted, onUnmounted, watch } from 'vue'
import { useAuthStore } from './stores/auth'
import { useWarehouseStore } from './stores/warehouse'

const auth = useAuthStore()
const warehouse = useWarehouseStore()
const userLabel = computed(() => auth.user?.displayName || auth.user?.email || 'Operator')

watch(() => auth.user, user => {
  if (user) warehouse.start()
  else warehouse.stop()
}, { immediate: true })

onMounted(() => auth.init())
onUnmounted(() => warehouse.stop())
</script>

<template>
  <main class="foundation">
    <header class="foundation-header">
      <img src="https://www.disnakerja.com/wp-content/uploads/2020/12/PT-Golden-Victory-Manufacturies.jpg" alt="Golden Victory">
      <div>
        <p class="eyebrow">J4 · RAW MATERIAL OPERATIONS</p>
        <h1>RAW MATERIAL CONTROL</h1>
      </div>
    </header>

    <section v-if="!auth.ready" class="foundation-panel">
      <p>Preparing secure workspace…</p>
    </section>

    <section v-else-if="!auth.user" class="foundation-panel login-panel">
      <h2>Sign in to continue</h2>
      <p>Use your authorized Google account to access the warehouse workspace.</p>
      <button class="primary-button" @click="auth.login()">Continue with Google</button>
      <p v-if="auth.error" class="error-message">{{ auth.error }}</p>
    </section>

    <section v-else class="foundation-panel">
      <div class="welcome-row">
        <div>
          <p class="eyebrow">FOUNDATION STATUS</p>
          <h2>Workspace foundation ready</h2>
          <p>{{ userLabel }}</p>
        </div>
        <button class="secondary-button" @click="auth.logout()">Sign out</button>
      </div>
      <div class="status-grid">
        <div><span>Firebase connection</span><strong>{{ warehouse.connected ? 'Connected' : 'Connecting' }}</strong></div>
        <div><span>Items loaded</span><strong>{{ Object.keys(warehouse.items).length }}</strong></div>
        <div><span>Supply plans loaded</span><strong>{{ Object.keys(warehouse.supply_plans).length }}</strong></div>
      </div>
      <p class="foundation-note">The previous interface and feature screens have been cleared. This clean foundation is ready for the new ERP application to be rebuilt.</p>
    </section>
  </main>
</template>
