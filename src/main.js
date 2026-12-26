import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import './style.css'
import './operations-template.css'

const formatNumber = value => {
  if (value === null || value === undefined || value === '') return value ?? ''
  const number = Number(value)
  if (!Number.isFinite(number)) return value
  return new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 }).format(number)
}
const parseLocalizedNumber = value => {
  const raw = String(value ?? '').trim().replace(/\s/g, '')
  if (!raw) return 0
  const normalized = raw.includes(',')
    ? raw.replace(/\./g, '').replace(',', '.')
    : /^-?\d{1,3}(\.\d{3})+$/.test(raw) ? raw.replace(/\./g, '') : raw
  const number = Number(normalized)
  return Number.isFinite(number) ? number : 0
}
const app = createApp(App)
app.config.globalProperties.$fmtNumber = formatNumber
app.config.globalProperties.$parseNumber = parseLocalizedNumber
app.use(createPinia()).mount('#app')