import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js";
import {
  getDatabase, ref, onValue, set, update, remove
} from "https://www.gstatic.com/firebasejs/10.12.5/firebase-database.js";
import {
  getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js";
import { firebaseConfig, CLOUDINARY_CONFIG, ROLE_EMAILS } from "./firebase-config.js";

const app = initializeApp(firebaseConfig);
const db = getDatabase(app);
const auth = getAuth(app);
const provider = new GoogleAuthProvider();

// State lokal
let items = {};
let plans = {};
let balances = {};
let transactions = {};
let masterOptions = {};
let memberRoles = {};
let pendingImportRows = [];
let cameraStream = null;
let balanceAction = null; // null | "APPLY" | "IGNORE"
let currentUser = null; // { role: "TEAM LEADER" | "PICKER" | "TAMU", username: string, email: string }

// Helpers
const $ = (s) => document.querySelector(s);
const $$ = (s) => document.querySelectorAll(s);
const upper = (s) => String(s ?? "").toUpperCase();
const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const parseNum = (v) => {
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  const clean = String(v ?? "").trim().replace(/\s+/g, "").replace(",", ".");
  const num = Number(clean);
  return Number.isFinite(num) ? num : 0;
};
const fmt = (n) => round2(n).toLocaleString("id-ID", { maximumFractionDigits: 2 });
const todayStr = () => new Date().toISOString().slice(0, 10);
const addDays = (dateStr, days) => {
  const d = new Date(dateStr + "T00:00:00");
  d.setDate(d.getDate() + Number(days || 0));
  return d.toISOString().slice(0, 10);
};
const toast = (msg) => {
  const el = $("#toast");
  el.textContent = upper(msg);
  el.classList.add("show");
  clearTimeout(window.__t);
  window.__t = setTimeout(() => el.classList.remove("show"), 2600);
};
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => (
  { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
));
const balKey = (dest, uid) => `${upper(dest)}__${uid}`;
const destinationLabel = (value) => upper(value) === "FG" ? "FINISH GOODS" : upper(value);
const ITEM_PLACEHOLDER = "data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 viewBox=%270 0 320 200%27%3E%3Crect width=%27320%27 height=%27200%27 fill=%27%23eef2f6%27/%3E%3Ctext x=%2750%25%27 y=%2750%25%27 text-anchor=%27middle%27 fill=%27%23798798%27 font-size=%2716%27%3ENO ITEM PHOTO%3C/text%3E%3C/svg%3E";
const itemPhoto = (item, alt = "Item photo") => {
  const src = item?.foto_url || ITEM_PLACEHOLDER;
  return '<img class="item-thumb" src="' + esc(src) + '" alt="' + esc(alt) + '" loading="lazy" onerror="this.onerror=null;this.src=\'' + ITEM_PLACEHOLDER + '\'">';
};

// Otomatis UPPERCASE saat mengetik kata
document.addEventListener("input", (e) => {
  const el = e.target;
  if (!el || !el.matches("input, textarea")) return;
  if (["date", "file", "password", "number"].includes(el.type)) return;
  const start = el.selectionStart;
  const end = el.selectionEnd;
  const nextVal = upper(el.value);
  if (el.value !== nextVal) {
    el.value = nextVal;
    if (typeof start === "number" && typeof end === "number") {
      el.setSelectionRange(start, end);
    }
  }
});

// GOOGLE AUTHENTICATION & ROLE ACCESS CONTROL
const loginDialog = $("#loginDialog");
let dataUnsubscribers = [];
let realtimeStarted = false;

function memberKey(email) { return String(email || "").trim().toLowerCase().replace(/[.#$\[\]\/]/g, ","); }
function detectRole(email) {
  const e = String(email || "").trim().toLowerCase();
  if ((ROLE_EMAILS["TEAM LEADER"] || []).some(x => String(x).toLowerCase() === e)) return "TEAM LEADER";
  const assigned = memberRoles[memberKey(e)]?.role;
  if (["TEAM LEADER", "PICKER", "VIEWER"].includes(assigned)) return assigned;
  const tl = (ROLE_EMAILS["TEAM LEADER"] || []).map((x) => String(x).toLowerCase());
  const pk = (ROLE_EMAILS["PICKER"] || []).map((x) => String(x).toLowerCase());
  if (tl.includes(e)) return "TEAM LEADER";
  if (pk.includes(e)) return "PICKER";
  return "VIEWER";
}

function applyRolePermissions() {
  const role = currentUser?.role || "VIEWER";
  $("#userInfo").textContent = currentUser?.username || "USER";
  const isTL = role === "TEAM LEADER";
  const canPick = isTL || role === "PICKER";
  $$(".tl-only").forEach((el) => el.classList.toggle("hidden", !isTL));
  $$(".pick-action-wrap").forEach((el) => el.classList.toggle("hidden", !canPick));
  renderAll();
}

function openLoginModal() { if (!loginDialog.open) loginDialog.showModal(); }
function stopRealtimeListeners() { dataUnsubscribers.forEach((fn) => fn()); dataUnsubscribers = []; realtimeStarted = false; }
function startRealtimeListeners() {
  if (!auth.currentUser || realtimeStarted) return;
  realtimeStarted = true;
  const listen = (path, handler) => dataUnsubscribers.push(onValue(ref(db, path), handler, (error) => {
    console.error("Firebase listener failed:", path, error);
    toast("" + path.toUpperCase() + " failed to load. Check your Firebase security rules.");
  }));
  listen(".info/connected", (snap) => {
    const ok = snap.val() === true;
    $("#connectionDot").className = ok ? "online" : "offline";
    $("#connectionText").textContent = ok ? "ONLINE" : "OFFLINE";
  });
  listen("items", (snap) => { items = snap.val() || {}; renderAll(); });
  listen("supply_plans", (snap) => { plans = snap.val() || {}; renderAll(); });
  listen("balances", (snap) => { balances = snap.val() || {}; renderAll(); });
  listen("transactions", (snap) => { transactions = snap.val() || {}; renderHistory(); renderStockControl(); });
  listen("master_options", (snap) => { masterOptions = snap.val() || {}; renderMasterOptionLists(); });
  listen("member_roles", (snap) => { memberRoles = snap.val() || {}; renderMemberRoleList(); if (auth.currentUser && currentUser) { const r=detectRole(auth.currentUser.email); if (r!==currentUser.role) { currentUser.role=r; applyRolePermissions(); } } });
}

$("#googleLoginBtn").addEventListener("click", async () => {
  const button = $("#googleLoginBtn"); button.disabled = true; button.textContent = "Connecting to Google…";
  try { await signInWithPopup(auth, provider); }
  catch (error) {
    console.error("Google sign-in failed:", error);
    const msg = error?.code === "auth/unauthorized-domain" ? "This domain has not been added to Firebase Authorized Domains." : error?.code === "auth/popup-blocked" ? "The Google sign-in popup was blocked. Allow popups and try again." : "Google sign-in failed. Please try again.";
    toast(msg);
  } finally { button.disabled = false; button.innerHTML = '<span class="google-mark">G</span> Continue with Google'; }
});

$("#logoutBtn").addEventListener("click", async () => { try { await signOut(auth); } catch (error) { console.error(error); toast("SIGN-OUT FAILED"); } });
onAuthStateChanged(auth, (user) => {
  if (!user) { currentUser = null; stopRealtimeListeners(); $("#userInfo").textContent = "NOT SIGNED IN"; openLoginModal(); return; }
  currentUser = { role: detectRole(user.email), username: upper(user.displayName || user.email?.split("@")[0] || "USER"), email: user.email || "" };
  loginDialog.close(); applyRolePermissions(); startRealtimeListeners();
});
function requireRole(allowedRoles) {
  if (!currentUser || !allowedRoles.includes(currentUser.role)) {
    toast("ACCESS DENIED. YOU DO NOT HAVE PERMISSION TO PERFORM THIS ACTION.");
    return false;
  }
  return true;
}

// Navigasi Tab
$$(".tab").forEach((btn) => btn.addEventListener("click", () => switchView(btn.dataset.view)));
$$("[data-goto]").forEach((btn) => btn.addEventListener("click", () => switchView(btn.dataset.goto)));
function switchView(view) {
  $$(".tab").forEach((t) => t.classList.toggle("active", t.dataset.view === view));
  $$(".view").forEach((v) => v.classList.toggle("active", v.id === `view-${view}`));
}

// Firebase listeners start only after Google authentication succeeds.

function statusLabel(status) { return status === "SELESAI" ? "COMPLETED" : status === "PARTIAL" ? "PARTIAL" : "OPEN"; }

function renderAll() {
  renderDashboard();
  renderItems();
  renderPlanItemOptions();
  renderPlans();
  renderPicking();
  renderHistory();
  renderStockControl();
  updateBalanceBanner();
}

// 1. DASHBOARD
function renderDashboard() {
  const itemList=Object.values(items), entries=Object.entries(plans), all=entries.map(x=>x[1]);
  const open=all.filter(p=>p.status!=="SELESAI"), done=all.filter(p=>p.status==="SELESAI");
  const today=todayStr(), overdue=open.filter(p=>p.due_date&&p.due_date<today), dueToday=open.filter(p=>p.due_date===today);
  const reminders=open.filter(p=>p.due_date&&addDays(p.due_date,-Number(p.reminder_hari||0))<=today);
  const balancesActive=Object.entries(balances).filter(([,b])=>Math.abs(parseNum(b.net_balance))>0);
  const lowStockItems=itemList.filter(it=>parseNum(it.min_stock)>0 && parseNum(it.stok)<=parseNum(it.min_stock));
  const criticalStockItems=itemList.filter(it=>parseNum(it.min_stock)>0 && parseNum(it.stok)<=parseNum(it.min_stock)*0.5);
  const planned=round2(all.reduce((s,p)=>s+Math.max(0,parseNum(p.qty_plan)),0));
  const actual=round2(all.reduce((s,p)=>s+Math.max(0,parseNum(p.qty_aktual)),0));
  const remaining=round2(open.reduce((s,p)=>s+Math.max(0,parseNum(p.sisa_kurang)),0));
  const rate=planned?Math.min(100,Math.round(actual/planned*100)):0;
  const tx=Object.values(transactions), todayTx=tx.filter(t=>new Date(t.timestamp||0).toDateString()===new Date().toDateString()).length;
  $("#dashboardDate").textContent=new Date().toLocaleDateString("id-ID",{weekday:"long",day:"2-digit",month:"long",year:"numeric"}).toUpperCase();
  $("#dashboardPulse").innerHTML=`<div class="pulse-label">TODAY'S FOCUS</div><div class="pulse-number">${overdue.length}</div><div class="pulse-caption">Overdue plans need attention</div><div class="pulse-divider"></div><div class="pulse-pair"><span>Due today</span><strong>${dueToday.length} plans</strong></div><div class="pulse-pair"><span>Open workload</span><strong>${fmt(remaining)} units</strong></div>`;
  $("#stats").innerHTML=`
    <div class="stat-card stat-blue"><div class="stat-label">ACTIVE MATERIALS</div><div class="stat-value">${itemList.length}</div><div class="stat-foot">Registered SKU</div></div>
    <div class="stat-card stat-violet"><div class="stat-label">OPEN SUPPLY PLANS</div><div class="stat-value">${open.length}</div><div class="stat-foot">Awaiting fulfillment</div></div>
    <div class="stat-card stat-orange"><div class="stat-label">OVERDUE / DUE TODAY</div><div class="stat-value">${overdue.length} / ${dueToday.length}</div><div class="stat-foot">Priority monitoring</div></div>
    <div class="stat-card stat-green"><div class="stat-label">FULFILLMENT RATE</div><div class="stat-value">${rate}%</div><div class="stat-foot">${done.length} completed plans</div></div>
    <div class="stat-card stat-cyan"><div class="stat-label">OPEN QTY</div><div class="stat-value">${fmt(remaining)}</div><div class="stat-foot">Remaining to deliver</div></div>
    <div class="stat-card stat-slate"><div class="stat-label">TRANSACTIONS TODAY</div><div class="stat-value">${todayTx}</div><div class="stat-foot">${balancesActive.length} active balances</div></div>
    <div class="stat-card stat-red"><div class="stat-label">LOW STOCK ITEMS</div><div class="stat-value">${lowStockItems.length}</div><div class="stat-foot">${criticalStockItems.length} critical · minimum threshold</div></div>`;
  $("#fulfillmentAnalytics").innerHTML=`<div class="fulfillment-top"><div><strong>${rate}%</strong><span>quantity fulfillment</span></div><div class="fulfillment-numbers"><span>Plan <b>${fmt(planned)}</b></span><span>Actual <b>${fmt(actual)}</b></span><span>Remaining <b>${fmt(remaining)}</b></span></div></div><div class="progress-track"><div class="progress-fill" style="width:${rate}%"></div></div><div class="progress-legend"><span><i class="legend-dot done"></i> Delivered</span><span><i class="legend-dot remaining"></i> Outstanding</span></div>`;
  const dests=["ASSEMBLING-B1","ASSEMBLING-B2","ASSEMBLING-B3","FINISH GOODS"].map(n=>({name:n,count:open.filter(p=>destinationLabel(p.destination)===n).length,qty:round2(open.filter(p=>destinationLabel(p.destination)===n).reduce((s,p)=>s+Math.max(0,parseNum(p.sisa_kurang)),0))}));
  const maxD=Math.max(1,...dests.map(d=>d.count));
  $("#destinationAnalytics").innerHTML=dests.map((d,i)=>`<div class="bar-row"><div class="bar-meta"><span>${d.name.replace("ASSEMBLING-","LINE ")}</span><strong>${d.count} plans · ${fmt(d.qty)}</strong></div><div class="bar-track"><div class="bar-fill bar-${i}" style="width:${d.count/maxD*100}%"></div></div></div>`).join("");
  const partial=all.filter(p=>p.status==="PARTIAL").length, opened=all.filter(p=>p.status!=="SELESAI"&&p.status!=="PARTIAL").length;
  const status=[["Completed",done.length,"#34a56a"],["Partial",partial,"#e6a23c"],["Open",opened,"#6d8fe8"]];
  $("#statusAnalytics").innerHTML=status.map(([n,v,col])=>`<div class="status-row"><span class="status-dot" style="background:${col}"></span><span>${n}</span><strong>${v}</strong><div class="status-mini-track"><i style="width:${all.length?v/all.length*100:0}%;background:${col}"></i></div></div>`).join("")+`<div class="status-total">${all.length} total plans</div>`;
  const keys=[];for(let i=6;i>=0;i--){const d=new Date();d.setDate(d.getDate()-i);keys.push(d.toLocaleDateString("en-CA"));}
  const daily=keys.map(k=>({key:k,count:tx.filter(t=>new Date(t.timestamp||0).toLocaleDateString("en-CA")===k).length})),maxTx=Math.max(1,...daily.map(d=>d.count));
  $("#activityAnalytics").innerHTML=daily.map(d=>`<div class="activity-col"><div class="activity-value">${d.count||""}</div><div class="activity-bar-wrap"><div class="activity-bar" style="height:${Math.max(4,d.count/maxTx*100)}%"></div></div><span>${new Date(d.key+"T12:00:00").toLocaleDateString("en-US",{weekday:"short"})}</span></div>`).join("");
  const urgent=open.filter(p=>reminders.includes(p)|| (p.due_date&&p.due_date<today)).sort((x,y)=>String(x.due_date||"9999").localeCompare(String(y.due_date||"9999"))).slice(0,8);
  $("#reminders").innerHTML=urgent.length?urgent.map(p=>{const it=items[p.item_uid]||{},late=p.due_date&&p.due_date<today;return `<div class="priority-row">${itemPhoto(it, upper(it.nama_id || it.material_no || "Item photo"))}<div class="priority-indicator ${late?"is-overdue":"is-due"}"></div><div class="priority-content"><div class="priority-main"><strong>${esc(upper(p.work_no))}</strong><span class="badge ${late?"danger":"warn"}">${late?"OVERDUE":"DUE "+esc(p.due_date||"-")}</span></div><div class="muted">${esc(destinationLabel(p.destination))} · ${esc(upper(it.material_no||p.item_uid))} · ${esc(upper(it.nama_id||""))}</div><div class="priority-qty">Remaining: <b>${fmt(p.sisa_kurang)} ${esc(upper(it.uom||""))}</b> · ERP: ${esc(upper(p.erp_code||"-"))}</div></div></div>`;}).join(""):`<div class="empty-state">No plans are currently due for a reminder or past their due dates.</div>`;
  const queue=entries.filter(([,p])=>p.status!=="SELESAI").sort((x,y)=>String(x[1].due_date||"9999").localeCompare(String(y[1].due_date||"9999"))).slice(0,12);
  $("#plannerQueue").innerHTML=queue.length?`<table><thead><tr><th>Due Date</th><th>No Material</th><th>ERP Code</th><th>Paikong</th><th>Destination</th><th>Material</th><th>Plan</th><th>Actual</th><th>Remaining</th><th>Status</th></tr></thead><tbody>`+queue.map(([id,p])=>{const it=items[p.item_uid]||{},late=p.due_date&&p.due_date<today;return `<tr><td><strong>${esc(p.due_date||"-")}</strong></td><td>${esc(upper(p.work_no))}</td><td>${esc(upper(p.erp_code||"-"))}</td><td>${esc(upper(p.plan_reference||"-"))}</td><td>${esc(destinationLabel(p.destination))}</td><td class="item-cell">${itemPhoto(it, upper(it.nama_id || it.material_no || "Item photo"))}<span>${esc(upper(it.material_no||p.item_uid))}</span></td><td>${fmt(p.qty_plan)}</td><td>${fmt(p.qty_aktual)}</td><td><strong>${fmt(p.sisa_kurang)}</strong> ${esc(upper(it.uom||""))}</td><td><span class="badge ${late?"danger":p.status==="PARTIAL"?"warn":"info"}">${late?"OVERDUE":esc(statusLabel(p.status))}</span></td></tr>`;}).join("")+`</tbody></table>`:`<div class="empty-state">No active workload.</div>`;
  $("#balanceList").innerHTML=balancesActive.length?`<table><thead><tr><th>Destination</th><th>Item</th><th>Balance</th><th>Type</th><th>Last Note</th></tr></thead><tbody>`+balancesActive.map(([key,b])=>{const [dest,uid]=key.split("__"),it=items[uid]||{},nb=round2(b.net_balance);return `<tr><td>${esc(destinationLabel(dest))}</td><td class="item-cell">${itemPhoto(it, upper(it.nama_id || it.material_no || "Item photo"))}<span>${esc(upper(it.material_no||uid))} · ${esc(upper(it.nama_id||""))}</span></td><td><strong>${fmt(Math.abs(nb))}</strong> ${esc(upper(it.uom||""))}</td><td><span class="badge ${nb>0?"warn":"info"}">${nb>0?"SHORTAGE":"OVER DELIVERY CREDIT"}</span></td><td>${esc(upper(b.ref_nota_terakhir||"-"))}</td></tr>`;}).join("")+`</tbody></table>`:`<div class="empty-state">No outstanding carry-over balances.</div>`;
}

// 2. MASTER ITEM (CRUD)
["#itemSearch", "#areaFilter"].forEach((s) => $(s).addEventListener("input", renderItems));

function renderItems() {
  const q = upper($("#itemSearch").value.trim());
  const area = upper($("#areaFilter").value);
  const isTL = currentUser?.role === "TEAM LEADER";

  const list = Object.entries(items).filter(([uid, it]) => {
    if (area && upper(it.area) !== area) return false;
    if (!q) return true;
    const hay = [uid, it.material_no, it.nama_id, it.nama_cn, it.category, it.location, it.uom, ...(it.aliases || [])]
      .join(" ")
      .toUpperCase();
    return hay.includes(q);
  }).sort((a, b) => String(a[1].area || "").localeCompare(String(b[1].area || "")) || String(a[1].material_no || "").localeCompare(String(b[1].material_no || ""), undefined, {numeric:true, sensitivity:"base"}));

  $("#itemGrid").innerHTML = list.length ? list.map(([uid, it]) => {
    return `<article class="item-card item-card-clickable" data-item-uid="${esc(uid)}" role="button" tabindex="0">
      ${itemPhoto(it, upper(it.nama_id || it.material_no || "Item photo"))}
      <div class="item-body">
        <div class="item-title">${esc(upper(it.nama_id))}</div>
        <div class="item-sub">${esc(upper(it.material_no))} ${it.nama_cn ? `· ${esc(upper(it.nama_cn))}` : ""}</div>
        <div class="item-sub"><span class="badge info">${esc(upper(it.category || "UNCATEGORIZED"))}</span> <span class="badge">${esc(upper(it.area === "H" ? "BUILDING H2" : it.area === "K1" ? "BUILDING K1" : it.area || "-"))}</span></div>
        ${it.location ? `<div class="item-sub">LOCATION: ${esc(upper(it.location))}</div>` : ""}
        
        ${(it.aliases && it.aliases.length) ? `<div class="item-sub">OTHER NAMES: ${esc(it.aliases.map(upper).join("; "))}</div>` : ""}
        <div class="item-stock">${fmt(it.stok)} <span class="muted">${esc(upper(it.uom))}</span></div>
      </div>
      ${isTL ? `<div class="item-actions">
        <button class="secondary small" type="button" onclick="window.__editItem('${uid}')">EDIT</button>
        <button class="danger small" type="button" onclick="window.__delItem('${uid}')">DELETE</button>
      </div>` : ""}
    </article>`;
  }).join("") : `<p class="muted">NO MATCHING ITEMS FOUND.</p>`;
}

const itemDetailDialog = $("#itemDetailDialog");
function closeItemDetail() { if (itemDetailDialog && itemDetailDialog.open) itemDetailDialog.close(); }
["#closeItemDetail", "#closeItemDetailBottom"].forEach((s) => $(s).addEventListener("click", closeItemDetail));
function showItemDetail(uid) {
  const it = items[uid];
  if (!it || !itemDetailDialog) return;
  const aliases = Array.isArray(it.aliases) ? it.aliases : [];
  const photo = esc(it.foto_url || ITEM_PLACEHOLDER);
  const itemTransactions = Object.entries(transactions).filter(([,tx]) => tx.item_uid === uid || (tx.material_no && upper(tx.material_no) === upper(it.material_no))).sort((a,b) => (b[1].timestamp || 0) - (a[1].timestamp || 0));
  const transactionTable = itemTransactions.length ? '<div class="item-transaction-section"><h3>All Transactions · ' + itemTransactions.length + '</h3><div class="table-wrap"><table><thead><tr><th>Date &amp; Time</th><th>No Material</th><th>Destination</th><th>Dispatch Qty</th><th>Status</th><th>Operator</th><th>Notes</th></tr></thead><tbody>' + itemTransactions.map(([,tx]) => '<tr><td>' + esc(new Date(tx.timestamp || 0).toLocaleString("en-GB")) + '</td><td>' + esc(upper(tx.work_no || "-")) + '</td><td>' + esc(upper(tx.destination || "-")) + '</td><td><strong>' + fmt(tx.qty) + '</strong> ' + esc(upper(tx.uom || it.uom || "")) + '</td><td>' + esc(upper(tx.status_after || "-")) + '</td><td>' + esc(upper(tx.operator || "-")) + '</td><td>' + esc(upper(tx.note || "-")) + '</td></tr>').join("") + '</tbody></table></div></div>' : '<div class="item-transaction-section"><h3>All Transactions</h3><div class="empty-state">No transactions have been recorded for this item yet.</div></div>';
  $("#itemDetailBody").innerHTML =
    '<div class="item-detail-main"><img class="item-detail-photo" src="' + photo + '" alt="Item photo"><div class="item-detail-identity"><span class="badge info">' + esc(upper(it.category || "UNCATEGORIZED")) + '</span><h3>' + esc(upper(it.nama_id || "-")) + '</h3><div class="item-detail-material">' + esc(upper(it.material_no || "-")) + '</div><div class="item-detail-cn">' + esc(it.nama_cn || "-") + '</div><div class="item-detail-stock">' + fmt(it.stok) + '<span> ' + esc(upper(it.uom || "")) + '</span></div></div></div>' +
    '<div class="item-detail-grid"><div><span>Material No</span><strong>' + esc(upper(it.material_no || "-")) + '</strong></div><div><span>Item Name</span><strong>' + esc(upper(it.nama_id || "-")) + '</strong></div><div><span>Chinese Name</span><strong>' + esc(it.nama_cn || "-") + '</strong></div><div><span>Category</span><strong>' + esc(upper(it.category || "-")) + '</strong></div><div><span>Warehouse Area</span><strong>' + esc(upper(it.area === "H" ? "BUILDING H2" : it.area === "K1" ? "BUILDING K1" : it.area || "-")) + '</strong></div><div><span>Item Location</span><strong>' + esc(upper(it.location || "-")) + '</strong></div><div><span>Unit of Measure</span><strong>' + esc(upper(it.uom || "-")) + '</strong></div><div><span>Current Stock</span><strong>' + fmt(it.stok) + " " + esc(upper(it.uom || "")) + '</strong></div><div class="item-detail-alias"><span>Other Names / Aliases</span><strong>' + esc(aliases.length ? aliases.map(upper).join("; ") : "-") + '</strong></div></div>' + transactionTable;
  itemDetailDialog.showModal();
}
$("#itemGrid").addEventListener("click", (event) => {
  if (event.target.closest("button")) return;
  const card = event.target.closest("[data-item-uid]");
  if (card) showItemDetail(card.dataset.itemUid);
});
$("#itemGrid").addEventListener("keydown", (event) => {
  if (event.key !== "Enter" && event.key !== " ") return;
  const card = event.target.closest("[data-item-uid]");
  if (card) { event.preventDefault(); showItemDetail(card.dataset.itemUid); }
});

const itemDialog = $("#itemDialog");
$("#addItemBtn").addEventListener("click", () => {
  if (!requireRole(["TEAM LEADER"])) return;
  $("#itemForm").reset();
  renderMasterOptionLists();
  $("#itemForm").uid.value = "";
  $("#itemDialogTitle").textContent = "ADD ITEM";
  $("#photoPreview").classList.add("hidden");
  stopCamera();
  itemDialog.showModal();
});
["#closeItem", "#cancelItem"].forEach((s) => $(s).addEventListener("click", () => {
  stopCamera();
  itemDialog.close();
}));

window.__editItem = (uid) => {
  if (!requireRole(["TEAM LEADER"])) return;
  const it = items[uid];
  if (!it) return;
  const f = $("#itemForm");
  f.uid.value = uid;
  f.material_no.value = upper(it.material_no || "");
  f.nama_id.value = upper(it.nama_id || "");
  f.nama_cn.value = upper(it.nama_cn || "");
  f.category.value = upper(it.category || "");
  f.aliases.value = (it.aliases || []).map(upper).join("; ");
  f.area.value = upper(it.area || "K1");
  f.location.value = upper(it.location || "");
  f.uom.value = upper(it.uom || "");
  f.stok.value = it.stok ?? 0;
  if (f.min_stock) f.min_stock.value = it.min_stock ?? 0;
  f.foto_url.value = it.foto_url || "";
  if (it.foto_url) {
    $("#photoPreview").src = it.foto_url;
    $("#photoPreview").classList.remove("hidden");
  } else {
    $("#photoPreview").classList.add("hidden");
  }
  $("#itemDialogTitle").textContent = "EDIT ITEM";
  stopCamera();
  itemDialog.showModal();
};

window.__delItem = async (uid) => {
  if (!requireRole(["TEAM LEADER"])) return;
  const it = items[uid];
  if (!it) return;
  const activePlans = Object.values(plans).some((p) => p.item_uid === uid && p.status !== "SELESAI");
  const msg = activePlans
    ? `ITEM "${upper(it.nama_id)}" HAS ACTIVE SUPPLY PLANS. DELETE IT ANYWAY?`
    : `DELETE ITEM "${upper(it.nama_id)}" (${upper(it.material_no)})?`;
  if (!confirm(msg)) return;
  await remove(ref(db, `items/${uid}`));
  toast("ITEM DELETED");
};

$("#itemForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!requireRole(["TEAM LEADER"])) return;
  const f = e.target;
  const uid = f.uid.value || `item_${Date.now()}`;
  const old = items[uid];
  const newMatNo = upper(f.material_no.value.trim());
  const aliasSet = new Set(
    f.aliases.value.split(/[;,]/).map((s) => upper(s.trim())).filter(Boolean)
  );
  if (old && old.material_no && upper(old.material_no) !== newMatNo) {
    aliasSet.add(upper(old.material_no));
  }
  const payload = {
    material_no: newMatNo,
    aliases: Array.from(aliasSet),
    nama_id: upper(f.nama_id.value.trim()),
    nama_cn: upper(f.nama_cn.value.trim()),
    category: upper(f.category.value.trim()),
    area: upper(f.area.value),
    location: upper(f.location.value.trim()),
    uom: upper(f.uom.value.trim()),
    stok: round2(parseNum(f.stok.value)),
    min_stock: Math.max(0, round2(parseNum(f.min_stock?.value))),
    foto_url: f.foto_url.value.trim(),
    updated_at: Date.now()
  };
  await set(ref(db, `items/${uid}`), payload);
  stopCamera();
  itemDialog.close();
  toast(old ? "ITEM UPDATED" : "ITEM ADDED");
});

// 3. KAMERA, KOMPRESI CANVAS & CLOUDINARY
$("#cameraStart").addEventListener("click", async () => {
  if (!requireRole(["TEAM LEADER"])) return;
  try {
    cameraStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "environment" },
      audio: false
    });
    const v = $("#cameraVideo");
    v.srcObject = cameraStream;
    v.classList.add("active");
  } catch {
    toast("Live camera access is unavailable. Please choose an image file.");
  }
});

