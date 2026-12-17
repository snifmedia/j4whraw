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

// LOGIN VIA GOOGLE & ROLE ACCESS CONTROL (TEAM LEADER, PICKER, TAMU)
const loginDialog = $("#loginDialog");

function detectRole(email) {
  const e = String(email || "").trim().toLowerCase();
  const tlList = (ROLE_EMAILS["TEAM LEADER"] || []).map((x) => x.toLowerCase());
  const pkList = (ROLE_EMAILS["PICKER"] || []).map((x) => x.toLowerCase());
  if (tlList.includes(e)) return "TEAM LEADER";
  if (pkList.includes(e)) return "PICKER";
  return "TAMU";
}

function applyRolePermissions() {
  const role = currentUser?.role || "TAMU";
  const name = currentUser?.username || "GUEST";
  $("#userInfo").textContent = `${role} · ${name}`;

  const isTL = role === "TEAM LEADER";
  const canPick = role === "TEAM LEADER" || role === "PICKER";

  $$(".tl-only").forEach((el) => el.classList.toggle("hidden", !isTL));
  $$(".pick-action-wrap").forEach((el) => el.classList.toggle("hidden", !canPick));
  renderItems();
  renderPlans();
  renderPicking();
}

function openLoginModal() {
  if (!loginDialog.open) loginDialog.showModal();
}

$("#googleLoginBtn").addEventListener("click", async () => {
  try {
    const res = await signInWithPopup(auth, provider);
    const user = res.user;
    const role = detectRole(user.email);
    currentUser = {
      role,
      username: upper(user.displayName || user.email.split("@")[0]),
      email: user.email
    };
    loginDialog.close();
    applyRolePermissions();
    toast(`LOGIN SEBAGAI ${role} (${currentUser.username})`);
  } catch {
    toast("LOGIN GOOGLE DIBATALKAN / GAGAL");
  }
});

$("#guestLoginBtn").addEventListener("click", () => {
  currentUser = { role: "TAMU", username: "TAMU", email: "" };
  loginDialog.close();
  applyRolePermissions();
  toast("MASUK SEBAGAI TAMU (READ-ONLY)");
});

$("#logoutBtn").addEventListener("click", async () => {
  try { await signOut(auth); } catch {}
  currentUser = null;
  openLoginModal();
});

onAuthStateChanged(auth, (user) => {
  if (user) {
    const role = detectRole(user.email);
    currentUser = {
      role,
      username: upper(user.displayName || user.email.split("@")[0]),
      email: user.email
    };
    if (loginDialog.open) loginDialog.close();
    applyRolePermissions();
  } else if (!currentUser) {
    openLoginModal();
  }
});

