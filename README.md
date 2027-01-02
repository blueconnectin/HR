# BCI HR / Kepegawaian

Aplikasi HR PT Blue Connect Indonesia dengan frontend Cloudflare dan backend Google Apps Script/Sheets. Akun email/password HR berdiri sendiri, tanpa akun Google pengguna atau kode preview harian.

## Yang tersedia

Beranda ringkasan pegawai aktif dan kontrak 30 hari mendatang, tambah/edit pegawai, NIP unik, pencarian dan filter divisi, master divisi/jabatan/status, unggah/unduh dokumen privat Drive, admin pembuat akun HR, reset password, penonaktifan akun. Profil memuat alamat, jenis hubungan kerja, periode kontrak, dan kontak darurat. Unggah PDF/JPG/PNG maksimal 2 MB langsung dari aplikasi; unduh berkas terkelola melalui sesi HR. Dokumen berupa tautan Drive yang sudah tercatat tetap memakai izin aslinya. Tidak ada data contoh produksi.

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

## Aktivasi profil dan dokumen langsung

Setelah sinkronisasi kode, jalankan **setupHRDocumentStorage** dari editor Apps Script dengan akun pemilik proyek. Google meminta izin Drive baru: tinjau dan izinkan agar aplikasi dapat menyimpan berkas yang diunggah. Fungsi ini membuat folder privat BCI HR - Dokumen Pegawai dan menyimpan ID-nya pada Script Property HR_DOCS_FOLDER_ID. ID tidak dikirim ke frontend. Jalankan ulang fungsi tersebut dengan aman jika diperlukan; tidak membuat folder kedua bila konfigurasi sudah ada. Jangan membagikan folder/berkas melalui tautan publik.

Cloudflare harus membangun main terbaru (`npm run build`, `npx wrangler deploy --config wrangler.jsonc`). Gateway Mobile /hr/ juga sudah mendukung ukuran unggahan baru. Jika backend memerlukan otorisasi ulang setelah perubahan scope, jalankan fungsi aktivasi di atas lalu jalankan ulang workflow Sync HR Apps Script.

Klik nama pegawai untuk membaca profil, mengeditnya, atau mengunggah dokumen untuk pegawai tersebut. Menu Dokumen juga memiliki formulir unggah. Berkas dikelola sebagai dokumen privat; pengguna HR tidak perlu memperoleh izin Drive pribadi untuk mengunduh berkas terkelola melalui sesi aplikasi. Pengguna tanpa sesi tidak dapat mengunggah atau mengunduh. Dokumen lama yang ditambahkan lewat ID Drive tetap tampil sebagai Buka Drive.

Data tambahan disimpan di HR_Profil. HR_Kontrak ditambah kolom MULAI_PADA di akhir, tanpa memindahkan kolom/data lama. HR_Unggahan menyimpan jurnal permintaan, metadata berkas, dan status unggahan. Jika koneksi terputus, ulangi Simpan dari formulir yang sama; requestId tetap dipakai sehingga berkas tidak digandakan. Jika penyimpanan metadata terputus setelah Drive berhasil, percobaan ulang menggunakan kembali berkas privat yang sama.

Validasi tipe berkas memeriksa isi awal (PDF/JPEG/PNG), bukan hanya ekstensi. Folder dan berkas harus privat sebelum dipakai. Unduhan tidak menerima ID Drive arbitrer dan dibatasi pada dokumen terkelola milik pegawai yang tercatat.

## Kartu pegawai dan foto profil

Daftar pegawai memakai kartu responsif dengan nama, NIP, jabatan, divisi, hubungan kerja, status dan aksi Edit/Hapus. Filter, pencarian, ekspor CSV dan arsip tetap tersedia; foto tidak disertakan dalam CSV.

