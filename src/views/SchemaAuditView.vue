<script setup>
import { computed } from 'vue'
import { Activity, AlertTriangle, CheckCircle2, Database, Fingerprint, ShieldCheck } from 'lucide-vue-next'

const props = defineProps({
  datasets: { type: Object, default: () => ({}) }
})

const pathProfiles = computed(() => Object.entries(props.datasets).map(([path, data]) => {
  const entries = Array.isArray(data)
    ? data.map((value, index) => [String(index), value])
    : data && typeof data === 'object'
      ? Object.entries(data)
      : []
  const fieldCounts = new Map()
  const valueTypes = new Map()
  let objectRecords = 0
  let primitiveRecords = 0
  let nestedRecords = 0

  for (const [, record] of entries) {
    if (record && typeof record === 'object' && !Array.isArray(record)) {
      objectRecords += 1
      for (const [field, value] of Object.entries(record)) {
        fieldCounts.set(field, (fieldCounts.get(field) || 0) + 1)
        const type = value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value
        valueTypes.set(field, new Set([...(valueTypes.get(field) || []), type]))
        if (value && typeof value === 'object') nestedRecords += 1
      }
    } else {
      primitiveRecords += 1
    }
  }

  const fields = [...fieldCounts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([name, count]) => ({
      name,
      count,
      coverage: entries.length ? Math.round(count / entries.length * 100) : 0,
      types: [...(valueTypes.get(name) || [])].join(' / ')
    }))

  return {
    path,
    total: entries.length,
    objectRecords,
    primitiveRecords,
    nestedRecords,
    fields,
    sampleKeys: entries.slice(0, 5).map(([key]) => key)
  }
}))

const totalRecords = computed(() => pathProfiles.value.reduce((sum, profile) => sum + profile.total, 0))
const totalFields = computed(() => new Set(pathProfiles.value.flatMap(profile => profile.fields.map(field => profile.path + ':' + field.name))).size)
</script>

<template>
  <div class="page-heading">
    <div>
      <div class="eyebrow">SYSTEM CONTROL / DATA GOVERNANCE</div>
      <h1>Database Schema Audit</h1>
      <p>Inspect live Firebase record structure without exposing field values or changing data.</p>
    </div>
    <span class="date-chip"><ShieldCheck :size="15" /> READ ONLY</span>
  </div>

  <div class="metric-grid schema-metrics">
    <article class="metric-card">
      <div class="metric-top"><span class="metric-icon blue"><Database :size="18" /></span><span class="metric-label">DATABASE PATHS</span></div>
      <div class="metric-value">{{ pathProfiles.length }}</div><div class="metric-foot">Connected paths included in this audit</div>
    </article>
    <article class="metric-card">
      <div class="metric-top"><span class="metric-icon violet"><Activity :size="18" /></span><span class="metric-label">RECORDS SCANNED</span></div>
      <div class="metric-value">{{ totalRecords.toLocaleString('id-ID') }}</div><div class="metric-foot">Top-level records only</div>
    </article>
    <article class="metric-card">
      <div class="metric-top"><span class="metric-icon teal"><Fingerprint :size="18" /></span><span class="metric-label">FIELD DEFINITIONS</span></div>
      <div class="metric-value">{{ totalFields.toLocaleString('id-ID') }}</div><div class="metric-foot">Unique path and field combinations</div>
    </article>
  </div>

  <section class="panel schema-safety">
    <AlertTriangle :size="18" />
    <div><strong>Schema inspection only — no operational assumptions</strong><p>This report shows record counts, field names, field coverage, and value types. It does not certify location IDs, stock ownership, quantity meaning, or permission to post inventory movements.</p></div>
  </section>

  <section v-for="profile in pathProfiles" :key="profile.path" class="panel schema-panel">
    <div class="panel-header">
      <div><h2>{{ profile.path }}</h2><p>{{ profile.objectRecords }} object records · {{ profile.primitiveRecords }} primitive records · {{ profile.nestedRecords }} nested values</p></div>
      <span class="soft-tag">{{ profile.total.toLocaleString('id-ID') }} RECORDS</span>
    </div>
    <div v-if="!profile.total" class="empty-state compact"><Database :size="20" /><strong>No records returned</strong><span>Path may be empty or unavailable to the current account.</span></div>
    <template v-else>
      <div class="schema-keyline"><strong>Sample record keys</strong><span v-for="key in profile.sampleKeys" :key="key" class="schema-key">{{ key }}</span></div>
      <div v-if="profile.fields.length" class="table-wrap">
        <table><thead><tr><th>FIELD NAME</th><th>RECORD COVERAGE</th><th>VALUE TYPE</th></tr></thead>
          <tbody><tr v-for="field in profile.fields" :key="field.name">
            <td><strong class="cell-primary">{{ field.name }}</strong></td>
            <td><div class="coverage-cell"><span>{{ field.count.toLocaleString('id-ID') }} / {{ profile.total.toLocaleString('id-ID') }}</span><div class="coverage-track"><i :style="{ width: field.coverage + '%' }"></i></div><small>{{ field.coverage }}%</small></div></td>
            <td><span class="schema-type">{{ field.types || 'unknown' }}</span></td>
          </tr></tbody>
        </table>
      </div>
      <div v-else class="empty-state compact"><AlertTriangle :size="18" /><strong>No object fields detected</strong><span>Records are primitive values or use a nested structure that needs separate profiling.</span></div>
    </template>
  </section>

  <div class="page-footnote"><CheckCircle2 :size="15" /> Field names and types only. No personal values, email addresses, or full record payloads are displayed.</div>
</template>
