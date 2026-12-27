// Payroll actuals: immutable revision ledger, finance reviews exact snapshots,
// admin finalizes and releases private slips. No money is transferred.
const HR_PAYRUN_HEADERS_=['ID','PEGAWAI_ID','PERIODE','REVISI','STATUS','SNAPSHOT_JSON','CATATAN_TINDAKAN','AKTOR','DICATAT_PADA','REQUEST_ID','FINGERPRINT'];
function hrPayrunPeriod_(v){if(typeof v!=='string'||!/^\d{4}-(0[1-9]|1[0-2])$/.test(v))throw Error('PERIODE_PAYROLL_TIDAK_VALID');hrDate_(v+'-01');return v;}
function hrPayrunRows_(){return hrAttendanceTable_('HR_PayrollAktual',HR_PAYRUN_HEADERS_);}
function hrPayrunLatest_(){return hrLeaveLatest_(hrPayrunRows_());}
function hrPayrunPublic_(r){const {REQUEST_ID,FINGERPRINT,SNAPSHOT_JSON,...fields}=r;const snapshot=JSON.parse(SNAPSHOT_JSON);return {...fields,snapshot};}
function hrPayrunAppend_(row,p,who,fp){return hrLeaveAppend_('HR_PayrollAktual',HR_PAYRUN_HEADERS_,{...row,PERIODE:"'"+row.PERIODE},p,who.email,fp);}
function hrPayrunAdjustments_(values){
 if(!Array.isArray(values)||values.length>20)throw Error('KOMPONEN_PAYROLL_TIDAK_VALID');
 return values.map(v=>{if(!v||typeof v!=='object'||Array.isArray(v))throw Error('KOMPONEN_PAYROLL_TIDAK_VALID');
  const label=hrText_(v.label,80),reference=hrText_(v.reference,160),amount=hrPayrollMoney_(v.amount);
  if(!label||!reference||!amount||!['ADD','DEDUCT'].includes(v.kind))throw Error('KOMPONEN_PAYROLL_TIDAK_VALID');return {kind:v.kind,label,amount,reference};});
}
function hrPayrunSnapshot_(p,employee,assignment,date){
 const countI=hrPayrollCount_(p.installations),countS=hrPayrollCount_(p.customers);
 if(!['TETAP','VARIABEL'].includes(assignment.TIPE))throw Error('SKEMA_TIDAK_VALID');
 if(assignment.TIPE==='TETAP'&&(countI||countS))throw Error('GAJI_TETAP_TANPA_INSENTIF');
 const base=hrPayrollMoney_(Number(assignment.TETAP));if(!base)throw Error('GAJI_TETAP_HARUS_POSITIF');
 const rateI=assignment.TIPE==='VARIABEL'?hrPayrollMoney_(Number(assignment.TARIF_TIM)/2):0,rateS=assignment.TIPE==='VARIABEL'?hrPayrollMoney_(Number(assignment.KOMISI_SALES)):0;
 if(assignment.TIPE==='VARIABEL'&&Number(assignment.ANGGOTA)!==2)throw Error('SKEMA_TIDAK_VALID');
 const installation=hrPayrollMoney_(countI*rateI),sales=hrPayrollMoney_(countS*rateS),adjustments=hrPayrunAdjustments_(p.adjustments);
 const sum=kind=>adjustments.filter(v=>v.kind===kind).reduce((a,v)=>a+v.amount,0),additions=hrPayrollMoney_(sum('ADD')),deductions=hrPayrollMoney_(sum('DEDUCT'));
 const gross=hrPayrollMoney_(base+installation+sales+additions);if(deductions>gross)throw Error('POTONGAN_MELEBIHI_GAJI');
 const reference=hrText_(p.reference,300);if(!reference)throw Error('RUJUKAN_PAYROLL_WAJIB');
 const job=hrRows_('HR_Jabatan').find(x=>x.ID===employee.JABATAN_ID)?.NAMA||'';
 return {name:employee.NAMA,nip:employee.NIP,job,assignmentId:assignment.ID,effective:assignment.BERLAKU_MULAI,scheme:assignment.SKEMA_NAMA,type:assignment.TIPE,asOf:date,base,installations:countI,installationRate:rateI,installation,customers:countS,salesRate:rateS,sales,adjustments,additions,deductions,gross,net:gross-deductions,reference};
}
function hrPayrunSave_(p,who){
 const rows=hrPayrunRows_(),fp=hrLeaveFingerprint_(p,who.email,'payrun-save',['employeeId','period','asOf','assignmentId','installations','customers','adjustments','reference','revision','reason']),dup=hrLeaveDuplicate_(rows,p,fp);if(dup)return dup;
 const period=hrPayrunPeriod_(p.period),date=hrDate_(p.asOf);if(!date||date.slice(0,7)!==period)throw Error('PERIODE_PAYROLL_TIDAK_VALID');
 const emp=hrRows_('HR_Pegawai').find(e=>e.ID===hrLeaveId_(p.employeeId));if(!emp)throw Error('PEGAWAI_TIDAK_DITEMUKAN');
 const old=hrLeaveLatest_(rows).find(r=>r.PEGAWAI_ID===emp.ID&&r.PERIODE===period);
 if((old?Number(old.REVISI):0)!==p.revision)throw Error('DATA_BERUBAH_MUAT_ULANG');
 if(old&&!['DRAFT','RETURNED'].includes(old.STATUS))throw Error('TRANSISI_PAYROLL_TIDAK_VALID');
 const assignment=hrPayrollEffective_(emp.ID,date,hrRows_('HR_PenetapanGaji'));if(!assignment)throw Error('PENETAPAN_GAJI_WAJIB');if(p.assignmentId!==assignment.ID)throw Error('DATA_BERUBAH_MUAT_ULANG');
 const reason=hrText_(p.reason||'',300);if(old&&!reason)throw Error('ALASAN_PAYROLL_WAJIB');
 const snapshot=hrPayrunSnapshot_(p,emp,assignment,date);
 return hrPayrunAppend_({ID:old?.ID||Utilities.getUuid(),PEGAWAI_ID:emp.ID,PERIODE:period,REVISI:p.revision+1,STATUS:'DRAFT',SNAPSHOT_JSON:JSON.stringify(snapshot),CATATAN_TINDAKAN:reason},p,who,fp);
}
function hrPayrunTransition_(p,who){
 const action=p.action,rows=hrPayrunRows_(),fp=hrLeaveFingerprint_(p,who.email,action,['ID','revision','decision','reason']),dup=hrLeaveDuplicate_(rows,p,fp);if(dup)return dup;
 const old=hrLeaveLatest_(rows).find(r=>r.ID===hrLeaveId_(p.ID));if(!old)throw Error('PAYROLL_TIDAK_DITEMUKAN');
 if(Number(old.REVISI)!==p.revision)throw Error('DATA_BERUBAH_MUAT_ULANG');
 const reason=hrText_(p.reason||'',300);let allowed=[],target='';
 if(action==='payrunSubmit'){allowed=['DRAFT'];target='SUBMITTED';}
 else if(action==='payrunReview'){allowed=['SUBMITTED'];if(!['APPROVED','RETURNED'].includes(p.decision))throw Error('TRANSISI_PAYROLL_TIDAK_VALID');target=p.decision;}
 else if(action==='payrunReopen'){allowed=['SUBMITTED','APPROVED'];target='DRAFT';}
 else if(action==='payrunFinalize'){allowed=['APPROVED'];target='FINALIZED';}
 else if(action==='payrunRelease'){allowed=['FINALIZED'];target='RELEASED';}
 if(!allowed.includes(old.STATUS))throw Error('TRANSISI_PAYROLL_TIDAK_VALID');
 if(!reason)throw Error('ALASAN_PAYROLL_WAJIB');
 return hrPayrunAppend_({...old,STATUS:target,REVISI:Number(old.REVISI)+1,CATATAN_TINDAKAN:reason},p,who,fp);
}
function hrPayrunRead_(p,who){
 const period=hrPayrunPeriod_(p.period),rows=hrPayrunLatest_().filter(r=>r.PERIODE===period&&(who.role==='ADMIN'||r.STATUS!=='DRAFT'));
 const records=rows.map(hrPayrunPublic_);
 const total=records.reduce((t,r)=>{const s=r.snapshot;t.gross+=s.gross;t.deductions+=s.deductions;t.net+=s.net;return t;},{gross:0,deductions:0,net:0});
 if(!Object.values(total).every(Number.isSafeInteger))throw Error('HASIL_GAJI_TIDAK_VALID');
 const admin=who.role==='ADMIN';
 return {period,records,total,...(admin?{employees:hrRows_('HR_Pegawai').map(e=>({ID:e.ID,NAMA:e.NAMA,AKTIF:e.AKTIF})),assignments:hrRows_('HR_PenetapanGaji').filter(a=>a.BERLAKU_MULAI<=period+'-31').map(a=>({ID:a.ID,PEGAWAI_ID:a.PEGAWAI_ID,BERLAKU_MULAI:a.BERLAKU_MULAI,SKEMA_NAMA:a.SKEMA_NAMA,TIPE:a.TIPE,TETAP:a.TETAP,TARIF_TIM:a.TARIF_TIM,ANGGOTA:a.ANGGOTA,KOMISI_SALES:a.KOMISI_SALES}))}:{})};
}
function hrPayrunHistory_(p,who){
 const id=hrLeaveId_(p.ID),rows=hrPayrunRows_().filter(r=>r.ID===id);
 if(!rows.length)throw Error('PAYROLL_TIDAK_DITEMUKAN');
 // Finance sees only submissions and decisions, never unsubmitted draft revisions.
 return {history:rows.filter(r=>who.role==='ADMIN'||r.STATUS!=='DRAFT').sort((a,b)=>Number(b.REVISI)-Number(a.REVISI)).map(hrPayrunPublic_)};
}
function hrPayrunOwnSlips_(employeeId,year){
 return hrPayrunLatest_().filter(r=>r.PEGAWAI_ID===employeeId&&r.STATUS==='RELEASED'&&r.PERIODE.slice(0,4)===String(year)).map(r=>{
  const {snapshot:s,PERIODE,REVISI}=hrPayrunPublic_(r);
  // Own slip excludes internal references, approval notes, reviewer IDs, assignment IDs.
  return {period:PERIODE,revision:REVISI,name:s.name,nip:s.nip,job:s.job,scheme:s.scheme,base:s.base,installations:s.installations,installationRate:s.installationRate,installation:s.installation,customers:s.customers,salesRate:s.salesRate,sales:s.sales,adjustments:s.adjustments.map(a=>({kind:a.kind,label:a.label,amount:a.amount})),additions:s.additions,deductions:s.deductions,gross:s.gross,net:s.net};
 });
}
function hrPayrunDispatch_(p){
 const lock=LockService.getScriptLock();lock.waitLock(30000);
 try{
  let who=hrAuthSession_(p.sessionToken);if(!['ADMIN','FINANCE'].includes(who.role))throw Error('ADMIN_REQUIRED');
  hrTxnRecover_();who=hrAuthSession_(p.sessionToken);if(!['ADMIN','FINANCE'].includes(who.role))throw Error('ADMIN_REQUIRED');
  const action=p.action;
  if(action==='payrunRead')return hrPayrunRead_(p,who);
  if(action==='payrunHistory')return hrPayrunHistory_(p,who);
  if(action==='payrunReview'&&who.role==='FINANCE')return hrPayrunTransition_(p,who);
  if(who.role!=='ADMIN'||action==='payrunReview')throw Error('ADMIN_REQUIRED');
  if(action==='payrunSave')return hrPayrunSave_(p,who);
  if(['payrunSubmit','payrunReopen','payrunFinalize','payrunRelease'].includes(action))return hrPayrunTransition_(p,who);
  throw Error('INVALID_ACTION');
 }finally{lock.releaseLock();}
}