- ADMIN/HR: buka nama pegawai → **Foto profil** untuk menambah, mengganti, atau menghapus foto. Akun portal terbatas hanya dapat melihat foto pegawai sendiri berdasarkan akun yang terhubung.
- Foto JPG/PNG/WebP dari perangkat dipotong persegi dan dikompres menjadi JPEG 320×320 di browser. Backend memvalidasi media (maksimal 128 KiB), versi, sesi, hak akses, serta privasi folder dan berkas. Foto dikirim lewat API terautentikasi dengan no-store; tidak ada URL Drive atau tautan publik.
- Menggunakan folder penyimpanan dokumen HR privat yang telah dikonfigurasi. Tab metadata `HR_FotoProfil` dibuat saat perubahan pertama, tanpa mengubah data pegawai. Pergantian/penghapusan tidak menghapus file versi lama secara otomatis; file privat lama tidak lagi ditampilkan atau dapat diambil melalui API foto. Jangan mengubah izin folder untuk menampilkan foto.
- Foto dimuat setelah kartu halaman terlihat (maksimal 10 pegawai per permintaan), hanya disimpan sementara dalam memori sesi, dan fallback ke inisial. Login/beranda tidak menunggu pembacaan foto.

## Skema penghasilan dan simulasi

Menu Penghasilan khusus ADMIN. Desktop: sidebar; HP: Lainnya → Penghasilan pegawai. Pada penggunaan pertama, isi formulir pengaturan disetujui perusahaan langsung di aplikasi. Nominal tidak diisi otomatis; admin dapat pula memakai impor JSON lama dari menu tambahan. Konfigurasi hanya dikirim melalui sesi admin ke Sheets privat dan divalidasi sebelum perubahan tabel. Tidak ada pegawai yang otomatis ditetapkan gajinya.

Pengaturan versi 1 memuat `schemes` (dua ID IKR_SALES dan FIXED) dan `references` (JABATAN, LEVEL, MINIMUM, MAKSIMUM). Skema variabel memiliki TETAP, TARIF_TIM, dan KOMISI_SALES; pembagian instalasi selalu rata untuk dua anggota. Skema tetap tidak menerima insentif/komisi. Nominal perusahaan disediakan melalui berkas privat; contoh pengujian memakai angka fiktif.

Tetapkan skema, nominal tetap, dan tanggal berlaku melalui Penghasilan atau Profil → Atur penghasilan. Snapshot tarif disimpan dalam HR_PenetapanGaji; perubahan master tidak mengubah penetapan lama. Penetapan berulang dengan requestId yang sama tidak digandakan. Perubahan bersamaan ditolak untuk dimuat ulang. Acuan gaji merupakan bahan perencanaan, bukan verifikasi kelayakan upah.

Simulasi memakai penetapan efektif pada tanggal pilihan untuk satu bulan penuh, tanpa prorata. Jumlah instalasi dan pelanggan aktif diisi manual untuk simulasi. Anggaran dan cadangan THR/iuran/biaya lain juga diisi manual; nilai kosong tidak berarti sudah tercakup. Total ditandai belum lengkap jika ada pegawai aktif tanpa penetapan.

Tahap ini belum mencatat realisasi pekerjaan/pelanggan, menerbitkan slip, menjadwalkan pembayaran, atau menilai kesesuaian upah minimum. Pengaturan dan riwayat dibatasi untuk admin pada server, tidak dikirim dalam bootstrap HR biasa.

## Riwayat kontrak dan monitoring (Sprint 1)

- Buka profil pegawai → Riwayat kontrak. Tambah periode untuk perpanjangan atau Koreksi untuk memperbaiki catatan yang salah. Koreksi menyimpan catatan lama dan relasi `KOREKSI_DARI`; periode yang dikoreksi tidak masuk monitoring. Tidak ada perubahan keaktifan pegawai secara otomatis. Periode baru memerlukan tanggal mulai dan jenis hubungan kerja; tanggal akhir boleh kosong. Periode bertumpang tindih ditolak, termasuk batas hari yang sama. Jika batas lama tidak diketahui, koreksi berdasarkan dokumen yang telah diverifikasi terlebih dahulu. Jenis hubungan kerja pada profil tidak diubah otomatis.
- Untuk data lama, migrasi HR_Kontrak menambah kolom tanpa memindahkan ID atau tanggal yang sudah ada. Header yang didukung: versi 3 dan 4 kolom, atau skema 10 kolom yang tepat. Tidak menyimpulkan tanggal mulai atau jenis kontrak yang kosong. Riwayat yang sebelumnya tertimpa tidak dapat dipulihkan otomatis.
- Dashboard menampilkan kontrak berakhir, segera berakhir (30 hari), belum tercatat, belum lengkap, tanpa tanggal akhir dan terjadwal. Status hubungan kerja tetap dikelola HR.
- Penyimpanan profil memiliki kompensasi terarah: jika write atau audit gagal, kembalikan baris lama dan hapus hanya record baru dalam operasi tersebut. Ini bukan transaksi database atomik; jika Apps Script berhenti total atau pemulihan turut gagal, muat ulang dan lakukan rekonsiliasi sebelum mengulang. Jangan mengulang dengan ID baru setelah hasil yang tidak pasti.
- Sebelum merge/deployment: backup spreadsheet privat (uji restore pada salinan), validasi header HR_Kontrak dan jumlah record, verifikasi aplikasi langsung serta BCI Mobile dengan akun ADMIN/HR yang diizinkan. Uji tambah/perpanjang/koreksi pada record uji saja; pastikan catatan lama tidak berubah, lalu uji hasil dashboard dan profil pada HP/desktop. Tidak perlu memindahkan database atau mengubah skema penghasilan.

