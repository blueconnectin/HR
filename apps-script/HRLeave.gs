// HR records requests and decisions already made under company policy.
// No leave entitlement, approval authority, payroll rule or calendar is inferred.
const HR_LEAVE_TYPE_HEADERS_=['ID','NAMA','AKTIF','REVISI','DICATAT_PADA','AKTOR','REQUEST_ID','FINGERPRINT'];
const HR_LEAVE_QUOTA_HEADERS_=['ID','PEGAWAI_ID','JENIS_ID','TAHUN','KUOTA','CATATAN','REVISI','DICATAT_PADA','AKTOR','REQUEST_ID','FINGERPRINT'];
const HR_LEAVE_REQUEST_HEADERS_=['ID','PEGAWAI_ID','JENIS_ID','JENIS_NAMA','MULAI_PADA','SAMPAI_PADA','HARI','CATATAN','ATASAN_ID','ATASAN_NAMA','STATUS','PEMBERI_KEPUTUSAN','ALASAN_KEPUTUSAN','REVISI','DICATAT_PADA','AKTOR','REQUEST_ID','FINGERPRINT'];
function hrLeaveRows_(name,headers){return hrAttendanceTable_(name,headers);}
function hrLeaveId_(id){if(typeof id!=='string'||!/^[-\w]{1,80}$/.test(id))throw Error('ID_TIDAK_VALID');return id;}
function hrLeaveYear_(year){if(!Number.isInteger(year)||year<1900||year>9999)throw Error('TAHUN_TIDAK_VALID');return year;}
function hrLeaveDays_(n,minimum,maximum){if(typeof n!=='number'||!Number.isFinite(n)||n<minimum||n>maximum||Math.abs(n*100-Math.round(n*100))>1e-7)throw Error('JUMLAH_HARI_TIDAK_VALID');return n;}
function hrLeaveLatest_(rows){const m=new Map();for(const row of rows){const old=m.get(row.ID);if(!old||Number(row.REVISI)>Number(old.REVISI))m.set(row.ID,row);}return [...m.values()];}
function hrLeavePublic_(r){const {REQUEST_ID,FINGERPRINT,...result}=r;return result;}
function hrLeaveFingerprint_(p,actor,action,fields){if(typeof p.requestId!=='string'||!/^[a-f0-9-]{20,80}$/.test(p.requestId))throw Error('REQUEST_ID_TIDAK_VALID');return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,JSON.stringify([action,actor,...fields.map(k=>p[k]===undefined?null:p[k])])));}
function hrLeaveDuplicate_(rows,p,fingerprint){const duplicate=rows.find(r=>r.REQUEST_ID===p.requestId);if(!duplicate)return null;if(duplicate.FINGERPRINT!==fingerprint)throw Error('REQUEST_CONFLICT');return {ok:true,id:duplicate.ID,duplicate:true};}
function hrLeaveAppend_(name,headers,row,p,actor,fingerprint){
 const stamped={...row,DICATAT_PADA:new Date().toISOString(),AKTOR:actor,REQUEST_ID:p.requestId,FINGERPRINT:fingerprint};hrEnsureColumns_(name,headers,[]).appendRow(headers.map(h=>stamped[h]===undefined?'':stamped[h]));hrFlush_();return {ok:true,id:row.ID};
}
function hrLeaveTypes_(){return hrLeaveRows_('HR_JenisIzin',HR_LEAVE_TYPE_HEADERS_);}
function hrLeaveQuotas_(){return hrLeaveRows_('HR_KuotaIzin',HR_LEAVE_QUOTA_HEADERS_);}
function hrLeaveRequests_(){return hrLeaveRows_('HR_PermohonanIzin',HR_LEAVE_REQUEST_HEADERS_);}
function hrLeaveEmployee_(id,active){const e=hrRows_('HR_Pegawai').find(e=>e.ID===hrLeaveId_(id));if(!e||(active&&e.AKTIF===false))throw Error('PEGAWAI_TIDAK_DITEMUKAN');return e;}
function hrLeaveTypeSave_(p,actor){
 const rows=hrLeaveTypes_(),fp=hrLeaveFingerprint_(p,actor,'type',['ID','NAMA','AKTIF','REVISI']),duplicate=hrLeaveDuplicate_(rows,p,fp);if(duplicate)return duplicate;
 const latest=hrLeaveLatest_(rows),old=p.ID?latest.find(r=>r.ID===hrLeaveId_(p.ID)):null,name=hrText_(p.NAMA,80);
 if(p.ID&&!old)throw Error('JENIS_IZIN_TIDAK_DITEMUKAN');if(!name||typeof p.AKTIF!=='boolean')throw Error('DATA_TIDAK_VALID');
 if((old?Number(old.REVISI):0)!==p.REVISI)throw Error('DATA_BERUBAH_MUAT_ULANG');
 if(latest.some(r=>r.ID!==p.ID&&String(r.NAMA).toLowerCase()===name.toLowerCase()))throw Error('NAMA_SUDAH_ADA');
 return hrLeaveAppend_('HR_JenisIzin',HR_LEAVE_TYPE_HEADERS_,{ID:old?.ID||Utilities.getUuid(),NAMA:name,AKTIF:p.AKTIF,REVISI:p.REVISI+1},p,actor,fp);
}
function hrLeaveQuotaSave_(p,actor){
 const rows=hrLeaveQuotas_(),fp=hrLeaveFingerprint_(p,actor,'quota',['PEGAWAI_ID','JENIS_ID','TAHUN','KUOTA','CATATAN','REVISI']),duplicate=hrLeaveDuplicate_(rows,p,fp);if(duplicate)return duplicate;
 const employee=hrLeaveEmployee_(p.PEGAWAI_ID,false),year=hrLeaveYear_(p.TAHUN),days=hrLeaveDays_(p.KUOTA,0,366),type=hrLeaveLatest_(hrLeaveTypes_()).find(r=>r.ID===hrLeaveId_(p.JENIS_ID)),note=hrText_(p.CATATAN,300);
 if(!type)throw Error('JENIS_IZIN_TIDAK_DITEMUKAN');if(!note)throw Error('CATATAN_KUOTA_WAJIB');
 const old=hrLeaveLatest_(rows).find(r=>r.PEGAWAI_ID===employee.ID&&r.JENIS_ID===type.ID&&Number(r.TAHUN)===year);
 if((old?Number(old.REVISI):0)!==p.REVISI)throw Error('DATA_BERUBAH_MUAT_ULANG');
 return hrLeaveAppend_('HR_KuotaIzin',HR_LEAVE_QUOTA_HEADERS_,{ID:old?.ID||Utilities.getUuid(),PEGAWAI_ID:employee.ID,JENIS_ID:type.ID,TAHUN:year,KUOTA:days,CATATAN:note,REVISI:p.REVISI+1},p,actor,fp);
}
function hrLeaveRequestSave_(p,actor){
 const rows=hrLeaveRequests_(),fp=hrLeaveFingerprint_(p,actor,'request',['PEGAWAI_ID','JENIS_ID','JENIS_REVISI','MULAI_PADA','SAMPAI_PADA','HARI','CATATAN']),duplicate=hrLeaveDuplicate_(rows,p,fp);if(duplicate)return duplicate;
 const employee=hrLeaveEmployee_(p.PEGAWAI_ID,true),type=hrLeaveLatest_(hrLeaveTypes_()).find(r=>r.ID===hrLeaveId_(p.JENIS_ID)&&r.AKTIF===true);
 if(!type)throw Error('JENIS_IZIN_TIDAK_DITEMUKAN');if(Number(type.REVISI)!==p.JENIS_REVISI)throw Error('DATA_BERUBAH_MUAT_ULANG');
 const from=hrDate_(p.MULAI_PADA),to=hrDate_(p.SAMPAI_PADA);if(!from||!to||from>to||from.slice(0,4)!==to.slice(0,4))throw Error('PERIODE_IZIN_TIDAK_VALID');
 const days=hrLeaveDays_(p.HARI,0.01,(Date.parse(to)-Date.parse(from))/86400000+1),note=hrText_(p.CATATAN||'',300);
 const current=hrLeaveLatest_(rows);if(current.some(r=>r.PEGAWAI_ID===employee.ID&&r.JENIS_ID===type.ID&&r.MULAI_PADA===from&&r.SAMPAI_PADA===to&&['PENDING','APPROVED'].includes(r.STATUS)))throw Error('PERMOHONAN_SUDAH_ADA');
 const manager=hrRows_('HR_Pegawai').find(e=>e.ID===employee.ATASAN_ID);
 return hrLeaveAppend_('HR_PermohonanIzin',HR_LEAVE_REQUEST_HEADERS_,{ID:Utilities.getUuid(),PEGAWAI_ID:employee.ID,JENIS_ID:type.ID,JENIS_NAMA:type.NAMA,MULAI_PADA:from,SAMPAI_PADA:to,HARI:days,CATATAN:note,ATASAN_ID:manager?.ID||'',ATASAN_NAMA:manager?.NAMA||'',STATUS:'PENDING',PEMBERI_KEPUTUSAN:'',ALASAN_KEPUTUSAN:'',REVISI:1},p,actor,fp);
}
function hrLeaveDecision_(p,actor){
 const rows=hrLeaveRequests_(),fp=hrLeaveFingerprint_(p,actor,'decision',['ID','STATUS','PEMBERI_KEPUTUSAN','ALASAN_KEPUTUSAN','REVISI']),duplicate=hrLeaveDuplicate_(rows,p,fp);if(duplicate)return duplicate;
 const old=hrLeaveLatest_(rows).find(r=>r.ID===hrLeaveId_(p.ID));if(!old)throw Error('PERMOHONAN_TIDAK_DITEMUKAN');
 if(Number(old.REVISI)!==p.REVISI)throw Error('DATA_BERUBAH_MUAT_ULANG');
 const allowed={PENDING:['APPROVED','REJECTED','CANCELLED'],APPROVED:['CANCELLED']};
 if(!allowed[old.STATUS]?.includes(p.STATUS))throw Error('TRANSISI_IZIN_TIDAK_VALID');
 const by=hrText_(p.PEMBERI_KEPUTUSAN,160),reason=hrText_(p.ALASAN_KEPUTUSAN,300);if(!by||!reason)throw Error('KEPUTUSAN_IZIN_WAJIB');
 return hrLeaveAppend_('HR_PermohonanIzin',HR_LEAVE_REQUEST_HEADERS_,{...old,STATUS:p.STATUS,PEMBERI_KEPUTUSAN:by,ALASAN_KEPUTUSAN:reason,REVISI:Number(old.REVISI)+1},p,actor,fp);
}
function hrLeaveRead_(p){
 const year=hrLeaveYear_(p.year),types=hrLeaveLatest_(hrLeaveTypes_()),quotas=hrLeaveLatest_(hrLeaveQuotas_()).filter(r=>Number(r.TAHUN)===year),records=hrLeaveLatest_(hrLeaveRequests_()).filter(r=>String(r.MULAI_PADA).slice(0,4)===String(year)),balances=new Map();
 function get(e,t){const k=JSON.stringify([e,t]);if(!balances.has(k))balances.set(k,{PEGAWAI_ID:e,JENIS_ID:t,KUOTA:null,REVISI:0,TERPAKAI:0,MENUNGGU:0});return balances.get(k);}
 for(const quota of quotas)Object.assign(get(quota.PEGAWAI_ID,quota.JENIS_ID),hrLeavePublic_(quota));
 for(const r of records){if(r.STATUS==='APPROVED'||r.STATUS==='PENDING'){const b=get(r.PEGAWAI_ID,r.JENIS_ID),key=r.STATUS==='APPROVED'?'TERPAKAI':'MENUNGGU';b[key]=Math.round((b[key]+Number(r.HARI))*100)/100;}}
 // A negative balance is visible rather than imposing an unapproved blocking policy.
 return {types:types.map(hrLeavePublic_),records:records.map(hrLeavePublic_),balances:[...balances.values()].map(b=>({...b,SISA:b.KUOTA===null?null:Math.round((Number(b.KUOTA)-b.TERPAKAI)*100)/100}))};
}
function hrLeaveHistory_(p){const id=hrLeaveId_(p.ID);return {history:hrLeaveRequests_().filter(r=>r.ID===id).sort((a,b)=>Number(b.REVISI)-Number(a.REVISI)).map(hrLeavePublic_)};}
