# BCI HR / Kepegawaian

Fondasi aplikasi HR PT Blue Connect Indonesia. Tampilan awal bertema ungu tersedia: sidebar desktop, navigasi bawah HP, ringkasan, pegawai, kontrak, dokumen, dan master data. Akses preview masih khusus akun Google pemilik proyek. Login email/password independen dan frontend Cloudflare belum diaktifkan.

## Hubungkan Apps Script

1. Aktifkan Google Apps Script API pada akun pemilik proyek.
2. Tambahkan repository Actions secrets `APPS_SCRIPT_ID` dan `CLASPRC_JSON`.
3. `APPS_SCRIPT_ID` berisi Script ID proyek HR. `CLASPRC_JSON` berisi seluruh JSON berkas `.clasprc.json` setelah `clasp login` dengan akun pemilik. Jangan simpan kredensial di repository, issue, atau chat.
4. Buka Actions → Sync HR Apps Script → Run workflow. Pemeriksaan awal menolak menimpa proyek yang sudah berisi kode lain.
5. Di Apps Script → Setelan proyek → Properti skrip, tambahkan `SPREADSHEET_ID` dengan ID spreadsheet khusus HR.
6. Jalankan `testHRConnection` dan berikan izin Google. Fungsi ini hanya memeriksa koneksi tanpa mengubah data.
7. Jalankan `setupHR` untuk membuat enam tab berawalan `HR_`. Tab lain tidak dihapus; header lama yang tidak sesuai menghentikan proses. Tidak ada data pegawai contoh.

Setelah secrets terpasang, perubahan kode Apps Script pada main otomatis disinkronkan. Workflow memperbarui satu Web App preview dengan akses MYSELF, bukan aplikasi publik. Buka Apps Script → Terapkan → Kelola deployment → deployment BCI HR owner preview → URL Web App. Jangan mengatur akses publik untuk data pegawai. Cloudflare, akun HR independen, penyimpanan dokumen Drive, dan kartu HR di BCI Mobile disiapkan pada tahap berikutnya.

## Rencana tahap pertama

Data pegawai, divisi, jabatan, status kepegawaian, dokumen pegawai, login admin HR. Absensi, cuti, KPI, dan payroll menyusul setelah fondasi berjalan.

## Penggunaan tampilan awal

Tambahkan divisi, jabatan, dan status pada Master Data, lalu Tambah Pegawai. NIP unik dan revisi mencegah penimpaan data lama. Akhir kontrak opsional disimpan pada tab tambahan HR_Kontrak; pengingat menghitung 30 hari mendatang. Dokumen tahap ini dicatat memakai ID file Drive yang sudah ada; izin Drive asli tidak diubah dan unggah file langsung belum tersedia. Nama dan angka ilustrasi desain tidak dimasukkan ke data produksi.

Jalankan `npm test` untuk verifikasi validasi data dan akses pemilik.

### Jika identitas Google tidak terbaca

Halaman hanya menampilkan formulir kode tanpa data pegawai. Jalankan `prepareHRPreviewAccess` dari editor Apps Script pemilik proyek, kemudian masukkan kode pribadi pada Log eksekusi ke formulir preview. Kode berlaku 15 menit, sekali pakai; sesi berlaku maksimal 4 jam dan dapat berakhir lebih awal jika cache Google dibersihkan. Jangan kirim kode ke chat atau repository. Akses deployment tetap MYSELF.
