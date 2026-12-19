/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{vue,js,ts}'],
  theme: { extend: { colors: { brand: { 50:'#eff6ff',100:'#dbeafe',500:'#2674bf',600:'#1d5f9f',900:'#132d4d' } } } },
  plugins: []
}