import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js";
import {
  getDatabase, ref, onValue, set, update, remove
} from "https://www.gstatic.com/firebasejs/10.12.5/firebase-database.js";
import { firebaseConfig, CLOUDINARY_CONFIG } from "./firebase-config.js";

const app = initializeApp(firebaseConfig);
const db = getDatabase(app);

// State lokal
let items = {};
let plans = {};
let balances = {};
let transactions = {};
let pendingImportRows = [];
let cameraStream = null;
let balanceAction = null; // null | "APPLY" | "IGNORE"

// Helpers
const $ = (s) => document.querySelector(s);
const $$ = (s) => document.querySelectorAll(s);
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
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(window.__t);
  window.__t = setTimeout(() => el.classList.remove("show"), 2600);
};
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => (
  { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
));
const balKey = (dest, uid) => `${dest}__${uid}`;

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
  $("#connectionText").textContent = ok ? "Online" : "Offline";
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

  $("#stats").innerHTML = `
    <div class="stat-card"><div class="label">Total SKU Aktif</div><div class="val">${itemList.length}</div></div>
    <div class="stat-card"><div class="label">Plan Belum Selesai</div><div class="val">${openPlans.length}</div></div>
    <div class="stat-card"><div class="label">Reminder Jatuh Tempo</div><div class="val">${dueReminders.length}</div></div>
    <div class="stat-card"><div class="label">Saldo Carry-Over / Lebih</div><div class="val">${activeBalances.length}</div></div>
  `;

  $("#reminders").innerHTML = dueReminders.length
    ? dueReminders.map((p) => {
        const it = items[p.item_uid] || {};
        return `<div class="pick-card priority">
          <div class="pick-top">
            <div>
              <strong>${esc(p.work_no)}</strong> · ${esc(p.destination)}
              <span class="badge info">${esc(it.area || "-")} ${esc(it.slot || "")}</span><br>
              <span class="muted">${esc(it.material_no || p.item_uid)} — ${esc(it.nama_id || "")}</span>
            </div>
            <span class="badge warn">Kirim: ${esc(p.due_date)} (H-${Number(p.reminder_hari || 0)})</span>
          </div>
          <div class="muted">Plan: ${fmt(p.qty_plan)} · Aktual: ${fmt(p.qty_aktual)} · Sisa Kurang: <strong>${fmt(p.sisa_kurang)}</strong> ${esc(it.uom || "")}</div>
        </div>`;
      }).join("")
    : `<p class="muted">Tidak ada reminder jatuh tempo hari ini.</p>`;

  $("#balanceList").innerHTML = activeBalances.length
    ? `<table><thead><tr><th>Tujuan</th><th>Item</th><th>Saldo</th><th>Keterangan</th><th>Nota Terakhir</th></tr></thead><tbody>` +
      activeBalances.map(([key, b]) => {
        const [dest, uid] = key.split("__");
        const it = items[uid] || {};
        const nb = round2(b.net_balance);
        const cls = nb > 0 ? "warn" : "info";
        const label = nb > 0 ? "Sisa Kurang (+)" : "Kredit Lebih (-)";
        return `<tr>
          <td>${esc(dest)}</td>
          <td>${esc(it.material_no || uid)} · ${esc(it.nama_id || "")}</td>
          <td><strong>${fmt(Math.abs(nb))}</strong> ${esc(it.uom || "")}</td>
          <td><span class="badge ${cls}">${label}</span></td>
          <td>${esc(b.ref_nota_terakhir || "-")}</td>
        </tr>`;
      }).join("") + `</tbody></table>`
    : `<p class="muted">Tidak ada saldo carry-over atau kredit kelebihan kirim yang menggantung.</p>`;
}

// 2. MASTER BARANG (CRUD)
["#itemSearch", "#areaFilter"].forEach((s) => $(s).addEventListener("input", renderItems));

