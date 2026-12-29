// Private employee profiles and managed document storage.
const HR_UPLOAD_MAX_BYTES_=2*1024*1024;
const HR_PROFILE_HEADERS_=['ID','PEGAWAI_ID','ALAMAT','KONTAK_DARURAT_NAMA','KONTAK_DARURAT_HUBUNGAN','KONTAK_DARURAT_TELEPON','JENIS_KONTRAK','REVISI','DIUBAH_PADA'];
const HR_UPLOAD_HEADERS_=['ID','REQUEST_ID','FINGERPRINT','PEGAWAI_ID','NAMA','JENIS','DRIVE_FILE_ID','MIME_TYPE','UKURAN_BYTES','NAMA_FILE','STATUS','DIBUAT_PADA','AKTOR'];
function hrEnsureColumns_(name,base,extra){
 const ss=hrBook_();let sh=ss.getSheetByName(name);if(!sh){sh=ss.insertSheet(name);sh.appendRow(base.concat(extra));sh.setFrozenRows(1);return sh;}
 if(!sh.getLastRow()){sh.appendRow(base.concat(extra));return sh;}
 const header=sh.getRange(1,1,1,sh.getLastColumn()).getValues()[0];
 if(JSON.stringify(header)!==JSON.stringify(base)&&JSON.stringify(header)!==JSON.stringify(base.concat(extra)))throw Error('HEADER_TIDAK_SESUAI');
 if(extra.length&&header.length===base.length)sh.getRange(1,base.length+1,1,extra.length).setValues([extra]);return sh;
}
function hrEnsureProfile_(){return hrEnsureColumns_('HR_Profil',HR_PROFILE_HEADERS_,[]);}
function hrPhone_(value){if(value===undefined||value===null||value==='')return '';if(typeof value!=='string')throw Error('TELEPON_TIDAK_VALID');const s=value.trim();if(!s)return '';if(s.length>40||!/^\+?[0-9 ()\-.]+$/.test(s))throw Error('TELEPON_TIDAK_VALID');return "'"+s;}
// Stable relationship type IDs preserve legacy profile/contract references. Defaults
// are virtual until the first master edit, so bootstrap does not mutate Sheets.
const HR_KIND_HEADERS_=['ID','NAMA','AKTIF','REVISI'];
function hrKindDefaults_(){return [['PKWT','PKWT / Kontrak'],['PKWTT','PKWTT / Tetap'],['MAGANG','Magang'],['FREELANCE','Freelance'],['LAINNYA','Lainnya']].map(([ID,NAMA])=>({ID,NAMA,AKTIF:true,REVISI:0}));}
function hrKindRows_(){const rows=hrRows_('HR_JenisHubunganKerja');return rows.length?rows:hrKindDefaults_();}
function hrKindLabel_(id,kinds){return kinds.find(k=>k.ID===id)?.NAMA||'Belum ditetapkan';}
function hrKindInput_(value,previous,kinds){const id=hrText_(value||'',30);if(!id)return '';if(id===previous)return id;if(!kinds.some(k=>k.ID===id&&k.AKTIF===true))throw Error('JENIS_KONTRAK_TIDAK_VALID');return id;}
function hrKindSave_(p,actor){
 const kinds=hrKindRows_(),name=hrText_(p.NAMA,80);if(!name)throw Error('NAMA_WAJIB');
 if(typeof p.AKTIF!=='boolean')throw Error('DATA_TIDAK_VALID');
 const old=p.ID?kinds.find(k=>k.ID===p.ID):null;if(p.ID&&!old)throw Error('JENIS_KONTRAK_TIDAK_VALID');
 if(old&&Number(p.REVISI)!==Number(old.REVISI))throw Error('DATA_BERUBAH_MUAT_ULANG');
 if(kinds.some(k=>k.ID!==p.ID&&String(k.NAMA).trim().toLowerCase()===name.toLowerCase()))throw Error('NAMA_SUDAH_ADA');
 const id=old?old.ID:'JHK-'+Utilities.getUuid().replace(/-/g,'').slice(0,24);
 let sh=hrBook_().getSheetByName('HR_JenisHubunganKerja');
 if(!sh)sh=hrBook_().insertSheet('HR_JenisHubunganKerja');
 if(!sh.getLastRow()){const rows=[HR_KIND_HEADERS_,...hrKindDefaults_().map(k=>HR_KIND_HEADERS_.map(h=>k[h]))];sh.getRange(1,1,rows.length,HR_KIND_HEADERS_.length).setValues(rows);sh.setFrozenRows(1);}
 else if(JSON.stringify(sh.getRange(1,1,1,sh.getLastColumn()).getValues()[0])!==JSON.stringify(HR_KIND_HEADERS_))throw Error('HEADER_TIDAK_SESUAI');
 hrUpsert_('HR_JenisHubunganKerja',{ID:id,NAMA:name,AKTIF:p.AKTIF,REVISI:old?.REVISI||0});
 hrBook_().getSheetByName('HR_Audit').appendRow([new Date().toISOString(),actor,'SAVE_RELATIONSHIP_KIND',id]);return {ok:true,id};
}
function hrProfileInput_(input,old,kinds=hrKindRows_()){if(input===undefined)input=old||{};if(!input||typeof input!=='object'||Array.isArray(input))throw Error('PROFIL_TIDAK_VALID');const kind=hrKindInput_(input.JENIS_KONTRAK,old?.JENIS_KONTRAK,kinds);return {ALAMAT:hrText_(input.ALAMAT||'',1000),KONTAK_DARURAT_NAMA:hrText_(input.KONTAK_DARURAT_NAMA||'',120),KONTAK_DARURAT_HUBUNGAN:hrText_(input.KONTAK_DARURAT_HUBUNGAN||'',60),KONTAK_DARURAT_TELEPON:hrPhone_(input.KONTAK_DARURAT_TELEPON||''),JENIS_KONTRAK:kind};}
function hrProfileEmployees_(){const profiles=new Map();for(const p of hrRows_('HR_Profil'))if(!profiles.has(p.PEGAWAI_ID))profiles.set(p.PEGAWAI_ID,p);return hrRows_('HR_Pegawai').map(e=>({...e,PROFIL:profiles.get(e.ID)||{}}));}
function hrDocumentList_(){const uploads=new Map();for(const u of hrRows_('HR_Unggahan')){const key=JSON.stringify([u.ID,u.DRIVE_FILE_ID]);if(u.STATUS==='SIAP'&&!uploads.has(key))uploads.set(key,u);}return hrRows_('HR_Dokumen').map(d=>{const u=uploads.get(JSON.stringify([d.ID,d.DRIVE_FILE_ID]));return {...d,MANAGED_UPLOAD:!!u,...(u?{MIME_TYPE:u.MIME_TYPE,UKURAN_BYTES:Number(u.UKURAN_BYTES),NAMA_FILE:u.NAMA_FILE}:{})};});}
// Company-specific requirements are configured by HR; no mandatory document list is assumed.
const HR_DOCUMENT_REQUIREMENT_HEADERS_=['ID','NAMA','WAJIB','PERLU_TANGGAL','AKTIF','REVISI'];
function hrDocumentRequirementSave_(p,actor){
 const id=p.ID||Utilities.getUuid();if(p.ID&&!/^[\w-]{1,80}$/.test(p.ID))throw Error('ID_TIDAK_VALID');
 const name=hrText_(p.NAMA,80);if(!name)throw Error('NAMA_WAJIB');
 if(typeof p.WAJIB!=='boolean'||typeof p.PERLU_TANGGAL!=='boolean'||typeof p.AKTIF!=='boolean')throw Error('DATA_TIDAK_VALID');
 const rows=hrRows_('HR_PersyaratanDokumen');if(p.ID&&!rows.some(r=>r.ID===id))throw Error('PERSYARATAN_TIDAK_DITEMUKAN');
 if(rows.some(r=>r.ID!==id&&String(r.NAMA).trim().toLowerCase()===name.toLowerCase()))throw Error('NAMA_SUDAH_ADA');
 hrEnsureColumns_('HR_PersyaratanDokumen',HR_DOCUMENT_REQUIREMENT_HEADERS_,[]);
 hrUpsert_('HR_PersyaratanDokumen',{ID:id,NAMA:name,WAJIB:p.WAJIB,PERLU_TANGGAL:p.PERLU_TANGGAL,AKTIF:p.AKTIF,REVISI:p.REVISI||0});
 hrBook_().getSheetByName('HR_Audit').appendRow([new Date().toISOString(),actor,'SAVE_DOCUMENT_REQUIREMENT',id]);
 return {ok:true,id};
}
function hrDocumentExpirySave_(p,actor){
 if(typeof p.ID!=='string'||!/^[\w-]{1,80}$/.test(p.ID))throw Error('ID_TIDAK_VALID');
 const old=hrRows_('HR_Dokumen').find(d=>d.ID===p.ID);if(!old)throw Error('DOKUMEN_TIDAK_DITEMUKAN');
 if(typeof p.BERLAKU_SAMPAI!=='string'||typeof p.EXPECTED_BERLAKU_SAMPAI!=='string')throw Error('DATA_TIDAK_VALID');
 const expiry=hrDate_(p.BERLAKU_SAMPAI),expected=hrDate_(p.EXPECTED_BERLAKU_SAMPAI),current=old.BERLAKU_SAMPAI||'';
 if(current===expiry)return {ok:true,id:p.ID,duplicate:true};
 if(current!==expected)throw Error('DATA_BERUBAH_MUAT_ULANG');
 hrEnsureColumns_('HR_Dokumen',HR_DOCUMENT_BASE_HEADERS_,['BERLAKU_SAMPAI']);
 hrUpsert_('HR_Dokumen',{ID:p.ID,BERLAKU_SAMPAI:expiry});
 hrBook_().getSheetByName('HR_Audit').appendRow([new Date().toISOString(),actor,'UPDATE_DOCUMENT_EXPIRY',p.ID]);
 return {ok:true,id:p.ID};
}
function hrPrivateFolder_(){
 const id=PropertiesService.getScriptProperties().getProperty('HR_DOCS_FOLDER_ID');if(!id)throw Error('PENYIMPANAN_HR_BELUM_DISIAPKAN');
 try{const folder=DriveApp.getFolderById(id);if(folder.isTrashed()||folder.getSharingAccess()!==DriveApp.Access.PRIVATE||folder.getEditors().length||folder.getViewers().length)throw Error('FOLDER_HR_HARUS_PRIVAT');return folder;}catch(e){if(e.message==='FOLDER_HR_HARUS_PRIVAT')throw e;throw Error('AKSES_DRIVE_BELUM_SIAP');}
}
function setupHRDocumentStorage(){
 hrOwner_();const lock=LockService.getScriptLock();lock.waitLock(30000);try{const props=PropertiesService.getScriptProperties();if(!props.getProperty('HR_DOCS_FOLDER_ID')){const folder=DriveApp.createFolder('BCI HR - Dokumen Pegawai');folder.setSharing(DriveApp.Access.PRIVATE,DriveApp.Permission.NONE);props.setProperty('HR_DOCS_FOLDER_ID',folder.getId());}hrPrivateFolder_();hrEnsureProfile_();hrEnsureColumns_('HR_Unggahan',HR_UPLOAD_HEADERS_,[]);console.log('Penyimpanan dokumen HR privat siap. Data lama tetap tersimpan.');}finally{lock.releaseLock();}
}
function hrDocumentBytes_(encoded,mime){
 if(typeof encoded!=='string'||!encoded.length||encoded.length>Math.ceil(HR_UPLOAD_MAX_BYTES_/3)*4||!(/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/).test(encoded))throw Error('BERKAS_TIDAK_VALID');
 const bytes=Utilities.base64Decode(encoded);if(!bytes.length||bytes.length>HR_UPLOAD_MAX_BYTES_)throw Error('BERKAS_MAKSIMAL_DUA_MB');const b=i=>(bytes[i]+256)%256;
 const pdf=mime==='application/pdf'&&[37,80,68,70,45].every((v,i)=>b(i)===v),png=mime==='image/png'&&[137,80,78,71,13,10,26,10].every((v,i)=>b(i)===v),jpg=mime==='image/jpeg'&&b(0)===255&&b(1)===216&&b(2)===255;
 if(!pdf&&!png&&!jpg)throw Error('GUNAKAN_PDF_JPG_PNG');return bytes;
}
function hrManagedUpload_(p,actor){
 if(!/^[a-f0-9-]{20,80}$/.test(p.requestId||''))throw Error('REQUEST_ID_TIDAK_VALID');if(!hrRows_('HR_Pegawai').some(e=>e.ID===p.PEGAWAI_ID))throw Error('PILIH_PEGAWAI');
 const expiry=hrDate_(p.BERLAKU_SAMPAI),name=hrText_(p.NAMA,160),kind=hrText_(p.JENIS,80);if(!name||!kind)throw Error('LENGKAPI_DOKUMEN');const original=hrText_(p.fileName,160);if(!original||/[\\/\u0000-\u001f]/.test(original))throw Error('NAMA_BERKAS_TIDAK_VALID');
 const bytes=hrDocumentBytes_(p.base64,p.mime),digest=Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,bytes)),fingerprint=JSON.stringify([actor,p.PEGAWAI_ID,name,kind,original,p.mime,digest,...(expiry?[expiry]:[])]);
 const folder=hrPrivateFolder_();hrEnsureColumns_('HR_Dokumen',HR_DOCUMENT_BASE_HEADERS_,['BERLAKU_SAMPAI']);hrEnsureColumns_('HR_Unggahan',HR_UPLOAD_HEADERS_,[]);let record=hrRows_('HR_Unggahan').find(r=>r.REQUEST_ID===p.requestId);
 if(record&&record.FINGERPRINT!==fingerprint)throw Error('REQUEST_CONFLICT');if(record&&record.STATUS==='SIAP')return {ok:true,id:record.ID,duplicate:true};
 if(!record){record={ID:Utilities.getUuid(),REQUEST_ID:p.requestId,FINGERPRINT:fingerprint,PEGAWAI_ID:p.PEGAWAI_ID,NAMA:name,JENIS:kind,MIME_TYPE:p.mime,UKURAN_BYTES:bytes.length,NAMA_FILE:original,STATUS:'MENUNGGU',DIBUAT_PADA:new Date().toISOString(),AKTOR:actor};hrUpsert_('HR_Unggahan',record);}
 const storedName='HR-'+p.requestId+'-'+original;let file;
 try{if(record.DRIVE_FILE_ID)file=DriveApp.getFileById(record.DRIVE_FILE_ID);else{const matches=folder.getFilesByName(storedName);file=matches.hasNext()?matches.next():folder.createFile(Utilities.newBlob(bytes,p.mime,storedName));}if(file.isTrashed())throw Error('BERKAS_HR_TIDAK_TERSEDIA');const parents=file.getParents();let inFolder=false;while(parents.hasNext())if(parents.next().getId()===folder.getId())inFolder=true;if(!inFolder||file.getSharingAccess()!==DriveApp.Access.PRIVATE||file.getEditors().length||file.getViewers().length)throw Error('BERKAS_HR_HARUS_PRIVAT');}catch(e){if(/^(BERKAS_HR_)/.test(e.message))throw e;throw Error('UNGGAH_DRIVE_BELUM_BERHASIL');}
 record.DRIVE_FILE_ID=file.getId();hrUpsert_('HR_Unggahan',record);
 hrUpsert_('HR_Dokumen',{ID:record.ID,PEGAWAI_ID:record.PEGAWAI_ID,NAMA:name,JENIS:kind,DRIVE_FILE_ID:record.DRIVE_FILE_ID,DIBUAT_PADA:record.DIBUAT_PADA,BERLAKU_SAMPAI:expiry});record.STATUS='SIAP';hrUpsert_('HR_Unggahan',record);
 hrBook_().getSheetByName('HR_Audit').appendRow([new Date().toISOString(),actor,'UPLOAD_DOCUMENT',record.ID]);return {ok:true,id:record.ID};
}
function hrDownloadDocument_(p){
 const upload=hrRows_('HR_Unggahan').find(r=>r.ID===p.ID&&r.STATUS==='SIAP');if(!upload||!hrRows_('HR_Dokumen').some(d=>d.ID===p.ID&&d.DRIVE_FILE_ID===upload.DRIVE_FILE_ID))throw Error('DOKUMEN_TIDAK_DITEMUKAN');const folder=hrPrivateFolder_();let file;try{file=DriveApp.getFileById(upload.DRIVE_FILE_ID);}catch{throw Error('BERKAS_HR_TIDAK_TERSEDIA');}const parents=file.getParents();let inFolder=false;while(parents.hasNext())if(parents.next().getId()===folder.getId())inFolder=true;if(!inFolder||file.isTrashed())throw Error('BERKAS_HR_TIDAK_TERSEDIA');if(file.getSharingAccess()!==DriveApp.Access.PRIVATE||file.getEditors().length||file.getViewers().length)throw Error('BERKAS_HR_HARUS_PRIVAT');if(file.getSize()>HR_UPLOAD_MAX_BYTES_)throw Error('BERKAS_MAKSIMAL_DUA_MB');const bytes=file.getBlob().getBytes();hrDocumentBytes_(Utilities.base64Encode(bytes),upload.MIME_TYPE);return {base64:Utilities.base64Encode(bytes),mime:upload.MIME_TYPE,name:upload.NAMA_FILE};
}