### Sprint 2 — konsistensi transaksi pegawai dan efisiensi

- Form tambah/edit pegawai mengirim ID permintaan tetap selama formulir yang sama terbuka. Pengulangan permintaan yang sudah berhasil tidak membuat pegawai, kontrak, revisi, atau audit kedua. Konten berbeda dengan ID yang sama ditolak.
- Jurnal internal `HR_TransaksiPegawai` dibuat aditif pada penyimpanan pertama. Catatan PREPARED menyimpan sebelum-perubahan sementara dalam workbook privat yang sama. Audit `saveEmployee` dengan kolom `REQUEST_ID` menjadi penanda commit. Jika transaksi terhenti, permintaan terautentikasi berikutnya memulihkan transaksi di bawah script lock sebelum melanjutkan. Snapshot aktif dikosongkan setelah status COMMITTED atau ROLLED_BACK; riwayat versi spreadsheet tetap mengikuti kebijakan Google Drive. Jurnal tidak dikirim ke UI.
- Jangan mengubah baris pegawai, profil, kontrak, audit, atau jurnal langsung di spreadsheet selama aplikasi beroperasi. Jika muncul PEGAWAI_SIMPAN_BELUM_PULIH, muat ulang; bila tetap gagal, hentikan edit dan minta pemilik memeriksa jurnal dan cadangan sebelum tindakan manual.
- Handle workbook digunakan kembali dalam satu permintaan; profil dan dokumen dicocokkan dengan indeks Map tanpa mengubah hasil legacy. Benchmark fixture mengukur jumlah openById, bukan jaminan latensi produksi. Pembacaan bootstrap dan payroll menunggu pemulihan transaksi di bawah lock.
- Cloudflare mempertahankan variabel runtime dashboard dan deployment baru mensyaratkan secret `HR_APPS_SCRIPT_URL`; hanya nama secret ada di repo. Secret bernilai URL Apps Script tetap di dashboard. Referensi: https://developers.cloudflare.com/workers/configuration/secrets/
- Uji regresi mencakup gagal simpan profil/kontrak/audit, gagal memfinalisasi jurnal, retry setelah respons hilang, pemulihan sebelum bootstrap, akses anonim, dan alur Worker → Apps Script memakai data sintetis. Migrasi produksi berlangsung lazily, tanpa memasukkan data contoh. Jangan deploy sebelum memverifikasi akses login rilis sebelumnya.

### Sprint 3 — riwayat kepegawaian

