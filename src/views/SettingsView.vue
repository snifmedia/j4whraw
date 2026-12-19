<script setup>
import { computed, ref } from 'vue'
import { remove, ref as dbRef, set } from 'firebase/database'
import { db } from '../services/firebase'
import { ROLE_EMAILS } from '../../firebase-config.js'
import { useAuthStore } from '../stores/auth'
import { useWarehouseStore } from '../stores/warehouse'
const auth=useAuthStore(),store=useWarehouseStore()
const types=['categories','locations','uoms']
const defaults={categories:['CARTON','INNER BOX','LABEL','STICKER','TAPE','HANGTAG'],locations:['RACK','ROW','SLOT'],uoms:['PCS','ROLL','SHEET','BOX','SET','KG','METER']}
const type=ref('categories'),value=ref(''),email=ref(''),role=ref('PICKER'),busy=ref(false),message=ref('')
const options=computed(()=>Object.fromEntries(types.map(t=>[t,[...new Set([...defaults[t],...Object.keys(store.master_options?.[t]||{}).filter(k=>store.master_options[t][k]===true)])].sort()])))
const members=computed(()=>{
 const all={}
 for(const [r,emails] of Object.entries(ROLE_EMAILS)) for(const e of emails) all[key(e)]={email:e,role:r,locked:r==='TEAM LEADER'}
 for(const [k,m] of Object.entries(auth.memberRoles||{})) if(m?.email&&m?.role) all[k]={...m,locked:(ROLE_EMAILS['TEAM LEADER']||[]).some(e=>e.toLowerCase()===m.email.toLowerCase())}
 return Object.entries(all).sort((a,b)=>a[1].email.localeCompare(b[1].email))
})
function key(e){return String(e||'').trim().toLowerCase().replace(/[.#$\[\]\/]/g,',')}
async function addOption(){
 if(!auth.isTeamLeader||busy.value)return
 const v=value.value.trim().toUpperCase()
 if(!v)return
 busy.value=true;message.value=''
 try{await set(dbRef(db,'master_options/'+type.value+'/'+v.replace(/[.#$\[\]\/]/g,',')),true);value.value='';message.value='Master option saved.'}
 catch(e){message.value='Unable to save: '+e.message}finally{busy.value=false}
}
async function deleteOption(t,v){
 if(!auth.isTeamLeader||defaults[t].includes(v)||!confirm('Remove '+v+' from '+t+'? Existing item data will not change.'))return
 try{await remove(dbRef(db,'master_options/'+t+'/'+v.replace(/[.#$\[\]\/]/g,',')))}catch(e){message.value='Unable to remove: '+e.message}
}
async function addMember(){
 if(!auth.isTeamLeader||busy.value)return
 const e=email.value.trim().toLowerCase()
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e))return message.value='Enter a valid email address.'
 if((ROLE_EMAILS['TEAM LEADER']||[]).some(x=>x.toLowerCase()===e))return message.value='Primary administrator access cannot be overwritten.'
 busy.value=true;message.value=''
 try{await set(dbRef(db,'member_roles/'+key(e)),{email:e,role:role.value,updated_at:Date.now(),updated_by:auth.user?.email||''});email.value='';message.value='Member access saved.'}
 catch(err){message.value='Unable to save member: '+err.message}finally{busy.value=false}
}
async function deleteMember(k,m){
 if(!auth.isTeamLeader||m.locked||!confirm('Remove access assignment for '+m.email+'?'))return
 try{await remove(dbRef(db,'member_roles/'+k))}catch(e){message.value='Unable to remove member: '+e.message}
}
</script>
<template>
 <section v-if="auth.isTeamLeader" class="panel">
  <div class="panel-head"><div><p class="eyebrow">ADMINISTRATION</p><h3>Master Settings</h3></div></div>
  <p class="subtle">Manage selectable master data and access assignments. Primary administrator accounts remain protected.</p>
  <div class="panel mt-4">
   <h3>Master Data Options</h3>
   <form class="form-grid mt-3" @submit.prevent="addOption">
    <label>Option Type<select v-model="type" class="field"><option value="categories">Item Categories</option><option value="locations">Item Locations</option><option value="uoms">Units of Measure</option></select></label>
    <label>New Value<input v-model="value" class="field" required placeholder="Enter option"></label>
    <div class="span-all"><button class="btn btn-primary" :disabled="busy">Add Option</button></div>
   </form>
   <div v-for="t in types" :key="t" class="mt-4"><strong>{{t==='uoms'?'Units of Measure':t==='categories'?'Item Categories':'Item Locations'}}</strong><div class="settings-chips mt-2"><span v-for="v in options[t]" :key="v" class="settings-chip">{{v}} <button v-if="!defaults[t].includes(v)" type="button" @click="deleteOption(t,v)">×</button></span></div></div>
  </div>
  <div class="panel mt-4">
   <h3>Member Access Management</h3>
   <form class="form-grid mt-3" @submit.prevent="addMember">
    <label>Google Account Email<input v-model="email" type="email" class="field" required placeholder="name@gmail.com"></label>
    <label>Access Level<select v-model="role" class="field"><option value="VIEW">VIEW</option><option value="PICKER">PICKER</option><option value="STOCK CONTROLLER">STOCK CONTROLLER</option></select></label>
    <div class="span-all"><button class="btn btn-primary" :disabled="busy">Save Member Access</button></div>
   </form>
   <div class="table-scroll mt-4"><table><thead><tr><th>Email</th><th>Role</th><th>Action</th></tr></thead><tbody><tr v-for="[k,m] in members" :key="k"><td>{{m.email}}</td><td>{{m.role}}</td><td><span v-if="m.locked" class="subtle">Primary Admin</span><button v-else class="btn btn-light" @click="deleteMember(k,m)">Remove</button></td></tr></tbody></table></div>
  </div>
  <p v-if="message" class="migration-note">{{message}}</p>
 </section>
 <section v-else class="panel"><h3>Access Restricted</h3><p class="subtle">Only Stock Controllers can manage warehouse settings.</p></section>
</template>