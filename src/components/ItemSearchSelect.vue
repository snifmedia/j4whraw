<script setup>
import { computed, ref, watch } from 'vue'
const props = defineProps({
  modelValue: { type: String, default: '' },
  items: { type: Array, default: () => [] },
  placeholder: { type: String, default: 'Cari Material No. atau nama material…' },
  required: { type: Boolean, default: false },
  disabled: { type: Boolean, default: false },
  showStock: { type: Boolean, default: false }
})
const emit = defineEmits(['update:modelValue'])
const query = ref('')
const open = ref(false)
const root = ref(null)
const selected = computed(() => props.items.find(item => item.id === props.modelValue) || null)
const filtered = computed(() => {
  const q = query.value.trim().toLocaleLowerCase()
  const rows = props.items.filter(item => !q || [
    item.material_no, item.nama_id, item.nama_cn, item.brand, item.category,
    ...(Array.isArray(item.aliases) ? item.aliases : [])
  ].join(' ').toLocaleLowerCase().includes(q))
  return rows.slice(0, 80)
})
watch(() => props.modelValue, value => {
  if (!value) query.value = ''
})
function choose(item) {
  emit('update:modelValue', item.id)
  query.value = ''
  open.value = false
}
function clear() {
  emit('update:modelValue', '')
  query.value = ''
  open.value = true
}
function onBlur(event) {
  if (!root.value?.contains(event.relatedTarget)) open.value = false
}
</script>

<template>
  <div ref="root" class="item-search-select" @focusout="onBlur">
    <div class="item-search-control">
      <input
        class="field"
        type="search"
        :value="open ? query : selected ? selected.material_no + ' — ' + selected.nama_id : ''"
        :placeholder="placeholder"
        :required="required && !modelValue"
        :disabled="disabled"
        autocomplete="off"
        @focus="open = true; query = ''"
        @input="query = $event.target.value; open = true; if (modelValue) emit('update:modelValue', '')"
        @keydown.esc="open = false"
        @keydown.enter.prevent="filtered.length === 1 && choose(filtered[0])"
      >
      <button v-if="modelValue && !disabled" type="button" class="item-search-clear" aria-label="Hapus pilihan material" @mousedown.prevent="clear">×</button>
    </div>
    <div v-if="open && !disabled" class="item-search-options">
      <button
        v-for="item in filtered"
        :key="item.id"
        type="button"
        class="item-search-option"
        @mousedown.prevent="choose(item)"
      >
        <span class="item-search-main">
          <strong>{{ item.material_no || 'TANPA MATERIAL NO.' }}</strong>
          <small>{{ item.nama_id || 'Material tanpa nama' }}</small>
        </span>
        <span class="item-search-meta">
          <span class="brand-label" :class="(item.brand || 'NIKE') === 'JORDAN' ? 'brand-jordan' : 'brand-nike'">{{ item.brand || 'NIKE' }}</span>
          <small v-if="showStock">{{ Number(item.stok || 0).toLocaleString('id-ID') }} {{ item.uom || '' }}</small>
        </span>
      </button>
      <p v-if="!filtered.length" class="item-search-empty">Material tidak ditemukan.</p>
      <p v-else-if="filtered.length === 80" class="item-search-hint">Menampilkan 80 hasil pertama. Perjelas pencarian Anda.</p>
    </div>
  </div>
</template>

<style scoped>
.item-search-select{position:relative;width:100%;min-width:0}
.item-search-control{position:relative}
.item-search-control input{width:100%;padding-right:2.3rem}
.item-search-clear{position:absolute;right:.55rem;top:50%;transform:translateY(-50%);border:0;background:transparent;color:var(--muted,#777);font-size:1.25rem;cursor:pointer}
.item-search-options{position:absolute;z-index:80;top:calc(100% + 5px);left:0;right:0;max-height:280px;overflow:auto;background:var(--panel,#fff);border:1px solid var(--border,#ddd);border-radius:10px;box-shadow:0 12px 30px #0002;padding:5px}
.item-search-option{display:flex;width:100%;align-items:center;justify-content:space-between;gap:12px;text-align:left;padding:9px 10px;border:0;border-radius:7px;background:transparent;color:inherit;cursor:pointer}
.item-search-option:hover,.item-search-option:focus{background:var(--surface,#f2f4f7);outline:none}
.item-search-main,.item-search-meta{display:flex;flex-direction:column;gap:3px;min-width:0}
.item-search-main strong{font-size:.82rem}
.item-search-main small,.item-search-meta small,.item-search-empty,.item-search-hint{font-size:.72rem;color:var(--muted,#777)}
.item-search-main small{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.item-search-meta{align-items:flex-end;flex-shrink:0}
.item-search-empty,.item-search-hint{padding:10px;margin:0}
</style>
