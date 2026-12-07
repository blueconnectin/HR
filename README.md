# BCI HR / Kepegawaian

Fondasi aplikasi HR PT Blue Connect Indonesia. Tahap ini menyiapkan sinkronisasi GitHub ke Apps Script dan koneksi Google Sheets; antarmuka dan login HR belum diterapkan.

## Hubungkan Apps Script

1. Aktifkan Google Apps Script API pada akun pemilik proyek.
2. Tambahkan repository Actions secrets `APPS_SCRIPT_ID` dan `CLASPRC_JSON`.
3. `APPS_SCRIPT_ID` berisi Script ID proyek HR. `CLASPRC_JSON` berisi seluruh JSON berkas `.clasprc.json` setelah `clasp login` dengan akun pemilik. Jangan simpan kredensial di repository, issue, atau chat.
4. Buka Actions → Sync HR Apps Script → Run workflow. Pemeriksaan awal menolak menimpa proyek yang sudah berisi kode lain.
5. Di Apps Script → Setelan proyek → Properti skrip, tambahkan `SPREADSHEET_ID` dengan ID spreadsheet khusus HR.
6. Jalankan `testHRConnection` dan berikan izin Google. Fungsi ini hanya memeriksa koneksi tanpa mengubah data.
7. Jalankan `setupHR` untuk membuat enam tab berawalan `HR_`. Tab lain tidak dihapus; header lama yang tidak sesuai menghentikan proses. Tidak ada data pegawai contoh.

Setelah secrets terpasang, perubahan kode Apps Script pada main otomatis disinkronkan. Workflow tahap ini belum menerapkan Web App publik. Jangan mengatur akses publik untuk data pegawai. Cloudflare, akun HR independen, penyimpanan dokumen Drive, dan kartu HR di BCI Mobile disiapkan pada tahap berikutnya.

## Rencana tahap pertama

Data pegawai, divisi, jabatan, status kepegawaian, dokumen pegawai, login admin HR. Absensi, cuti, KPI, dan payroll menyusul setelah fondasi berjalan.