function requireRole(allowedRoles) {
  if (!currentUser || !allowedRoles.includes(currentUser.role)) {
    toast("AKSES DITOLAK SESUAI LEVEL LOGIN");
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

// Koneksi Firebase
onValue(ref(db, ".info/connected"), (snap) => {
  const ok = snap.val() === true;
  $("#connectionDot").className = ok ? "online" : "offline";
  $("#connectionText").textContent = ok ? "ONLINE" : "OFFLINE";
});

// Realtime listeners
onValue(ref(db, "items"), (snap) => { items = snap.val() || {}; renderAll(); });
onValue(ref(db, "supply_plans"), (snap) => { plans = snap.val() || {}; renderAll(); });
onValue(ref(db, "balances"), (snap) => { balances = snap.val() || {}; renderAll(); });
onValue(ref(db, "transactions"), (snap) => { transactions = snap.val() || {}; renderHistory(); });

function renderAll() {
  renderDashboard();
  renderItems();
  renderPlanItemOptions();
  renderPlans();
  renderPicking();
  updateBalanceBanner();
}

// 1. DASHBOARD
function renderDashboard() {
  const itemList = Object.values(items);
  const planList = Object.values(plans);
  const openPlans = planList.filter((p) => p.status !== "SELESAI");
  const today = todayStr();
  const dueReminders = openPlans.filter((p) => addDays(p.due_date, -Number(p.reminder_hari || 0)) <= today);
  const activeBalances = Object.entries(balances).filter(([, b]) => Math.abs(parseNum(b.net_balance)) > 0);
  const dueToday = openPlans.filter(p => p.due_date === today);
  const totalOpenQty = round2(openPlans.reduce((sum,p)=>sum+Math.max(0,parseNum(p.sisa_kurang)),0));
  const recentTx = Object.values(transactions).filter(t => new Date(t.timestamp || 0).toDateString() === new Date().toDateString()).length;

  $("#stats").innerHTML = `
    <div class="stat-card"><div class="label">ACTIVE MATERIAL / SKU</div><div class="val">${itemList.length}</div></div>
    <div class="stat-card"><div class="label">OPEN SUPPLY PLANS</div><div class="val">${openPlans.length}</div></div>
    <div class="stat-card"><div class="label">DUE / REMINDER ALERTS</div><div class="val">${dueReminders.length}</div></div>
    <div class="stat-card"><div class="label">DUE TODAY</div><div class="val">${dueToday.length}</div></div>
    <div class="stat-card"><div class="label">OPEN QTY TO FULFILL</div><div class="val">${fmt(totalOpenQty)}</div></div>
    <div class="stat-card"><div class="label">TODAY TRANSACTIONS</div><div class="val">${recentTx}</div></div>
  `;

  $("#reminders").innerHTML = dueReminders.length
    ? dueReminders.map((p) => {
        const it = items[p.item_uid] || {};
        return `<div class="pick-card priority">
          <div class="pick-top">
            <div>
              <strong>${esc(upper(p.work_no))}</strong> · ${esc(upper(p.destination))}
              <span class="badge info">${esc(upper(it.area || "-"))} ${esc(upper(it.slot || ""))}</span><br>
              <span class="muted">${esc(upper(it.material_no || p.item_uid))} — ${esc(upper(it.nama_id || ""))}</span>
            </div>
            <span class="badge warn">KIRIM: ${esc(p.due_date)} (H-${Number(p.reminder_hari || 0)})</span>
          </div>
          <div class="muted">PLAN: ${fmt(p.qty_plan)} · AKTUAL: ${fmt(p.qty_aktual)} · SISA KURANG: <strong>${fmt(p.sisa_kurang)}</strong> ${esc(upper(it.uom || ""))}</div>
        </div>`;
      }).join("")
    : `<p class="muted">TIDAK ADA REMINDER JATUH TEMPO HARI INI.</p>`;

  const plannerRows = Object.entries(plans).filter(([,p]) => p.status !== "SELESAI").sort((x,y) => String(x[1].due_date || "").localeCompare(String(y[1].due_date || ""))).slice(0,12);
  $("#plannerQueue").innerHTML = plannerRows.length
    ? `<table><thead><tr><th>Due Date</th><th>Work Order</th><th>ERP Code</th><th>Paikong / Versi / Tahap / Batch</th><th>Destination</th><th>Material</th><th>Plan</th><th>Actual</th><th>Remaining</th><th>Status</th></tr></thead><tbody>` +
      plannerRows.map(([id,p]) => { const it=items[p.item_uid]||{}; const cls=p.status==="PARTIAL"?"warn":"info"; return `<tr><td><strong>${esc(p.due_date || "-")}</strong></td><td>${esc(upper(p.work_no))}</td><td>${esc(upper(p.erp_code || "-"))}</td><td>${esc(upper(p.plan_reference || "-"))}</td><td>${esc(upper(p.destination))}</td><td>${esc(upper(it.material_no || p.item_uid))}</td><td>${fmt(p.qty_plan)}</td><td>${fmt(p.qty_aktual)}</td><td><strong>${fmt(p.sisa_kurang)}</strong> ${esc(upper(it.uom || ""))}</td><td><span class="badge ${cls}">${esc(upper(p.status))}</span></td></tr>`; }).join("") + `</tbody></table>`
    : `<p class="muted">Tidak ada workload aktif. Semua supply plan telah selesai.</p>`;

  $("#balanceList").innerHTML = activeBalances.length
    ? `<table><thead><tr><th>TUJUAN</th><th>ITEM</th><th>SALDO</th><th>KETERANGAN</th><th>NOTA TERAKHIR</th></tr></thead><tbody>` +
      activeBalances.map(([key, b]) => {
        const [dest, uid] = key.split("__");
        const it = items[uid] || {};
        const nb = round2(b.net_balance);
        const cls = nb > 0 ? "warn" : "info";
        const label = nb > 0 ? "SISA KURANG (+)" : "KREDIT LEBIH (-)";
        return `<tr>
          <td>${esc(upper(dest))}</td>
          <td>${esc(upper(it.material_no || uid))} · ${esc(upper(it.nama_id || ""))}</td>
          <td><strong>${fmt(Math.abs(nb))}</strong> ${esc(upper(it.uom || ""))}</td>
          <td><span class="badge ${cls}">${label}</span></td>
          <td>${esc(upper(b.ref_nota_terakhir || "-"))}</td>
        </tr>`;
      }).join("") + `</tbody></table>`
    : `<p class="muted">TIDAK ADA SALDO CARRY-OVER ATAU KREDIT KELEBIHAN KIRIM YANG MENGGANTUNG.</p>`;
}

// 2. MASTER BARANG (CRUD)
["#itemSearch", "#areaFilter"].forEach((s) => $(s).addEventListener("input", renderItems));

function renderItems() {
  const q = upper($("#itemSearch").value.trim());
  const area = upper($("#areaFilter").value);
  const isTL = currentUser?.role === "TEAM LEADER";

  const list = Object.entries(items).filter(([uid, it]) => {
    if (area && upper(it.area) !== area) return false;
    if (!q) return true;
    const hay = [uid, it.material_no, it.nama_id, it.nama_cn, it.category, it.location, it.slot, ...(it.aliases || [])]
      .join(" ")
      .toUpperCase();
    return hay.includes(q);
  }).sort((a, b) => String(a[1].area || "").localeCompare(String(b[1].area || "")) || String(a[1].slot || "").localeCompare(String(b[1].slot || "")));

  $("#itemGrid").innerHTML = list.length ? list.map(([uid, it]) => {
    return `<article class="item-card">
      ${it.foto_url ? `<img src="${esc(it.foto_url)}" alt="${esc(upper(it.nama_id))}">` : `<img src="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='300' height='145'><rect width='100%' height='100%' fill='%23e7ece8'/><text x='50%' y='50%' dominant-baseline='middle' text-anchor='middle' fill='%235b6d67' font-size='14'>TANPA FOTO</text></svg>" alt="Tanpa foto">`}
      <div class="item-body">
        <div class="item-title">${esc(upper(it.nama_id))}</div>
        <div class="item-sub">${esc(upper(it.material_no))} ${it.nama_cn ? `· ${esc(upper(it.nama_cn))}` : ""}</div>
        <div class="item-sub"><span class="badge info">${esc(upper(it.category || "UNCATEGORIZED"))}</span> <span class="badge">${esc(upper(it.area || "-"))}</span></div>
        <div class="item-sub">LOKASI: ${esc(upper(it.location || it.slot || "-"))}${it.slot ? ` · SLOT: ${esc(upper(it.slot))}` : ""}</div>
        ${(it.aliases && it.aliases.length) ? `<div class="item-sub">NAMA LAIN: ${esc(it.aliases.map(upper).join("; "))}</div>` : ""}
        <div class="item-stock">${fmt(it.stok)} <span class="muted">${esc(upper(it.uom))}</span></div>
      </div>
      ${isTL ? `<div class="item-actions">
        <button class="secondary small" type="button" onclick="window.__editItem('${uid}')">EDIT</button>
        <button class="danger small" type="button" onclick="window.__delItem('${uid}')">HAPUS</button>
      </div>` : ""}
    </article>`;
  }).join("") : `<p class="muted">BELUM ADA BARANG YANG COCOK.</p>`;
}

const itemDialog = $("#itemDialog");
$("#addItemBtn").addEventListener("click", () => {
  if (!requireRole(["TEAM LEADER"])) return;
  $("#itemForm").reset();
  $("#itemForm").uid.value = "";
  $("#itemDialogTitle").textContent = "TAMBAH BARANG";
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
  f.location.value = upper(it.location || it.slot || "");
  f.aliases.value = (it.aliases || []).map(upper).join("; ");
  f.area.value = upper(it.area || "K1");
  f.slot.value = upper(it.slot || "");
  f.uom.value = upper(it.uom || "");
  f.stok.value = it.stok ?? 0;
  f.foto_url.value = it.foto_url || "";
  if (it.foto_url) {
    $("#photoPreview").src = it.foto_url;
    $("#photoPreview").classList.remove("hidden");
  } else {
    $("#photoPreview").classList.add("hidden");
  }
  $("#itemDialogTitle").textContent = "EDIT BARANG";
  stopCamera();
  itemDialog.showModal();
};

window.__delItem = async (uid) => {
  if (!requireRole(["TEAM LEADER"])) return;
  const it = items[uid];
  if (!it) return;
  const activePlans = Object.values(plans).some((p) => p.item_uid === uid && p.status !== "SELESAI");
  const msg = activePlans
    ? `BARANG "${upper(it.nama_id)}" MASIH MEMILIKI SUPPLY PLAN AKTIF. TETAP HAPUS?`
    : `HAPUS BARANG "${upper(it.nama_id)}" (${upper(it.material_no)})?`;
  if (!confirm(msg)) return;
  await remove(ref(db, `items/${uid}`));
  toast("BARANG DIHAPUS");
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
    location: upper(f.location.value.trim()),
    area: upper(f.area.value),
    slot: upper(f.slot.value.trim()),
    uom: upper(f.uom.value.trim()),
    stok: round2(parseNum(f.stok.value)),
    foto_url: f.foto_url.value.trim(),
    updated_at: Date.now()
  };
  await set(ref(db, `items/${uid}`), payload);
  stopCamera();
  itemDialog.close();
  toast(old ? "BARANG DIPERBARUI" : "BARANG DITAMBAHKAN");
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
    toast("KAMERA LANGSUNG TIDAK TERSEDIA, GUNAKAN PILIH FILE.");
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
  if (!cameraStream) return toast("BUKA KAMERA TERLEBIH DAHULU");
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
    toast("KONFIGURASI CLOUDINARY BELUM LENGKAP");
    return;
  }
  toast("MENGOMPRES & MENGUNGGAH FOTO…");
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
      toast("FOTO TERSIMPAN DI CLOUDINARY");
    } else {
      toast("UPLOAD KE CLOUDINARY GAGAL");
    }
  } catch {
    toast("GAGAL TERHUBUNG KE CLOUDINARY");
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
    LOCATION: "K1-FAST-01",
    NAMA_ID: "3M SCOTCH REMOVABLE TAPE",
    NAMA_CN: "3M无痕胶带",
    AREA: "H",
    SLOT: "H-TAPE-01",
    UOM: "ROLL",
    STOK: 66.39,
    FOTO_URL: ""
  }];
  const ws = XLSX.utils.json_to_sheet(sample);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "TEMPLATE_BARANG");
  XLSX.writeFile(wb, "TEMPLATE_MASTER_BARANG_WMS.XLSX");
});