function renderItems() {
  const q = $("#itemSearch").value.trim().toLowerCase();
  const area = $("#areaFilter").value;

  const list = Object.entries(items).filter(([uid, it]) => {
    if (area && it.area !== area) return false;
    if (!q) return true;
    const hay = [uid, it.material_no, it.nama_id, it.nama_cn, it.slot, ...(it.aliases || [])].join(" ").toLowerCase();
    return hay.includes(q);
  }).sort((a, b) => String(a[1].area).localeCompare(String(b[1].area)) || String(a[1].slot).localeCompare(String(b[1].slot)));

  $("#itemGrid").innerHTML = list.length ? list.map(([uid, it]) => {
    return `<article class="item-card">
      ${it.foto_url ? `<img src="${esc(it.foto_url)}" alt="${esc(it.nama_id)}">` : `<img src="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='300' height='145'><rect width='100%' height='100%' fill='%23e7ece8'/><text x='50%' y='50%' dominant-baseline='middle' text-anchor='middle' fill='%235b6d67' font-size='14'>Tanpa Foto</text></svg>" alt="Tanpa foto">`}
      <div class="item-body">
        <div class="item-title">${esc(it.nama_id)}</div>
        <div class="item-sub">${esc(it.material_no)} ${it.nama_cn ? `· ${esc(it.nama_cn)}` : ""}</div>
        <div class="item-sub"><span class="badge info">Area ${esc(it.area)}</span> ${it.slot ? `· ${esc(it.slot)}` : ""}</div>
        ${(it.aliases && it.aliases.length) ? `<div class="item-sub">Alias: ${esc(it.aliases.join("; "))}</div>` : ""}
        <div class="item-stock">${fmt(it.stok)} <span class="muted">${esc(it.uom)}</span></div>
      </div>
      <div class="item-actions">
        <button class="secondary small" type="button" onclick="window.__editItem('${uid}')">Edit</button>
        <button class="danger small" type="button" onclick="window.__delItem('${uid}')">Hapus</button>
      </div>
    </article>`;
  }).join("") : `<p class="muted">Belum ada barang yang cocok.</p>`;
}

const itemDialog = $("#itemDialog");
$("#addItemBtn").addEventListener("click", () => {
  $("#itemForm").reset();
  $("#itemForm").uid.value = "";
  $("#itemDialogTitle").textContent = "Tambah Barang";
  $("#photoPreview").classList.add("hidden");
  stopCamera();
  itemDialog.showModal();
});
["#closeItem", "#cancelItem"].forEach((s) => $(s).addEventListener("click", () => {
  stopCamera();
  itemDialog.close();
}));

window.__editItem = (uid) => {
  const it = items[uid];
  if (!it) return;
  const f = $("#itemForm");
  f.uid.value = uid;
  f.material_no.value = it.material_no || "";
  f.nama_id.value = it.nama_id || "";
  f.nama_cn.value = it.nama_cn || "";
  f.aliases.value = (it.aliases || []).join("; ");
  f.area.value = it.area || "K1";
  f.slot.value = it.slot || "";
  f.uom.value = it.uom || "";
  f.stok.value = it.stok ?? 0;
  f.foto_url.value = it.foto_url || "";
  if (it.foto_url) {
    $("#photoPreview").src = it.foto_url;
    $("#photoPreview").classList.remove("hidden");
  } else {
    $("#photoPreview").classList.add("hidden");
  }
  $("#itemDialogTitle").textContent = "Edit Barang";
  stopCamera();
  itemDialog.showModal();
};

window.__delItem = async (uid) => {
  const it = items[uid];
  if (!it) return;
  const activePlans = Object.values(plans).some((p) => p.item_uid === uid && p.status !== "SELESAI");
  const msg = activePlans
    ? `Barang "${it.nama_id}" masih memiliki Supply Plan aktif. Tetap hapus?`
    : `Hapus barang "${it.nama_id}" (${it.material_no})?`;
  if (!confirm(msg)) return;
  await remove(ref(db, `items/${uid}`));
  toast("Barang dihapus");
};

$("#itemForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target;
  const uid = f.uid.value || `item_${Date.now()}`;
  const old = items[uid];
  const newMatNo = f.material_no.value.trim();
  const aliasSet = new Set(
    f.aliases.value.split(/[;,]/).map((s) => s.trim()).filter(Boolean)
  );
  if (old && old.material_no && old.material_no !== newMatNo) {
    aliasSet.add(old.material_no);
  }
  const payload = {
    material_no: newMatNo,
    aliases: Array.from(aliasSet),
    nama_id: f.nama_id.value.trim(),
    nama_cn: f.nama_cn.value.trim(),
    area: f.area.value,
    slot: f.slot.value.trim(),
    uom: f.uom.value.trim(),
    stok: round2(parseNum(f.stok.value)),
    foto_url: f.foto_url.value.trim(),
    updated_at: Date.now()
  };
  await set(ref(db, `items/${uid}`), payload);
  stopCamera();
  itemDialog.close();
  toast(old ? "Barang diperbarui" : "Barang ditambahkan");
});

