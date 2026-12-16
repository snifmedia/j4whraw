import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getDatabase, ref, onValue, update, push, runTransaction } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js";
import { getAuth, signInAnonymously } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { firebaseConfig, cloudinaryConfig } from "./firebase-config.js";

const app=initializeApp(firebaseConfig), db=getDatabase(app), auth=getAuth(app);
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const state={items:{},plans:{},balances:{},transactions:{},importRows:[],stream:null,photoUrl:""};
const today=()=>new Date().toLocaleDateString("en-CA");
const num=v=>{const n=Number(String(v??"0").trim().replace(/\s/g,"").replace(",", "."));if(!Number.isFinite(n))throw Error("Angka tidak valid");return Math.round((n+Number.EPSILON)*100)/100};
const r2=n=>Math.round((n+Number.EPSILON)*100)/100, esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const money=n=>Number(n||0).toLocaleString("id-ID",{maximumFractionDigits:2});
const key=s=>String(s).replace(/[.#$/\[\]]/g,"_");
function toast(s){const t=$("#toast");t.textContent=s;t.classList.add("show");setTimeout(()=>t.classList.remove("show"),2800)}
function empty(msg){return `<div class="empty">${esc(msg)}</div>`}
function balKey(dest,uid){return key(dest+"__"+uid)}
function itemBy(uid){return state.items[uid]||{}}
function itemName(uid){const i=itemBy(uid);return i.nama_id||i.material_no||uid}
function balance(dest,uid){return Number(state.balances[balKey(dest,uid)]?.qty||0)}
function setOnline(ok){$("#connectionDot").classList.toggle("online",ok);$("#connectionText").textContent=ok?"Live database":"Offline / reconnecting"}
async function init(){
 try{await signInAnonymously(auth);setOnline(true)}catch(e){setOnline(false);toast("Auth gagal: "+e.message);return}
 for(const node of ["items","supply_plans","balances","transactions"])onValue(ref(db,node),s=>{state[node==="supply_plans"?"plans":node]=s.val()||{};renderAll();},e=>{setOnline(false);toast(e.message)});
}
function renderAll(){renderStats();renderItems();renderPlanSelect();renderPlans();renderPicking();renderBalances();renderTransactions();renderReminders()}
function renderStats(){
 const items=Object.values(state.items),plans=Object.values(state.plans);
 $("#stats").innerHTML=[["Master barang",items.length],["Plan aktif",plans.filter(p=>p.status!=="SELESAI").length],["NON-PRESS",items.filter(i=>i.kondisi==="NON-PRESS").length],["Saldo terbuka",Object.values(state.balances).filter(b=>Number(b.qty)!==0).length]].map(([l,n])=>`<div class="stat"><div class="label">${l}</div><div class="num">${n}</div></div>`).join("");
}
function renderItems(){
 const q=$("#itemSearch").value.toLowerCase(),area=$("#areaFilter").value,cond=$("#conditionFilter").value;
 const rows=Object.entries(state.items).filter(([uid,i])=>[uid,i.material_no,i.nama_id,i.nama_cn,i.slot,...(i.aliases||[])].join(" ").toLowerCase().includes(q)&&(!area||i.area===area)&&(!cond||i.kondisi===cond));
 $("#itemGrid").innerHTML=rows.length?rows.map(([uid,i])=>`<article class="item-card">${i.foto_url?`<img src="${esc(i.foto_url)}" alt="">`:`<div class="item-photo"></div>`}<div class="item-info"><h3>${esc(i.nama_id)}</h3><p>${esc(i.material_no)} · ${esc(i.nama_cn||"")}</p><p>${esc(i.area)} / ${esc(i.slot||"Belum ada slot")} · ${esc(i.uom)}</p><p><b>Stok ${money(i.stok)}</b></p><span class="tag ${i.kondisi==="NON-PRESS"?"danger":i.kondisi==="MELENGKUNG"?"warn":""}">${esc(i.kondisi)}</span><div class="card-actions"><button data-edit="${uid}">Edit</button><button data-delete="${uid}">Hapus</button></div></div></article>`).join(""):empty("Belum ada barang atau tidak ada hasil pencarian.");
 $$("[data-edit]").forEach(b=>b.onclick=()=>openItem(b.dataset.edit));$$("[data-delete]").forEach(b=>b.onclick=()=>deleteItem(b.dataset.delete));
}
function renderPlanSelect(){const sel=$("#planItem"),old=sel.value;sel.innerHTML=Object.entries(state.items).map(([u,i])=>`<option value="${u}">${esc(i.material_no)} · ${esc(i.nama_id)} (${esc(i.area)} / ${esc(i.slot||"-")}) · stok ${money(i.stok)} ${esc(i.uom)}</option>`).join("");if(old)sel.value=old;showBalanceBanner()}
function renderBalances(){
 const rows=Object.entries(state.balances).filter(([,b])=>Number(b.qty)!==0);
 $("#balanceList").innerHTML=rows.length?`<table><thead><tr><th>Tujuan</th><th>Barang</th><th>Saldo</th><th>Arti</th></tr></thead><tbody>${rows.map(([k,b])=>`<tr><td>${esc(b.destination)}</td><td>${esc(itemName(b.item_uid))}</td><td>${money(b.qty)}</td><td>${b.qty>0?"Carry-over kurang (+)":"Kredit lebih (-)"}</td></tr>`).join("")}</tbody></table>`:empty("Tidak ada saldo carry-over / over-supply.");
}
function renderPlans(){
 const rows=Object.entries(state.plans).sort((a,b)=>(a[1].due_date||"").localeCompare(b[1].due_date||""));
 $("#planList").innerHTML=rows.length?`<table><thead><tr><th>Nota / Tanggal</th><th>Tujuan</th><th>Barang</th><th>Plan</th><th>Aktual</th><th>Kurang</th><th>Status</th></tr></thead><tbody>${rows.map(([id,p])=>`<tr><td><b>${esc(p.work_no)}</b><br>${esc(p.due_date)}</td><td>${esc(p.destination)}</td><td>${esc(itemName(p.item_uid))}</td><td>${money(p.qty_plan)}</td><td>${money(p.qty_actual||0)}</td><td>${money(Math.max(0,r2(p.qty_plan-(p.qty_actual||0))))}</td><td><span class="status ${p.status}">${p.status}</span></td></tr>`).join("")}</tbody></table>`:empty("Belum ada supply plan.");
}
function renderPicking(){
 const rows=Object.entries(state.plans).filter(([,p])=>p.status!=="SELESAI").sort((a,b)=>{const aa=itemBy(a[1].item_uid).area==="K1"?0:1,bb=itemBy(b[1].item_uid).area==="K1"?0:1;return aa-bb||(a[1].due_date||"").localeCompare(b[1].due_date||"")});
 $("#pickingList").innerHTML=rows.length?rows.map(([id,p])=>{const i=itemBy(p.item_uid),rem=r2(p.qty_plan-(p.qty_actual||0));return `<article class="pick-card"><div class="pick-main"><strong>${esc(p.work_no)} · ${esc(itemName(p.item_uid))}</strong><p>${esc(i.area)} / ${esc(i.slot||"-")} · ${esc(p.destination)} · due ${esc(p.due_date)}</p><p>Plan ${money(p.qty_plan)} ${esc(i.uom)} · Aktual ${money(p.qty_actual||0)} · Sisa ${money(rem)}</p><span class="tag ${i.kondisi==="NON-PRESS"?"danger":""}">${esc(i.kondisi||"NORMAL")}</span><span class="status ${p.status}">${p.status}</span></div><form class="pick-form" data-pick="${id}"><input name="actual" inputmode="decimal" placeholder="Qty aktual" required><button class="primary">Catat aktual</button></form></article>`}).join(""):empty("Tidak ada picking terbuka.");
 $$("[data-pick]").forEach(f=>f.onsubmit=e=>{e.preventDefault();recordActual(f.dataset.pick,new FormData(f).get("actual"))});
}
function renderReminders(){
 const arr=Object.entries(state.plans).filter(([,p])=>p.status!=="SELESAI").filter(([,p])=>p.reminder_date<=today()).sort((a,b)=>a[1].reminder_date.localeCompare(b[1].reminder_date));
 $("#reminders").innerHTML=arr.length?arr.map(([id,p])=>`<div class="list-row"><div><strong>${esc(p.work_no)} · ${esc(itemName(p.item_uid))}</strong><p>${esc(p.destination)} · due ${esc(p.due_date)} · reminder ${esc(p.reminder_date)}</p></div><span class="tag warn">REMINDER</span></div>`).join(""):empty("Tidak ada reminder yang jatuh tempo hari ini.");
}
function renderTransactions(){
 const rows=Object.entries(state.transactions).sort((a,b)=>(b[1].at||"").localeCompare(a[1].at||"")).slice(0,100);
 $("#transactionList").innerHTML=rows.length?`<table><thead><tr><th>Waktu</th><th>Jenis</th><th>Barang</th><th>Qty</th><th>Referensi</th></tr></thead><tbody>${rows.map(([id,t])=>`<tr><td>${esc((t.at||"").replace("T"," ").slice(0,16))}</td><td>${esc(t.type)}</td><td>${esc(itemName(t.item_uid))}</td><td>${money(t.qty)}</td><td>${esc(t.reference||"-")}</td></tr>`).join("")}</tbody></table>`:empty("Belum ada transaksi.");
}
function showBalanceBanner(){
 const uid=$("#planItem").value,dest=$('[name="destination"]').value,b=balance(dest,uid),el=$("#balanceBanner");
 el.dataset.apply="no";if(!uid||!b){el.classList.add("hidden");return}
 el.classList.remove("hidden");el.dataset.balance=b;
 el.innerHTML=`Saldo sebelumnya untuk ${esc(dest)} · ${esc(itemName(uid))}: <b>${money(b)}</b> (${b>0?"carry-over kurang":"kredit lebih"}). <div class="toolbar wrap"><button type="button" class="secondary small" id="applyBalance">Terapkan ke Qty Plan</button><button type="button" class="secondary small" id="ignoreBalance">Abaikan saldo</button></div><small id="balanceChoice">Pilih apakah saldo akan digabung/dipotong dari kebutuhan baru.</small>`;
 $("#applyBalance").onclick=()=>{el.dataset.apply="yes";$("#balanceChoice").textContent=`Saldo akan ${b>0?"menambah":"mengurangi"} Qty Plan sebesar ${money(Math.abs(b))}.`;};
 $("#ignoreBalance").onclick=()=>{el.dataset.apply="no";$("#balanceChoice").textContent="Saldo diabaikan untuk plan ini.";};
}
function openItem(uid){
 const f=$("#itemForm");f.reset();$("#photoPreview").classList.add("hidden");$("#photoUrl").value="";state.photoUrl="";
 const i=uid?state.items[uid]:null;$("#itemDialogTitle").textContent=i?"Edit barang":"Tambah barang";
 f.uid.value=uid||"";if(i)for(const k of ["material_no","nama_id","nama_cn","area","slot","uom","stok","kondisi","foto_url"])f.elements[k].value=i[k]??"";
 f.aliases.value=(i?.aliases||[]).join("; ");$("#itemDialog").showModal();
}
async function uploadPhoto(file){
 if(!cloudinaryConfig.cloudName||cloudinaryConfig.cloudName.startsWith("YOUR_")||!cloudinaryConfig.uploadPreset||cloudinaryConfig.uploadPreset.startsWith("YOUR_"))throw Error("Isi Cloudinary cloudName dan unsigned uploadPreset di firebase-config.js");
 const img=new Image(),url=URL.createObjectURL(file);await new Promise((res,rej)=>{img.onload=res;img.onerror=rej;img.src=url});
 const canvas=$("#photoCanvas"),scale=Math.min(1,1280/Math.max(img.width,img.height));canvas.width=Math.round(img.width*scale);canvas.height=Math.round(img.height*scale);canvas.getContext("2d").drawImage(img,0,0,canvas.width,canvas.height);
 const blob=await new Promise(res=>canvas.toBlob(res,"image/jpeg",.78));URL.revokeObjectURL(url);
 const fd=new FormData();fd.append("file",blob,"item.jpg");fd.append("upload_preset",cloudinaryConfig.uploadPreset);
 const r=await fetch(`https://api.cloudinary.com/v1_1/${cloudinaryConfig.cloudName}/image/upload`,{method:"POST",body:fd});const j=await r.json();if(!r.ok)throw Error(j.error?.message||"Upload Cloudinary gagal");return j.secure_url;
}
async function saveItem(e){
 e.preventDefault();const f=new FormData(e.target),uid=f.get("uid")||push(ref(db,"items")).key,old=state.items[uid]||{};
 try{
 let photo=f.get("foto_url")||old.foto_url||"";const file=$("#photoFile").files[0];if(file)photo=await uploadPhoto(file);
 const material=f.get("material_no").trim(),aliases=[...new Set([...(old.aliases||[]),...String(f.get("aliases")||"").split(";").map(x=>x.trim()).filter(Boolean)])];
 if(old.material_no&&old.material_no!==material&&!aliases.includes(old.material_no))aliases.push(old.material_no);
 const data={...old,material_no:material,aliases,nama_id:f.get("nama_id").trim(),nama_cn:f.get("nama_cn").trim(),area:f.get("area"),slot:f.get("slot").trim(),uom:f.get("uom").trim(),stok:num(f.get("stok")),kondisi:f.get("kondisi"),foto_url:photo,updated_at:new Date().toISOString()};
 await update(ref(db),{[`items/${uid}`]:data,[`transactions/${push(ref(db,"transactions")).key}`]:{type:old.material_no?"ITEM_UPDATE":"STOCK_OPENING",item_uid:uid,qty:data.stok,reference:material,at:new Date().toISOString()}});
 $("#itemDialog").close();e.target.reset();toast("Master barang tersimpan.");
 }catch(err){toast(err.message)}
}
async function deleteItem(uid){
 const i=state.items[uid];if(!confirm(`Hapus ${i.material_no} — ${i.nama_id}?`))return;
 const active=Object.values(state.plans).some(p=>p.item_uid===uid&&p.status!=="SELESAI"),b=Object.values(state.balances).some(x=>x.item_uid===uid&&Number(x.qty)!==0);
 if(active||b){alert("Barang tidak dapat dihapus: masih memiliki plan aktif atau saldo carry-over/over-supply.");return}
 if(!confirm("Konfirmasi kedua: hapus permanen master barang ini? Riwayat transaksi tetap disimpan."))return;
 await update(ref(db),{[`items/${uid}`]:null});toast("Barang dihapus.");
}
async function savePlan(e){
 e.preventDefault();const f=new FormData(e.target);try{
 const uid=f.get("item_uid"),dest=f.get("destination"),b=balance(dest,uid),apply=$("#balanceBanner").dataset.apply==="yes";
 let qty=num(f.get("qty_plan"));if(apply)qty=Math.max(0,r2(qty+b));if(qty<=0)throw Error("Qty Plan setelah penerapan saldo harus lebih dari 0.");
 const due=f.get("due_date"),days=Number(f.get("reminder"));
 const id=push(ref(db,"supply_plans")).key,p={work_no:f.get("work_no"),input_date:f.get("input_date"),due_date:due,reminder_days:days,reminder_date:new Date(new Date(due+"T12:00:00").getTime()-days*86400000).toLocaleDateString("en-CA"),destination:dest,item_uid:uid,qty_plan:qty,qty_actual:0,status:"OPEN",note:f.get("note"),created_at:new Date().toISOString(),balance_applied:apply?b:0};
 const updates={[`supply_plans/${id}`]:p,[`transactions/${push(ref(db,"transactions")).key}`]:{type:"PLAN_CREATE",item_uid:uid,qty,reference:p.work_no,at:new Date().toISOString()}};
 if(apply)updates[`balances/${balKey(dest,uid)}/qty`]=0;
 await update(ref(db),updates);e.target.reset();e.target.elements.input_date.value=today();toast("Supply Plan dibuat.");
 }catch(err){toast(err.message)}
}
async function recordActual(id,raw){
 const p=state.plans[id];if(!p)return;
 try{
 const qty=num(raw);if(qty<=0)throw Error("Qty aktual harus lebih dari 0.");
 const total=r2(Number(p.qty_actual||0)+qty),plan=Number(p.qty_plan),over=r2(Math.max(0,total-plan));
 if(over>0&&!confirm(`Aktual kumulatif ${money(total)} melebihi plan ${money(plan)} sebesar ${money(over)}. Lanjutkan dan catat kredit lebih?`))return;
 const item=itemBy(p.item_uid);if(Number(item.stok||0)<qty&&!confirm(`Stok tercatat ${money(item.stok)} ${item.uom}, lebih kecil dari aktual ${money(qty)}. Tetap catat?`))return;
 const status=total===0?"OPEN":total<plan?"PARTIAL":"SELESAI",newBalance=total<plan?r2(plan-total):over>0?-over:0;
 const oldPosted=Number(p.balance_posted||0),delta=r2(newBalance-oldPosted),bk=balKey(p.destination,p.item_uid),oldBal=balance(p.destination,p.item_uid);
 const txid=push(ref(db,"transactions")).key;
 const updates={
 [`supply_plans/${id}/qty_actual`]:total,[`supply_plans/${id}/status`]:status,[`supply_plans/${id}/balance_posted`]:newBalance,[`supply_plans/${id}/updated_at`]:new Date().toISOString(),
 [`items/${p.item_uid}/stok`]:r2(Number(item.stok||0)-qty),
 [`balances/${bk}`]:{destination:p.destination,item_uid:p.item_uid,qty:r2(oldBal+delta),updated_at:new Date().toISOString()},
 [`transactions/${txid}`]:{type:"PICKING_ACTUAL",item_uid:p.item_uid,qty,reference:p.work_no,destination:p.destination,at:new Date().toISOString(),cumulative:total}
 };
 await update(ref(db),updates);toast("Aktual kirim tersimpan.");
 }catch(err){toast(err.message)}
}
function downloadBook(rows,name,sheet="Data"){const ws=XLSX.utils.json_to_sheet(rows);const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,sheet);XLSX.writeFile(wb,name)}
function itemRows(){return Object.entries(state.items).map(([uid,i])=>({item_uid:uid,material_no:i.material_no,aliases:(i.aliases||[]).join(";"),nama_id:i.nama_id,nama_cn:i.nama_cn,area:i.area,slot:i.slot,uom:i.uom,stok:i.stok,kondisi:i.kondisi,foto_url:i.foto_url||""}))}
function template(){downloadBook([{item_uid:"",material_no:"NKG0600236",aliases:"OLD-CODE-01",nama_id:"3M Scotch Removable Tape",nama_cn:"",area:"H",slot:"H-01",uom:"ROLL",stok:66.39,kondisi:"NORMAL",foto_url:""}],"template-master-barang.xlsx","Template")}
function parseImport(file){
 const reader=new FileReader();reader.onload=()=>{try{const wb=XLSX.read(reader.result,{type:"array"}),data=XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{defval:""});const seenM=new Set(),seenU=new Set();state.importRows=data.map((r,n)=>{const row={...r,_row:n+2,_errors:[]};row.material_no=String(r.material_no||"").trim();row.item_uid=String(r.item_uid||"").trim();row.aliases=String(r.aliases||"").split(";").map(x=>x.trim()).filter(Boolean);try{row.stok=num(r.stok)}catch{row._errors.push("stok bukan angka")};if(!row.material_no)row._errors.push("material_no kosong");if(!row.nama_id)row._errors.push("nama_id kosong");if(!["K1","H"].includes(String(row.area).toUpperCase()))row._errors.push("area harus K1/H");if(!row.uom)row._errors.push("uom kosong");if(seenM.has(row.material_no))row._errors.push("duplikat material_no dalam file");seenM.add(row.material_no);if(row.item_uid){if(seenU.has(row.item_uid))row._errors.push("duplikat item_uid dalam file");seenU.add(row.item_uid)}const existing=Object.entries(state.items).find(([u,i])=>u===row.item_uid||i.material_no===row.material_no||(i.aliases||[]).includes(row.material_no));row._uid=existing?.[0]||row.item_uid||push(ref(db,"items")).key;row._mode=existing?"UPDATE":"NEW";return row;});
 const valid=state.importRows.filter(r=>!r._errors.length);$("#importSummary").textContent=`${data.length} baris · ${valid.length} valid · ${data.length-valid.length} invalid. Baris invalid tidak akan diimpor.`;$("#importPreview").innerHTML=`<table><thead><tr><th>Baris</th><th>Material No</th><th>Nama</th><th>Stok</th><th>Mode</th><th>Validasi</th></tr></thead><tbody>${state.importRows.map(r=>`<tr><td>${r._row}</td><td>${esc(r.material_no)}</td><td>${esc(r.nama_id)}</td><td>${esc(r.stok)}</td><td>${r._mode}</td><td>${r._errors.length?`<span class="tag danger">${esc(r._errors.join(", "))}</span>`:'<span class="tag">OK</span>'}</td></tr>`).join("")}</tbody></table>`;$("#importDialog").showModal();}catch(e){toast("Gagal membaca file: "+e.message)}};reader.readAsArrayBuffer(file);
}
async function confirmImport(){
 const updates={};for(const r of state.importRows.filter(x=>!x._errors.length)){const old=state.items[r._uid]||{},aliases=[...new Set([...(old.aliases||[]),...r.aliases,...(old.material_no&&old.material_no!==r.material_no?[old.material_no]:[])])];updates[`items/${r._uid}`]={...old,material_no:r.material_no,aliases,nama_id:String(r.nama_id),nama_cn:String(r.nama_cn||""),area:String(r.area).toUpperCase(),slot:String(r.slot||""),uom:String(r.uom),stok:r.stok,kondisi:String(r.kondisi||"NORMAL").toUpperCase(),foto_url:String(r.foto_url||old.foto_url||""),updated_at:new Date().toISOString()};}
 if(!Object.keys(updates).length){toast("Tidak ada baris valid.");return}try{await update(ref(db),updates);$("#importDialog").close();toast(`${Object.keys(updates).length} barang berhasil diimpor.`)}catch(e){toast(e.message)}
}
$$(".tab").forEach(b=>b.onclick=()=>{ $$(".tab").forEach(x=>x.classList.toggle("active",x===b));$$(".view").forEach(x=>x.classList.toggle("active",x.id==="view-"+b.dataset.view));});
$$("[data-goto]").forEach(b=>b.onclick=()=>{$('[data-view="plans"]').click()});
$("#addItemBtn").onclick=()=>openItem();$("#closeItem").onclick=$("#cancelItem").onclick=()=>$("#itemDialog").close();$("#itemForm").onsubmit=saveItem;
$("#itemSearch").oninput=renderItems;$("#areaFilter").onchange=renderItems;$("#conditionFilter").onchange=renderItems;
$("#planItem").onchange=showBalanceBanner;$('[name="destination"]').onchange=showBalanceBanner;$("#planForm").onsubmit=savePlan;
$("#templateBtn").onclick=template;$("#exportItemsBtn").onclick=()=>downloadBook(itemRows(),"master-barang.xlsx","Items");$("#exportPlansBtn").onclick=()=>{downloadBook(Object.entries(state.plans).map(([id,p])=>({plan_id:id,...p,barang:itemName(p.item_uid)})),"rekap-supply-plan.xlsx","Plans");downloadBook(Object.entries(state.balances).map(([id,b])=>({balance_id:id,...b,barang:itemName(b.item_uid)})),"rekap-carry-over.xlsx","Balances")};
$("#importFile").onchange=e=>{if(e.target.files[0])parseImport(e.target.files[0]);e.target.value=""};$("#closeImport").onclick=$("#cancelImport").onclick=()=>$("#importDialog").close();$("#confirmImport").onclick=confirmImport;
$("#photoFile").onchange=async e=>{const file=e.target.files[0];if(!file)return;try{const u=await uploadPhoto(file);$("#photoUrl").value=u;$("#photoPreview").src=u;$("#photoPreview").classList.remove("hidden");toast("Foto berhasil diunggah.");e.target.value=""}catch(err){toast(err.message)}};
$("#cameraStart").onclick=async()=>{try{state.stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:"environment"},audio:false});$("#cameraVideo").srcObject=state.stream;$("#cameraVideo").style.display="block"}catch(e){toast("Kamera tidak tersedia. Gunakan input foto.");}};
$("#cameraCapture").onclick=async()=>{const v=$("#cameraVideo");if(!v.videoWidth)return toast("Buka kamera terlebih dahulu.");const c=$("#photoCanvas");c.width=v.videoWidth;c.height=v.videoHeight;c.getContext("2d").drawImage(v,0,0);const blob=await new Promise(r=>c.toBlob(r,"image/jpeg",.8));try{const f=new File([blob],"camera.jpg",{type:"image/jpeg"}),u=await uploadPhoto(f);$("#photoUrl").value=u;$("#photoPreview").src=u;$("#photoPreview").classList.remove("hidden");state.stream?.getTracks().forEach(t=>t.stop());v.style.display="none";toast("Foto kamera tersimpan di Cloudinary.")}catch(e){toast(e.message)}};
$("#itemForm").addEventListener("submit",()=>state.stream?.getTracks().forEach(t=>t.stop()));
$("#planForm").elements.input_date.value=today();init();