function stopCamera() {
  if (cameraStream) {
    cameraStream.getTracks().forEach((t) => t.stop());
    cameraStream = null;
  }
  $("#cameraVideo").classList.remove("active");
}

function compressAndUpload(sourceEl, w, h) {
  const c = $("#photoCanvas");
  const maxW = 900;
  const scale = Math.min(1, maxW / (w || maxW));
  c.width = Math.round((w || maxW) * scale);
  c.height = Math.round((h || 675) * scale);
  c.getContext("2d").drawImage(sourceEl, 0, 0, c.width, c.height);
  c.toBlob((blob) => {
    if (blob) uploadToCloudinary(blob);
  }, "image/jpeg", 0.72);
}

$("#cameraCapture").addEventListener("click", () => {
  if (!requireRole(["TEAM LEADER"])) return;
  const v = $("#cameraVideo");
  if (!cameraStream) return toast("OPEN THE CAMERA FIRST");
  compressAndUpload(v, v.videoWidth, v.videoHeight);
  stopCamera();
});

$("#photoFile").addEventListener("change", (e) => {
  if (!requireRole(["TEAM LEADER"])) return;
  const file = e.target.files[0];
  if (!file) return;
  const img = new Image();
  img.onload = () => {
    compressAndUpload(img, img.width, img.height);
    URL.revokeObjectURL(img.src);
  };
  img.src = URL.createObjectURL(file);
});