$("#exportItemsBtn").addEventListener("click", () => {
  if (!requireRole(["TEAM LEADER"])) return;
  const rows = Object.entries(items).map(([uid, it]) => ({
    ITEM_UID: uid,
    MATERIAL_NO: upper(it.material_no),
    NAMA_LAIN: (it.aliases || []).map(upper).join("; "),
    CATEGORY: upper(it.category || ""),
    LOCATION: upper(it.location || it.slot || ""),
    ITEM_NAME: upper(it.nama_id),
    NAMA_CN: upper(it.nama_cn),
    AREA: upper(it.area),
    SLOT: upper(it.slot),
    UOM: upper(it.uom),
    STOK: it.stok,
    FOTO_URL: it.foto_url || ""
  }));
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "MASTER_BARANG");
  XLSX.writeFile(wb, `MASTER_BARANG_WMS_${todayStr()}.XLSX`);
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
        location: upper(String(pickField(r, "location") || pickField(r, "slot") || "").trim()),
        nama_cn: upper(String(pickField(r, "nama_cn") || "").trim()),
        area: areaRaw === "H" ? "H" : "K1",
        slot: upper(String(pickField(r, "slot") || "").trim()),
        uom,
        stok: round2(parseNum(pickField(r, "stok"))),
        foto_url: String(pickField(r, "foto_url") || "").trim()
      };
    });
    const validCount = pendingImportRows.filter((r) => r.valid).length;
    $("#importSummary").textContent = `TOTAL ${pendingImportRows.length} BARIS DIBACA (${validCount} VALID).`;
    $("#importPreview").innerHTML = `<table><thead><tr><th>BARIS</th><th>STATUS</th><th>MATERIAL NO</th><th>NAMA ID</th><th>AREA</th><th>STOK</th><th>UOM</th></tr></thead><tbody>` +
      pendingImportRows.slice(0, 50).map((r) => `<tr>
        <td>${r.row}</td>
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
  if (!valid.length) return toast("TIDAK ADA BARIS VALID UNTUK DIIMPORT");
  const updates = {};
  valid.forEach((r) => {
    updates[`items/${r.uid}`] = {
      material_no: r.material_no,
      aliases: r.aliases,
      nama_id: r.nama_id,
      category: r.category || "",
      location: r.location || r.slot || "",
      nama_cn: r.nama_cn,
      area: r.area,
      slot: r.slot,
      uom: r.uom,
      stok: r.stok,
      foto_url: r.foto_url,
      updated_at: Date.now()
    };
  });
  await update(ref(db), updates);
  $("#importDialog").close();
  toast(`${valid.length} BARANG BERHASIL DIIMPORT`);
});

// 5. SUPPLY PLAN & SALDO KURANG / KREDIT LEBIH
const pf = $("#planForm");
pf.input_date.value = todayStr();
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

function renderPlanItemOptions() {
  const sel = $("#planItem");
  const cur = sel.value;
  sel.innerHTML = `<option value="">-- PILIH BARANG --</option>` +
    Object.entries(items).map(([uid, it]) =>
      `<option value="${uid}">${esc(upper(it.area))} · ${esc(upper(it.material_no))} · ${esc(upper(it.nama_id))} (STOK: ${fmt(it.stok)} ${esc(upper(it.uom))})</option>`
    ).join("");
  if (cur && items[cur]) sel.value = cur;
}

pf.destination.addEventListener("change", updateBalanceBanner);
pf.item_uid.addEventListener("change", updateBalanceBanner);

function updateBalanceBanner() {
  const dest = upper(pf.destination.value);
  const uid = pf.item_uid.value;
  const banner = $("#balanceBanner");
  balanceAction = null;
  if (!dest || !uid) return banner.classList.add("hidden");
  const bal = balances[balKey(dest, uid)];
  if (!bal || round2(bal.net_balance) === 0) return banner.classList.add("hidden");
  const nb = round2(bal.net_balance);
  const uom = upper(items[uid]?.uom || "");
  banner.classList.remove("hidden");
  banner.classList.toggle("credit", nb < 0);
  banner.innerHTML = nb > 0
    ? `<span><strong>SISA KURANG (+${fmt(nb)} ${esc(uom)})</strong> DARI NOTA <strong>${esc(upper(bal.ref_nota_terakhir))}</strong>.</span>
       <button type="button" class="secondary small" id="applyBalBtn">GABUNGKAN (+)</button>
       <button type="button" class="secondary small" id="ignoreBalBtn">ABAIKAN</button>`
    : `<span><strong>KREDIT KELEBIHAN KIRIM (-${fmt(Math.abs(nb))} ${esc(uom)})</strong> DARI NOTA <strong>${esc(upper(bal.ref_nota_terakhir))}</strong>.</span>
       <button type="button" class="secondary small" id="applyBalBtn">POTONG KEBUTUHAN BARU</button>
       <button type="button" class="secondary small" id="ignoreBalBtn">ABAIKAN (BUFFER)</button>`;
  $("#applyBalBtn").onclick = () => {
    balanceAction = "APPLY";
    toast("SALDO AKAN DIGABUNGKAN / DIPOTONG SAAT SIMPAN PLAN");
  };
  $("#ignoreBalBtn").onclick = () => {
    balanceAction = "IGNORE";
    toast("SALDO AKAN DIABAIKAN & DITUTUP SAAT SIMPAN PLAN");
  };
}

pf.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!requireRole(["TEAM LEADER"])) return;
  const dest = upper(pf.destination.value);
  const uid = pf.item_uid.value;
  if (!uid) return toast("PILIH BARANG TERLEBIH DAHULU");
  let qtyPlan = round2(parseNum(pf.qty_plan.value));
  if (qtyPlan <= 0) return toast("QTY PLAN HARUS LEBIH DARI 0");

  const bKey = balKey(dest, uid);
  const bal = balances[bKey];
  const updates = {};

  if (bal && round2(bal.net_balance) !== 0 && balanceAction) {
    if (balanceAction === "APPLY") {
      qtyPlan = Math.max(0, round2(qtyPlan + round2(bal.net_balance)));
    }
    updates[`balances/${bKey}`] = null;
  }

  const planId = `plan_${Date.now()}`;
  updates[`supply_plans/${planId}`] = {
    work_no: upper(pf.work_no.value.trim()),
    erp_code: upper(pf.erp_code.value.trim()),
    plan_reference: upper(pf.plan_reference.value.trim()),
    input_date: pf.input_date.value,
    due_date: pf.due_date.value,
    reminder_hari: getReminderDays(),
    destination: dest,
    item_uid: uid,
    qty_plan: qtyPlan,
    qty_aktual: 0,
    sisa_kurang: qtyPlan,
    lebih_kirim: 0,
    status: qtyPlan === 0 ? "SELESAI" : "OPEN",
    note: upper(pf.note.value.trim()),
    created_by: currentUser.username,
    created_at: Date.now()
  };

  await update(ref(db), updates);
  pf.work_no.value = "";
  pf.erp_code.value = "";
  pf.plan_reference.value = "";
  pf.qty_plan.value = "";
  pf.note.value = "";
  balanceAction = null;
  updateBalanceBanner();
  toast("SUPPLY PLAN TERSIMPAN");
});

function renderPlans() {
  const isTL = currentUser?.role === "TEAM LEADER";
  const rows = Object.entries(plans).sort((a, b) => (b[1].created_at || 0) - (a[1].created_at || 0));
  $("#planList").innerHTML = rows.length
    ? `<table><thead><tr><th>NOTA KERJA</th><th>KODE ERP</th><th>PAIKONG / VERSI / TAHAP / BATCH</th><th>KIRIM</th><th>TUJUAN</th><th>ITEM</th><th>PLAN</th><th>AKTUAL</th><th>SISA KURANG</th><th>LEBIH KIRIM</th><th>STATUS</th><th></th></tr></thead><tbody>` +
      rows.map(([id, p]) => {
        const it = items[p.item_uid] || {};
        const cls = p.status === "SELESAI" ? "ok" : p.status === "PARTIAL" ? "warn" : "info";
        return `<tr>
          <td><strong>${esc(upper(p.work_no))}</strong></td>
          <td>${esc(upper(p.erp_code || "-"))}</td>
          <td>${esc(upper(p.plan_reference || "-"))}</td>
          <td>${esc(p.due_date)}</td>
          <td>${esc(upper(p.destination))}</td>
          <td>${esc(upper(it.material_no || p.item_uid))} · ${esc(upper(it.nama_id || ""))}</td>
          <td>${fmt(p.qty_plan)}</td>
          <td>${fmt(p.qty_aktual)}</td>
          <td>${fmt(p.sisa_kurang)}</td>
          <td>${fmt(p.lebih_kirim || 0)}</td>
          <td><span class="badge ${cls}">${esc(upper(p.status))}</span></td>
          <td>${isTL ? `<button class="danger small" type="button" onclick="window.__delPlan('${id}')">HAPUS</button>` : ""}</td>
        </tr>`;
      }).join("") + `</tbody></table>`
    : `<p class="muted">BELUM ADA SUPPLY PLAN.</p>`;
}

window.__delPlan = async (id) => {
  if (!requireRole(["TEAM LEADER"])) return;
  if (!confirm("HAPUS SUPPLY PLAN INI?")) return;
  await remove(ref(db, `supply_plans/${id}`));
  toast("PLAN DIHAPUS");
};

// 6. PICKING (K1 -> H) & AKTUAL KIRIM BEBAS
function renderPicking() {
  const canPick = currentUser?.role === "TEAM LEADER" || currentUser?.role === "PICKER";
  const open = Object.entries(plans).filter(([, p]) => p.status !== "SELESAI");
  open.sort((a, b) => {
    const ia = items[a[1].item_uid] || {};
    const ib = items[b[1].item_uid] || {};
    if (ia.area !== ib.area) return String(ia.area || "Z").localeCompare(String(ib.area || "Z"));
    return String(ia.slot || "").localeCompare(String(ib.slot || ""));
  });

  $("#pickingList").innerHTML = open.length ? open.map(([id, p]) => {
    const it = items[p.item_uid] || {};
    return `<div class="pick-card">
      <div class="pick-top">
        <div>
          <span class="badge info">${esc(upper(it.area || "-"))} ${esc(upper(it.slot || ""))}</span>
          <strong>${esc(upper(p.work_no))}</strong> → <strong>${esc(upper(p.destination))}</strong>
          <div class="muted">ERP: ${esc(upper(p.erp_code || "-"))} · REF: ${esc(upper(p.plan_reference || "-"))}</div>
          <div>${esc(upper(it.material_no || p.item_uid))} · ${esc(upper(it.nama_id || ""))}</div>
          <div class="muted">STOK GUDANG: ${fmt(it.stok)} ${esc(upper(it.uom || ""))} · TARGET KIRIM: ${esc(p.due_date)} ${p.note ? `· "${esc(upper(p.note))}"` : ""}</div>
        </div>
        <span class="badge ${p.status === "PARTIAL" ? "warn" : "info"}">${esc(upper(p.status))}</span>
      </div>
      <div class="muted">PLAN: <strong>${fmt(p.qty_plan)}</strong> · TERKIRIM: <strong>${fmt(p.qty_aktual)}</strong> · SISA KURANG: <strong>${fmt(p.sisa_kurang)}</strong> ${esc(upper(it.uom || ""))}</div>
      ${canPick ? `<div class="pick-row pick-action-wrap">
        <input id="pickQty_${id}" inputmode="decimal" placeholder="QTY AKTUAL" value="${round2(p.sisa_kurang)}">
        <input id="pickNote_${id}" placeholder="CATATAN KIRIM / ALASAN KURANG/LEBIH" style="flex:1;min-width:150px">
        <button class="primary small" type="button" onclick="window.__submitPick('${id}')">SIMPAN AKTUAL</button>
      </div>` : `<div class="muted">MODE PANTAU (LEVEL TAMU) — INPUT AKTUAL DIKUNCI.</div>`}
    </div>`;
  }).join("") : `<p class="muted">SEMUA PICKING SUDAH BERSTATUS SELESAI.</p>`;
}

window.__submitPick = async (planId) => {
  if (!requireRole(["TEAM LEADER", "PICKER"])) return;
  const p = plans[planId];
  if (!p) return;
  const it = items[p.item_uid];
  if (!it) return toast("ITEM TIDAK DITEMUKAN");

  const addQty = round2(parseNum($(`#pickQty_${planId}`).value));
  const note = upper($(`#pickNote_${planId}`).value.trim());
  if (addQty <= 0) return toast("MASUKKAN QTY AKTUAL LEBIH DARI 0");

  const newTotalAktual = round2(parseNum(p.qty_aktual) + addQty);
  const sisaKurang = Math.max(0, round2(parseNum(p.qty_plan) - newTotalAktual));
  const lebihKirim = Math.max(0, round2(newTotalAktual - parseNum(p.qty_plan)));

  if (lebihKirim > 0) {
    const ok = confirm(
      `AKTUAL TOTAL (${fmt(newTotalAktual)}) MELEBIHI QTY PLAN (${fmt(p.qty_plan)}) SEBESAR +${fmt(lebihKirim)} ${upper(it.uom || "")}.\n` +
      `RENCANA INI AKAN DITANDAI SELESAI DAN KELEBIHANNYA DICATAT SEBAGAI KREDIT UNTUK NOTA KERJA BERIKUTNYA. LANJUTKAN?`
    );
    if (!ok) return;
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
    timestamp: Date.now(),
    work_no: upper(p.work_no),
    plan_id: planId,
    destination: upper(p.destination),
    item_uid: p.item_uid,
    material_no: upper(it.material_no),
    qty: addQty,
    uom: upper(it.uom),
    status_after: newStatus,
    note,
    operator: `${currentUser.role} · ${currentUser.username}`
  };

  await update(ref(db), updates);
  toast(newStatus === "SELESAI" ? "SUPPLY SELESAI" : `TERSIMPAN · SISA KURANG ${fmt(sisaKurang)}`);
};

// 7. RIWAYAT TRANSAKSI
function renderHistory() {
  const rows = Object.values(transactions).sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
  $("#transactionList").innerHTML = rows.length
    ? `<table><thead><tr><th>WAKTU</th><th>NOTA</th><th>TUJUAN</th><th>MATERIAL</th><th>QTY KIRIM</th><th>STATUS</th><th>OPERATOR</th><th>CATATAN</th></tr></thead><tbody>` +
      rows.slice(0, 100).map((t) => `<tr>
        <td>${esc(upper(new Date(t.timestamp).toLocaleString("id-ID")))}</td>
        <td>${esc(upper(t.work_no))}</td>
        <td>${esc(upper(t.destination))}</td>
        <td>${esc(upper(t.material_no || t.item_uid))}</td>
        <td><strong>${fmt(t.qty)}</strong> ${esc(upper(t.uom || ""))}</td>
        <td>${esc(upper(t.status_after || "-"))}</td>
        <td>${esc(upper(t.operator || "-"))}</td>
        <td>${esc(upper(t.note || ""))}</td>
      </tr>`).join("") + `</tbody></table>`
    : `<p class="muted">BELUM ADA TRANSAKSI TERCATAT.</p>`;
}
