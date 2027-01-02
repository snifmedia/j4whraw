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
  <section v-if="auth.isTeamLeader" class="settings-layout">
    <section class="panel"><div class="panel-head"><div><p class="eyebrow">SYSTEM CONFIGURATION</p><h3>Master data dictionary</h3><p class="subtle">Maintain selectable values used across material and warehouse records.</p></div></div>
      <form class="settings-create-row" @submit.prevent="addOption"><label>Data group<select v-model="type" class="field"><option value="categories">Item categories</option><option value="locations">Item locations</option><option value="uoms">Units of measure</option></select></label><label>New value<input v-model="value" class="field" placeholder="Enter a value" required></label><button class="btn btn-primary" :disabled="busy">Add value</button></form>
      <div v-for="t in types" :key="t" class="settings-group"><div><strong>{{t==='uoms'?'Units of measure':t==='categories'?'Item categories':'Item locations'}}</strong><small>{{options[t].length}} available values</small></div><div class="settings-chips"><span v-for="v in options[t]" :key="v" class="settings-chip">{{v}}<button v-if="!defaults[t].includes(v)" type="button" aria-label="Remove option" @click="deleteOption(t,v)">×</button></span></div></div>
    </section>
    <section class="panel"><div class="panel-head"><div><p class="eyebrow">ACCESS GOVERNANCE</p><h3>Team permissions</h3><p class="subtle">Assign authorized Google accounts to operational access levels.</p></div><span class="count-pill">{{members.length}} ACCOUNTS</span></div>
      <form class="settings-create-row" @submit.prevent="addMember"><label>Google account email<input v-model="email" type="email" class="field" placeholder="operator@gmail.com" required></label><label>Access level<select v-model="role" class="field"><option value="VIEW">VIEW</option><option value="PICKER">PICKER</option><option value="STOCK CONTROLLER">STOCK CONTROLLER</option></select></label><button class="btn btn-primary" :disabled="busy">Save access</button></form>
      <div class="table-scroll"><table><thead><tr><th>Account</th><th>Access level</th><th>Assignment</th><th>Action</th></tr></thead><tbody><tr v-for="[k,m] in members" :key="k"><td><strong>{{m.email}}</strong></td><td><span class="building-tag">{{m.role}}</span></td><td>{{m.locked?'Protected administrator':'Custom assignment'}}</td><td><span v-if="m.locked" class="subtle">Protected</span><button v-else class="btn btn-danger" @click="deleteMember(k,m)">Remove</button></td></tr></tbody></table></div>
    </section>
    <p v-if="message" class="notice notice-warning">{{message}}</p>
  </section>
  <section v-else class="panel"><h3>Access restricted</h3><p class="subtle">Only Stock Controllers can manage system configuration.</p></section>
</template>