async function uploadToCloudinary(blob) {
  if (!CLOUDINARY_CONFIG.cloudName || !CLOUDINARY_CONFIG.uploadPreset) {
    toast("CLOUDINARY CONFIGURATION IS INCOMPLETE");
    return;
  }
  toast("COMPRESSING AND UPLOADING PHOTO…");
  const fd = new FormData();
  fd.append("file", blob, "item.jpg");
  fd.append("upload_preset", CLOUDINARY_CONFIG.uploadPreset);
  try {
    const res = await fetch(`https://api.cloudinary.com/v1_1/${CLOUDINARY_CONFIG.cloudName}/image/upload`, {
      method: "POST",
      body: fd
    });
    const data = await res.json();
    if (data.secure_url) {
      $("#photoUrl").value = data.secure_url;
      $("#photoPreview").src = data.secure_url;
      $("#photoPreview").classList.remove("hidden");
      toast("PHOTO SAVED TO CLOUDINARY");
    } else {
      toast("CLOUDINARY UPLOAD FAILED");
    }
  } catch {
    toast("UNABLE TO CONNECT TO CLOUDINARY");
  }
}

// 4. IMPORT / EXPORT EXCEL (SheetJS)
$("#templateBtn").addEventListener("click", () => {
  if (!requireRole(["TEAM LEADER"])) return;
  const sample = [{
    ITEM_UID: "",
    MATERIAL_NO: "NKG0600236",
    ALIASES: "",
    CATEGORY: "CARTON",
    NAMA_ID: "3M SCOTCH REMOVABLE TAPE",
    NAMA_CN: "3M无痕胶带",
    AREA: "H",
    UOM: "ROLL",
    STOCK: 66.39,
    FOTO_URL: ""
  }];
  const ws = XLSX.utils.json_to_sheet(sample);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "ITEM_TEMPLATE");
  XLSX.writeFile(wb, "WMS_ITEM_MASTER_TEMPLATE.XLSX");
});

