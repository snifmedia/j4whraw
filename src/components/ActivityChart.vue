<script setup>
import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue'
import * as echarts from 'echarts'
import { useWarehouseStore } from '../stores/warehouse'
const store=useWarehouseStore(), el=ref(null)
let chart
const option=computed(()=>{
 const days=Array.from({length:7},(_,i)=>{const d=new Date();d.setDate(d.getDate()-6+i);return d})
 const counts=new Map(days.map(day=>[day.toDateString(),0]))
 for(const transaction of Object.values(store.transactions || {})){
  const timestamp=Number(transaction.timestamp || transaction.at || 0)
  if(!timestamp)continue
  const date=new Date(timestamp)
  const key=date.toDateString()
  if(counts.has(key))counts.set(key,counts.get(key)+1)
 }
 const labels=days.map(d=>d.toLocaleDateString('en-US',{weekday:'short'}))
 const values=days.map(d=>counts.get(d.toDateString()) || 0)
 return {tooltip:{trigger:'axis'},grid:{left:28,right:16,top:18,bottom:28},xAxis:{type:'category',data:labels},yAxis:{type:'value',minInterval:1},series:[{type:'line',smooth:true,data:values,areaStyle:{opacity:.12},lineStyle:{width:3},symbolSize:7}]}
})
function draw(){if(!el.value)return;if(!chart)chart=echarts.init(el.value);chart.setOption(option.value,true)}
onMounted(()=>{draw();window.addEventListener('resize',draw)})
onBeforeUnmount(()=>{window.removeEventListener('resize',draw);chart?.dispose()})
watch(option,draw,{deep:true})
</script>
<template><div ref="el" class="chart-box"></div></template>