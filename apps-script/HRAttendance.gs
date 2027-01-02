// Attendance records are append-only revisions; all dates and actual times are WIB (UTC+07:00).
const HR_SHIFT_HEADERS_=['ID','NAMA','MULAI','SELESAI','TOLERANSI_MENIT','AKTIF','REVISI'];
const HR_ATTENDANCE_HEADERS_=['ID','PEGAWAI_ID','TANGGAL','SHIFT_ID','SHIFT_NAMA','MULAI','SELESAI','TOLERANSI_MENIT','MASUK','PULANG','CATATAN','REVISI','DICATAT_PADA','AKTOR','REQUEST_ID','FINGERPRINT','ALASAN_KOREKSI'];
function hrClock_(v){if(typeof v!=='string'||!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v))throw Error('JAM_TIDAK_VALID');return v;}
function hrShiftTolerance_(v){if(v===''||v===undefined||v===null)return '';if(typeof v!=='number'||!Number.isInteger(v)||v<0||v>240)throw Error('TOLERANSI_TIDAK_VALID');return v;}
function hrAttendanceTable_(name,headers){const sh=hrBook_().getSheetByName(name);if(!sh||!sh.getLastRow())return [];const h=sh.getRange(1,1,1,sh.getLastColumn()).getValues()[0];if(JSON.stringify(h)!==JSON.stringify(headers))throw Error('HEADER_TIDAK_SESUAI');return hrRows_(name);}
function hrAttendanceShiftSave_(p,actor){
 const id=p.ID||Utilities.getUuid(),name=hrText_(p.NAMA,80),start=hrClock_(p.MULAI),end=hrClock_(p.SELESAI),tolerance=hrShiftTolerance_(p.TOLERANSI_MENIT);
 if(!/^[\w-]{1,80}$/.test(id)||!name||start===end||typeof p.AKTIF!=='boolean')throw Error('SHIFT_TIDAK_VALID');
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
 return {evidencePolicy:hrAttendanceEvidencePolicy_(),shifts:hrAttendanceTable_('HR_Shift',HR_SHIFT_HEADERS_),records:rows.filter(r=>r.TANGGAL>=from&&r.TANGGAL<=to).map(hrAttendancePublic_)};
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