- Profil pegawai memiliki riwayat pencatatan awal dan perubahan divisi, jabatan, status kepegawaian serta keaktifan. Nama dan ID master lama/baru disimpan sebagai snapshot; rename master setelahnya tidak menimpa riwayat.
- Edit pegawai tetap langsung berlaku sesuai perilaku sebelumnya, tanpa approval atau tanggal efektif terjadwal. Tanggal pada riwayat adalah waktu pencatatan, bukan tanggal efektif yang dikira-kira. Catatan mutasi opsional maksimal 300 karakter hanya disimpan bila ada perubahan kepegawaian.
- Pegawai lama tanpa riwayat tidak diberi catatan rekayasa; perubahan pertama menyimpan nilai lama yang benar-benar ada pada saat pengeditan. Edit kontak/nama biasa tidak membuat event baru. Kontrak, gaji dan izin tetap mengikuti modul masing-masing.
- Sheet privat HR_RiwayatKepegawaian dibuat aditif pada penulisan pertama. Riwayat disimpan bersama pegawai dan profil melalui jurnal transaksi Sprint 2; kegagalan satu langkah memulihkan semua baris terkait. Riwayat diambil per pegawai melalui API tersendiri setelah autentikasi dan tidak menambah payload bootstrap.
- Jika rollback versi aplikasi diperlukan, pastikan semua transaksi PREPARED telah dipulihkan dengan versi ini sebelum menurunkan backend. Jangan mengedit jurnal atau riwayat langsung melalui spreadsheet.

### Sprint 4 — struktur organisasi dan administrasi dokumen

- Atasan langsung adalah penetapan opsional pada profil. Atasan baru harus pegawai aktif, bukan orang yang sama atau bawahannya. Bagan organisasi tersedia dari halaman Pegawai dan Master Data; struktur tidak ditebak dari nama jabatan. Atasan yang menjadi nonaktif ditandai untuk ditindaklanjuti, tidak dipindahkan otomatis. Kolom ATASAN_ID dan catatan atasan di riwayat kepegawaian ditambahkan secara aditif; riwayat lama tidak diberi atasan fiktif.
- Menu Dokumen menyediakan persyaratan dokumen (jenis, wajib/opsional, perlu tanggal akhir, aktif/nonaktif). Tidak ada persyaratan wajib bawaan; HR mengatur sesuai kebijakan perusahaan. Jenis dokumen dicocokkan tepat dengan nama persyaratan tanpa membedakan kapitalisasi. Checklist per pegawai dan monitoring pegawai aktif menggunakan metadata berkas yang tercatat; tidak menyatakan isi berkas telah diverifikasi.
- Tanggal berlaku dokumen dapat ditambahkan saat unggah atau diperbarui setelahnya. Tanggal kosong berarti belum dicatat/tidak berlaku; jika persyaratan mengharuskan tanggal, ditandai untuk tindak lanjut. Monitor menampilkan dokumen kedaluwarsa, berakhir dalam 30 hari, tanggal tidak valid, dan dokumen wajib belum lengkap. Dokumen lama tidak dihapus atau diganti otomatis.
- Perubahan atasan dicatat bersama transaksi pegawai Sprint 2–3; penulisan gagal memulihkan data dan riwayat. Tidak ada perubahan role, approval, atau gaji otomatis. Pengujian seluruh fitur memakai data sintetis.

### Sprint 5 — Absensi dan shift (operasional HR)

- Menu Master Data → Absensi & Shift. HR membuat shift dengan jam mulai/akhir WIB, status aktif dan toleransi opsional. Tidak ada jam, toleransi, atau jadwal bawaan.
- Satu jadwal/rekaman per pegawai dan tanggal awal shift. HR dapat mencatat jam masuk dan pulang aktual; tidak ada rekaman otomatis untuk hari yang belum diisi dan tidak ada penilaian absen otomatis. Shift lintas tengah malam didukung; jam masa depan, waktu tumpang tindih dan urutan salah ditolak.
- Setiap perubahan disimpan sebagai revisi append-only dengan penanda permintaan, aktor, waktu pencatatan, dan alasan untuk koreksi jam/shift yang sudah dicatat. Retry identik tidak menggandakan catatan; revisi lama tetap tersedia. Nama, jam, dan toleransi master shift disalin ke catatan agar perubahan master tidak menimpa histori.
- Rekap rentang maksimal 31 hari menampilkan status kelengkapan, durasi aktual dalam menit dan menit melewati toleransi hanya jika toleransi telah dikonfigurasi. Durasi bukan jam dibayar: tidak menghitung lembur, potongan atau gaji.
- Pencatatan masih dilakukan HR/ADMIN; check-in/out mandiri pegawai akan tersedia setelah akun dan pembatasan akses pada Sprint 7. Tidak ada GPS, foto wajah, ataupun perubahan kebijakan gaji/akses pada tahap ini. Pengujian memakai data sintetis.

