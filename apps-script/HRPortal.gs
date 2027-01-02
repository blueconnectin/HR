// Only restricted portal actions accept limited accounts. No employee IDs, roles,
// actor names, arbitrary clock times or approval identities are taken from clients.
function hrPortalNow_(){return new Date(Date.now()+7*3600000).toISOString().slice(0,16);}
function hrPortalDispatch_(p,includeUser=false){
 const lock=LockService.getScriptLock();lock.waitLock(30000);
 try{
  const initial=hrAuthSession_(p.sessionToken);if(!hrAuthPortalRole_(initial.role))throw Error('ADMIN_REQUIRED');
  if(!['portalRead','portalClock','portalClockStamp','portalLeaveRequest','portalLeaveDecision'].includes(p.action)||p.action==='portalLeaveDecision'&&initial.role!=='MANAGER')throw Error('ADMIN_REQUIRED');
  hrTxnRecover_();
  const context={},who=hrAuthSession_(p.sessionToken,context);if(!hrAuthPortalRole_(who.role)||p.action==='portalLeaveDecision'&&who.role!=='MANAGER')throw Error('ADMIN_REQUIRED');
  const employee=context.employee;if(!employee)throw Error('AUTH_REQUIRED');
  if(p.action==='portalRead'){const portal=hrPortalRead_(employee,who,p);return includeUser?{user:who,portal}:portal;}
  if(p.action==='portalClock')return hrPortalClock_(employee,who,p);
  if(p.action==='portalClockStamp'){hrPortalClockRecord_(employee,p,hrPortalNow_().slice(0,10));return hrAttendanceStamp_(p,employee,who);}
  if(p.action==='portalLeaveRequest')return hrLeaveRequestSave_({requestId:p.requestId,PEGAWAI_ID:employee.ID,JENIS_ID:p.JENIS_ID,JENIS_REVISI:p.JENIS_REVISI,MULAI_PADA:p.MULAI_PADA,SAMPAI_PADA:p.SAMPAI_PADA,HARI:p.HARI,CATATAN:p.CATATAN},who.email);
  return hrPortalDecision_(employee,who,p);
 }finally{lock.releaseLock();}
}
function hrPortalRead_(employee,who,p){
 const now=hrPortalNow_(),today=now.slice(0,10),from=new Date(Date.parse(today+'T00:00:00Z')-30*86400000).toISOString().slice(0,10);
 const year=p.year===undefined?Number(today.slice(0,4)):hrLeaveYear_(p.year);
 const masterName=(sheet,id)=>hrRows_(sheet).find(r=>r.ID===id)?.NAMA||'';
 const ownRows=hrAttendanceLatest_(hrAttendanceTable_('HR_Absensi',HR_ATTENDANCE_HEADERS_)).filter(r=>r.PEGAWAI_ID===employee.ID&&r.TANGGAL>=from&&r.TANGGAL<=today);
 if(!ownRows.some(r=>r.TANGGAL===today)){const virtual=hrRegularVirtual_(employee,today,today);if(virtual)ownRows.push(virtual);}
 const attendance=ownRows.map(r=>{
  const a=hrAttendancePublic_(r),overnight=r.SELESAI<r.MULAI;
  return {TANGGAL:a.TANGGAL,SHIFT_NAMA:a.SHIFT_NAMA,MULAI:a.MULAI,SELESAI:a.SELESAI,MASUK:a.MASUK,PULANG:a.PULANG,REVISI:a.REVISI,STATUS:a.STATUS,MENIT_HADIR:a.MENIT_HADIR,CAN_IN:r.TANGGAL===today&&!r.MASUK&&!r.PULANG,CAN_OUT:!!r.MASUK&&!r.PULANG&&(r.TANGGAL===today||overnight&&hrAttendanceNextDate_(r.TANGGAL)===today)};
 });
 const leave=hrLeaveRead_({year}),own=leave.records.filter(r=>r.PEGAWAI_ID===employee.ID).map(r=>({ID:r.ID,JENIS_NAMA:r.JENIS_NAMA,MULAI_PADA:r.MULAI_PADA,SAMPAI_PADA:r.SAMPAI_PADA,HARI:r.HARI,STATUS:r.STATUS,CATATAN:r.CATATAN,PEMBERI_KEPUTUSAN:r.PEMBERI_KEPUTUSAN,ALASAN_KEPUTUSAN:r.ALASAN_KEPUTUSAN}));
 const balances=leave.balances.filter(b=>b.PEGAWAI_ID===employee.ID).map(b=>({JENIS_NAMA:leave.types.find(t=>t.ID===b.JENIS_ID)?.NAMA||'Jenis tidak ditemukan',KUOTA:b.KUOTA,SISA:b.SISA,TERPAKAI:b.TERPAKAI,MENUNGGU:b.MENUNGGU}));
 const reports=who.role==='MANAGER'?new Map(hrRows_('HR_Pegawai').filter(e=>e.ID!==employee.ID&&e.ATASAN_ID===employee.ID&&e.AKTIF!==false).map(e=>[e.ID,e.NAMA])):new Map();
 const inbox=leave.records.filter(r=>r.STATUS==='PENDING'&&reports.has(r.PEGAWAI_ID)).map(r=>({ID:r.ID,PEGAWAI_NAMA:reports.get(r.PEGAWAI_ID),JENIS_NAMA:r.JENIS_NAMA,MULAI_PADA:r.MULAI_PADA,SAMPAI_PADA:r.SAMPAI_PADA,HARI:r.HARI,STATUS:r.STATUS,REVISI:r.REVISI,OVERLAP:leave.records.some(x=>x.ID!==r.ID&&x.PEGAWAI_ID===r.PEGAWAI_ID&&['PENDING','APPROVED'].includes(x.STATUS)&&x.MULAI_PADA<=r.SAMPAI_PADA&&x.SAMPAI_PADA>=r.MULAI_PADA)}));
 return {year,today,now,evidencePolicy:hrAttendanceEvidencePolicy_(),profilePhotoEnabled:true,slips:hrPayrunOwnSlips_(employee.ID,year),kpiResults:hrKpiOwnResults_(employee.ID,year),profile:{NAMA:employee.NAMA,NIP:employee.NIP,EMAIL:employee.EMAIL,TELEPON:employee.TELEPON,DIVISI:masterName('HR_Divisi',employee.DIVISI_ID),JABATAN:masterName('HR_Jabatan',employee.JABATAN_ID),STATUS:masterName('HR_Status',employee.STATUS_ID),JENIS_HUBUNGAN:hrKindLabel_(hrRows_('HR_Profil').find(r=>r.PEGAWAI_ID===employee.ID)?.JENIS_KONTRAK,hrKindRows_())},attendance,leave:own,balances,types:leave.types.filter(t=>t.AKTIF===true).map(t=>({ID:t.ID,NAMA:t.NAMA,REVISI:t.REVISI})),inbox};
}
function hrPortalClock_(employee,who,p){
 const date=hrDate_(p.TANGGAL),kind=p.kind;if(!date||!['IN','OUT'].includes(kind))throw Error('DATA_TIDAK_VALID');
 const now=hrPortalNow_(),today=now.slice(0,10),rows=hrAttendanceTable_('HR_Absensi',HR_ATTENDANCE_HEADERS_),candidate=hrAttendanceEvidenceCandidate_(p,employee,who),legacyFp=hrLeaveFingerprint_(p,who.email,'portal-clock:'+employee.ID,['TANGGAL','kind','REVISI']);
 const fp=candidate?hrPhotoDigest_(JSON.stringify([legacyFp,candidate.lat,candidate.lng,candidate.accuracy,candidate.issuedAt,candidate.stamp,candidate.mime,candidate.digest])):legacyFp;
 const duplicate=hrLeaveDuplicate_(rows,p,fp);if(duplicate)return duplicate;
 const policy=hrAttendanceEvidencePolicy_();if(policy.enabled&&!candidate)throw Error('BUKTI_ABSENSI_WAJIB');if(!policy.enabled&&candidate)throw Error('BUKTI_ABSENSI_NONAKTIF');
 const old=hrPortalClockRecord_(employee,p,today,rows);
 return hrAttendanceSave_({requestId:p.requestId,PEGAWAI_ID:employee.ID,TANGGAL:date,SHIFT_ID:old.SHIFT_ID,REVISI:Math.max(0,Number(old.REVISI)),SHIFT_REVISI:old.REVISI<0?-old.REVISI:undefined,MASUK:kind==='IN'?now:old.MASUK,PULANG:kind==='OUT'?now:'',CATATAN:old.CATATAN||''},who.email,fp,candidate?()=>hrAttendanceEvidenceSave_(p,employee,candidate,fp):null);
}
function hrPortalClockRecord_(employee,p,today,rows){
 const date=hrDate_(p.TANGGAL),kind=p.kind;if(!date||!['IN','OUT'].includes(kind))throw Error('DATA_TIDAK_VALID');
 rows=rows||hrAttendanceTable_('HR_Absensi',HR_ATTENDANCE_HEADERS_);
 const old=hrAttendanceLatest_(rows).find(r=>r.PEGAWAI_ID===employee.ID&&r.TANGGAL===date)||hrRegularVirtual_(employee,date,today);if(!old)throw Error('JADWAL_TIDAK_DITEMUKAN');
 if(Number(old.REVISI)!==p.REVISI)throw Error('DATA_BERUBAH_MUAT_ULANG');
 if(kind==='IN'&&(date!==today||old.MASUK||old.PULANG)||kind==='OUT'&&(!old.MASUK||old.PULANG||!(date===today||old.SELESAI<old.MULAI&&hrAttendanceNextDate_(date)===today)))throw Error('ABSENSI_MANDIRI_TIDAK_VALID');
 return old;
}
function hrPortalDecision_(employee,who,p){
 const id=hrLeaveId_(p.ID),old=hrLeaveLatest_(hrLeaveRequests_()).find(r=>r.ID===id);
 const report=old&&hrRows_('HR_Pegawai').find(e=>e.ID===old.PEGAWAI_ID&&e.ID!==employee.ID&&e.AKTIF!==false&&e.ATASAN_ID===employee.ID);
 if(!report)throw Error('ADMIN_REQUIRED');
 if(!['APPROVED','REJECTED'].includes(p.STATUS))throw Error('TRANSISI_IZIN_TIDAK_VALID');
 // Identity is the actual authorized active manager, not a user-entered name.
 return hrLeaveDecision_({ID:id,STATUS:p.STATUS,PEMBERI_KEPUTUSAN:employee.NAMA,ALASAN_KEPUTUSAN:p.ALASAN_KEPUTUSAN,REVISI:p.REVISI,requestId:p.requestId},who.email);
}
