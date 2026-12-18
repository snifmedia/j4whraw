<script setup>
import { computed, ref } from 'vue'
import { push, ref as dbRef, set, update } from 'firebase/database'
import { db } from '../services/firebase'
import { useAuthStore } from '../stores/auth'
import { useWarehouseStore } from '../stores/warehouse'
const auth=useAuthStore(),store=useWarehouseStore(),query=ref(''),showForm=ref(false),saving=ref(false)
const form=ref({material_no:'',nama_id:'',nama_cn:'',area:'K1',slot:'',uom:'PCS',stok:0,min_stock:0,kondisi:'NORMAL',foto_url:''})
const filtered=computed(()=>store.itemList.filter(i=>[i.material_no,i.nama_id,i.nama_cn,i.slot].join(' ').toLowerCase().includes(query.value.toLowerCase())))
async function save(){if(!auth.isTeamLeader)return; saving.value=true;try{const data={...form.value,material_no:form.value.material_no.trim(),nama_id:form.value.nama_id.trim(),stok:Number(form.value.stok||0),min_stock:Number(form.value.min_stock||0)};await set(push(dbRef(db,'items')),data);showForm.value=false;form.value={material_no:'',nama_id:'',nama_cn:'',area:'K1',slot:'',uom:'PCS',stok:0,min_stock:0,kondisi:'NORMAL',foto_url:''}}finally{saving.value=false}}
</script>
<template>
  <section class="panel">
    <div class="panel-head"><div><p class="eyebrow">INVENTORY FOUNDATION</p><h3>Item Master</h3></div><button v-if="auth.isTeamLeader" class="btn btn-primary" @click="showForm=!showForm">＋ Add Item</button></div>
    <input v-model="query" class="field search-field" placeholder="Search material number, item name, location…">
    <form v-if="showForm" class="form-grid mt-4" @submit.prevent="save">
      <label>Material No<input v-model="form.material_no" class="field" required></label><label>Item Name<input v-model="form.nama_id" class="field" required></label>
      <label>Chinese Name<input v-model="form.nama_cn" class="field"></label><label>Area<select v-model="form.area" class="field"><option>K1</option><option>H</option></select></label>
      <label>Location<input v-model="form.slot" class="field"></label><label>UoM<input v-model="form.uom" class="field"></label>
      <label>Opening Stock<input v-model.number="form.stok" type="number" step="0.01" class="field"></label><label>Minimum Stock Alert<input v-model.number="form.min_stock" type="number" step="0.01" min="0" class="field"></label>
      <label>Photo URL<input v-model="form.foto_url" type="url" class="field"></label><label>Condition<select v-model="form.kondisi" class="field"><option>NORMAL</option><option>DAMAGED</option></select></label>
      <div class="span-all"><button class="btn btn-primary" :disabled="saving">Save Item</button></div>
    </form>
    <div class="table-scroll mt-4"><table><thead><tr><th>Photo</th><th>Material No</th><th>Item Name</th><th>Area</th><th>Location</th><th>Stock</th><th>Min. Stock</th><th>UoM</th></tr></thead><tbody><tr v-for="i in filtered" :key="i.id"><td><img v-if="i.foto_url" :src="i.foto_url" class="item-photo"><span v-else>—</span></td><td>{{i.material_no}}</td><td>{{i.nama_id}}</td><td>{{i.area}}</td><td>{{i.slot}}</td><td>{{i.stok??0}}</td><td>{{i.min_stock||0}}</td><td>{{i.uom}}</td></tr><tr v-if="!filtered.length"><td colspan="8" class="empty-state">No materials found.</td></tr></tbody></table></div>
  </section>
</template>