### Sprint 6 — Cuti, izin, dan sakit (pencatatan HR)

- Menu Master Data → Cuti, Izin & Sakit. HR/ADMIN mengatur jenis sesuai kebijakan perusahaan, tanpa jenis, jatah, hari kerja, atau aturan persetujuan bawaan.
- Catat permohonan dengan pegawai aktif, jenis aktif, rentang tanggal dalam satu tahun kalender, jumlah hari aktual (hingga dua desimal), dan catatan secukupnya. Pisahkan periode lintas tahun; jumlah hari tidak dihitung otomatis dari kalender. Tidak perlu mencatat diagnosis. Jenis dan atasan yang tercatat saat pengajuan dipertahankan dalam histori.
- Permohonan dimulai sebagai menunggu keputusan. HR mencatat keputusan yang sudah diberikan pihak berwenang: disetujui/ditolak/dibatalkan, dengan nama pemberi keputusan aktual dan alasan/rujukan. Pembatalan dapat dilakukan untuk catatan yang sebelumnya disetujui. Koreksi dilakukan melalui pembatalan dan permohonan baru; keputusan lama tetap tersimpan. Ini bukan pemberian akses persetujuan kepada atasan.
- Kuota dicatat per pegawai, jenis dan tahun dengan dasar penetapan. Saldo = kuota dikurangi jumlah hari dari permohonan terakhir berstatus disetujui. Permohonan menunggu tampil terpisah; tanpa kuota saldo tidak dihitung. Saldo negatif dan tanggal yang beririsan ditampilkan untuk tinjauan HR, bukan pemberlakuan aturan perusahaan baru. Duplikasi permohonan identik yang masih aktif dicegah.
- Penyimpanan aditif, revisi append-only, aktor dan waktu pencatatan serta retry identik dilindungi. Tidak mengubah absensi, status pegawai, gaji, hak akses, atau kebijakan perusahaan. Uji menggunakan data sintetis.

### Sprint 7 — Portal mandiri dan keputusan atasan terbatas

- Admin dapat membuat akun **Karyawan** atau **Atasan terbatas** melalui Akun Saya → Kelola akun HR. Pilih pegawai aktif yang benar; satu akun portal per pegawai. Tidak ada akun atau role yang otomatis dibuat/dikonversi. Admin dapat mengubah peran portal (Karyawan ↔ Atasan terbatas), menonaktifkan, atau mereset akun. Perubahan peran, reset, dan penonaktifan mencabut sesi; pegawai nonaktif tidak dapat memakai portal.
- Login portal hanya memuat profil dasar, absensi sendiri selama 31 hari terakhir, saldo/permohonan cuti sendiri berdasarkan tahun, dan jenis izin aktif. Tidak memuat bootstrap HR, gaji, dokumen, data pribadi pegawai lain, atau data kontak bawahan.
- Check-in/out hanya untuk jadwal yang sudah dijadwalkan oleh HR. Jam WIB ditentukan server, bukan input perangkat; check-in pada tanggal awal shift, pulang pada hari yang sama atau hari berikutnya untuk shift lintas tengah malam. Waktu yang sudah tercatat tidak dapat dikoreksi sendiri. HR tetap dapat melakukan koreksi beralasan. Durasi bukan jam dibayar.
- Permohonan cuti karyawan memakai identitas yang terikat pada sesi, berstatus menunggu. Atasan yang ditunjuk Admin hanya dapat melihat dan menyetujui/menolak permohonan menunggu dari bawahan langsung yang aktif **berdasarkan hubungan pelaporan terkini**. Keputusan memakai nama pegawai atasan saat ini dan aktor akun terautentikasi, bukan input identitas klien; tidak dapat memutuskan permohonan sendiri. Data inbox hanya nama, jenis, periode, hari, status, revisi, dan penanda periode beririsan; tidak menampilkan catatan pribadi, saldo, kontak, gaji, atau dokumen bawahan. Pembatalan/koreksi melalui HR.
- Hak admin/HR yang sudah ada tidak berubah. Semua pembatasan akses diberlakukan di backend dalam lock, pengujian mencakup pemalsuan role/ID, akses silang, revokasi sesi, perubahan atasan, permohonan dan absensi. Tidak mengatur kebijakan gaji dan tidak mengaktifkan akun riil selama pengujian.