$("#exportItemsBtn").addEventListener("click", () => {
  if (!requireRole(["TEAM LEADER"])) return;
  const rows = Object.entries(items).map(([uid, it]) => ({
    ITEM_UID: uid,
    MATERIAL_NO: upper(it.material_no),
    NAMA_LAIN: (it.aliases || []).map(upper).join("; "),
    CATEGORY: upper(it.category || ""),
    ITEM_NAME: upper(it.nama_id),
    NAMA_CN: upper(it.nama_cn),
    AREA: upper(it.area),
    UOM: upper(it.uom),
    STOCK: it.stok,
    FOTO_URL: it.foto_url || ""
  }));
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "ITEM_MASTER");
  XLSX.writeFile(wb, `ITEM_MASTER_WMS_${todayStr()}.XLSX`);
});

$("#exportPlansBtn").addEventListener("click", () => {
  if (!requireRole(["TEAM LEADER"])) return;
  const pRows = Object.entries(plans).map(([id, p]) => ({ id, ...p }));
  const bRows = Object.entries(balances).map(([key, b]) => ({ key, ...b }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(pRows), "SUPPLY_PLANS");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(bRows), "BALANCES");
  XLSX.writeFile(wb, `SUPPLY_PLAN_WMS_${todayStr()}.XLSX`);
});

function pickField(rowObj, keyName) {
  const target = upper(keyName);
  const foundKey = Object.keys(rowObj).find((k) => upper(k.trim()) === target);
  return foundKey ? rowObj[foundKey] : "";
}

$("#importFile").addEventListener("change", (e) => {
  if (!requireRole(["TEAM LEADER"])) return;
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (ev) => {
    const wb = XLSX.read(new Uint8Array(ev.target.result), { type: "array" });
    const raw = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: "" });
    pendingImportRows = raw.map((r, idx) => {
      const rawUid = String(pickField(r, "item_uid") || "").trim();
      const mat = upper(String(pickField(r, "material_no") || "").trim());
      const nama = upper(String(pickField(r, "item_name") || pickField(r, "nama_id") || "").trim());
      const areaRaw = upper(String(pickField(r, "area") || "K1").trim());
      const uom = upper(String(pickField(r, "uom") || "PCS").trim());
      const valid = Boolean(mat && nama);
      const existingUid = rawUid && items[rawUid]
        ? rawUid
        : Object.keys(items).find((u) => upper(items[u].material_no) === mat);
      return {
        row: idx + 2,
        valid,
        action: existingUid ? "UPDATE" : "BARU",
        uid: existingUid || `item_${Date.now()}_${idx}`,
        material_no: mat,
        aliases: String(pickField(r, "nama_lain") || pickField(r, "aliases") || "").split(/[;,]/).map((s) => upper(s.trim())).filter(Boolean),
        nama_id: nama,
        category: upper(String(pickField(r, "category") || "").trim()),
        nama_cn: upper(String(pickField(r, "nama_cn") || "").trim()),
        area: areaRaw === "H" ? "H" : "K1",
        uom,
        stok: round2(parseNum(pickField(r, "stok"))),
        foto_url: String(pickField(r, "foto_url") || "").trim()
      };
    });
    const validCount = pendingImportRows.filter((r) => r.valid).length;
    $("#importSummary").textContent = `TOTAL ${pendingImportRows.length} ROWS READ (${validCount} VALID).`;
    $("#importPreview").innerHTML = `<table><thead><tr><th>ROW</th><th>PHOTO</th><th>STATUS</th><th>MATERIAL NO</th><th>ITEM NAME</th><th>AREA</th><th>STOCK</th><th>UOM</th></tr></thead><tbody>` +
      pendingImportRows.slice(0, 50).map((r) => `<tr>
        <td>${r.row}</td>
        <td>${itemPhoto(r, upper(r.nama_id || r.material_no || "Item photo"))}</td>
        <td><span class="badge ${r.valid ? "ok" : "danger"}">${r.valid ? r.action : "INVALID"}</span></td>
        <td>${esc(r.material_no)}</td>
        <td>${esc(r.nama_id)}</td>
        <td>${esc(r.area)}</td>
        <td>${fmt(r.stok)}</td>
        <td>${esc(r.uom)}</td>
      </tr>`).join("") + `</tbody></table>`;
    $("#importDialog").showModal();
  };
  reader.readAsArrayBuffer(file);
  e.target.value = "";
});

["#closeImport", "#cancelImport"].forEach((s) => $(s).addEventListener("click", () => $("#importDialog").close()));

$("#confirmImport").addEventListener("click", async () => {
  if (!requireRole(["TEAM LEADER"])) return;
  const valid = pendingImportRows.filter((r) => r.valid);
  if (!valid.length) return toast("NO VALID ROWS TO IMPORT");
  const updates = {};
  valid.forEach((r) => {
    updates[`items/${r.uid}`] = {
      material_no: r.material_no,
      aliases: r.aliases,
      nama_id: r.nama_id,
      category: r.category || "",
      nama_cn: r.nama_cn,
      area: r.area,
      uom: r.uom,
      stok: r.stok,
      foto_url: r.foto_url,
      updated_at: Date.now()
    };
  });
  await update(ref(db), updates);
  $("#importDialog").close();
  toast(`${valid.length} ITEMS IMPORTED SUCCESSFULLY`);
});