// 3. KAMERA, KOMPRESI CANVAS & CLOUDINARY
$("#cameraStart").addEventListener("click", async () => {
  try {
    cameraStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "environment" },
      audio: false
    });
    const v = $("#cameraVideo");
    v.srcObject = cameraStream;
    v.classList.add("active");
  } catch {
    toast("Kamera langsung tidak tersedia, gunakan tombol pilih file.");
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
  const v = $("#cameraVideo");
  if (!cameraStream) return toast("Buka kamera terlebih dahulu");
  compressAndUpload(v, v.videoWidth, v.videoHeight);
  stopCamera();
});

$("#photoFile").addEventListener("change", (e) => {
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
  if (!CLOUDINARY_CONFIG.cloudName || CLOUDINARY_CONFIG.cloudName.startsWith("ISI_")) {
    toast("Isi konfigurasi Cloudinary di firebase-config.js terlebih dahulu");
    return;
  }
  toast("Mengompres & mengunggah foto…");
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
      toast("Foto tersimpan di Cloudinary");
    } else {
      toast("Upload ke Cloudinary gagal");
    }
  } catch {
    toast("Gagal terhubung ke Cloudinary");
  }
}

// 4. IMPORT / EXPORT EXCEL (SheetJS)
$("#templateBtn").addEventListener("click", () => {
  const sample = [{
    item_uid: "",
    material_no: "NKG0600236",
    aliases: "",
    nama_id: "3M Scotch Removable Tape",
    nama_cn: "3M无痕胶带",
    area: "H",
    slot: "H-TAPE-01",
    uom: "ROLL",
    stok: 66.39,
    foto_url: ""
  }];
  const ws = XLSX.utils.json_to_sheet(sample);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Template_Barang");
  XLSX.writeFile(wb, "Template_Master_Barang_WMS.xlsx");
});

$("#exportItemsBtn").addEventListener("click", () => {
  const rows = Object.entries(items).map(([uid, it]) => ({
    item_uid: uid,
    material_no: it.material_no,
    aliases: (it.aliases || []).join("; "),
    nama_id: it.nama_id,
    nama_cn: it.nama_cn,
    area: it.area,
    slot: it.slot,
    uom: it.uom,
    stok: it.stok,
    foto_url: it.foto_url
  }));
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Master_Barang");
  XLSX.writeFile(wb, `Master_Barang_WMS_${todayStr()}.xlsx`);
});

$("#exportPlansBtn").addEventListener("click", () => {
  const pRows = Object.entries(plans).map(([id, p]) => ({ id, ...p }));
  const bRows = Object.entries(balances).map(([key, b]) => ({ key, ...b }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(pRows), "Supply_Plans");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(bRows), "Balances");
  XLSX.writeFile(wb, `Supply_Plan_WMS_${todayStr()}.xlsx`);
});