### Sprint 8 — Payroll aktual, review Finance dan slip privat

- Menu Master Data → Payroll Aktual. Admin memilih pegawai, bulan payroll dan tanggal acuan penetapan yang sudah tercatat. Masukkan jumlah instalasi/pelanggan baru aktif aktual (nol jika memang tidak ada), rujukan data, serta komponen tambahan/potongan beserta nominal dan rujukan masing-masing jika berlaku. Untuk skema tetap jumlah insentif wajib nol. Nominal dihitung dari penetapan yang berlaku pada tanggal acuan dan disalin sebagai snapshot. Tidak ada prorata, pajak, BPJS, lembur, THR, cuti, atau potongan otomatis; masukkan hasil perhitungan yang telah disetujui sesuai kebijakan perusahaan. Potongan tidak boleh melebihi bruto.
- Setiap pegawai/periode memiliki satu catatan revisi append-only: Draft → Menunggu review Finance → Disetujui atau Perlu revisi → Final → Slip dirilis. Draft/revisi dapat diubah Admin; Finance hanya dapat menyetujui atau mengembalikan snapshot yang sudah dikirim. Admin dapat menarik snapshot sebelum finalisasi sehingga harus melalui review kembali. Catatan final immutable; rilis slip adalah tindakan terpisah dan tidak menandakan pembayaran. Semua tindakan memiliki aktor, waktu, alasan/rujukan, revisi optimistis dan retry idempotent.
- Admin menunjuk **Finance reviewer** melalui Akun Saya → Kelola akun HR dan mengikatnya ke pegawai aktif. Finance melihat payroll yang telah diajukan serta riwayat review, tidak melihat draft belum dikirim atau master skema/penetapan, tidak dapat mengedit nominal, finalisasi, rilis, atau mengakses data/dokumen HR. Tidak ada pembayaran melalui sistem. Admin tidak dapat menyetujui sebagai Finance.
- Karyawan/atasan/Finance dapat melihat dan mencetak slip **miliknya sendiri yang sudah dirilis** pada Portal Saya, berdasarkan tahun; slip tidak memuat rujukan internal atau informasi reviewer. Atasan tetap tidak mempunyai akses gaji bawahan. Finance melihat payroll lintas pegawai hanya karena peran review terbatas yang ditunjuk Admin.
- Tidak membuat akun atau data payroll riil dalam pengujian. Hak akses ditegakkan di backend; pengujian sintetis mencakup akses silang, status review/finalisasi, revisi, penghitungan rupiah, snapshot dan slip privat.

### Sprint 9 — KPI dan evaluasi kinerja

- Menu Master Data → KPI & Evaluasi. HR/Admin membuat periode aktif dan menentukan target pegawai. Setiap indikator memiliki nama, target, rubrik penilaian konkret, bobot; total seluruh bobot harus 100%. Tidak ada indikator, target, predikat, rubrik atau kriteria kinerja bawaan. Nama dan tanggal periode dikunci setelah target ditetapkan; periode nonaktif tidak membuka penilaian baru bagi atasan.
- Atasan yang ditunjuk Admin dapat mengisi dan mengajukan evaluasi **hanya untuk bawahan langsung aktif berdasarkan hubungan saat ini**, pada rencana yang telah ditetapkan HR/Admin. HR/Admin dapat mencatat hasil aktual sesuai sumber yang benar. Setiap indikator wajib memiliki realisasi, nilai manusia 0–100 sesuai rubrik, dan rujukan, serta umpan balik untuk pegawai. Skor berbobot = jumlah (nilai × bobot ÷ 100); bukan penilaian otomatis berdasar data absensi atau gaji.
- Target → draft nilai → diajukan → HR/Admin meminta revisi atau finalisasi → rilis hasil pribadi. Perubahan target sebelum finalisasi mengulang draft nilai; catatan lama tetap tersimpan. Evaluasi final tidak dapat diedit. Rilis terpisah dan tidak otomatis mengubah gaji, status, atau jabatan. Riwayat dengan aktor, waktu dan alasan hanya tersedia bagi HR/Admin; retry identik dan revisi optimistis dilindungi.
- Karyawan, termasuk atasan dan Finance sebagai pegawai untuk **hasilnya sendiri saja**, melihat evaluasi yang sudah dirilis pada Portal Saya (berdasarkan tahun akhir periode). Rujukan penilaian internal dan identitas akun evaluator tidak dikirim ke slip hasil pribadi. Finance tidak punya akses untuk menilai atau melihat KPI orang lain. Pengujian akses dan penilaian memakai data sintetis, tanpa membuat hasil riil.