// 5. SUPPLY PLAN & SALDO SHORTAGE / KREDIT OVERAGE
const pf = $("#planForm");
pf.input_date.value = todayStr();
function addPlanLine() {
  const row = $("#planLineTemplate").content.firstElementChild.cloneNode(true);
  const select = row.querySelector(".plan-line-item");
  select.innerHTML = '<option value="">-- SELECT A MATERIAL --</option>' + Object.entries(items).map(([uid,it]) => `<option value="${esc(uid)}">${esc(upper(it.material_no))} · ${esc(upper(it.nama_id))} (STOCK: ${fmt(it.stok)} ${esc(upper(it.uom))})</option>`).join("");
  row.querySelector(".remove-plan-line").addEventListener("click", () => {
    if ($("#planLines").children.length === 1) { select.value = ""; row.querySelector(".plan-line-qty").value = ""; }
    else row.remove();
  });
  $("#planLines").append(row);
}
$("#addPlanLineBtn").addEventListener("click", addPlanLine);
addPlanLine();
pf.due_date.value = addDays(todayStr(), 1);

$("#reminderPreset").addEventListener("change", (e) => {
  $("#reminderCustom").classList.toggle("hidden", e.target.value !== "custom");
});

function getReminderDays() {
  if ($("#reminderPreset").value === "custom") {
    return Math.max(0, Math.floor(parseNum($("#reminderCustom").value)));
  }
  return Number($("#reminderPreset").value || 0);
}

function updatePlanItemPreview() {
  const item = items[$("#planItem").value];
  const target = $("#planItemPreview");
  if (!target) return;
  target.innerHTML = item ? itemPhoto(item, upper(item.nama_id || item.material_no || "Item photo")) + '<div><strong>' + esc(upper(item.nama_id || "-")) + '</strong><span>' + esc(upper(item.material_no || "-")) + " · " + esc(upper(item.uom || "")) + " · STOCK " + fmt(item.stok) + '</span></div>' : "";
  target.classList.toggle("hidden", !item);
}

function renderPlanItemOptions() {
  const options = '<option value="">-- SELECT A MATERIAL --</option>' + Object.entries(items).map(([uid,it]) => `<option value="${esc(uid)}">${esc(upper(it.area))} · ${esc(upper(it.material_no))} · ${esc(upper(it.nama_id))} (STOCK: ${fmt(it.stok)} ${esc(upper(it.uom))})</option>`).join("");
  document.querySelectorAll(".plan-line-item").forEach(sel => { const cur=sel.value; sel.innerHTML=options; if(cur && items[cur]) sel.value=cur; });
}

pf.destination.addEventListener("change", updateBalanceBanner);
function updateBalanceBanner() {
  const banner=$("#balanceBanner");
  if (banner) banner.classList.add("hidden");
}

pf.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!requireRole(["TEAM LEADER"])) return;
  const dest=upper(pf.destination.value), workNo=upper(pf.work_no.value.trim()), erpCode=upper(pf.erp_code.value.trim());
  if (!workNo) return toast("ENTER A MATERIAL NUMBER");
  const rows=[...document.querySelectorAll("#planLines .plan-line-row")].map(row=>({uid:row.querySelector(".plan-line-item").value,qty:round2(parseNum(row.querySelector(".plan-line-qty").value))}));
  if (!rows.length || rows.some(r=>!r.uid || r.qty<=0)) return toast("COMPLETE THE MATERIAL AND QUANTITY FIELDS IN EVERY ROW");
  const keys=rows.map(r=>r.uid);
  if(new Set(keys).size!==keys.length) return toast("DUPLICATE MATERIAL IN THIS ENTRY");
  const prior=Object.values(plans).filter(p=>erpCode && upper(p.erp_code)===erpCode);
  if(rows.some(r=>prior.some(p=>p.item_uid===r.uid)) && !confirm("THIS ERP + MATERIAL COMBINATION ALREADY EXISTS. Save it as a new record?")) return;
  const stockWarnings=rows.map(row=>{const item=items[row.uid]||{};const reserved=Object.values(plans).filter(p=>p.item_uid===row.uid&&p.status!=="SELESAI").reduce((sum,p)=>sum+Math.max(0,parseNum(p.sisa_kurang ?? (parseNum(p.qty_plan)-parseNum(p.qty_aktual)))),0);const available=round2(parseNum(item.stok)-reserved);return {row,item,available,shortage:round2(row.qty-available)};}).filter(x=>x.shortage>0);
  if(stockWarnings.length){const message=stockWarnings.map(x=>upper(x.item.material_no||x.row.uid)+": PLAN "+fmt(x.row.qty)+" · AVAILABLE "+fmt(x.available)+" · SHORT "+fmt(x.shortage)+" "+upper(x.item.uom||"")).join("\n");if(!confirm("STOCK WARNING\n"+message+"\n\nSAVE THE PLAN ANYWAY?")) return;}
  const now=Date.now(), updates={};
  rows.forEach((row,index)=>{
    const id=`plan_${now}_${index}_${Math.random().toString(36).slice(2,7)}`;
    updates[`supply_plans/${id}`]={work_no:workNo,erp_code:erpCode,work_order_id:`wo_${workNo.replace(/[^A-Z0-9_-]/g,"_")}_${erpCode.replace(/[^A-Z0-9_-]/g,"_")}`,plan_reference:upper(pf.plan_reference.value.trim()),input_date:pf.input_date.value,due_date:pf.due_date.value,reminder_hari:getReminderDays(),destination:dest,item_uid:row.uid,qty_plan:row.qty,qty_aktual:0,sisa_kurang:row.qty,lebih_kirim:0,status:"OPEN",note:upper(pf.note.value.trim()),created_by:currentUser.username,created_at:now+index};
  });
  await update(ref(db),updates);
  pf.work_no.value="";pf.erp_code.value="";pf.plan_reference.value="";pf.note.value="";
  $("#planLines").innerHTML="";addPlanLine();toast(`${rows.length} MATERIALS ADDED TO THE MATERIAL NUMBER`);
});

function getPlanGroups() {
  const groups=new Map();
  Object.entries(plans).forEach(([id,p])=>{
    const workNo=upper(p.work_no||"-"),erp=upper(p.erp_code||"-"),key=workNo+"::"+erp;
    if(!groups.has(key))groups.set(key,{key,workNo,erp,rows:[]});
    groups.get(key).rows.push([id,p]);
  });
  return [...groups.values()].map(g=>{
    const first=g.rows[0]?.[1]||{};
    g.plan=round2(g.rows.reduce((s,x)=>s+parseNum(x[1].qty_plan),0));
    g.actual=round2(g.rows.reduce((s,x)=>s+parseNum(x[1].qty_aktual),0));
    g.remaining=round2(g.rows.reduce((s,x)=>s+Math.max(0,parseNum(x[1].sisa_kurang??(parseNum(x[1].qty_plan)-parseNum(x[1].qty_aktual))),0),0));
    g.extra=round2(g.rows.reduce((s,x)=>s+parseNum(x[1].lebih_kirim),0));
    g.first=first;
    g.status=g.rows.every(x=>x[1].status==="SELESAI")?"SELESAI":g.rows.some(x=>x[1].status==="PARTIAL")?"PARTIAL":"OPEN";
    return g;
  });
}
function renderPlans(){
  const isTL=currentUser?.role==="TEAM LEADER";
  const natural=(a,b)=>String(a||"").localeCompare(String(b||""),undefined,{numeric:true,sensitivity:"base"});
  const query=upper($("#planSearch")?.value||"").trim(),statusFilter=$("#planStatusFilter")?.value||"";
  const groups=getPlanGroups().filter(g=>{
    const hay=[g.workNo,g.erp,g.first.plan_reference,g.first.destination,...g.rows.flatMap(x=>{const it=items[x[1].item_uid]||{};return [it.material_no,it.nama_id,it.nama_cn,x[1].item_uid];})].join(" ");
    return (!statusFilter||g.status===statusFilter)&&(!query||upper(hay).includes(query));
  }).sort((a,b)=>natural(a.erp,b.erp)||natural(a.workNo,b.workNo));
  if(!groups.length){$("#planList").innerHTML='<p class="muted">'+(Object.keys(plans).length?'NO SUPPLY PLANS MATCH THE FILTER.':'NO SUPPLY PLANS HAVE BEEN CREATED YET.')+'</p>';return;}
  let out='<table><thead><tr><th>ERP CODE</th><th>NO MATERIAL</th><th>PAIKONG</th><th>ITEMS</th><th>DESTINATION</th><th>PLAN TOTAL</th><th>ACTUAL</th><th>REMAINING</th><th>STATUS</th><th></th></tr></thead><tbody>';
  groups.forEach(g=>{
    const destinations=[...new Set(g.rows.map(x=>destinationLabel(x[1].destination||"-")))].join(", ");
    const names=g.rows.map(x=>upper((items[x[1].item_uid]||{}).material_no||x[1].item_uid));
    const cls=g.status==="SELESAI"?"ok":g.status==="PARTIAL"?"warn":"info";
    out+='<tr><td>'+esc(g.erp)+'</td><td><button type="button" class="plan-detail-link" data-work-detail="'+esc(g.key)+'">'+esc(g.workNo)+'</button></td><td>'+esc(upper(g.first.plan_reference||"-"))+'</td><td>'+g.rows.length+' material · '+esc(names.slice(0,2).join(", ")+(names.length>2?" …":""))+'</td><td>'+esc(destinations)+'</td><td>'+fmt(g.plan)+'</td><td>'+fmt(g.actual)+'</td><td>'+fmt(g.remaining)+'</td><td><span class="badge '+cls+'">'+statusLabel(g.status)+'</span></td><td>'+(isTL?g.rows.map(x=>'<button class="danger small" type="button" onclick="window.__delPlan(\''+x[0]+'\')">DELETE LINE</button>').join(" "):"")+'</td></tr>';
  });
  $("#planList").innerHTML=out+'</tbody></table>';
}
function showWorkDetail(key){
  const g=getPlanGroups().find(x=>x.key===key);if(!g)return;
  const cls=g.status==="SELESAI"?"ok":g.status==="PARTIAL"?"warn":"info";
  $("#workDetailTitle").textContent=g.workNo;
  $("#workDetailSummary").innerHTML='<div><span>ERP CODE</span><strong>'+esc(g.erp)+'</strong></div><div><span>PAIKONG</span><strong>'+esc(upper(g.first.plan_reference||"-"))+'</strong></div><div><span>TOTAL PLAN</span><strong>'+fmt(g.plan)+'</strong></div><div><span>TOTAL ACTUAL</span><strong>'+fmt(g.actual)+'</strong></div><div><span>REMAINING</span><strong>'+fmt(g.remaining)+'</strong></div><div><span>STATUS</span><strong><span class="badge '+cls+'">'+(g.status==="SELESAI"?"COMPLETED":g.status)+'</span></strong></div>';
  let out='<table><thead><tr><th>MATERIAL</th><th>AREA</th><th>DESTINATION</th><th>DUE DATE</th><th>PLAN</th><th>ACTUAL</th><th>REMAINING</th><th>STATUS</th></tr></thead><tbody>';
  g.rows.forEach(x=>{const p=x[1],it=items[p.item_uid]||{},st=p.status==="SELESAI"?"ok":p.status==="PARTIAL"?"warn":"info";out+='<tr><td class="item-cell">'+itemPhoto(it,upper(it.nama_id||it.material_no||"Item photo"))+'<span>'+esc(upper(it.material_no||p.item_uid))+' · '+esc(upper(it.nama_id||""))+'</span></td><td>'+esc(upper(it.area||"-"))+'</td><td>'+esc(destinationLabel(p.destination||"-"))+'</td><td>'+esc(p.due_date||"-")+'</td><td>'+fmt(p.qty_plan)+'</td><td>'+fmt(p.qty_aktual)+'</td><td>'+fmt(p.sisa_kurang)+'</td><td><span class="badge '+st+'">'+(p.status==="SELESAI"?"COMPLETED":esc(statusLabel(p.status)))+'</span></td></tr>';});
  $("#workDetailRows").innerHTML=out+'</tbody></table>';
  if(!$("#workDetailDialog").open)$("#workDetailDialog").showModal();
}
$("#planSearch").addEventListener("input",renderPlans);
$("#planStatusFilter").addEventListener("change",renderPlans);
$("#planList").addEventListener("click",e=>{const b=e.target.closest("[data-work-detail]");if(b)showWorkDetail(b.dataset.workDetail);});
$("#closeWorkDetail").addEventListener("click",()=>$("#workDetailDialog").close());
$("#closeWorkDetailBottom").addEventListener("click",()=>$("#workDetailDialog").close());

