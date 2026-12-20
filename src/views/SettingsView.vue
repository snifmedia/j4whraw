<script setup>
import { computed, ref } dari 'vue'
import { remove, ref as dbRef, set } dari 'firebase/database'
import { db } dari '../services/firebase'
import { ROLE_EMAILS } dari '../../firebase-config.js'
import { useAuthStore } dari '../stores/auth'
import { useWarehouseStore } dari '../stores/warehouse'
const auth=useAuthStore(),store=useWarehouseStore()
const types=['categories','locations','uoms']
const defaults={categories:['CARTON','INNER BOX','LABEL','STICKER','TAPE','HANGTAG'],locations:['RACK','ROW','SLOT'],uoms:['PCS','ROLL','SHEET','BOX','SET','KG','METER']}
const type=ref('categories'),value=ref(''),email=ref(''),role=ref('PETUGAS PENGAMBILAN'),busy=ref(false),message=ref('')
const options=computed(()=>Object.fromEntries(types.map(t=>[t,[...new Set([...defaults[t],...Object.keys(store.master_options?.[t]||{}).filter(k=>store.master_options[t][k]===true)])].sort()])))
const members=computed(()=>{
 const all={}
 for(const [r,emails] of Object.entries(ROLE_EMAILS)) for(const e of emails) all[key(e)]={email:e,role:r,locked:r==='TEAM LEADER'}
 for(const [k,m] of Object.entries(auth.memberPerans||{})) if(m?.email&&m?.role) all[k]={...m,locked:(ROLE_EMAILS['TEAM LEADER']||[]).some(e=>e.toLowerCase()===m.email.toLowerCase())}
 return Object.entries(all).sort((a,b)=>a[1].email.localeCompare(b[1].email))
})
function key(e){return String(e||'').trim().toLowerCase().replace(/[.#$\[\]\/]/g,',')}
async function addOption(){
 if(!auth.isTeamLeader||busy.value)return
 const v=value.value.trim().toUpperCase()
 if(!v)return
 busy.value=true;message.value=''
 try{await set(dbRef(db,'master_options/'+type.value+'/'+v.replace(/[.#$\[\]\/]/g,',')),true);value.value='';message.value='Pilihan data berhasil disimpan.'}
 catch(e){message.value='Gagal menyimpan: '+e.message}finally{busy.value=false}
}
async function deleteOption(t,v){
 if(!auth.isTeamLeader||defaults[t].includes(v)||!confirm('Hapus '+v+' dari '+t+'? Data material yang sudah ada tidak akan berubah.'))return
 try{await remove(dbRef(db,'master_options/'+t+'/'+v.replace(/[.#$\[\]\/]/g,',')))}catch(e){message.value='Gagal menghapus: '+e.message}
}
async function addMember(){
 if(!auth.isTeamLeader||busy.value)return
 const e=email.value.trim().toLowerCase()
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e))return message.value='Masukkan alamat email yang valid.'
 if((ROLE_EMAILS['TEAM LEADER']||[]).some(x=>x.toLowerCase()===e))return message.value='Akses administrator utama tidak dapat diubah.'
 busy.value=true;message.value=''
 try{await set(dbRef(db,'member_roles/'+key(e)),{email:e,role:role.value,updated_at:Date.now(),updated_by:auth.user?.email||''});email.value='';message.value='Akses pengguna berhasil disimpan.'}
 catch(err){message.value='Gagal menyimpan pengguna: '+err.message}finally{busy.value=false}
}
async function deleteMember(k,m){
 if(!auth.isTeamLeader||m.locked||!confirm('Hapus pengaturan akses untuk '+m.email+'?'))return
 try{await remove(dbRef(db,'member_roles/'+k))}catch(e){message.value='Gagal menghapus pengguna: '+e.message}
}
</script>
<template>
 <section v-if="auth.isTeamLeader" class="panel">
  <div class="panel-head"><div><p class="eyebrow">ADMINISTRASI</p><h3>Pengaturan Data</h3></div></div>
  <p class="subtle">Kelola pilihan data utama dan hak akses pengguna. Akun administrator utama tetap dilindungi.</p>
  <div class="panel mt-4">
   <h3>Pilihan Data Utama</h3>
   <form class="form-grid mt-3" @submit.prevent="addOption">
    <label>Jenis Data<select v-model="type" class="field"><option value="categories">Kategori Material</option><option value="locations">Lokasi Material</option><option value="uoms">Satuan Ukur</option></select></label>
    <label>Nilai Baru<input v-model="value" class="field" required placeholder="Masukkan pilihan"></label>
    <div class="span-all"><button class="btn btn-primary" :disabled="busy">Tambah Pilihan</button></div>
   </form>
   <div v-for="t in types" :key="t" class="mt-4"><strong>{{t==='uoms'?'Satuan Ukur':t==='categories'?'Kategori Material':'Lokasi Material'}}</strong><div class="settings-chips mt-2"><span v-for="v in options[t]" :key="v" class="settings-chip">{{v}} <button v-if="!defaults[t].includes(v)" type="button" @click="deleteOption(t,v)">×</button></span></div></div>
  </div>
  <div class="panel mt-4">
   <h3>Pengaturan Akses Pengguna</h3>
   <form class="form-grid mt-3" @submit.prevent="addMember">
    <label>Email Akun Google<input v-model="email" type="email" class="field" required placeholder="nama@gmail.com"></label>
    <label>Tingkat Akses<select v-model="role" class="field"><option value="LIHAT">LIHAT</option><option value="PETUGAS PENGAMBILAN">PETUGAS PENGAMBILAN</option><option value="PENGENDALI STOK">PENGENDALI STOK</option></select></label>
    <div class="span-all"><button class="btn btn-primary" :disabled="busy">Simpan Akses Pengguna</button></div>
   </form>
   <div class="table-scroll mt-4"><table><thead><tr><th>Email</th><th>Peran</th><th>Tindakan</th></tr></thead><tbody><tr v-for="[k,m] in members" :key="k"><td>{{m.email}}</td><td>{{m.role}}</td><td><span v-if="m.locked" class="subtle">Admin Utama</span><button v-else class="btn btn-light" @click="deleteMember(k,m)">Hapus</button></td></tr></tbody></table></div>
  </div>
  <p v-if="message" class="migration-note">{{message}}</p>
 </section>
 <section v-else class="panel"><h3>Akses Dibatasi</h3><p class="subtle">Hanya Pengendali Stok yang dapat mengelola pengaturan gudang.</p></section>
</template>