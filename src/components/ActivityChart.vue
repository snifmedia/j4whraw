<script setup>
import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue'
import * as echarts from 'echarts'
import { useWarehouseStore } from '../stores/warehouse'
const store=useWarehouseStore(), el=ref(null)
let chart
const option=computed(()=>{
 const days=Array.from({length:7},(_,i)=>{const d=new Date();d.setDate(d.getDate()-6+i);return d})
 const labels=days.map(d=>d.toLocaleDateString('en-US',{weekday:'short'}))
 const values=days.map(d=>store.transactionList.filter(t=>{const dt=new Date(t.timestamp||t.at||0);return dt.toDateString()===d.toDateString()}).length)
 return {tooltip:{trigger:'axis'},grid:{left:28,right:16,top:18,bottom:28},xAxis:{type:'category',data:labels},yAxis:{type:'value',minInterval:1},series:[{type:'line',smooth:true,data:values,areaStyle:{opacity:.12},lineStyle:{width:3},symbolSize:7}]}
})
function draw(){if(!el.value)return;if(!chart)chart=echarts.init(el.value);chart.setOption(option.value,true)}
onMounted(()=>{draw();window.addEventListener('resize',draw)})
onBeforeUnmount(()=>{window.removeEventListener('resize',draw);chart?.dispose()})
watch(option,draw,{deep:true})
</script>
<template><div ref="el" class="chart-box"></div></template>