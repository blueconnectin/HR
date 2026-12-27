// KPI is an auditable, human-scored evaluation. Targets/rubrics/weights are
// configured by HR, not inferred; results never alter employment or payroll.
const HR_KPI_PERIOD_HEADERS_=['ID','NAMA','MULAI_PADA','SAMPAI_PADA','AKTIF','REVISI','CATATAN_TINDAKAN','AKTOR','DICATAT_PADA','REQUEST_ID','FINGERPRINT'];
const HR_KPI_EVAL_HEADERS_=['ID','PEGAWAI_ID','PERIODE_ID','REVISI','STATUS','SNAPSHOT_JSON','CATATAN_TINDAKAN','AKTOR','DICATAT_PADA','REQUEST_ID','FINGERPRINT'];
const hrKpiHR_=who=>['ADMIN','HR'].includes(who.role);
function hrKpiPeriods_(){return hrAttendanceTable_('HR_PeriodeKPI',HR_KPI_PERIOD_HEADERS_);}
function hrKpiEvals_(){return hrAttendanceTable_('HR_EvaluasiKPI',HR_KPI_EVAL_HEADERS_);}
function hrKpiLatestPeriods_(){return hrLeaveLatest_(hrKpiPeriods_());}
function hrKpiLatestEvals_(){return hrLeaveLatest_(hrKpiEvals_());}
function hrKpiNumber_(v,min,max){if(typeof v!=='number'||!Number.isFinite(v)||v<min||v>max||Math.abs(v*100-Math.round(v*100))>1e-7)throw Error('NILAI_KPI_TIDAK_VALID');return v;}
function hrKpiRequired_(value,max){const s=hrText_(value,max);if(!s)throw Error('LENGKAPI_KPI');return s;}
function hrKpiPublic_(row){const {REQUEST_ID,FINGERPRINT,SNAPSHOT_JSON,...fields}=row;return {...fields,snapshot:JSON.parse(SNAPSHOT_JSON)};}
function hrKpiPeriodSave_(p,who){
 const rows=hrKpiPeriods_(),fp=hrLeaveFingerprint_(p,who.email,'kpi-period',['ID','NAMA','MULAI_PADA','SAMPAI_PADA','AKTIF','revision','reason']),dup=hrLeaveDuplicate_(rows,p,fp);if(dup)return dup;
 const latest=hrLeaveLatest_(rows),old=p.ID?latest.find(r=>r.ID===hrLeaveId_(p.ID)):null;
 if(p.ID&&!old)throw Error('PERIODE_KPI_TIDAK_DITEMUKAN');if((old?Number(old.REVISI):0)!==p.revision)throw Error('DATA_BERUBAH_MUAT_ULANG');
 const name=hrKpiRequired_(p.NAMA,80),from=hrDate_(p.MULAI_PADA),to=hrDate_(p.SAMPAI_PADA);
 if(!from||!to||from>to||typeof p.AKTIF!=='boolean')throw Error('PERIODE_KPI_TIDAK_VALID');
 if(latest.some(r=>r.ID!==p.ID&&String(r.NAMA).toLowerCase()===name.toLowerCase()&&r.MULAI_PADA===from&&r.SAMPAI_PADA===to))throw Error('NAMA_SUDAH_ADA');
 if(old&&hrKpiLatestEvals_().some(r=>r.PERIODE_ID===old.ID)&&(old.NAMA!==name||old.MULAI_PADA!==from||old.SAMPAI_PADA!==to))throw Error('PERIODE_KPI_TERKUNCI');
 const reason=old?hrKpiRequired_(p.reason,300):hrText_(p.reason||'',300);
 return hrLeaveAppend_('HR_PeriodeKPI',HR_KPI_PERIOD_HEADERS_,{ID:old?.ID||Utilities.getUuid(),NAMA:name,MULAI_PADA:from,SAMPAI_PADA:to,AKTIF:p.AKTIF,REVISI:p.revision+1,CATATAN_TINDAKAN:reason},p,who.email,fp);
}
function hrKpiIndicators_(values){
 if(!Array.isArray(values)||!values.length||values.length>20)throw Error('LENGKAPI_KPI');const keys=new Set();
 const result=values.map((v,i)=>{if(!v||typeof v!=='object'||Array.isArray(v))throw Error('LENGKAPI_KPI');
  const label=hrKpiRequired_(v.label,80),target=hrKpiRequired_(v.target,160),rubric=hrKpiRequired_(v.rubric,300),weight=hrKpiNumber_(v.weight,0.01,100),key=label.toLowerCase();if(keys.has(key))throw Error('INDIKATOR_KPI_DUPLIKAT');keys.add(key);return {id:String(i+1),label,target,rubric,weight};});
 if(result.reduce((n,x)=>n+Math.round(x.weight*100),0)!==10000)throw Error('BOBOT_KPI_HARUS_SERATUS');
 return result;
}
function hrKpiReportMap_(who){
 return new Map(hrRows_('HR_Pegawai').filter(e=>e.ID!==who.employeeId&&e.ATASAN_ID===who.employeeId&&e.AKTIF!==false).map(e=>[e.ID,e.NAMA]));
}
function hrKpiManagerAllowed_(who,row){
 if(who.role!=='MANAGER'||!hrKpiReportMap_(who).has(row.PEGAWAI_ID)||!hrKpiLatestPeriods_().some(p=>p.ID===row.PERIODE_ID&&p.AKTIF===true)||!['PLAN','DRAFT_SCORE','RETURNED','SUBMITTED'].includes(row.STATUS))throw Error('ADMIN_REQUIRED');
}
function hrKpiAppend_(row,p,who,fp){return hrLeaveAppend_('HR_EvaluasiKPI',HR_KPI_EVAL_HEADERS_,row,p,who.email,fp);}
function hrKpiPlanSave_(p,who){
 const rows=hrKpiEvals_(),fp=hrLeaveFingerprint_(p,who.email,'kpi-plan',['employeeId','periodId','periodRevision','indicators','revision','reason']),dup=hrLeaveDuplicate_(rows,p,fp);if(dup)return dup;
 const employee=hrRows_('HR_Pegawai').find(e=>e.ID===hrLeaveId_(p.employeeId)&&e.AKTIF!==false),period=hrKpiLatestPeriods_().find(r=>r.ID===hrLeaveId_(p.periodId)&&r.AKTIF===true);
 if(!employee)throw Error('PEGAWAI_TIDAK_DITEMUKAN');if(!period)throw Error('PERIODE_KPI_TIDAK_DITEMUKAN');
 if(Number(period.REVISI)!==p.periodRevision)throw Error('DATA_BERUBAH_MUAT_ULANG');
 const old=hrLeaveLatest_(rows).find(r=>r.PEGAWAI_ID===employee.ID&&r.PERIODE_ID===period.ID);
 if((old?Number(old.REVISI):0)!==p.revision)throw Error('DATA_BERUBAH_MUAT_ULANG');if(old&&!['PLAN','DRAFT_SCORE','RETURNED'].includes(old.STATUS))throw Error('TRANSISI_KPI_TIDAK_VALID');
 const indicators=hrKpiIndicators_(p.indicators),reason=old?hrKpiRequired_(p.reason,300):hrText_(p.reason||'',300);
 const snapshot={name:employee.NAMA,period:period.NAMA,from:period.MULAI_PADA,to:period.SAMPAI_PADA,indicators,scores:[],total:null,feedback:''};
 return hrKpiAppend_({ID:old?.ID||Utilities.getUuid(),PEGAWAI_ID:employee.ID,PERIODE_ID:period.ID,REVISI:p.revision+1,STATUS:'PLAN',SNAPSHOT_JSON:JSON.stringify(snapshot),CATATAN_TINDAKAN:reason},p,who,fp);
}
function hrKpiScoreSave_(p,who){
 const rows=hrKpiEvals_(),old=hrLeaveLatest_(rows).find(r=>r.ID===hrLeaveId_(p.ID));if(!old)throw Error('EVALUASI_KPI_TIDAK_DITEMUKAN');
 if(!hrKpiHR_(who))hrKpiManagerAllowed_(who,old);
 const fp=hrLeaveFingerprint_(p,who.email,'kpi-score',['ID','revision','scores','feedback','reason']),dup=hrLeaveDuplicate_(rows,p,fp);if(dup)return dup;
 if(Number(old.REVISI)!==p.revision)throw Error('DATA_BERUBAH_MUAT_ULANG');if(!['PLAN','DRAFT_SCORE','RETURNED'].includes(old.STATUS))throw Error('TRANSISI_KPI_TIDAK_VALID');
 const snapshot=JSON.parse(old.SNAPSHOT_JSON);if(!Array.isArray(p.scores)||p.scores.length!==snapshot.indicators.length)throw Error('LENGKAPI_KPI');
 const map=new Map();for(const v of p.scores){if(!v||typeof v!=='object'||map.has(v.id)||!snapshot.indicators.some(i=>i.id===v.id))throw Error('LENGKAPI_KPI');map.set(v.id,{id:v.id,actual:hrKpiRequired_(v.actual,160),score:hrKpiNumber_(v.score,0,100),reference:hrKpiRequired_(v.reference,300)});}
 const scores=snapshot.indicators.map(i=>map.get(i.id)),points=snapshot.indicators.reduce((acc,i)=>acc+Math.round(i.weight*100)*Math.round(map.get(i.id).score*100),0),total=Math.round(points/10000)/100;
 const feedback=hrKpiRequired_(p.feedback,500),reason=hrKpiRequired_(p.reason,300);
 return hrKpiAppend_({...old,STATUS:'DRAFT_SCORE',REVISI:Number(old.REVISI)+1,SNAPSHOT_JSON:JSON.stringify({...snapshot,scores,total,feedback}),CATATAN_TINDAKAN:reason},p,who,fp);
}
function hrKpiTransition_(p,who){
 const rows=hrKpiEvals_(),old=hrLeaveLatest_(rows).find(r=>r.ID===hrLeaveId_(p.ID));if(!old)throw Error('EVALUASI_KPI_TIDAK_DITEMUKAN');
 if(!hrKpiHR_(who)){if(p.action!=='kpiSubmit')throw Error('ADMIN_REQUIRED');hrKpiManagerAllowed_(who,old);}
 const fp=hrLeaveFingerprint_(p,who.email,p.action,['ID','revision','reason']),dup=hrLeaveDuplicate_(rows,p,fp);if(dup)return dup;
 if(Number(old.REVISI)!==p.revision)throw Error('DATA_BERUBAH_MUAT_ULANG');
 const transitions={kpiSubmit:['DRAFT_SCORE','SUBMITTED'],kpiReturn:['SUBMITTED','RETURNED'],kpiFinalize:['SUBMITTED','FINALIZED'],kpiRelease:['FINALIZED','RELEASED']},t=transitions[p.action];
 if(!t||old.STATUS!==t[0])throw Error('TRANSISI_KPI_TIDAK_VALID');
 const s=JSON.parse(old.SNAPSHOT_JSON);if(!Array.isArray(s.scores)||s.scores.length!==s.indicators.length||typeof s.total!=='number')throw Error('LENGKAPI_KPI');
 const reason=hrKpiRequired_(p.reason,300);
 return hrKpiAppend_({...old,STATUS:t[1],REVISI:Number(old.REVISI)+1,CATATAN_TINDAKAN:reason},p,who,fp);
}
function hrKpiRead_(p,who){
 const isHR=hrKpiHR_(who),reports=isHR?null:hrKpiReportMap_(who),allPeriods=hrKpiLatestPeriods_(),all=hrKpiLatestEvals_().filter(r=>isHR||reports.has(r.PEGAWAI_ID)&&['PLAN','DRAFT_SCORE','RETURNED','SUBMITTED'].includes(r.STATUS)&&allPeriods.some(period=>period.ID===r.PERIODE_ID&&period.AKTIF===true));
 const periods=allPeriods.filter(r=>isHR||all.some(e=>e.PERIODE_ID===r.ID)).map(r=>{if(isHR)return hrLeavePublic_(r);return {ID:r.ID,NAMA:r.NAMA,MULAI_PADA:r.MULAI_PADA,SAMPAI_PADA:r.SAMPAI_PADA,AKTIF:r.AKTIF,REVISI:r.REVISI};});
 const periodId=p.periodId===undefined||p.periodId===''?(periods.filter(r=>r.AKTIF).at(-1)||periods.at(-1))?.ID||'':hrLeaveId_(p.periodId);
 if(periodId&&!periods.some(r=>r.ID===periodId))throw Error('PERIODE_KPI_TIDAK_DITEMUKAN');
 return {periodId,periods,records:all.filter(r=>r.PERIODE_ID===periodId).map(r=>{const v=hrKpiPublic_(r);if(isHR)return v;const {AKTOR,DICATAT_PADA,...minimal}=v;return minimal;}),...(isHR?{employees:hrRows_('HR_Pegawai').filter(e=>e.AKTIF!==false).map(e=>({ID:e.ID,NAMA:e.NAMA}))}:{})};
}
function hrKpiHistory_(p,who){
 const id=hrLeaveId_(p.ID),rows=hrKpiEvals_().filter(r=>r.ID===id);if(!rows.length)throw Error('EVALUASI_KPI_TIDAK_DITEMUKAN');
 if(!hrKpiHR_(who))throw Error('ADMIN_REQUIRED');return {history:rows.sort((a,b)=>Number(b.REVISI)-Number(a.REVISI)).map(hrKpiPublic_)};
}
function hrKpiOwnResults_(employeeId,year){
 return hrKpiLatestEvals_().filter(r=>r.PEGAWAI_ID===employeeId&&r.STATUS==='RELEASED').map(r=>({id:r.ID,snapshot:JSON.parse(r.SNAPSHOT_JSON)})).filter(r=>r.snapshot.to.slice(0,4)===String(year)).map(({id,snapshot:s})=>({id,name:s.name,period:s.period,from:s.from,to:s.to,total:s.total,feedback:s.feedback,indicators:s.indicators.map(i=>({label:i.label,target:i.target,rubric:i.rubric,weight:i.weight,actual:s.scores.find(a=>a.id===i.id).actual,score:s.scores.find(a=>a.id===i.id).score}))}));
}
function hrKpiDispatch_(p){
 const lock=LockService.getScriptLock();lock.waitLock(30000);
 try{
  let who=hrAuthSession_(p.sessionToken);if(!hrKpiHR_(who)&&who.role!=='MANAGER')throw Error('ADMIN_REQUIRED');
  hrTxnRecover_();who=hrAuthSession_(p.sessionToken);if(!hrKpiHR_(who)&&who.role!=='MANAGER')throw Error('ADMIN_REQUIRED');
  if(p.action==='kpiRead')return hrKpiRead_(p,who);
  if(p.action==='kpiScoreSave')return hrKpiScoreSave_(p,who);
  if(p.action==='kpiSubmit')return hrKpiTransition_(p,who);
  if(!hrKpiHR_(who))throw Error('ADMIN_REQUIRED');
  if(p.action==='kpiPeriodSave')return hrKpiPeriodSave_(p,who);
  if(p.action==='kpiPlanSave')return hrKpiPlanSave_(p,who);
  if(p.action==='kpiHistory')return hrKpiHistory_(p,who);
  if(['kpiReturn','kpiFinalize','kpiRelease'].includes(p.action))return hrKpiTransition_(p,who);
  throw Error('INVALID_ACTION');
 }finally{lock.releaseLock();}
}