### Sprint 10 — Dashboard manajemen & pertukaran file manual

- Menu Master Data → Dashboard Manajemen (juga dari Beranda). HR/Admin melihat headcount aktif/nonaktif, divisi/status, kontrak, dokumen wajib dan kedaluwarsa sebagai snapshot saat ini. Filter bulan untuk aktivitas absensi (jadwal tercatat, kelengkapan, keterlambatan terukur), permohonan cuti yang beririsan, dan evaluasi KPI yang berakhir pada periode. Hari tanpa jadwal tidak dinilai absen; cuti beririsan bukan jumlah hari cuti; rata-rata KPI hanya skor final/dirilis. Unduh ringkasan CSV jika diperlukan.
- **Admin saja** melihat ringkasan payroll dan nominal bruto/potongan/bersih final atau dirilis. HR, Finance reviewer, atasan, dan pegawai tidak diberi akses tambahan ke dashboard keuangan. Tidak ada transaksi pembayaran.
- Menu Master Data → Pertukaran Data Manual (Admin): unduh templat CSV UTF-8, isi data aktual dari sumber yang diperiksa, impor berkas atau tempel CSV, validasi/pratinjau, lalu simpan dengan rujukan batch. Kolom operasional: `nip,installations,customers,reference`. Kolom Finance: `nip,net,reference`. Header harus tepat; pemisah koma atau titik koma; angka bulat tanpa pemisah ribuan. NIP harus sama persis dengan nomor yang tercatat di HR dan unik, termasuk nol di depan (di spreadsheet format sebagai teks). Maksimal 150 baris data/40 KB per sumber dan bulan; setiap baris wajib memiliki rujukan. Baris tidak valid membatalkan seluruh impor.
- Impor membuat snapshot revisi append-only dengan aktor, waktu, alasan, dan perlindungan duplikasi. Pratinjau menjadi tidak valid jika data pembanding/versi berubah. Rekonsiliasi operasional membandingkan jumlah instalasi/pelanggan dengan snapshot payroll tercatat; Finance hanya membandingkan nominal bersih final/dirilis. Tampilkan sesuai, berbeda, belum ada pembanding, atau payroll belum diimpor; hasil tidak mengubah payroll atau status bayar. Unduh rekonsiliasi CSV dan data payroll final/dirilis untuk diproses manual; ekspor tidak dikirim ke aplikasi lain dan bukan instruksi pembayaran.
- Tidak ada koneksi langsung, pengambilan rahasia/data eksternal, perubahan aplikasi Project/Finance, atau akses ke FTTH Project Management System lama. Semua pengujian memakai data sintetis dan tidak membuat akun, transaksi, atau catatan payroll riil.

### Mode HR ringan
Beranda memakai snapshot awal (`appStart` / `bootstrap` dengan `lite: true`) yang
tidak membaca lima tab detail/status lama. Monitoring kontrak tersedia di Pegawai,
monitoring dokumen di Dokumen; snapshot lengkap dimuat sekali saat detail pertama
diperlukan dan dapat dicoba ulang jika koneksi gagal. Tidak ada perubahan data atau
hak akses. KPI, dashboard manajemen dan pertukaran manual tersedia di Lainnya →
Fitur tambahan; simulasi biaya sementara disembunyikan, skema/penetapan gaji dan
Payroll Aktual tetap tersedia. Konstanta `HR_LIGHT_MODE` dapat dikembalikan ke
`false` untuk tampilan lengkap. Pengujian mengukur pembacaan tab yang dihindari,
bukan waktu respons produksi; kecepatan aktual juga bergantung pada jaringan dan
Apps Script.

