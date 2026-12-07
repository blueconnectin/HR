# BCI HR / Kepegawaian

Aplikasi HR PT Blue Connect Indonesia dengan frontend Cloudflare dan backend Google Apps Script/Sheets. Akun email/password HR berdiri sendiri, tanpa akun Google pengguna atau kode preview harian.

## Yang tersedia

Beranda ringkasan pegawai aktif dan kontrak 30 hari mendatang, tambah/edit pegawai, NIP unik, pencarian dan filter divisi, master divisi/jabatan/status, catatan dokumen Drive, admin pembuat akun HR, reset password, penonaktifan akun. Dokumen dicatat melalui ID file Drive yang sudah ada; unggah langsung belum tersedia. Akses Drive mengikuti izin aslinya. Tidak ada data contoh produksi.

## 1. Backend Apps Script

Repository Actions secrets `APPS_SCRIPT_ID` dan `CLASPRC_JSON` terpasang. Push pada main otomatis memeriksa sumber tujuan, mengirim kode, memperbarui satu deployment, dan memverifikasi bahwa data anonim ditolak. Script Property `SPREADSHEET_ID` berisi ID Sheets HR. `setupHR` menyiapkan tab HR tanpa menghapus tab lain.

Transport Web App dijalankan sebagai pemilik dengan akses ANYONE_ANONYMOUS untuk komunikasi server Cloudflare; SEMUA data HR melalui doPost memerlukan token sesi akun HR. Halaman doGet hanya memberikan tautan aplikasi tanpa data. Kode preview sudah dinonaktifkan. Jangan menambahkan handler data publik atau mengubah pemeriksaan sesi.

## 2. Cloudflare Worker + Static Assets

Hubungkan repository ini ke Cloudflare Workers & Pages, branch main:

- Nama Worker: `bci-hr` (sesuai wrangler.jsonc).
- Root directory: `/`
- Build command: `npm run build`
- Deploy command: `npx wrangler deploy --config wrangler.jsonc`

Worker entry `worker/index.js` melayani `/api/hr` dan assets `web`. Pastikan deployment memuat Worker, bukan hanya file statis. Settings → Variables and secrets → tambahkan Secret runtime `HR_APPS_SCRIPT_URL` dengan URL `/exec` dari Apps Script → Terapkan → Kelola deployment → BCI HR managed backend. Jangan taruh URL pada Build variables atau kode publik. Simpan dan deploy. Tambahkan custom domain `hr.blueconnect.id`.

Alternatif Cloudflare Pages: build `npm run build`, output `web`; folder Functions API tersedia. Tetap gunakan secret runtime yang sama.

## 3. Admin HR pertama

Jalankan `prepareHRAdminSetup` di editor Apps Script pemilik. Kode pribadi pada Log eksekusi berlaku 15 menit, sekali pakai. Buka frontend → Siapkan akun admin → nama, email, password 8–128 karakter dan kode. Setelah akun dibuat, masuk dengan email/password. Jangan kirim kode atau password ke chat/repository.

Admin dapat membuka avatar → Kelola akun HR. Role ADMIN dapat mengelola akun; role HR mengelola kepegawaian tanpa administrasi akun. Reset password dan penonaktifan langsung mencabut sesi lama. Sesi maksimal 8 jam; cookies HttpOnly Secure SameSite=Lax. Password tidak disimpan di browser/Sheets: edge menghitung PBKDF2 SHA256 100000 iterasi dengan salt unik, backend menambahkan pepper pribadi. Percobaan login dibatasi.

## 4. BCI Mobile

Kartu HR diarahkan melalui gateway `/hr/` ke `hr.blueconnect.id`, tetap dalam cakupan PWA Mobile. Cookie HR terisolasi dari Invoice/Finance/Project/Gudang. Sebelum custom domain dan secret selesai, kartu menampilkan halaman koneksi belum tersedia.

## Verifikasi

`npm test` menguji akses data tanpa sesi, setup sekali pakai, pembatasan admin, reset/expiry sesi, validasi pegawai, cookie dan same-origin edge, routing Worker. `npm run build` menghasilkan frontend tanpa identifier koneksi privat. Antarmuka diuji di browser HP dan desktop dengan backend in-memory; pengujian tidak mengubah data produksi.
