// Evidence is collected only when the employee explicitly submits a clock action.
// Separate private metadata from attendance history; never expose Drive IDs or
// evidence belonging to another employee. Browser coordinates are NOT proof of
// device integrity or identity; HR can manually review the captured evidence.
const HR_ATTENDANCE_EVIDENCE_HEADERS_=['REQUEST_ID','PEGAWAI_ID','TANGGAL','JENIS','FINGERPRINT','LAT','LNG','AKURASI_M','DIAMBIL_PADA','SELFIE_PADA','DRIVE_FILE_ID','MIME_TYPE','DIGEST','DICATAT_PADA'];
const HR_ATTENDANCE_MAX_ACCURACY_=100;
function hrAttendanceEvidencePolicy_(){return {enabled:PropertiesService.getScriptProperties().getProperty('HR_ATTENDANCE_EVIDENCE_ENABLED')==='true',maxAccuracy:HR_ATTENDANCE_MAX_ACCURACY_};}
function hrAttendanceEvidencePolicySave_(p,who){
 if(who.role!=='ADMIN')throw Error('ADMIN_REQUIRED');
 if(typeof p.enabled!=='boolean')throw Error('DATA_TIDAK_VALID');
 if(p.enabled)hrPrivateFolder_();
 PropertiesService.getScriptProperties().setProperty('HR_ATTENDANCE_EVIDENCE_ENABLED',String(p.enabled));
 hrAuthAudit_(who.email,'ATTENDANCE_EVIDENCE_POLICY',p.enabled?'ENABLED':'DISABLED');
 return hrAttendanceEvidencePolicy_();
}
// The stamp is issued by the server immediately before the camera snapshot.
// Signed location and time are bound to this employee, account, shift and action.
function hrAttendanceEvidenceLocation_(e){
 if(!e||!Number.isFinite(e.lat)||e.lat< -90||e.lat>90||!Number.isFinite(e.lng)||e.lng< -180||e.lng>180||!Number.isFinite(e.accuracy)||e.accuracy<=0||e.accuracy>HR_ATTENDANCE_MAX_ACCURACY_)throw Error('LOKASI_ABSENSI_TIDAK_VALID');
 return {lat:Number(e.lat.toFixed(5)),lng:Number(e.lng.toFixed(5)),accuracy:Math.ceil(e.accuracy)};
}
function hrAttendanceStampProof_(p,employee,who,loc,issuedAt){
 return hrAuthDigest_('attendance-stamp-v1:'+JSON.stringify([employee.ID,who.uid,p.TANGGAL,p.kind,p.REVISI,loc.lat,loc.lng,loc.accuracy,issuedAt]));
}
function hrAttendanceStamp_(p,employee,who){
 if(!hrAttendanceEvidencePolicy_().enabled)throw Error('BUKTI_ABSENSI_NONAKTIF');
 const loc=hrAttendanceEvidenceLocation_(p.location),issuedAt=Date.now(),stamp=hrAttendanceStampProof_(p,employee,who,loc,issuedAt);
 const wib=new Date(issuedAt+7*3600000).toISOString().slice(0,19).replace('T',' ')+' WIB';
 return {...loc,issuedAt,stamp,wib};
}
function hrAttendanceEvidenceCandidate_(p,employee,who){
 if(!p.evidence)return null;
 const e=p.evidence;
 if(!e||typeof e!=='object'||Array.isArray(e))throw Error('BUKTI_ABSENSI_TIDAK_VALID');
 const loc=hrAttendanceEvidenceLocation_(e);
 if(!Number.isSafeInteger(e.issuedAt)||e.issuedAt<=0||typeof e.stamp!=='string'||!(/^[A-Za-z0-9_-]{43}$/).test(e.stamp)||!hrAuthEqual_(e.stamp,hrAttendanceStampProof_(p,employee,who,loc,e.issuedAt)))throw Error('STAMP_ABSENSI_TIDAK_VALID');
 if(e.mime!=='image/jpeg')throw Error('SELFIE_ABSENSI_TIDAK_VALID');
 const bytes=hrPhotoBytes_(e.base64,e.mime),digest=hrPhotoDigest_(bytes);
 return {...loc,issuedAt:e.issuedAt,stamp:e.stamp,mime:e.mime,bytes,digest};
}
function hrAttendanceEvidenceRows_(){return hrAttendanceTable_('HR_BuktiAbsensi',HR_ATTENDANCE_EVIDENCE_HEADERS_);}
function hrAttendanceEvidenceSave_(p,employee,candidate,fp){
 const prior=hrAttendanceEvidenceRows_().find(r=>r.REQUEST_ID===p.requestId);
 if(prior&&prior.FINGERPRINT!==fp)throw Error('REQUEST_CONFLICT');
 const folder=hrPrivateFolder_();
 if(prior){const file=DriveApp.getFileById(prior.DRIVE_FILE_ID);hrPhotoPrivateFile_(file,folder);if(hrPhotoDigest_(file.getBlob().getBytes())!==candidate.digest)throw Error('REQUEST_CONFLICT');return;}
 if(Date.now()-candidate.issuedAt>5*60000||candidate.issuedAt>Date.now())throw Error('STAMP_ABSENSI_KEDALUWARSA');
 const name='HR-ABSENSI-'+p.requestId,found=folder.getFilesByName(name);let file;
 if(found.hasNext()){file=found.next();if(found.hasNext())throw Error('REQUEST_CONFLICT');hrPhotoPrivateFile_(file,folder);if(hrPhotoDigest_(file.getBlob().getBytes())!==candidate.digest)throw Error('REQUEST_CONFLICT');}
 else{file=folder.createFile(Utilities.newBlob(candidate.bytes,candidate.mime,name));hrPhotoPrivateFile_(file,folder);}
 const row={REQUEST_ID:p.requestId,PEGAWAI_ID:employee.ID,TANGGAL:p.TANGGAL,JENIS:p.kind,FINGERPRINT:fp,LAT:candidate.lat,LNG:candidate.lng,AKURASI_M:candidate.accuracy,DIAMBIL_PADA:new Date(candidate.issuedAt).toISOString(),SELFIE_PADA:new Date(candidate.issuedAt).toISOString(),DRIVE_FILE_ID:file.getId(),MIME_TYPE:candidate.mime,DIGEST:candidate.digest,DICATAT_PADA:new Date().toISOString()};
 hrEnsureColumns_('HR_BuktiAbsensi',HR_ATTENDANCE_EVIDENCE_HEADERS_,[]).appendRow(HR_ATTENDANCE_EVIDENCE_HEADERS_.map(h=>row[h]));hrFlush_();
}
function hrAttendanceEvidenceRead_(p){
 const date=hrDate_(p.TANGGAL),id=hrPhotoId_(p.PEGAWAI_ID);if(!date)throw Error('DATA_TIDAK_VALID');
 const attendance=hrAttendanceTable_('HR_Absensi',HR_ATTENDANCE_HEADERS_).filter(r=>r.PEGAWAI_ID===id&&r.TANGGAL===date),byRequest=new Map(attendance.map(r=>[r.REQUEST_ID,r])),latest=hrAttendanceLatest_(attendance)[0];
 const evidence=hrAttendanceEvidenceRows_().filter(r=>r.PEGAWAI_ID===id&&r.TANGGAL===date&&byRequest.get(r.REQUEST_ID)?.FINGERPRINT===r.FINGERPRINT);
 // Read one photo at a time, on demand. A corrected time is explicitly marked.
 let folder;return {evidence:evidence.map(r=>{
  const entry=byRequest.get(r.REQUEST_ID),recorded=r.JENIS==='IN'?entry.MASUK:entry.PULANG,current=r.JENIS==='IN'?latest.MASUK:latest.PULANG;
  const out={id:r.REQUEST_ID,kind:r.JENIS,lat:r.LAT,lng:r.LNG,accuracy:r.AKURASI_M,stampTime:r.SELFIE_PADA,recorded,corrected:recorded!==current};
  if(p.photoId===r.REQUEST_ID){folder=folder||hrPrivateFolder_();const file=DriveApp.getFileById(r.DRIVE_FILE_ID);hrPhotoPrivateFile_(file,folder);const bytes=file.getBlob().getBytes();if(hrPhotoDigest_(bytes)!==r.DIGEST)throw Error('BUKTI_ABSENSI_TIDAK_VALID');out.base64=Utilities.base64Encode(bytes);out.mime=r.MIME_TYPE;}
  return out;
 })};
}
function hrAttendanceEvidenceDispatch_(p){
 const lock=LockService.getScriptLock();lock.waitLock(30000);try{
  const who=hrAuthSession_(p.sessionToken);
  if(!['ADMIN','HR'].includes(who.role))throw Error('ADMIN_REQUIRED');
  if(p.action==='attendanceEvidencePolicySave')return hrAttendanceEvidencePolicySave_(p,who);
  if(p.action==='attendanceEvidenceRead')return hrAttendanceEvidenceRead_(p);
  throw Error('AKSI_TIDAK_VALID');
 }finally{lock.releaseLock();}
}