window.__delPlan = async (id) => {
  if (!requireRole(["TEAM LEADER"])) return;
  if (!confirm("DELETE THIS SUPPLY PLAN?")) return;
  await remove(ref(db, `supply_plans/${id}`));
  toast("SUPPLY PLAN DELETED");
};

// 6. PICKING (K1 -> H) & ACTUAL DISPATCH
function renderPicking() {
  const canPick = currentUser?.role === "TEAM LEADER" || currentUser?.role === "PICKER";
  const open = Object.entries(plans).filter(([, p]) => p.status !== "SELESAI");
  open.sort((a, b) => {
    const ia = items[a[1].item_uid] || {};
    const ib = items[b[1].item_uid] || {};
    if (ia.area !== ib.area) return String(ia.area || "Z").localeCompare(String(ib.area || "Z"));
    return String(ia.material_no || "").localeCompare(String(ib.material_no || ""), undefined, {numeric:true, sensitivity:"base"});
  });

  $("#pickingList").innerHTML = open.length ? open.map(([id, p]) => {
    const it = items[p.item_uid] || {};
    return `<div class="pick-card">
      <div class="pick-top">
        <div class="pick-item-heading">${itemPhoto(it, upper(it.nama_id || it.material_no || "Item photo"))}<div>
          <span class="badge info">${esc(upper(it.area === "H" ? "BUILDING H2" : it.area === "K1" ? "BUILDING K1" : it.area || "-"))}</span>
          <strong>${esc(upper(p.work_no))}</strong> → <strong>${esc(destinationLabel(p.destination))}</strong>
          <div class="muted">ERP: ${esc(upper(p.erp_code || "-"))} · REF: ${esc(upper(p.plan_reference || "-"))}</div>
          <div>${esc(upper(it.material_no || p.item_uid))} · ${esc(upper(it.nama_id || ""))}</div>
          <div class="muted">STOCK GUDANG: ${fmt(it.stok)} ${esc(upper(it.uom || ""))} · DELIVERY TARGET: ${esc(p.due_date)} ${p.note ? `· "${esc(upper(p.note))}"` : ""}</div>
        </div></div>
        <span class="badge ${p.status === "PARTIAL" ? "warn" : "info"}">${esc(statusLabel(p.status))}</span>
      </div>
      <div class="muted">PLAN: <strong>${fmt(p.qty_plan)}</strong> · DISPATCHED: <strong>${fmt(p.qty_aktual)}</strong> · REMAINING: <strong>${fmt(p.sisa_kurang)}</strong> ${esc(upper(it.uom || ""))}</div>
      ${canPick ? `<div class="pick-row pick-action-wrap">
        <input id="pickQty_${id}" inputmode="decimal" placeholder="ACTUAL QTY" value="${round2(p.sisa_kurang)}">
        <input id="pickNote_${id}" placeholder="DISPATCH NOTES / SHORTAGE OR OVERAGE REASON" style="flex:1;min-width:150px">
        <label class="proof-upload-label">Handover Photo <strong>(Required)</strong><input id="pickProof_${id}" type="file" accept="image/*" capture="environment" required></label>
        <button class="primary small" type="button" onclick="window.__submitPick('${id}')">SAVE ACTUAL QTY</button>
      </div>` : `<div class="muted">VIEW-ONLY MODE — ACTUAL QUANTITY ENTRY IS DISABLED.</div>`}
    </div>`;
  }).join("") : `<p class="muted">ALL PICKING TASKS ARE COMPLETED.</p>`;
}

async function compressSupplyProof(file) {
  const maxInputBytes = 25 * 1024 * 1024;
  if (file.size > maxInputBytes) throw new Error("Original photo exceeds 25 MB.");
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch (error) {
    throw new Error("This image format cannot be processed. Please use JPG, PNG, or WEBP.");
  }
  try {
    const maxSide = 1600;
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    let width = Math.max(1, Math.round(bitmap.width * scale));
    let height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("Photo compression is unavailable in this browser.");
    const encode = (quality) => new Promise((resolve, reject) => {
      canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("Could not compress photo.")), "image/jpeg", quality);
    });
    let blob;
    for (let attempt = 0; attempt < 4; attempt++) {
      canvas.width = width;
      canvas.height = height;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(bitmap, 0, 0, width, height);
      const quality = [0.78, 0.68, 0.58, 0.50][attempt];
      blob = await encode(quality);
      if (blob.size <= 1200 * 1024) break;
      width = Math.max(1, Math.round(width * 0.82));
      height = Math.max(1, Math.round(height * 0.82));
    }
    if (!blob) throw new Error("Photo compression failed.");
    const baseName = (file.name || "supply-handover").replace(/\.[^.]+$/, "");
    return new File([blob], baseName + "-compressed.jpg", { type: "image/jpeg", lastModified: Date.now() });
  } finally {
    bitmap.close?.();
  }
}
async function uploadSupplyProof(file) {
  if (!CLOUDINARY_CONFIG.cloudName || !CLOUDINARY_CONFIG.uploadPreset) throw new Error("Cloudinary upload configuration is incomplete.");
  const compressedFile = await compressSupplyProof(file);
  const form = new FormData();
  form.append("file", compressedFile, compressedFile.name || "supply-handover-compressed.jpg");
  form.append("upload_preset", CLOUDINARY_CONFIG.uploadPreset);
  const response = await fetch(`https://api.cloudinary.com/v1_1/${CLOUDINARY_CONFIG.cloudName}/image/upload`, { method: "POST", body: form });
  const data = await response.json();
  if (!response.ok || !data.secure_url) throw new Error(data.error?.message || "Photo upload failed.");
  return data.secure_url;
}
window.__submitPick = async (planId) => {
  if (!requireRole(["TEAM LEADER", "PICKER"])) return;
  const p = plans[planId];
  if (!p) return;
  const it = items[p.item_uid];
  if (!it) return toast("ITEM NOT FOUND");

  const proofInput = $(`#pickProof_${planId}`);
  const proofFile = proofInput?.files?.[0];
  if (!proofFile) return toast("HANDOVER PHOTO IS REQUIRED BEFORE SAVING");
  if (!proofFile.type.startsWith("image/")) return toast("PLEASE SELECT AN IMAGE FILE");
  if (proofFile.size > 25 * 1024 * 1024) return toast("ORIGINAL PHOTO MUST BE 25 MB OR SMALLER");

  const addQty = round2(parseNum($(`#pickQty_${planId}`).value));
  const note = upper($(`#pickNote_${planId}`).value.trim());
  if (addQty <= 0) return toast("ENTER AN ACTUAL QUANTITY GREATER THAN 0");
  if (addQty > parseNum(it.stok)) return toast("INSUFFICIENT STOCK · AVAILABLE: " + fmt(it.stok) + " " + upper(it.uom||""));

  const newTotalAktual = round2(parseNum(p.qty_aktual) + addQty);
  const sisaKurang = Math.max(0, round2(parseNum(p.qty_plan) - newTotalAktual));
  const lebihKirim = Math.max(0, round2(newTotalAktual - parseNum(p.qty_plan)));

  if (lebihKirim > 0) {
    const ok = confirm(
      `TOTAL ACTUAL (${fmt(newTotalAktual)}) EXCEEDS THE PLANNED QUANTITY (${fmt(p.qty_plan)}) BY +${fmt(lebihKirim)} ${upper(it.uom || "")}.\n` +
      `THIS PLAN WILL BE MARKED AS COMPLETED, AND THE EXCESS WILL BE RECORDED AS A CREDIT FOR THE NEXT MATERIAL NUMBER. CONTINUE?`
    );
    if (!ok) return;
  }

  let proofUrl = "";
  try {
    toast("COMPRESSING AND UPLOADING HANDOVER PHOTO…");
    proofUrl = await uploadSupplyProof(proofFile);
  } catch (error) {
    console.error("Supply handover photo upload failed:", error);
    return toast("PHOTO UPLOAD FAILED. CHECK CONNECTION OR CLOUDINARY SETTINGS.");
  }

  const newStatus = newTotalAktual >= parseNum(p.qty_plan)
    ? "SELESAI"
    : (newTotalAktual > 0 ? "PARTIAL" : "OPEN");
  const newStock = round2(parseNum(it.stok) - addQty);

  const bKey = balKey(p.destination, p.item_uid);
  const netBalance = sisaKurang > 0 ? sisaKurang : (lebihKirim > 0 ? -lebihKirim : 0);

  const txId = `tx_${Date.now()}`;
  const updates = {};
  updates[`items/${p.item_uid}/stok`] = newStock;
  updates[`supply_plans/${planId}/qty_aktual`] = newTotalAktual;
  updates[`supply_plans/${planId}/sisa_kurang`] = sisaKurang;
  updates[`supply_plans/${planId}/lebih_kirim`] = lebihKirim;
  updates[`supply_plans/${planId}/status`] = newStatus;
  updates[`balances/${bKey}`] = netBalance === 0 ? null : {
    net_balance: netBalance,
    tipe: netBalance > 0 ? "KURANG" : "LEBIH",
    ref_nota_terakhir: upper(p.work_no),
    updated_at: Date.now()
  };
  updates[`transactions/${txId}`] = {
    type: "PICKING_ACTUAL",
    timestamp: Date.now(),
    work_no: upper(p.work_no),
    plan_id: planId,
    destination: destinationLabel(p.destination),
    item_uid: p.item_uid,
    material_no: upper(it.material_no),
    foto_url: it.foto_url || "",
    proof_url: proofUrl,
    qty: addQty,
    stock_before: round2(parseNum(it.stok)),
    stock_after: newStock,
    reference: upper(p.work_no),
    uom: upper(it.uom),
    status_after: newStatus,
    note,
    operator: currentUser.username
  };

  await update(ref(db), updates);
  toast(newStatus === "SELESAI" ? "SUPPLY PLAN COMPLETED" : `SAVED · REMAINING SHORTAGE: ${fmt(sisaKurang)}`);
};

