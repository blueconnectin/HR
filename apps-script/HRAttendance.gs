// Attendance records are append-only revisions; all dates and actual times are WIB (UTC+07:00).
const HR_SHIFT_HEADERS_=['ID','NAMA','MULAI','SELESAI','TOLERANSI_MENIT','AKTIF','REVISI'];
const HR_ATTENDANCE_HEADERS_=['ID','PEGAWAI_ID','TANGGAL','SHIFT_ID','SHIFT_NAMA','MULAI','SELESAI','TOLERANSI_MENIT','MASUK','PULANG','CATATAN','REVISI','DICATAT_PADA','AKTOR','REQUEST_ID','FINGERPRINT','ALASAN_KOREKSI'];
// Regular schedule is opt-in, versioned and never creates an attendance record on read.
const HR_REGULAR_ID_='__REGULER__';
const HR_REGULAR_HEADERS_=['ID','AKTIF','TANGGAL','MULAI','SELESAI','TOLERANSI_MENIT','HARI','PEGAWAI','REVISI','AKTOR','DICATAT_PADA'];
function hrRegularPolicy_(date){
 const all=hrAttendanceTable_('HR_JamReguler',HR_REGULAR_HEADERS_);
 const row=all.filter(r=>!date||r.TANGGAL<=date).sort((a,b)=>Number(b.REVISI)-Number(a.REVISI))[0];
 if(!row)return {enabled:false,revision:0,days:[],employees:[],start:'',end:'',tolerance:'',effective:''};
 return {enabled:row.AKTIF===true,revision:Number(row.REVISI),days:JSON.parse(row.HARI),employees:JSON.parse(row.PEGAWAI),start:row.MULAI,end:row.SELESAI,tolerance:row.TOLERANSI_MENIT,effective:row.TANGGAL};
}
function hrRegularSave_(p,actor){
 const old=hrRegularPolicy_(),today=hrPortalNow_().slice(0,10);
 if(p.revision!==old.revision)throw Error('DATA_BERUBAH_MUAT_ULANG');
 if(typeof p.enabled!=='boolean')throw Error('DATA_TIDAK_VALID');
 let start=old.start,end=old.end,tolerance=old.tolerance,days=old.days,employees=old.employees;
 if(p.enabled){
  start=hrClock_(p.start);end=hrClock_(p.end);tolerance=hrShiftTolerance_(p.tolerance);
  if(start>=end||!Array.isArray(p.days)||!p.days.length||p.days.some(d=>!Number.isInteger(d)||d<0||d>6)||new Set(p.days).size!==p.days.length)throw Error('JAM_REGULER_TIDAK_VALID');
  if(!Array.isArray(p.employees)||!p.employees.length||p.employees.length>500||new Set(p.employees).size!==p.employees.length)throw Error('PEGAWAI_REGULER_WAJIB');
  const active=new Set(hrRows_('HR_Pegawai').filter(e=>e.AKTIF!==false).map(e=>e.ID));
  if(p.employees.some(id=>typeof id!=='string'||!active.has(id)))throw Error('PEGAWAI_TIDAK_DITEMUKAN');
  days=p.days.slice().sort();employees=p.employees.slice().sort();
 }
 const next={ID:Utilities.getUuid(),AKTIF:p.enabled,TANGGAL:today,MULAI:"'"+start,SELESAI:"'"+end,TOLERANSI_MENIT:tolerance,HARI:JSON.stringify(days),PEGAWAI:JSON.stringify(employees),REVISI:old.revision+1,AKTOR:actor,DICATAT_PADA:new Date().toISOString()};
 hrEnsureColumns_('HR_JamReguler',HR_REGULAR_HEADERS_,[]).appendRow(HR_REGULAR_HEADERS_.map(h=>next[h]));hrFlush_();return {ok:true};
}
function hrRegularShift_(employee,date,policy){
 policy=policy||hrRegularPolicy_(date);
 if(!employee||employee.AKTIF===false||!policy.enabled||!policy.employees.includes(employee.ID)||!policy.days.includes(new Date(date+'T00:00:00Z').getUTCDay())||date<policy.effective||employee.TANGGAL_MASUK&&date<employee.TANGGAL_MASUK)return null;
 return {ID:HR_REGULAR_ID_,NAMA:'Jam kerja reguler',MULAI:policy.start,SELESAI:policy.end,TOLERANSI_MENIT:policy.tolerance,AKTIF:true,REVISI:policy.revision};
}
function hrRegularVirtual_(employee,date,today,policy){
 if(date!==today)return null;
 const shift=hrRegularShift_(employee,date,policy);if(!shift)return null;
 // Negative virtual revisions cannot collide with persisted attendance revisions.
 return {PEGAWAI_ID:employee.ID,TANGGAL:date,SHIFT_ID:shift.ID,SHIFT_NAMA:shift.NAMA,MULAI:shift.MULAI,SELESAI:shift.SELESAI,TOLERANSI_MENIT:shift.TOLERANSI_MENIT,MASUK:'',PULANG:'',CATATAN:'',REVISI:-shift.REVISI};
}
function hrClock_(v){if(typeof v!=='string'||!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v))throw Error('JAM_TIDAK_VALID');return v;}
function hrShiftTolerance_(v){if(v===''||v===undefined||v===null)return '';if(typeof v!=='number'||!Number.isInteger(v)||v<0||v>240)throw Error('TOLERANSI_TIDAK_VALID');return v;}
function hrAttendanceTable_(name,headers){const sh=hrBook_().getSheetByName(name);if(!sh||!sh.getLastRow())return [];const h=sh.getRange(1,1,1,sh.getLastColumn()).getValues()[0];if(JSON.stringify(h)!==JSON.stringify(headers))throw Error('HEADER_TIDAK_SESUAI');return hrRows_(name);}
function hrAttendanceShiftSave_(p,actor){
 const id=p.ID||Utilities.getUuid(),name=hrText_(p.NAMA,80),start=hrClock_(p.MULAI),end=hrClock_(p.SELESAI),tolerance=hrShiftTolerance_(p.TOLERANSI_MENIT);
 if(id===HR_REGULAR_ID_||!/^[\w-]{1,80}$/.test(id)||!name||start===end||typeof p.AKTIF!=='boolean')throw Error('SHIFT_TIDAK_VALID');
 const rows=hrAttendanceTable_('HR_Shift',HR_SHIFT_HEADERS_);if(p.ID&&!rows.some(r=>r.ID===id))throw Error('SHIFT_TIDAK_DITEMUKAN');
 if(rows.some(r=>r.ID!==id&&String(r.NAMA).toLowerCase()===name.toLowerCase()))throw Error('NAMA_SUDAH_ADA');
 hrEnsureColumns_('HR_Shift',HR_SHIFT_HEADERS_,[]);hrUpsert_('HR_Shift',{ID:id,NAMA:name,MULAI:"'"+start,SELESAI:"'"+end,TOLERANSI_MENIT:tolerance,AKTIF:p.AKTIF,REVISI:p.REVISI||0});
 hrBook_().getSheetByName('HR_Audit').appendRow([new Date().toISOString(),actor,'SAVE_SHIFT',id]);return {ok:true,id};
}
function hrAttendanceLatest_(rows){
 const latest=new Map();for(const r of rows){const key=JSON.stringify([r.PEGAWAI_ID,r.TANGGAL]),old=latest.get(key);if(!old||Number(r.REVISI)>Number(old.REVISI))latest.set(key,r);}return [...latest.values()];
}
function hrAttendanceNextDate_(date){return new Date(Date.parse(date+'T00:00:00Z')+86400000).toISOString().slice(0,10);}
function hrAttendanceTime_(value,date,nextDate){
 if(value===undefined||value===null||value==='')return '';
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(value))throw Error('JAM_TIDAK_VALID');
 const day=hrDate_(value.slice(0,10));if(day!==date&&day!==nextDate)throw Error('JAM_DI_LUAR_TANGGAL');
 const time=Date.parse(value+':00+07:00');if(!Number.isFinite(time)||time>Date.now())throw Error('JAM_DI_MASA_DEPAN');
 return value;
}
function hrAttendancePublic_(r){
 const {REQUEST_ID,FINGERPRINT,...result}=r;
 const start=Date.parse(r.TANGGAL+'T'+r.MULAI+':00+07:00'),inside=r.MASUK?Date.parse(r.MASUK+':00+07:00'):null,out=r.PULANG?Date.parse(r.PULANG+':00+07:00'):null;
 const late=inside!==null&&r.TOLERANSI_MENIT!==''&&r.TOLERANSI_MENIT!==undefined?Math.max(0,Math.round((inside-start)/60000)-Number(r.TOLERANSI_MENIT)):null;
 return {...result,MENIT_HADIR:inside!==null&&out!==null?Math.round((out-inside)/60000):null,MENIT_TERLAMBAT:late,STATUS:r.MASUK&&r.PULANG?'Lengkap':r.MASUK?'Belum pulang':'Belum dicatat'};
}
function hrAttendanceRead_(p){
 const from=hrDate_(p.from),to=hrDate_(p.to);if(!from||!to||from>to||(Date.parse(to)-Date.parse(from))/86400000>30)throw Error('RENTANG_ABSENSI_TIDAK_VALID');
 const rows=hrAttendanceLatest_(hrAttendanceTable_('HR_Absensi',HR_ATTENDANCE_HEADERS_));
 const regularPolicy=hrRegularPolicy_(),today=hrPortalNow_().slice(0,10),scheduled=new Set(rows.filter(r=>r.TANGGAL===today).map(r=>r.PEGAWAI_ID));
 const regularToday=regularPolicy.enabled?hrRows_('HR_Pegawai').filter(e=>!scheduled.has(e.ID)&&hrRegularShift_(e,today,regularPolicy)).map(e=>e.ID):[];
 return {regularPolicy,regularToday,today,evidencePolicy:hrAttendanceEvidencePolicy_(),shifts:hrAttendanceTable_('HR_Shift',HR_SHIFT_HEADERS_),records:rows.filter(r=>r.TANGGAL>=from&&r.TANGGAL<=to).map(hrAttendancePublic_)};
}
function hrAttendanceHistory_(p){
 if(!/^[\w-]{1,80}$/.test(p.PEGAWAI_ID||'')||!hrDate_(p.TANGGAL))throw Error('DATA_TIDAK_VALID');
 return {history:hrAttendanceTable_('HR_Absensi',HR_ATTENDANCE_HEADERS_).filter(r=>r.PEGAWAI_ID===p.PEGAWAI_ID&&r.TANGGAL===p.TANGGAL).sort((a,b)=>Number(b.REVISI)-Number(a.REVISI)).map(hrAttendancePublic_)};
}
function hrAttendanceSave_(p,actor,fingerprintOverride,beforeAppend){
 if(typeof p.requestId!=='string'||!/^[a-f0-9-]{20,80}$/.test(p.requestId))throw Error('REQUEST_ID_TIDAK_VALID');
 const date=hrDate_(p.TANGGAL);if(!date||!p.PEGAWAI_ID||!p.SHIFT_ID)throw Error('LENGKAPI_ABSENSI');
 const rows=hrAttendanceTable_('HR_Absensi',HR_ATTENDANCE_HEADERS_),fingerprint=fingerprintOverride||Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,JSON.stringify([actor,p.PEGAWAI_ID,date,p.SHIFT_ID,p.MASUK||'',p.PULANG||'',p.CATATAN||'',p.ALASAN_KOREKSI||'',p.REVISI,p.SHIFT_REVISI])));
 const duplicate=rows.find(r=>r.REQUEST_ID===p.requestId);if(duplicate){if(duplicate.FINGERPRINT!==fingerprint)throw Error('REQUEST_CONFLICT');return {ok:true,id:duplicate.ID,duplicate:true};}
 const latest=hrAttendanceLatest_(rows),old=latest.find(r=>r.PEGAWAI_ID===p.PEGAWAI_ID&&r.TANGGAL===date),employee=hrRows_('HR_Pegawai').find(e=>e.ID===p.PEGAWAI_ID);
 if(!employee||(!old&&employee.AKTIF===false))throw Error('PEGAWAI_TIDAK_DITEMUKAN');
 if((old?Number(old.REVISI):0)!==p.REVISI)throw Error('DATA_BERUBAH_MUAT_ULANG');
 let shift;if(old&&old.SHIFT_ID===p.SHIFT_ID){shift={ID:old.SHIFT_ID,NAMA:old.SHIFT_NAMA,MULAI:old.MULAI,SELESAI:old.SELESAI,TOLERANSI_MENIT:old.TOLERANSI_MENIT};}
 else if(p.SHIFT_ID===HR_REGULAR_ID_){shift=hrRegularShift_(employee,date);if(!shift)throw Error('JADWAL_TIDAK_DITEMUKAN');if(Number(shift.REVISI)!==p.SHIFT_REVISI)throw Error('DATA_BERUBAH_MUAT_ULANG');}
 else{shift=hrAttendanceTable_('HR_Shift',HR_SHIFT_HEADERS_).find(s=>s.ID===p.SHIFT_ID&&s.AKTIF===true);if(!shift)throw Error('SHIFT_TIDAK_DITEMUKAN');if(Number(shift.REVISI)!==p.SHIFT_REVISI)throw Error('DATA_BERUBAH_MUAT_ULANG');}
 const next=hrAttendanceNextDate_(date),inside=hrAttendanceTime_(p.MASUK,date,next),out=hrAttendanceTime_(p.PULANG,date,next);
 if(out&&!inside||inside&&out&&out<=inside||inside&&inside.slice(0,10)!==date)throw Error('URUTAN_ABSENSI_TIDAK_VALID');
 // For cross-day checkout require the configured overnight shift, or an explicit correction reason.
 const note=hrText_(p.CATATAN||'',300),reason=hrText_(p.ALASAN_KOREKSI||'',300);
 if(inside&&latest.some(r=>r.PEGAWAI_ID===p.PEGAWAI_ID&&r.TANGGAL!==date&&r.MASUK&&(inside===r.MASUK||((r.PULANG||'')>inside&&(!out||r.MASUK<out))||(out&&r.MASUK>=inside&&r.MASUK<out))))throw Error('ABSENSI_TUMPANG_TINDIH');
 const changedRecorded=old&&((old.MASUK&&old.MASUK!==inside)||(old.PULANG&&old.PULANG!==out)||((old.MASUK||old.PULANG)&&old.SHIFT_ID!==shift.ID));
 if((changedRecorded||(out&&out.slice(0,10)===next&&shift.SELESAI>shift.MULAI))&&!reason)throw Error('ALASAN_KOREKSI_WAJIB');
 const row={ID:Utilities.getUuid(),PEGAWAI_ID:p.PEGAWAI_ID,TANGGAL:date,SHIFT_ID:shift.ID,SHIFT_NAMA:shift.NAMA,MULAI:"'"+shift.MULAI,SELESAI:"'"+shift.SELESAI,TOLERANSI_MENIT:shift.TOLERANSI_MENIT,MASUK:inside?"'"+inside:'',PULANG:out?"'"+out:'',CATATAN:note,REVISI:(old?Number(old.REVISI):0)+1,DICATAT_PADA:new Date().toISOString(),AKTOR:actor,REQUEST_ID:p.requestId,FINGERPRINT:fingerprint,ALASAN_KOREKSI:reason};
 // One append-only row is the authoritative record, including audit details. No separate mutable timesheet.
 if(beforeAppend)beforeAppend();
 hrEnsureColumns_('HR_Absensi',HR_ATTENDANCE_HEADERS_,[]).appendRow(HR_ATTENDANCE_HEADERS_.map(h=>row[h]===undefined?'':row[h]));hrFlush_();return {ok:true,id:row.ID};
}
