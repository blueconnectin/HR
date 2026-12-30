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

// Employee photos are separate from document history and private Drive IDs are
// never returned. One append-only revision per successful change, permitting
// optimistic concurrency and idempotent retries without replacing employee data.
const HR_PHOTO_HEADERS_=['ID','PEGAWAI_ID','VERSI','REQUEST_ID','FINGERPRINT','DRIVE_FILE_ID','MIME_TYPE','AKTOR','DIUBAH_PADA'];
const HR_PHOTO_MAX_BYTES_=128*1024;
function hrPhotoId_(id){if(typeof id!=='string'||!/^[\w-]{1,80}$/.test(id))throw Error('ID_TIDAK_VALID');return id;}
function hrPhotoBytes_(encoded,mime){
 if(typeof encoded!=='string'||!encoded.length||encoded.length>Math.ceil(HR_PHOTO_MAX_BYTES_/3)*4||!(/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/).test(encoded))throw Error('FOTO_TIDAK_VALID');
 const bytes=Utilities.base64Decode(encoded),len=bytes.length,b=i=>(bytes[i]+256)%256,m=(at,seq)=>seq.every((v,i)=>b(at+i)===v),ascii=(at,s)=>m(at,[...s].map(x=>x.charCodeAt(0)));
 if(len>HR_PHOTO_MAX_BYTES_)throw Error('FOTO_MAKSIMAL');
 // Canonical payload, recognized image container headers and terminating marker.
 if(len<16||Utilities.base64Encode(bytes)!==encoded)throw Error('FOTO_TIDAK_VALID');
 let jpg=mime==='image/jpeg'&&m(0,[255,216,255])&&m(len-2,[255,217]);
 if(jpg){let at=2,frame=false,scan=false;while(at+3<len-2){if(b(at++)!==255)break;while(b(at)===255&&at<len-2)at++;const marker=b(at++),n=b(at)*256+b(at+1);if(n<2||at+n>len-2)break;
  if([192,193,194].includes(marker)&&n>=8){const height=b(at+3)*256+b(at+4),width=b(at+5)*256+b(at+6);frame=width>0&&height>0&&width<=2048&&height<=2048;}
  if(marker===218){scan=at+n<len-2;break;}at+=n;
 }jpg=frame&&scan;}
 const pngNum=at=>b(at)*16777216+b(at+1)*65536+b(at+2)*256+b(at+3),pngSize=pngNum(16)>0&&pngNum(16)<=2048&&pngNum(20)>0&&pngNum(20)<=2048;
 const png=mime==='image/png'&&len>=45&&m(0,[137,80,78,71,13,10,26,10,0,0,0,13])&&ascii(12,'IHDR')&&pngSize&&m(len-12,[0,0,0,0,73,69,78,68,174,66,96,130]);
 let webp=mime==='image/webp'&&len>=30&&ascii(0,'RIFF')&&ascii(8,'WEBP')&&(b(4)+b(5)*256+b(6)*65536+b(7)*16777216===len-8);
 if(webp){let width=0,height=0,frame=false;for(let at=12;at+8<=len;){const n=b(at+4)+b(at+5)*256+b(at+6)*65536+b(at+7)*16777216,start=at+8,end=start+n;if(end>len){width=height=0;break;}
  if(ascii(at,'VP8X')&&n===10){if(b(start)&2){width=height=0;break;}width=1+b(start+4)+b(start+5)*256+b(start+6)*65536;height=1+b(start+7)+b(start+8)*256+b(start+9)*65536;}
  if(ascii(at,'VP8 ')&&n>=10&&m(start+3,[157,1,42])){frame=true;if(!width){width=(b(start+6)+b(start+7)*256)&16383;height=(b(start+8)+b(start+9)*256)&16383;}}
  if(ascii(at,'VP8L')&&n>=5&&b(start)===47){frame=true;if(!width){width=1+b(start+1)+(b(start+2)&63)*256;height=1+(b(start+2)>>6)+b(start+3)*4+(b(start+4)&15)*1024;}}
  at=end+(n%2);
 }webp=frame&&width>0&&height>0&&width<=2048&&height<=2048;}
 if(!jpg&&!png&&!webp)throw Error('FOTO_TIDAK_VALID');return bytes;
}
function hrPhotoDigest_(bytes){return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,bytes));}
function hrPhotoPrivateFile_(file,folder){
 if(file.isTrashed())throw Error('BERKAS_HR_TIDAK_TERSEDIA');
 const parents=file.getParents();let count=0,match=false;while(parents.hasNext()){count++;if(parents.next().getId()===folder.getId())match=true;}
 if(!match||count!==1||file.getSharingAccess()!==DriveApp.Access.PRIVATE||file.getEditors().length||file.getViewers().length)throw Error('BERKAS_HR_HARUS_PRIVAT');
 if(file.getSize()>HR_PHOTO_MAX_BYTES_)throw Error('FOTO_MAKSIMAL');
}
function hrPhotoLatest_(rows){const latest=new Map();for(const r of rows){const prior=latest.get(r.PEGAWAI_ID);if(!prior||Number(r.VERSI)>Number(prior.VERSI))latest.set(r.PEGAWAI_ID,r);}return latest;}
function hrPhotoDispatch_(p,who){
 const lock=LockService.getScriptLock();lock.waitLock(30000);
 try{
  hrTxnRecover_();
  // Session is validated again under lock so revocation cannot race photo access.
  who=hrAuthSession_(p.sessionToken);const staff=['ADMIN','HR'].includes(who.role),read=p.action==='employeePhotoRead';
  if(!staff&&(!read||!hrAuthPortalRole_(who.role)||!who.employeeId))throw Error('ADMIN_REQUIRED');
  if(read){
   const requested=p.own===true&&!staff?[who.employeeId]:p.ids;
   if(!Array.isArray(requested)||!requested.length||requested.length>10||new Set(requested).size!==requested.length)throw Error('DATA_TIDAK_VALID');
   const ids=requested.map(hrPhotoId_);if(!staff&&ids.some(id=>id!==who.employeeId))throw Error('ADMIN_REQUIRED');
   const employees=new Map(hrRows_('HR_Pegawai').map(e=>[e.ID,e]));
   if(ids.some(id=>!employees.has(id)))throw Error('PILIH_PEGAWAI');
   if(!staff&&(employees.get(who.employeeId).AKTIF===false||employees.get(who.employeeId).DIARSIPKAN_PADA))throw Error('AUTH_REQUIRED');
   const latest=hrPhotoLatest_(hrRows_('HR_FotoProfil'));let folder;
   return {photos:ids.map(id=>{
    const row=latest.get(id);if(!row||!row.DRIVE_FILE_ID)return {id,version:Number(row?.VERSI||0)};
    folder=folder||hrPrivateFolder_();const file=DriveApp.getFileById(row.DRIVE_FILE_ID);hrPhotoPrivateFile_(file,folder);
    const base64=Utilities.base64Encode(file.getBlob().getBytes());hrPhotoBytes_(base64,row.MIME_TYPE);
    return {id,version:Number(row.VERSI),base64,mime:row.MIME_TYPE};
   })};
  }
  if(!['employeePhotoSave','employeePhotoRemove'].includes(p.action))throw Error('AKSI_TIDAK_VALID');
  const id=hrPhotoId_(p.ID),employee=hrRows_('HR_Pegawai').find(e=>e.ID===id);if(!employee||employee.DIARSIPKAN_PADA)throw Error('PILIH_PEGAWAI');
  if(!Number.isSafeInteger(p.expectedVersion)||p.expectedVersion<0||typeof p.requestId!=='string'||!/^[a-f0-9-]{20,80}$/.test(p.requestId))throw Error('DATA_TIDAK_VALID');
  const save=p.action==='employeePhotoSave',bytes=save?hrPhotoBytes_(p.base64,p.mime):null;
  const digest=save?hrPhotoDigest_(bytes):'',fp=JSON.stringify([p.action,who.email,id,p.expectedVersion,save?p.mime:'',digest]);
  const rows=hrRows_('HR_FotoProfil'),old=hrPhotoLatest_(rows).get(id),version=Number(old?.VERSI||0);
  const duplicate=rows.find(r=>r.REQUEST_ID===p.requestId);
  if(duplicate){if(duplicate.FINGERPRINT!==fp)throw Error('REQUEST_CONFLICT');if(duplicate.VERSI!==version)throw Error('DATA_BERUBAH_MUAT_ULANG');return {ok:true,id,version};}
  if(version!==p.expectedVersion)throw Error('DATA_BERUBAH_MUAT_ULANG');
  let fileId='';
  if(save){
   const folder=hrPrivateFolder_(),name='HR-PROFIL-'+p.requestId;const found=folder.getFilesByName(name);let file;
   if(found.hasNext()){file=found.next();if(found.hasNext())throw Error('REQUEST_CONFLICT');hrPhotoPrivateFile_(file,folder);if(hrPhotoDigest_(file.getBlob().getBytes())!==digest)throw Error('REQUEST_CONFLICT');}
   else{file=folder.createFile(Utilities.newBlob(bytes,p.mime,name));hrPhotoPrivateFile_(file,folder);}
   fileId=file.getId();
  }
  const sh=hrEnsureColumns_('HR_FotoProfil',HR_PHOTO_HEADERS_,[]);
  sh.appendRow([Utilities.getUuid(),id,version+1,p.requestId,fp,fileId,save?p.mime:'',who.email,new Date().toISOString()]);
  // Do not trash historical private files automatically. Revoked/old photo versions
  // are inaccessible through this endpoint and can be recovered by the Drive owner.
  try{hrAuthAudit_(who.email,save?'SAVE_PROFILE_PHOTO':'REMOVE_PROFILE_PHOTO',id);}catch(e){console.log('HR profile photo audit write unavailable');}
  return {ok:true,id,version:version+1};
 }finally{lock.releaseLock();}
}