// MASTER OPTIONS & MEMBER ACCESS MANAGEMENT
const masterSettingsDialog = $("#masterSettingsDialog");
const defaultMasterOptions = {
  categories:["CARTON","INNER BOX","LABEL","STICKER","TAPE","HANGTAG"],
  locations:["RACK","ROW","SLOT"],
  uoms:["PCS","ROLL","SHEET","BOX","SET","KG","METER"]
};
const firebaseChildKey = (value) => String(value ?? "").trim().replace(/[.#$\[\]\/]/g, ",");
const settingsError = (action, error) => {
  console.error("Warehouse settings " + action + " failed:", error);
  const code = error?.code || error?.name || "UNKNOWN_ERROR";
  const message = error?.code === "PERMISSION_DENIED" || /permission_denied/i.test(String(error?.message))
    ? "Firebase denied access. Check Realtime Database Rules for master_options and member_roles."
    : action + " failed (" + code + "). Check the browser console for details.";
  toast(message);
};
function openMasterSettings() {
  if (!requireRole(["TEAM LEADER"])) return;
  if (!masterSettingsDialog) return toast("WAREHOUSE SETTINGS DIALOG NOT FOUND. REFRESH THE APP.");
  renderMasterOptionLists();
  renderMemberRoleList();
  if (!masterSettingsDialog.open) {
    if (typeof masterSettingsDialog.showModal === "function") masterSettingsDialog.showModal();
    else masterSettingsDialog.setAttribute("open", "");
  }
}
$("#openMasterSettings")?.addEventListener("click", openMasterSettings);
["#closeMasterSettings", "#closeMasterSettingsBottom"].forEach((selector) => {
  $(selector)?.addEventListener("click", () => {
    if (masterSettingsDialog?.open) masterSettingsDialog.close();
    else masterSettingsDialog?.removeAttribute("open");
  });
});
function optionValues(type) {
  if (!Object.hasOwn(defaultMasterOptions, type)) return [];
  const stored = masterOptions[type];
  const values = stored && typeof stored === "object"
    ? Object.entries(stored).filter(([, enabled]) => enabled === true).map(([key]) => key)
    : [];
  return [...new Set(defaultMasterOptions[type].concat(values).map(upper))].sort();
}
function renderMasterOptionLists() {
  ["categories", "locations", "uoms"].forEach((type) => {
    const selector = type === "categories" ? "#categoryOptions" : type === "uoms" ? "#uomOptions" : "#locationOptions";
    const datalist = $(selector);
    if (datalist) datalist.innerHTML = optionValues(type).map((value) => '<option value="' + esc(value) + '">').join("");
  });
  const host = $("#masterOptionLists");
  if (!host) return;
  host.innerHTML = ["categories", "locations", "uoms"].map((type) => {
    const title = type === "categories" ? "Categories" : type === "locations" ? "Item Locations" : "Units of Measure";
    return '<div class="settings-list-group"><strong>' + title + '</strong><div class="settings-chips">' +
      optionValues(type).map((value) => {
        const isDefault = defaultMasterOptions[type].includes(value);
        return '<span class="settings-chip">' + esc(value) +
          (isDefault ? "" : ' <button type="button" data-remove-option="' + type + '" data-option-value="' + esc(value) + '" aria-label="Remove ' + esc(value) + '">×</button>') +
          "</span>";
      }).join("") + "</div></div>";
  }).join("");
}
$("#masterOptionForm")?.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!requireRole(["TEAM LEADER"])) return;
  const type = $("#masterOptionType")?.value;
  const value = upper($("#masterOptionValue")?.value).trim();
  if (!Object.hasOwn(defaultMasterOptions, type)) return toast("SELECT A VALID MASTER DATA TYPE.");
  if (!value) return toast("ENTER A VALUE BEFORE ADDING.");
  try {
    await set(ref(db, "master_options/" + type + "/" + firebaseChildKey(value)), true);
    $("#masterOptionValue").value = "";
    toast("MASTER OPTION SAVED");
  } catch (error) {
    settingsError("SAVE MASTER OPTION", error);
  }
});
$("#masterOptionLists")?.addEventListener("click", async (event) => {
  const button = event.target.closest("[data-remove-option]");
  if (!button || !requireRole(["TEAM LEADER"])) return;
  const type = button.dataset.removeOption;
  const value = button.dataset.optionValue;
  if (!Object.hasOwn(defaultMasterOptions, type) || defaultMasterOptions[type].includes(value)) return;
  if (!confirm("Remove " + value + " from selectable " + type + "? Existing item records will not be changed.")) return;
  try {
    await remove(ref(db, "master_options/" + type + "/" + firebaseChildKey(value)));
    toast("MASTER OPTION REMOVED");
  } catch (error) {
    settingsError("REMOVE MASTER OPTION", error);
  }
});
function renderMemberRoleList() {
  const host = $("#memberRoleList");
  if (!host) return;
  const merged = {};
  Object.entries(ROLE_EMAILS).forEach(([role, emails]) => emails.forEach((email) => {
    merged[memberKey(email)] = {email, role, locked: role === "TEAM LEADER"};
  }));
  Object.entries(memberRoles).forEach(([key, record]) => {
    if (!record?.email || !record?.role) return;
    merged[key] = {
      ...record,
      locked: (ROLE_EMAILS["TEAM LEADER"] || []).some((email) => email.toLowerCase() === String(record.email).toLowerCase())
    };
  });
  host.innerHTML = Object.entries(merged)
    .sort((a, b) => String(a[1].email).localeCompare(String(b[1].email)))
    .map(([key, member]) => '<div class="member-role-row"><span><strong>' + esc(member.email) +
      '</strong><small>' + esc(member.role) + '</small></span>' +
      (member.locked ? "<em>Primary Admin</em>" : '<button type="button" class="danger small" data-remove-member="' + esc(key) + '">Remove</button>') +
      "</div>").join("") || '<div class="empty-state">No members configured.</div>';
}
$("#memberRoleForm")?.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!requireRole(["TEAM LEADER"])) return;
  const email = String($("#memberEmail")?.value || "").trim().toLowerCase();
  const role = $("#memberRole")?.value;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return toast("ENTER A VALID EMAIL ADDRESS.");
  if (!["TEAM LEADER", "PICKER", "VIEWER"].includes(role)) return toast("SELECT A VALID ACCESS LEVEL.");
  if ((ROLE_EMAILS["TEAM LEADER"] || []).some((value) => value.toLowerCase() === email)) return toast("PRIMARY ADMIN ROLE CANNOT BE OVERWRITTEN.");
  try {
    await set(ref(db, "member_roles/" + memberKey(email)), {
      email, role, updated_at: Date.now(), updated_by: currentUser.email
    });
    $("#memberEmail").value = "";
    toast("MEMBER ACCESS SAVED");
  } catch (error) {
    settingsError("SAVE MEMBER ACCESS", error);
  }
});
$("#memberRoleList")?.addEventListener("click", async (event) => {
  const button = event.target.closest("[data-remove-member]");
  if (!button || !requireRole(["TEAM LEADER"])) return;
  const key = button.dataset.removeMember;
  const record = memberRoles[key];
  if (!record) return;
  if (!confirm("Remove access assignment for " + record.email + "? The account will become Viewer unless listed in the built-in whitelist.")) return;
  try {
    await remove(ref(db, "member_roles/" + key));
    toast("MEMBER ACCESS REMOVED");
  } catch (error) {
    settingsError("REMOVE MEMBER ACCESS", error);
  }
});


