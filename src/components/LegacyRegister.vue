<script setup>
import { computed } from 'vue'
import { Database, Info } from 'lucide-vue-next'

const props = defineProps({
  title: { type: String, required: true },
  description: { type: String, default: '' },
  records: { type: [Object, Array], default: () => ({}) },
  sourcePath: { type: String, required: true },
  note: { type: String, default: 'Read-only view. Field mapping and write permissions will be finalized after live schema verification.' }
})

const rows = computed(() => {
  const source = props.records || {}
  if (Array.isArray(source)) return source.map((value, index) => normalize(value, String(index)))
  if (typeof source !== 'object') return []
  return Object.entries(source).map(([id, value]) => normalize(value, id))
})
function normalize(value, id) {
  if (value && typeof value === 'object' && !Array.isArray(value)) return { _recordKey: id, ...value }
  return { _recordKey: id, value: value ?? '' }
}
const columns = computed(() => {
  const keys = []
  for (const row of rows.value) {
    for (const key of Object.keys(row)) {
      if (!keys.includes(key)) keys.push(key)
      if (keys.length >= 8) break
    }
    if (keys.length >= 8) break
  }
  return keys
})
function display(value) {
  if (value === null || value === undefined || value === '') return '—'
  if (typeof value === 'object') {
    const serialized = JSON.stringify(value)
    return serialized.length > 110 ? serialized.slice(0, 107) + '…' : serialized
  }
  return String(value)
}
function heading(value) {
  return String(value).replace(/^_/, '').replaceAll('_', ' ').replace(/\b\w/g, c => c.toUpperCase())
}
</script>

<template>
  <section class="panel legacy-register">
    <div class="panel-header">
      <div><h2>{{ title }}</h2><p>{{ description }}</p></div>
      <span class="soft-tag">{{ rows.length.toLocaleString('id-ID') }} RECORDS</span>
    </div>
    <div class="register-source"><Database :size="14" /><span>Firebase path: <strong>{{ sourcePath }}</strong></span><span class="register-readonly">READ ONLY</span></div>
    <div v-if="!rows.length" class="empty-state">
      <div class="empty-icon"><Database :size="22" /></div>
      <strong>No records available</strong>
      <span>The connected path currently returned no records, or access is restricted.</span>
    </div>
    <div v-else class="table-wrap">
      <table>
        <thead><tr><th v-for="column in columns" :key="column">{{ heading(column) }}</th></tr></thead>
        <tbody>
          <tr v-for="(row, index) in rows" :key="row._recordKey || index">
            <td v-for="column in columns" :key="column" :title="display(row[column])">
              <strong v-if="column === '_recordKey'" class="cell-primary">{{ display(row[column]) }}</strong>
              <span v-else>{{ display(row[column]) }}</span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <div class="register-note"><Info :size="14" /><span>{{ note }}</span></div>
  </section>
</template>