### Persiapan modul HR
Penyimpanan dokumen disiapkan pemilik proyek dengan fungsi setupHRDocumentStorage yang sudah ada, tanpa memperluas izin. Status koneksi terlihat pada Dokumen. Jika belum ada shift, jenis cuti/izin atau penetapan penghasilan, tombol utama membuka pengaturan yang relevan. Tidak ada data dummy, pengaturan gaji, shift, kuota, atau evaluasi yang dibuat otomatis. Pengaturan dan data tetap dimuat saat menu dibuka.

### Bukti absensi selfie bertimestamp dan lokasi otomatis
- Kebijakan baru awalnya **nonaktif** (tidak mengubah cara absensi pegawai yang sedang berjalan).
- Admin HR dapat mengaktifkan/nonaktifkan melalui **Absensi & Shift → Selfie absensi bertimestamp**. Aktivasi memerlukan folder dokumen HR privat yang sudah disiapkan; HR non-Admin dapat membaca bukti tetapi tidak mengubah kebijakan.
- Saat aktif, akun pegawai terhubung dengan NIP, jadwal yang sudah ditetapkan, dan sesi sah wajib mengambil selfie melalui kamera untuk check-in maupun check-out. Saat menekan Ambil foto, lokasi otomatis diambil (akurasi maksimal 100 meter), waktu WIB diberikan oleh server, dan keduanya tercetak pada foto. Server menandatangani waktu/lokasi terhadap akun, pegawai, shift, dan tindakan, dengan masa berlaku lima menit. Waktu absensi tetap berasal dari server WIB pada saat penyimpanan. Tidak ada form GPS terpisah, kamera dihentikan setelah pengambilan/batal, dan tidak ada pelacakan kontinu.
- Lokasi fleksibel untuk petugas lapangan; koordinat/akurasi dan foto dengan watermark hanya menjadi bukti peninjauan HR, bukan pembuktian anti-spoofing, geofence atau pengenalan wajah. Jika perangkat tidak mendukung atau izin ditolak, gunakan alur koreksi/manual HR yang sudah tersedia.
- Bukti privat disimpan pada folder HR yang sudah ada, dan metadata append-only di tab baru HR_BuktiAbsensi (dibuat saat pertama kali diperlukan); tidak ada perubahan pada kolom absensi lama. API baca bukti memeriksa peran ADMIN/HR, tidak mengirim ID file Drive, memuat selfie hanya ketika diminta, dan hanya menampilkan bukti yang terkait dengan catatan absensi berhasil. Koreksi jam berikutnya tidak mengubah bukti historis.
- Perlu kebijakan retensi internal oleh perusahaan sebelum pengumpulan rutin. Tidak ada penghapusan otomatis foto atau lokasi. Uji kamera/GPS pada perangkat nyata dan akun pilot sebelum pemberlakuan ke seluruh pegawai.

### Jam kerja reguler (tanpa shift)

HR/Admin dapat membuka **Absensi & Shift → Jam kerja reguler → Siapkan/Atur**, menetapkan hari, jam masuk/pulang WIB (satu hari, bukan lintas tengah malam), toleransi opsional, dan pegawai yang menggunakan jadwal tersebut. Tidak ada jadwal default: fitur nonaktif sampai disimpan. Pilihan semua pegawai tersedia secara eksplisit; pegawai baru tidak otomatis dimasukkan. Jadwal shift/manual yang sudah tercatat pada tanggal tersebut selalu diprioritaskan. Pengaturan berlaku mulai tanggal simpan WIB, dengan revisi audit terpisah di tab HR_JamReguler yang dibuat saat pengaturan pertama disimpan. Hari libur khusus tidak dibuat otomatis.

Portal karyawan hanya menampilkan jadwal reguler virtual untuk hari ini; baca jadwal tidak membuat baris absensi atau mencatat ketidakhadiran. Check-in dengan waktu server (dan selfie bertimestamp jika kebijakan aktif) membuat catatan aktual dengan snapshot jadwal; check-out tetap dapat dilakukan sesuai snapshot walaupun kebijakan diubah. Histori absensi, penghitungan gaji dan hak akses tidak diubah. HR dapat memilih jadwal reguler ketika mencatat kehadiran secara manual sesuai pengaturan efektif; jadwal shift tetap tersedia untuk kebutuhan khusus.