// STOCK CONTROL, LOW-STOCK ALERTS & STOCK OPNAME
function renderStockControl() {
  const list=Object.entries(items).sort((a,b)=>String(a[1].material_no||"").localeCompare(String(b[1].material_no||""),undefined,{numeric:true}));
  const configured=list.filter(([,it])=>parseNum(it.min_stock)>0);
  const low=configured.filter(([,it])=>parseNum(it.stok)<=parseNum(it.min_stock));
  const critical=low.filter(([,it])=>parseNum(it.stok)<=parseNum(it.min_stock)*0.5);
  const summary=$("#stockControlSummary");
  if(summary) summary.innerHTML='<div class="stock-kpi"><span>TRACKED MATERIALS</span><strong>'+configured.length+'</strong><small>With minimum stock set</small></div><div class="stock-kpi"><span>LOW STOCK</span><strong>'+low.length+'</strong><small>At or below minimum</small></div><div class="stock-kpi"><span>CRITICAL</span><strong>'+critical.length+'</strong><small>At or below 50% of minimum</small></div>';
  const lowHost=$("#lowStockList");
  if(lowHost) lowHost.innerHTML=low.length?'<table><thead><tr><th>Material</th><th>Area</th><th>Current Stock</th><th>Minimum</th><th>Shortage</th><th>Status</th></tr></thead><tbody>'+low.map(([uid,it])=>{const shortage=Math.max(0,round2(parseNum(it.min_stock)-parseNum(it.stok))),bad=parseNum(it.stok)<=parseNum(it.min_stock)*0.5;return '<tr><td class="item-cell">'+itemPhoto(it,upper(it.nama_id||it.material_no||"Item photo"))+'<span><strong>'+esc(upper(it.material_no||uid))+'</strong><br>'+esc(upper(it.nama_id||""))+'</span></td><td>'+esc(upper(it.area==="H"?"BUILDING H2":it.area==="K1"?"BUILDING K1":it.area||"-"))+'</td><td><strong>'+fmt(it.stok)+'</strong> '+esc(upper(it.uom||""))+'</td><td>'+fmt(it.min_stock)+'</td><td>'+fmt(shortage)+'</td><td><span class="badge '+(bad?"danger":"warn")+'">'+(bad?"CRITICAL":"LOW STOCK")+'</span></td></tr>';}).join("")+'</tbody></table>':'<div class="empty-state">No low-stock items. Set a minimum stock value in Item Master to enable alerts.</div>';
  const select=$("#opnameItem");
  if(select){const selected=select.value;select.innerHTML='<option value="">SELECT MATERIAL</option>'+list.map(([uid,it])=>'<option value="'+esc(uid)+'">'+esc(upper(it.material_no||uid))+' · '+esc(upper(it.nama_id||""))+'</option>').join("");if(items[selected])select.value=selected;}
  const q=upper($("#stockLedgerSearch")?.value||"").trim();
  const rows=Object.entries(transactions).filter(([,t])=>["PICKING_ACTUAL","STOCK_OPNAME"].includes(t.type||"PICKING_ACTUAL")).sort((a,b)=>(b[1].timestamp||0)-(a[1].timestamp||0)).filter(([,t])=>{const it=items[t.item_uid]||{};return !q||upper([t.material_no,it.nama_id,t.work_no,t.operator,t.note].join(" ")).includes(q);});
  const ledger=$("#stockLedger");
  if(ledger) ledger.innerHTML=rows.length?'<table><thead><tr><th>Date & Time</th><th>Movement</th><th>Reference</th><th>Material</th><th>Qty Change</th><th>Stock After</th><th>Operator</th><th>Notes</th></tr></thead><tbody>'+rows.slice(0,150).map(([,t])=>{const opname=t.type==="STOCK_OPNAME",qty=parseNum(t.qty),signed=opname?qty:-qty;return '<tr><td>'+esc(new Date(t.timestamp||0).toLocaleString("en-GB"))+'</td><td><span class="badge '+(opname?"warn":"info")+'">'+(opname?"STOCK OPNAME":"PICKING DISPATCH")+'</span></td><td>'+esc(upper(t.work_no||t.reference||"-"))+'</td><td>'+esc(upper(t.material_no||t.item_uid||"-"))+'</td><td><strong class="'+(signed<0?"stock-negative":"stock-positive")+'">'+(signed>0?"+":"")+fmt(signed)+'</strong> '+esc(upper(t.uom||""))+'</td><td>'+(t.stock_after==null?"-":fmt(t.stock_after))+'</td><td>'+esc(upper(t.operator||"-"))+'</td><td>'+esc(upper(t.note||"-"))+'</td></tr>';}).join("")+'</tbody></table>':'<div class="empty-state">No stock movements found.</div>';
  updateOpnamePreview();
}
function updateOpnamePreview(){
  const uid=$("#opnameItem")?.value,it=items[uid],host=$("#opnamePreview");
  if(!host)return;
  if(!it){host.textContent="Select a material to compare system stock.";return;}
  const counted=parseNum($("#opnameQty")?.value),system=parseNum(it.stok),variance=round2(counted-system);
  host.innerHTML='System stock: <strong>'+fmt(system)+' '+esc(upper(it.uom||""))+'</strong> · Variance: <strong class="'+(variance<0?"stock-negative":"stock-positive")+'">'+(variance>0?"+":"")+fmt(variance)+'</strong>';
}
$("#opnameItem")?.addEventListener("change",updateOpnamePreview);
$("#opnameQty")?.addEventListener("input",updateOpnamePreview);
$("#stockLedgerSearch")?.addEventListener("input",renderStockControl);
$("#stockOpnameForm")?.addEventListener("submit",async event=>{
  event.preventDefault();
  if(!requireRole(["TEAM LEADER"]))return;
  const uid=$("#opnameItem").value,it=items[uid],counted=round2(parseNum($("#opnameQty").value)),note=upper($("#opnameNote").value.trim());
  if(!it)return toast("SELECT A MATERIAL");
  if(!note)return toast("ENTER A STOCK OPNAME REASON");
  if(counted<0)return toast("PHYSICAL COUNT CANNOT BE NEGATIVE");
  const before=round2(parseNum(it.stok)),variance=round2(counted-before);
  if(!confirm("CONFIRM STOCK OPNAME? SYSTEM: "+fmt(before)+" · PHYSICAL: "+fmt(counted)+" · VARIANCE: "+(variance>0?"+":"")+fmt(variance)+" "+upper(it.uom||"")))return;
  const now=Date.now(),txId="opname_"+now,updates={};
  updates["items/"+uid+"/stok"]=counted;
  updates["transactions/"+txId]={type:"STOCK_OPNAME",timestamp:now,item_uid:uid,material_no:upper(it.material_no),foto_url:it.foto_url||"",qty:variance,stock_before:before,stock_after:counted,uom:upper(it.uom),note,operator:currentUser.username,reference:"STOCK OPNAME"};
  try{await update(ref(db),updates);$("#opnameQty").value="";$("#opnameNote").value="";toast("STOCK OPNAME SAVED · VARIANCE "+(variance>0?"+":"")+fmt(variance));}
  catch(error){console.error("Stock opname failed:",error);toast("STOCK OPNAME FAILED. CHECK FIREBASE PERMISSIONS.");}
});

// 8. TRANSACTION HISTORY
function renderHistory() {
  const rows = Object.values(transactions).sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
  $("#transactionList").innerHTML = rows.length
    ? `<table><thead><tr><th>DATE &amp; TIME</th><th>REFERENCE</th><th>DESTINATION / MOVEMENT</th><th>MATERIAL</th><th>QTY / VARIANCE</th><th>STATUS / TYPE</th><th>OPERATOR</th><th>HANDOVER PHOTO</th><th>NOTES</th></tr></thead><tbody>` +
      rows.slice(0, 100).map((t) => `<tr>
        <td>${esc(upper(new Date(t.timestamp).toLocaleString("id-ID")))}</td>
        <td>${esc(upper(t.work_no || t.reference || "-"))}</td>
        <td>${t.type === "STOCK_OPNAME" ? "STOCK ADJUSTMENT" : esc(destinationLabel(t.destination))}</td>
        <td class="item-cell">${itemPhoto(items[t.item_uid] || { foto_url: t.foto_url }, upper(t.material_no || "Item photo"))}<span>${esc(upper(t.material_no || t.item_uid))}</span></td>
        <td><strong>${fmt(t.qty)}</strong> ${esc(upper(t.uom || ""))}</td>
        <td>${t.type === "STOCK_OPNAME" ? "STOCK OPNAME" : esc(upper(t.status_after || "-"))}</td>
        <td>${esc(upper(t.operator || "-"))}</td>
        <td>${t.proof_url ? `<a class="proof-link" href="${esc(t.proof_url)}" target="_blank" rel="noopener noreferrer"><img class="proof-thumb" src="${esc(t.proof_url)}" alt="Supply handover proof" loading="lazy"></a>` : `<span class="muted">NO PHOTO</span>`}</td>
        <td>${esc(upper(t.note || ""))}</td>
      </tr>`).join("") + `</tbody></table>`
    : `<p class="muted">NO TRANSACTIONS HAVE BEEN RECORDED YET.</p>`;
}
