# WMS Raw Material K1 / Area H

Aplikasi client-side HTML, CSS, Vanilla JS + Firebase Realtime Database + Cloudinary unsigned upload.

## 1. Setup
1. Buat Firebase project dan Realtime Database (region Asia Southeast).
2. Authentication → Sign-in method → aktifkan **Google**. Tambahkan domain Cloudflare Pages ke Authentication → Settings → Authorized domains.
3. Project settings → Web App → salin config ke `firebase-config.js`.
4. Buat Cloudinary unsigned upload preset. Isi `cloudName` dan `uploadPreset` di `firebase-config.js`.
5. Realtime Database → Rules: salin `database.rules.json`, lalu Publish.
6. Deploy empat file aplikasi ke GitHub repository. Hubungkan repo ke Cloudflare Pages; Build command kosong, Build output directory `/` (root). Pastikan `index.html` berada di root.
7. Buka URL HTTPS Cloudflare Pages. Kamera browser memerlukan HTTPS atau localhost.

## 2. Struktur Firebase
```json
{
  "items": {
    "pushId": {
      "material_no": "NKG0600236",
      "aliases": ["OLD-CODE"],
      "nama_id": "3M Scotch Removable Tape",
      "nama_cn": "",
      "area": "H",
      "slot": "H-01",
      "uom": "ROLL",
      "stok": 66.39,
      "kondisi": "NORMAL",
      "foto_url": "https://res.cloudinary.com/..."
    }
  },
  "supply_plans": {
    "pushId": {
      "work_no": "NK-001",
      "input_date": "2026-12-17",
      "due_date": "2026-12-19",
      "reminder_days": 2,
      "reminder_date": "2026-12-17",
      "destination": "Assembling-B1",
      "item_uid": "itemPushId",
      "qty_plan": 100,
      "qty_actual": 60,
      "status": "PARTIAL",
      "balance_posted": 40
    }
  },
  "balances": {
    "Assembling-B1__itemPushId": {
      "destination": "Assembling-B1",
      "item_uid": "itemPushId",
      "qty": 40
    }
  },
  "transactions": {
    "pushId": {
      "type": "PICKING_ACTUAL",
      "item_uid": "itemPushId",
      "qty": 60,
      "reference": "NK-001",
      "at": "2026-12-17T..."
    }
  }
}
```

`balances.qty > 0` = carry-over kurang; `balances.qty < 0` = kredit over-supply. `item_uid` adalah ID permanen sehingga perubahan Material No tidak memutus histori. Alias lama disimpan di `aliases`.

## 3. Perilaku
- Qty aktual adalah **tambahan aktual per input**, bukan nilai kumulatif. Nilai kumulatif dihitung aplikasi.
- Stok dipotong sejumlah aktual yang baru dicatat. Jika stok kurang, aplikasi meminta konfirmasi; stok dapat menjadi negatif jika operator menyetujui.
- Plan berstatus SELESAI ketika aktual kumulatif >= plan.
- Selisih carry-over untuk satu plan diperbarui sebagai kontribusi plan, sehingga input aktual berikutnya tidak menggandakan saldo.
- Penerapan saldo pada plan baru menambah qty plan bila saldo positif dan mengurangi bila negatif. Saldo dibersihkan saat diterapkan.
- Import memperbarui berdasarkan item_uid / material_no yang cocok; baris invalid dilewati. Ekspor plan dan saldo diunduh sebagai dua workbook.
- Fast-moving forklift tanpa staging tetap dapat diproses sebagai picking aktual; kondisi fisik item dicatat di master.

## 4. Catatan keamanan & produksi
Rules contoh memakai Google Authentication: hanya pengguna yang berhasil masuk dengan akun Google yang dapat membaca data. Pastikan Firebase Realtime Database Rules mengharuskan `auth != null` dan membatasi akses sesuai role. Ini cocok hanya untuk prototipe internal terbatas, **bukan kontrol akses produksi**. Untuk produksi, tambahkan autentikasi email/Google, role-based access (admin/operator/viewer), validasi server/Cloud Functions atau Cloudflare Worker, App Check, pembatasan ukuran foto, dan audit trail yang tidak dapat diubah operator.
Rules RTDB tidak menggantikan validasi UI. Contoh rules di atas memvalidasi tipe dan nilai dasar; uji rules di Firebase Rules Playground sebelum dipakai.
Cloudinary unsigned preset dapat disalahgunakan jika tersebar. Batasi folder, format, ukuran file dan transformation pada preset. Hanya simpan `secure_url` di Firebase.
Jalankan melalui HTTPS / localhost, bukan `file://`, karena ES modules, Firebase Auth dan kamera membutuhkan origin web.
