// BLUECONNECT_HR_MANAGED_V1
// Foundation only. No public employee endpoints or sample employee records.
function hrOwner_() {
  const active=Session.getActiveUser().getEmail();
  const owner=Session.getEffectiveUser().getEmail();
  if(!active || active!==owner) throw new Error('OWNER_REQUIRED');
}
// Apps Script isolates requests; reset the cached handle at the request boundary.
let hrBookScope_=null;
function hrWithBook_(fn){const previous=hrBookScope_;hrBookScope_={book:null};try{return fn();}finally{hrBookScope_=previous;}}
function hrBook_() {
  if(hrBookScope_&&hrBookScope_.book)return hrBookScope_.book;
  const id=PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if(!id) throw new Error('Atur Script Property SPREADSHEET_ID terlebih dahulu.');
  const book=SpreadsheetApp.openById(id);
  if(hrBookScope_)hrBookScope_.book=book;
  return book;
}
function testHRConnection() {
  hrOwner_();
  hrBook_().getSheets();
  console.log('Koneksi Spreadsheet HR berhasil. Tidak ada data yang diubah.');
}
const HR_EMPLOYEE_BASE_HEADERS_=['ID','NIP','NAMA','EMAIL','TELEPON','DIVISI_ID','JABATAN_ID','STATUS_ID','TANGGAL_MASUK','AKTIF','REVISI','DIBUAT_PADA','DIUBAH_PADA'];
const HR_DOCUMENT_BASE_HEADERS_=['ID','PEGAWAI_ID','NAMA','JENIS','DRIVE_FILE_ID','DIBUAT_PADA'];
function setupHR() {
  hrOwner_();
  const lock=LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const ss=hrBook_();
    const schema={
      HR_Pegawai:HR_EMPLOYEE_BASE_HEADERS_,
      HR_Divisi:['ID','NAMA','AKTIF','REVISI'],
      HR_Jabatan:['ID','NAMA','AKTIF','REVISI'],
      HR_Status:['ID','NAMA','AKTIF','REVISI'],
      HR_Dokumen:HR_DOCUMENT_BASE_HEADERS_,
      HR_Audit:['WAKTU','AKTOR','AKSI','TARGET']
    };
    // Validate all existing managed headers before creating anything.
    Object.keys(schema).forEach(name=>{
      const sh=ss.getSheetByName(name);
      if(sh && sh.getLastRow()>0){
        const headers=sh.getRange(1,1,1,Math.max(sh.getLastColumn(),schema[name].length)).getValues()[0];
        const extras={HR_Audit:['REQUEST_ID'],HR_Pegawai:['ATASAN_ID'],HR_Dokumen:['BERLAKU_SAMPAI']};
        if(JSON.stringify(headers)!==JSON.stringify(schema[name])&&JSON.stringify(headers)!==JSON.stringify(schema[name].concat(extras[name]||[]))&&!(name==='HR_Pegawai'&&JSON.stringify(headers)===JSON.stringify(schema[name].concat(['ATASAN_ID','DIARSIPKAN_PADA'])))) throw new Error('HEADER_TIDAK_SESUAI: '+name);
      }
    });
    Object.keys(schema).forEach(name=>{
      const sh=ss.getSheetByName(name)||ss.insertSheet(name);
      if(sh.getLastRow()===0) sh.getRange(1,1,1,schema[name].length).setValues([schema[name]]);
      sh.setFrozenRows(1);
    });
    console.log('Struktur HR siap. Tidak ada data pegawai contoh yang ditambahkan.');
  } finally {lock.releaseLock();}
}