$("#importFile").addEventListener("change", (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (ev) => {
    const wb = XLSX.read(new Uint8Array(ev.target.result), { type: "array" });
    const raw = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: "" });
    pendingImportRows = raw.map((r, idx) => {
      const mat = String(r.material_no || "").trim();
      const nama = String(r.nama_id || "").trim();
      const area = String(r.area || "K1").trim().toUpperCase();
      const uom = String(r.uom || "PCS").trim();
      const valid = Boolean(mat && nama);
      const existingUid = r.item_uid && items[r.item_uid]
        ? r.item_uid
        : Object.keys(items).find((u) => items[u].material_no === mat);
      return {
        row: idx + 2,
        valid,
        action: existingUid ? "UPDATE" : "BARU",
        uid: existingUid || `item_${Date.now()}_${idx}`,
        material_no: mat,
        aliases: String(r.aliases || "").split(/[;,]/).map((s) => s.trim()).filter(Boolean),
        nama_id: nama,
        nama_cn: String(r.nama_cn || "").trim(),
        area: area === "H" ? "H" : "K1",
        slot: String(r.slot || "").trim(),
        uom,
        stok: round2(parseNum(r.stok)),
        foto_url: String(r.foto_url || "").trim()
      };
    });
    const validCount = pendingImportRows.filter((r) => r.valid).length;
    $("#importSummary").textContent = `Total ${pendingImportRows.length} baris dibaca (${validCount} valid).`;
    $("#importPreview").innerHTML = `<table><thead><tr><th>Baris</th><th>Status</th><th>Material No</th><th>Nama ID</th><th>Area</th><th>Stok</th><th>UoM</th></tr></thead><tbody>` +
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
  const valid = pendingImportRows.filter((r) => r.valid);
  if (!valid.length) return toast("Tidak ada baris valid untuk diimport");
  const updates = {};
  valid.forEach((r) => {
    updates[`items/${r.uid}`] = {
      material_no: r.material_no,
      aliases: r.aliases,
      nama_id: r.nama_id,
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
  toast(`${valid.length} barang berhasil diimport`);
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
  sel.innerHTML = `<option value="">-- Pilih barang --</option>` +
    Object.entries(items).map(([uid, it]) =>
      `<option value="${uid}">${esc(it.area)} · ${esc(it.material_no)} · ${esc(it.nama_id)} (Stok: ${fmt(it.stok)} ${esc(it.uom)})</option>`
    ).join("");
  if (cur && items[cur]) sel.value = cur;
}

pf.destination.addEventListener("change", updateBalanceBanner);
pf.item_uid.addEventListener("change", updateBalanceBanner);

function updateBalanceBanner() {
  const dest = pf.destination.value;
  const uid = pf.item_uid.value;
  const banner = $("#balanceBanner");
  balanceAction = null;
  if (!dest || !uid) return banner.classList.add("hidden");
  const bal = balances[balKey(dest, uid)];
  if (!bal || round2(bal.net_balance) === 0) return banner.classList.add("hidden");
  const nb = round2(bal.net_balance);
  const uom = items[uid]?.uom || "";
  banner.classList.remove("hidden");
  banner.classList.toggle("credit", nb < 0);
  banner.innerHTML = nb > 0
    ? `<span><strong>Sisa Kurang (+${fmt(nb)} ${esc(uom)})</strong> dari Nota <strong>${esc(bal.ref_nota_terakhir)}</strong>.</span>
       <button type="button" class="secondary small" id="applyBalBtn">Gabungkan (+)</button>
       <button type="button" class="secondary small" id="ignoreBalBtn">Abaikan</button>`
    : `<span><strong>Kredit Kelebihan Kirim (-${fmt(Math.abs(nb))} ${esc(uom)})</strong> dari Nota <strong>${esc(bal.ref_nota_terakhir)}</strong>.</span>
       <button type="button" class="secondary small" id="applyBalBtn">Potong Kebutuhan Baru</button>
       <button type="button" class="secondary small" id="ignoreBalBtn">Abaikan (Buffer)</button>`;
  $("#applyBalBtn").onclick = () => {
    balanceAction = "APPLY";
    toast("Saldo akan digabungkan / dipotong saat simpan plan");
  };
  $("#ignoreBalBtn").onclick = () => {
    balanceAction = "IGNORE";
    toast("Saldo akan diabaikan & ditutup saat simpan plan");
  };
}

pf.addEventListener("submit", async (e) => {
  e.preventDefault();
  const dest = pf.destination.value;
  const uid = pf.item_uid.value;
  if (!uid) return toast("Pilih barang terlebih dahulu");
  let qtyPlan = round2(parseNum(pf.qty_plan.value));
  if (qtyPlan <= 0) return toast("Qty Plan harus lebih dari 0");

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
    work_no: pf.work_no.value.trim(),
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
    note: pf.note.value.trim(),
    created_at: Date.now()
  };

  await update(ref(db), updates);
  pf.work_no.value = "";
  pf.qty_plan.value = "";
  pf.note.value = "";
  balanceAction = null;
  updateBalanceBanner();
  toast("Supply Plan tersimpan");
});

function renderPlans() {
  const rows = Object.entries(plans).sort((a, b) => (b[1].created_at || 0) - (a[1].created_at || 0));
  $("#planList").innerHTML = rows.length
    ? `<table><thead><tr><th>Nota</th><th>Kirim</th><th>Tujuan</th><th>Item</th><th>Plan</th><th>Aktual</th><th>Sisa Kurang</th><th>Lebih Kirim</th><th>Status</th><th></th></tr></thead><tbody>` +
      rows.map(([id, p]) => {
        const it = items[p.item_uid] || {};
        const cls = p.status === "SELESAI" ? "ok" : p.status === "PARTIAL" ? "warn" : "info";
        return `<tr>
          <td><strong>${esc(p.work_no)}</strong></td>
          <td>${esc(p.due_date)}</td>
          <td>${esc(p.destination)}</td>
          <td>${esc(it.material_no || p.item_uid)} · ${esc(it.nama_id || "")}</td>
          <td>${fmt(p.qty_plan)}</td>
          <td>${fmt(p.qty_aktual)}</td>
          <td>${fmt(p.sisa_kurang)}</td>
          <td>${fmt(p.lebih_kirim || 0)}</td>
          <td><span class="badge ${cls}">${esc(p.status)}</span></td>
          <td><button class="danger small" type="button" onclick="window.__delPlan('${id}')">Hapus</button></td>
        </tr>`;
      }).join("") + `</tbody></table>`
    : `<p class="muted">Belum ada Supply Plan.</p>`;
}

window.__delPlan = async (id) => {
  if (!confirm("Hapus Supply Plan ini?")) return;
  await remove(ref(db, `supply_plans/${id}`));
  toast("Plan dihapus");
};

// 6. PICKING (K1 -> H) & AKTUAL KIRIM BEBAS
function renderPicking() {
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
          <span class="badge info">${esc(it.area || "-")} ${esc(it.slot || "")}</span>
          <strong>${esc(p.work_no)}</strong> → <strong>${esc(p.destination)}</strong>
          <div>${esc(it.material_no || p.item_uid)} · ${esc(it.nama_id || "")}</div>
          <div class="muted">Stok Gudang: ${fmt(it.stok)} ${esc(it.uom || "")} · Target Kirim: ${esc(p.due_date)} ${p.note ? `· "${esc(p.note)}"` : ""}</div>
        </div>
        <span class="badge ${p.status === "PARTIAL" ? "warn" : "info"}">${esc(p.status)}</span>
      </div>
      <div class="muted">Plan: <strong>${fmt(p.qty_plan)}</strong> · Terkirim: <strong>${fmt(p.qty_aktual)}</strong> · Sisa Kurang: <strong>${fmt(p.sisa_kurang)}</strong> ${esc(it.uom || "")}</div>
      <div class="pick-row">
        <input id="pickQty_${id}" inputmode="decimal" placeholder="Qty aktual" value="${round2(p.sisa_kurang)}">
        <input id="pickNote_${id}" placeholder="Catatan kirim / alasan kurang/lebih" style="flex:1;min-width:150px">
        <button class="primary small" type="button" onclick="window.__submitPick('${id}')">Simpan Aktual</button>
      </div>
    </div>`;
  }).join("") : `<p class="muted">Semua picking sudah berstatus SELESAI.</p>`;
}

window.__submitPick = async (planId) => {
  const p = plans[planId];
  if (!p) return;
  const it = items[p.item_uid];
  if (!it) return toast("Item tidak ditemukan");

  const addQty = round2(parseNum($(`#pickQty_${planId}`).value));
  const note = $(`#pickNote_${planId}`).value.trim();
  if (addQty <= 0) return toast("Masukkan Qty Aktual lebih dari 0");

  const newTotalAktual = round2(parseNum(p.qty_aktual) + addQty);
  const sisaKurang = Math.max(0, round2(parseNum(p.qty_plan) - newTotalAktual));
  const lebihKirim = Math.max(0, round2(newTotalAktual - parseNum(p.qty_plan)));

  if (lebihKirim > 0) {
    const ok = confirm(
      `Aktual total (${fmt(newTotalAktual)}) melebihi Qty Plan (${fmt(p.qty_plan)}) sebesar +${fmt(lebihKirim)} ${it.uom || ""}.\n` +
      `Rencana ini akan ditandai SELESAI dan kelebihannya dicatat sebagai kredit untuk Nota Kerja berikutnya. Lanjutkan?`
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
    ref_nota_terakhir: p.work_no,
    updated_at: Date.now()
  };
  updates[`transactions/${txId}`] = {
    timestamp: Date.now(),
    work_no: p.work_no,
    plan_id: planId,
    destination: p.destination,
    item_uid: p.item_uid,
    material_no: it.material_no,
    qty: addQty,
    uom: it.uom,
    status_after: newStatus,
    note
  };

  await update(ref(db), updates);
  toast(newStatus === "SELESAI" ? "Supply SELESAI" : `Tersimpan · Sisa kurang ${fmt(sisaKurang)}`);
};

// 7. RIWAYAT TRANSAKSI
function renderHistory() {
  const rows = Object.values(transactions).sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
  $("#transactionList").innerHTML = rows.length
    ? `<table><thead><tr><th>Waktu</th><th>Nota</th><th>Tujuan</th><th>Material</th><th>Qty Kirim</th><th>Status</th><th>Catatan</th></tr></thead><tbody>` +
      rows.slice(0, 100).map((t) => `<tr>
        <td>${new Date(t.timestamp).toLocaleString("id-ID")}</td>
        <td>${esc(t.work_no)}</td>
        <td>${esc(t.destination)}</td>
        <td>${esc(t.material_no || t.item_uid)}</td>
        <td><strong>${fmt(t.qty)}</strong> ${esc(t.uom || "")}</td>
        <td>${esc(t.status_after || "-")}</td>
        <td>${esc(t.note || "")}</td>
      </tr>`).join("") + `</tbody></table>`
    : `<p class="muted">Belum ada transaksi tercatat.</p>`;
}
