// BLUECONNECT_HR_MANAGED_V1
function doGet(){return HtmlService.createHtmlOutput('<!doctype html><html lang="id"><meta charset="utf-8"><h1>BCI HR</h1><p>Buka aplikasi melalui <a href="https://hr.blueconnect.id">hr.blueconnect.id</a>.</p></html>');}
function doPost(e){return hrWithBook_(()=>hrPost_(e));}
function hrPost_(e){let result;try{const text=e&&e.postData&&e.postData.contents;if(typeof text!=='string'||text.length>3*1024*1024)throw Error('INVALID_BODY');const p=JSON.parse(text);if(!p||typeof p!=='object'||Array.isArray(p))throw Error('INVALID_BODY');if(['employeePhotoSave','portalClock'].includes(p.action)?text.length>196608:p.action!=='uploadDocument'&&text.length>65536)throw Error('INVALID_BODY');if(typeof p.action==='string'&&p.action.startsWith('auth'))result=hrAuthDispatch_(p);else{const who=hrAuthSession_(p.sessionToken);if(p.action==='appStart'){if(['ADMIN','HR'].includes(who.role))result={user:who,bootstrap:hrDispatch_('bootstrap',{lite:p.lite===true,summaryOnly:p.summaryOnly===true},who.email)};else if(hrAuthPortalRole_(who.role)){result={user:who};if(p.includePortal===true){try{result=hrPortalDispatch_({action:'portalRead',sessionToken:p.sessionToken},true);}catch(err){if(['AUTH_REQUIRED','ADMIN_REQUIRED'].includes(err.message))throw err;/* preserve the ordinary portal retry/error path */}}}else throw Error('ADMIN_REQUIRED');}else if(['attendanceEvidenceRead','attendanceEvidencePolicySave'].includes(p.action))result=hrAttendanceEvidenceDispatch_(p);else if(['employeePhotoRead','employeePhotoSave','employeePhotoRemove'].includes(p.action))result=hrPhotoDispatch_(p,who);else if(p.action==='dashboardRead'||typeof p.action==='string'&&p.action.startsWith('exchange'))result=hrDashboardDispatch_(p);else if(typeof p.action==='string'&&p.action.startsWith('kpi'))result=hrKpiDispatch_(p);else if(typeof p.action==='string'&&p.action.startsWith('payrun'))result=hrPayrunDispatch_(p);else if(hrAuthPortalRole_(who.role))result=hrPortalDispatch_(p);else{if(!['ADMIN','HR'].includes(who.role))throw Error('ADMIN_REQUIRED');result=typeof p.action==='string'&&p.action.startsWith('payroll')?hrPayrollDispatch_(p.action,p,who):hrDispatch_(p.action,p,who.email);}}return ContentService.createTextOutput(JSON.stringify({ok:true,result})).setMimeType(ContentService.MimeType.JSON);}catch(err){const error=/^[A-Z_]{1,60}$/.test(err.message)?err.message:'HR_BACKEND_ERROR';return ContentService.createTextOutput(JSON.stringify({ok:false,error})).setMimeType(ContentService.MimeType.JSON);}}

function hrInclude_(name){return HtmlService.createHtmlOutputFromFile(name).getContent();}
function hrRows_(name){const sh=hrBook_().getSheetByName(name);if(!sh)return [];const rows=sh.getDataRange().getValues();if(rows.length<2)return [];const headers=rows.shift();return rows.filter(r=>r[0]).map(r=>Object.fromEntries(headers.map((h,i)=>[h,r[i] instanceof Date?Utilities.formatDate(r[i],'Asia/Jakarta','yyyy-MM-dd'):(['TELEPON','KONTAK_DARURAT_TELEPON','MULAI','SELESAI','MASUK','PULANG','PERIODE'].includes(h)&&typeof r[i]==='string'&&r[i].startsWith("'")?r[i].slice(1):r[i])])));}
function hrText_(v,max){if(typeof v!=='string'||v.trim().length>(max||160))throw Error('DATA_TIDAK_VALID');const s=v.trim();if(/^[=+@\-]/.test(s))throw Error('AWAL_TEKS_TIDAK_VALID');return s;}
function hrDate_(s){if(s===undefined||s===null||s==='')return '';if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s))throw Error('TANGGAL_TIDAK_VALID');const d=new Date(s+'T00:00:00Z');if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==s)throw Error('TANGGAL_TIDAK_VALID');return s;}
// Permanent staff numbers. The script lock already held by hrDispatch_ serializes allocation.
// Keep a high-water mark even if a record is eventually removed; failed writes can leave gaps.
function hrNipParts_(nip){const match=/^BCI-(\d{4})-(\d{4})$/.exec(String(nip||''));return match&&Number(match[2])>0?{year:match[1],number:Number(match[2])}:null;}
function hrNipYear_(date){const start=hrDate_(date);if(!start)throw Error('TANGGAL_MASUK_WAJIB_NIP');return start.slice(0,4);}
function hrNipHighWater_(year,employees){const key='HR_NIP_LAST_'+year,props=PropertiesService.getScriptProperties(),raw=props.getProperty(key);if(raw!==null&&raw!==undefined&&(!/^\d{1,4}$/.test(raw)||Number(raw)>9999))throw Error('NIP_COUNTER_TIDAK_VALID');
 return Math.max(Number(raw||0),...employees.map(e=>{const n=hrNipParts_(e.NIP);return n&&n.year===year?n.number:0;}));}
function hrNipReserve_(year,number){if(number>9999)throw Error('NIP_URUTAN_HABIS');PropertiesService.getScriptProperties().setProperty('HR_NIP_LAST_'+year,String(number));return 'BCI-'+year+'-'+String(number).padStart(4,'0');}
function hrNextNip_(date,employees){const year=hrNipYear_(date);return hrNipReserve_(year,hrNipHighWater_(year,employees)+1);}
// Owner-only, idempotent conversion. Only NIP cells change; employee IDs and historical records do not.
function hrNipMigrationPlan_(employees){const used=new Set(),ids=new Set(),counters={},changes=[];
 for(const employee of employees){if(ids.has(String(employee.ID)))throw Error('ID_PEGAWAI_DUPLIKAT');ids.add(String(employee.ID));const n=hrNipParts_(employee.NIP);if(n){if(used.has(employee.NIP))throw Error('NIP_SUDAH_ADA');used.add(employee.NIP);}}
 const legacy=employees.filter(e=>!hrNipParts_(e.NIP)).map(e=>({id:String(e.ID),date:hrDate_(e.TANGGAL_MASUK),year:hrNipYear_(e.TANGGAL_MASUK)})).sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
 for(const e of legacy){if(counters[e.year]===undefined)counters[e.year]=hrNipHighWater_(e.year,employees);const n=++counters[e.year];if(n>9999)throw Error('NIP_URUTAN_HABIS');changes.push({id:e.id,nip:'BCI-'+e.year+'-'+String(n).padStart(4,'0')});}
 return {changes,counters,total:employees.length};
}
function hrNipMigration_(apply){hrOwner_();return hrWithBook_(()=>{const lock=LockService.getScriptLock();lock.waitLock(30000);try{
 if(apply)hrTxnRecover_();const sh=hrBook_().getSheetByName('HR_Pegawai');if(!sh)throw Error('JALANKAN_SETUP_HR');const rows=sh.getDataRange().getValues(),headers=rows[0],idCol=headers.indexOf('ID'),nipCol=headers.indexOf('NIP');if(idCol!==0||nipCol<0||!headers.includes('TANGGAL_MASUK'))throw Error('HEADER_TIDAK_SESUAI');
 const plan=hrNipMigrationPlan_(hrRows_('HR_Pegawai'));if(apply&&plan.changes.length){const changes=new Map(plan.changes.map(e=>[e.id,e.nip]));const range=sh.getRange(2,nipCol+1,rows.length-1,1);if(typeof range.getFormulas==='function'&&range.getFormulas().some(r=>r[0]))throw Error('NIP_FORMULA_TIDAK_DIDUKUNG');
  for(const [year,number] of Object.entries(plan.counters))hrNipReserve_(year,number);
  range.setValues(rows.slice(1).map(r=>[changes.get(String(r[idCol]))??r[nipCol]]));SpreadsheetApp.flush();
  const audit=hrBook_().getSheetByName('HR_Audit');audit.appendRow([new Date().toISOString(),Session.getActiveUser().getEmail(),'NIP_STANDARDISASI',String(plan.changes.length)]);
 }
 const summary={total:plan.total,changed:plan.changes.length,mode:apply?'applied':'preview'};console.log(JSON.stringify(summary));return summary;
 }finally{lock.releaseLock();}});}
function previewHRNipMigration(){return hrNipMigration_(false);}
function applyHRNipMigration(){return hrNipMigration_(true);}
const HR_CONTRACT_HEADERS_=['ID','PEGAWAI_ID','BERAKHIR_PADA','MULAI_PADA','JENIS_KONTRAK','KOREKSI_DARI','DIBUAT_PADA','AKTOR','REQUEST_ID','FINGERPRINT','JENIS_NAMA'];
// Accept exactly the legacy 3/4-column layouts or full schema; append columns only.
function hrExtra_(){
 const ss=hrBook_(),sh=ss.getSheetByName('HR_Kontrak');
 if(!sh||!sh.getLastRow())return hrEnsureColumns_('HR_Kontrak',HR_CONTRACT_HEADERS_,[]);
 const h=sh.getRange(1,1,1,sh.getLastColumn()).getValues()[0];
 if(![3,4,10,HR_CONTRACT_HEADERS_.length].includes(h.length)||JSON.stringify(h)!==JSON.stringify(HR_CONTRACT_HEADERS_.slice(0,h.length)))throw Error('HEADER_TIDAK_SESUAI');
 if(h.length<HR_CONTRACT_HEADERS_.length)sh.getRange(1,h.length+1,1,HR_CONTRACT_HEADERS_.length-h.length).setValues([HR_CONTRACT_HEADERS_.slice(h.length)]);
 return sh;
}
function hrContractActive_(rows){const superseded=new Set(rows.map(r=>r.KOREKSI_DARI).filter(Boolean));return rows.filter(r=>!superseded.has(r.ID));}
function hrContractLatest_(rows,id){return hrContractActive_(rows).filter(r=>r.PEGAWAI_ID===id).sort((a,b)=>String(a.MULAI_PADA||'').localeCompare(String(b.MULAI_PADA||''))||String(a.BERAKHIR_PADA||'').localeCompare(String(b.BERAKHIR_PADA||''))).at(-1);}
function hrContractList_(){return hrRows_('HR_Kontrak').map(({REQUEST_ID,FINGERPRINT,...row})=>row);}
function hrContractAudit_(actor,correction,id){
 const action=correction?'CORRECT_CONTRACT':'ADD_CONTRACT';
 if(hrRows_('HR_Audit').some(r=>r.AKSI===action&&r.TARGET===id))return;
 try{hrBook_().getSheetByName('HR_Audit').appendRow([new Date().toISOString(),actor,action,id]);}catch(e){throw Error('KONTRAK_TERSIMPAN_AUDIT_GAGAL');}
}
function hrContractSave_(p,actor){
 if(!/^[a-f0-9-]{20,80}$/.test(p.requestId||''))throw Error('REQUEST_ID_TIDAK_VALID');
 const employee=hrRows_('HR_Pegawai').find(e=>e.ID===p.PEGAWAI_ID);if(!employee)throw Error('PEGAWAI_TIDAK_DITEMUKAN');
 const start=hrDate_(p.MULAI_PADA),end=hrDate_(p.BERAKHIR_PADA),kind=hrText_(p.JENIS_KONTRAK||'',30);
 if(!start)throw Error('MULAI_KONTRAK_WAJIB');
 if((employee.TANGGAL_MASUK&&start<employee.TANGGAL_MASUK)||end&&end<start)throw Error('KONTRAK_SEBELUM_MASUK');
 const correction=p.KOREKSI_DARI||'',rows=hrRows_('HR_Kontrak'),active=hrContractActive_(rows),fingerprint=JSON.stringify([actor,employee.ID,start,end,kind,correction]);
 const duplicate=rows.find(r=>r.REQUEST_ID===p.requestId);if(duplicate){if(duplicate.FINGERPRINT!==fingerprint)throw Error('REQUEST_CONFLICT');hrContractAudit_(actor,correction,duplicate.ID);return {ok:true,id:duplicate.ID,duplicate:true};}
 const kinds=hrKindRows_(),previous=correction?active.find(r=>r.ID===correction&&r.PEGAWAI_ID===employee.ID)?.JENIS_KONTRAK:'';if(!kind||!hrKindInput_(kind,previous,kinds))throw Error('JENIS_KONTRAK_TIDAK_VALID');
 if(!correction&&employee.AKTIF===false)throw Error('PEGAWAI_NONAKTIF');
 if(correction&&!active.some(r=>r.ID===correction&&r.PEGAWAI_ID===employee.ID))throw Error('KONTRAK_SUDAH_DIKOREKSI');
 // The ranges are inclusive. An unspecified boundary is treated conservatively, except empty legacy placeholders.
 const conflict=active.some(r=>r.PEGAWAI_ID===employee.ID&&r.ID!==correction&&(r.MULAI_PADA||r.BERAKHIR_PADA)&&(!r.BERAKHIR_PADA||start<=r.BERAKHIR_PADA)&&(!end||!r.MULAI_PADA||end>=r.MULAI_PADA));
 if(conflict)throw Error('PERIODE_KONTRAK_BERTABRAKAN');
 hrExtra_();const id=Utilities.getUuid();hrUpsert_('HR_Kontrak',{ID:id,PEGAWAI_ID:employee.ID,MULAI_PADA:start,BERAKHIR_PADA:end,JENIS_KONTRAK:kind,JENIS_NAMA:hrKindLabel_(kind,kinds),KOREKSI_DARI:correction,DIBUAT_PADA:new Date().toISOString(),AKTOR:actor,REQUEST_ID:p.requestId,FINGERPRINT:fingerprint});
 hrContractAudit_(actor,correction,id);
 return {ok:true,id};
}
// Journal stays in the same private workbook. Before-images are cleared after a confirmed outcome.
const HR_EMPLOYEE_TXN_HEADERS_=['ID','FINGERPRINT','PEGAWAI_ID','STATUS','AKTOR','WAKTU','SNAPSHOT'];
const HR_AUDIT_HEADERS_=['WAKTU','AKTOR','AKSI','TARGET'];
const HR_EMPLOYEE_TXN_SHEETS_=['HR_Pegawai','HR_Profil','HR_Kontrak','HR_RiwayatKepegawaian'];
// Immutable employment snapshots. Dates are observation times, not backdated effective dates.
const HR_EMPLOYMENT_HISTORY_HEADERS_=['ID','PEGAWAI_ID','JENIS','DICATAT_PADA','AKTOR','DIVISI_DARI_ID','DIVISI_DARI_NAMA','DIVISI_KE_ID','DIVISI_KE_NAMA','JABATAN_DARI_ID','JABATAN_DARI_NAMA','JABATAN_KE_ID','JABATAN_KE_NAMA','STATUS_DARI_ID','STATUS_DARI_NAMA','STATUS_KE_ID','STATUS_KE_NAMA','AKTIF_DARI','AKTIF_KE','CATATAN'];
const HR_EMPLOYMENT_HISTORY_EXTRA_=['ATASAN_DARI_ID','ATASAN_DARI_NAMA','ATASAN_KE_ID','ATASAN_KE_NAMA','ATASAN_DICATAT'];
const HR_EMPLOYMENT_KIND_EXTRA_=['HUBUNGAN_DARI_ID','HUBUNGAN_DARI_NAMA','HUBUNGAN_KE_ID','HUBUNGAN_KE_NAMA','HUBUNGAN_DICATAT'];
function hrEnsureEmploymentHistory_(){const base=HR_EMPLOYMENT_HISTORY_HEADERS_.concat(HR_EMPLOYMENT_HISTORY_EXTRA_),sh=hrBook_().getSheetByName('HR_RiwayatKepegawaian');if(!sh||sh.getLastColumn()!==base.length+HR_EMPLOYMENT_KIND_EXTRA_.length)hrEnsureColumns_('HR_RiwayatKepegawaian',HR_EMPLOYMENT_HISTORY_HEADERS_,HR_EMPLOYMENT_HISTORY_EXTRA_);return hrEnsureColumns_('HR_RiwayatKepegawaian',base,HR_EMPLOYMENT_KIND_EXTRA_);}
const HR_EMPLOYMENT_MASTER_=[['DIVISI','HR_Divisi'],['JABATAN','HR_Jabatan'],['STATUS','HR_Status']];
function hrEmploymentHistory_(id){
 if(typeof id!=='string'||!/^[\w-]{1,80}$/.test(id))throw Error('ID_TIDAK_VALID');
 if(!hrRows_('HR_Pegawai').some(e=>e.ID===id))throw Error('PEGAWAI_TIDAK_DITEMUKAN');
 const sh=hrBook_().getSheetByName('HR_RiwayatKepegawaian');
 if(!sh||!sh.getLastRow())return {history:[]};
 // A read never creates a journal nor repairs an unexpected header silently.
 const headers=sh.getRange(1,1,1,sh.getLastColumn()).getValues()[0];
 if(JSON.stringify(headers)!==JSON.stringify(HR_EMPLOYMENT_HISTORY_HEADERS_)&&JSON.stringify(headers)!==JSON.stringify(HR_EMPLOYMENT_HISTORY_HEADERS_.concat(HR_EMPLOYMENT_HISTORY_EXTRA_))&&JSON.stringify(headers)!==JSON.stringify(HR_EMPLOYMENT_HISTORY_HEADERS_.concat(HR_EMPLOYMENT_HISTORY_EXTRA_,HR_EMPLOYMENT_KIND_EXTRA_)))throw Error('HEADER_TIDAK_SESUAI');
 // Reverse append order preserves same-timestamp changes and no data from other employees is returned.
 return {history:hrRows_('HR_RiwayatKepegawaian').filter(r=>r.PEGAWAI_ID===id).reverse()};
}
function hrManagerInput_(value,old,id,employees){
 const previous=old?.ATASAN_ID||'',manager=value===undefined?previous:value;
 if(typeof manager!=='string'||manager&&!/^[\w-]{1,80}$/.test(manager))throw Error('ATASAN_TIDAK_VALID');
 if(!manager)return '';
 if(manager===id)throw Error('ATASAN_SIKLUS');
 if(old&&manager===previous)return previous; // do not erase or alter an existing assignment during unrelated edits
 const byId=new Map(employees.map(e=>[e.ID,e])),selected=byId.get(manager);
 if(!selected||selected.AKTIF===false)throw Error('ATASAN_TIDAK_VALID');
 const seen=new Set([id]);let next=manager;
 while(next){
  if(seen.has(next))throw Error('ATASAN_SIKLUS');
  seen.add(next);const employee=byId.get(next);if(!employee)throw Error('ATASAN_RANTAI_TIDAK_VALID');
  next=employee.ATASAN_ID||'';
 }
 return manager;
}
function hrEmploymentChange_(old,current,masters,note,actor,time,employees,relationship){
 const archiveChanged=!!old&&!!old.DIARSIPKAN_PADA!==!!current.DIARSIPKAN_PADA;
 const changed=archiveChanged||!!relationship&&relationship.before!==relationship.after||!old||HR_EMPLOYMENT_MASTER_.some(([key])=>old[key+'_ID']!==current[key+'_ID'])||(old.AKTIF!==false)!==current.AKTIF||(old.ATASAN_ID||'')!==(current.ATASAN_ID||'');
 if(!changed){if(note)throw Error('CATATAN_TANPA_PERUBAHAN');return null;}
 const row={ID:Utilities.getUuid(),PEGAWAI_ID:current.ID,JENIS:archiveChanged?(current.DIARSIPKAN_PADA?'ARSIP':'PULIHKAN'):old?'PERUBAHAN':'PENCATATAN_AWAL',DICATAT_PADA:time,AKTOR:actor,AKTIF_DARI:old?old.AKTIF!==false:'',AKTIF_KE:current.AKTIF,CATATAN:note};
 for(const [key] of HR_EMPLOYMENT_MASTER_){
  const before=old?.[key+'_ID']||'',after=current[key+'_ID']||'',lookup=value=>masters[key].find(m=>m.ID===value)?.NAMA||'';
  row[key+'_DARI_ID']=before;row[key+'_DARI_NAMA']=lookup(before);row[key+'_KE_ID']=after;row[key+'_KE_NAMA']=lookup(after);
 }
 const before=old?.ATASAN_ID||'',after=current.ATASAN_ID||'',managerName=value=>employees.find(e=>e.ID===value)?.NAMA||'';
 row.ATASAN_DICATAT=true;row.ATASAN_DARI_ID=before;row.ATASAN_DARI_NAMA=managerName(before);row.ATASAN_KE_ID=after;row.ATASAN_KE_NAMA=managerName(after);
 if(relationship){row.HUBUNGAN_DICATAT=true;row.HUBUNGAN_DARI_ID=relationship.before;row.HUBUNGAN_KE_ID=relationship.after;row.HUBUNGAN_DARI_NAMA=hrKindLabel_(relationship.before,relationship.kinds);row.HUBUNGAN_KE_NAMA=hrKindLabel_(relationship.after,relationship.kinds);}
 return {name:'HR_RiwayatKepegawaian',data:row};
}
function hrFlush_(){SpreadsheetApp.flush();}
function hrTxnJournal_(create){
 const existing=hrBook_().getSheetByName('HR_TransaksiPegawai');
 if(!existing&&!create)return null;
 return hrEnsureColumns_('HR_TransaksiPegawai',HR_EMPLOYEE_TXN_HEADERS_,[]);
}
function hrTxnRows_(sh){
 if(!sh)return [];
 return sh.getDataRange().getValues().slice(1).map((r,i)=>({row:i+2,requestId:r[0],fingerprint:r[1],id:r[2],status:r[3],actor:r[4],time:r[5],snapshot:r[6]})).filter(r=>r.requestId);
}
function hrStable_(value){
 if(Array.isArray(value))return value.map(hrStable_);
 if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(k=>[k,hrStable_(value[k])]));
 return value;
}
function hrEmployeeFingerprint_(p,actor){
 // Only accepted employee fields; never include session tokens or unrelated request metadata.
 const fields=['ID','REVISI','NIP','NAMA','EMAIL','TELEPON','DIVISI_ID','JABATAN_ID','STATUS_ID','TANGGAL_MASUK','AKTIF','PROFIL','MULAI_KONTRAK','BERAKHIR_PADA','CATATAN_MUTASI','ATASAN_ID'];
 const payload=Object.fromEntries(fields.filter(k=>Object.prototype.hasOwnProperty.call(p,k)).map(k=>[k,p[k]]));
 return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,JSON.stringify(hrStable_({actor,payload}))));
}
function hrSnapshot_(name,id){
 const sh=hrBook_().getSheetByName(name),values=sh.getDataRange().getValues(),i=values.findIndex((r,n)=>n>0&&String(r[0])===id);
 if(i<0)return {name,id,row:null};
 const range=sh.getRange(i+1,1,1,values[0].length),formulas=typeof range.getFormulas==='function'?range.getFormulas()[0]:[];
 return {name,id,row:values[i].map((v,j)=>formulas[j]?{formula:formulas[j]}:v instanceof Date?{date:v.getTime()}:v)};
}
function hrRestore_(snapshot){
 const {name,id,row}=snapshot;if(!HR_EMPLOYEE_TXN_SHEETS_.includes(name)||!id)throw Error('HR_JURNAL_TIDAK_VALID');
 const sh=hrBook_().getSheetByName(name),values=sh.getDataRange().getValues(),i=values.findIndex((r,n)=>n>0&&String(r[0])===id);
 if(row){
  if(i>0&&JSON.stringify(hrSnapshot_(name,id).row)===JSON.stringify(row))return;
  const restored=row.map(v=>v&&typeof v==='object'?(Object.prototype.hasOwnProperty.call(v,'date')?new Date(v.date):v.formula):typeof v==='string'&&v.startsWith('=')?"'"+v:v);
  if(i<0)sh.appendRow(restored);else sh.getRange(i+1,1,1,restored.length).setValues([restored]);
 }else if(i>0)sh.deleteRow(i+1);
}
function hrTxnStatus_(sh,t,status){
 sh.getRange(t.row,1,1,HR_EMPLOYEE_TXN_HEADERS_.length).setValues([[t.requestId,t.fingerprint,t.id,status,t.actor,t.time,'']]);hrFlush_();
}
function hrTxnAudit_(t){
 const sh=hrEnsureColumns_('HR_Audit',HR_AUDIT_HEADERS_,['REQUEST_ID']);
 // This audit row is the durable commit marker. A lost response must not duplicate the employee or audit.
 return {sh,committed:sh.getDataRange().getValues().slice(1).some(r=>r[4]===t.requestId&&r[1]===t.actor&&r[2]==='saveEmployee'&&r[3]===t.id)};
}
function hrTxnRecoverOne_(sh,t){
 try{
  if(hrTxnAudit_(t).committed){hrTxnStatus_(sh,t,'COMMITTED');return true;}
  const snapshots=JSON.parse(t.snapshot);if(!Array.isArray(snapshots)||!snapshots.length)throw Error('HR_JURNAL_TIDAK_VALID');
  for(const snapshot of snapshots.reverse())hrRestore_(snapshot);
  hrFlush_();hrTxnStatus_(sh,t,'ROLLED_BACK');return false;
 }catch(e){throw Error('PEGAWAI_SIMPAN_BELUM_PULIH');}
}
// Call exclusively while holding the script lock. Readers must not see an incomplete employee transaction.
function hrTxnRecover_(){
 const sh=hrTxnJournal_(false);
 for(const t of hrTxnRows_(sh)){
  if(t.status==='PREPARED')hrTxnRecoverOne_(sh,t);
  else if(!['COMMITTED','ROLLED_BACK'].includes(t.status))throw Error('HR_JURNAL_TIDAK_VALID');
 }
}
function hrEmployeeWrite_(writes,actor,id,requestId,fingerprint,prior){
 const snapshots=writes.map(w=>hrSnapshot_(w.name,w.data.ID));
 const sh=hrTxnJournal_(true),time=new Date().toISOString(),t={row:prior?prior.row:sh.getLastRow()+1,requestId,fingerprint,id,actor,time,snapshot:JSON.stringify(snapshots)};
 // Never exceed the Sheets per-cell content limit; abort before changing any employee.
 if(t.snapshot.length>45000)throw Error('HR_JURNAL_TERLALU_BESAR');
 // Validate audit layout and persist the before-images before touching employee records.
 hrTxnAudit_(t);sh.getRange(t.row,1,1,HR_EMPLOYEE_TXN_HEADERS_.length).setValues([[requestId,fingerprint,id,'PREPARED',actor,time,t.snapshot]]);hrFlush_();
 try{
  for(const w of writes)hrUpsert_(w.name,w.data);
  hrFlush_();hrTxnAudit_(t).sh.appendRow([time,actor,'saveEmployee',id,requestId]);hrFlush_();
  hrTxnStatus_(sh,t,'COMMITTED');
 }catch(err){
  // A failed response after the audit write is already committed; otherwise restore.
  if(hrTxnRecoverOne_(sh,t))return {ok:true,id,duplicate:true};
  throw err;
 }
 return {ok:true,id};
}
function hrUpsert_(name,data){const sh=hrBook_().getSheetByName(name);if(!sh)throw Error('JALANKAN_SETUP_HR');const values=sh.getDataRange().getValues(),headers=values[0];let row=values.findIndex((r,i)=>i>0&&String(r[0])===data.ID);if(row>0){const old=Object.fromEntries(headers.map((h,i)=>[h,values[row][i]]));if('REVISI' in old&&Number(data.REVISI)!==Number(old.REVISI))throw Error('DATA_BERUBAH_MUAT_ULANG');data={...old,...data};}if('REVISI' in data)data.REVISI=Number(data.REVISI||0)+1;const record=headers.map(h=>data[h]===undefined?'':data[h]);if(row>0)sh.getRange(row+1,1,1,headers.length).setValues([record]);else sh.appendRow(record);return data.ID;}
// Archive is reversible; never delete employee IDs, NIPs or linked records.
function hrEnsureEmployee_(){
 const sh=hrBook_().getSheetByName('HR_Pegawai');
 if(sh&&sh.getLastColumn()===HR_EMPLOYEE_BASE_HEADERS_.length+2)return hrEnsureColumns_('HR_Pegawai',HR_EMPLOYEE_BASE_HEADERS_.concat(['ATASAN_ID']),['DIARSIPKAN_PADA']);
 hrEnsureColumns_('HR_Pegawai',HR_EMPLOYEE_BASE_HEADERS_,['ATASAN_ID']);
 return hrEnsureColumns_('HR_Pegawai',HR_EMPLOYEE_BASE_HEADERS_.concat(['ATASAN_ID']),['DIARSIPKAN_PADA']);
}
function hrEmployeeArchive_(action,p,actor){
 if(p.confirmed!==true)throw Error('KONFIRMASI_ARSIP_WAJIB');
 if(typeof p.ID!=='string'||!/^[\w-]{1,80}$/.test(p.ID)||typeof p.requestId!=='string'||!/^[a-f0-9-]{20,80}$/.test(p.requestId))throw Error('DATA_TIDAK_VALID');
 const fingerprint=Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,JSON.stringify([action,actor,p.ID,p.REVISI])));
 const prior=hrTxnRows_(hrTxnJournal_(false)).find(t=>t.requestId===p.requestId);
 if(prior){if(prior.fingerprint!==fingerprint)throw Error('REQUEST_CONFLICT');if(prior.status==='COMMITTED')return {ok:true,id:prior.id,duplicate:true};}
 const employees=hrRows_('HR_Pegawai'),old=employees.find(e=>e.ID===p.ID),archive=action==='employeeArchive';
 if(!old)throw Error('PEGAWAI_TIDAK_DITEMUKAN');if(Number(old.REVISI)!==Number(p.REVISI))throw Error('DATA_BERUBAH_MUAT_ULANG');
 if(archive===!!old.DIARSIPKAN_PADA)throw Error('DATA_BERUBAH_MUAT_ULANG');
 if(archive&&employees.some(e=>e.ATASAN_ID===old.ID&&e.AKTIF!==false))throw Error('ATASAN_MASIH_MEMILIKI_BAWAHAN');
 const now=new Date().toISOString(),current={...old,AKTIF:false,DIARSIPKAN_PADA:archive?now:'',DIUBAH_PADA:now};
 const masters=Object.fromEntries(HR_EMPLOYMENT_MASTER_.map(([key,sheet])=>[key,hrRows_(sheet)]));
 const history=hrEmploymentChange_(old,current,masters,archive?'Pegawai diarsipkan; data dan NIP dipertahankan.':'Pegawai dipulihkan sebagai nonaktif.',actor,now,employees);
 hrEnsureEmployee_();hrEnsureEmploymentHistory_();
 return hrEmployeeWrite_([{name:'HR_Pegawai',data:{ID:old.ID,REVISI:old.REVISI,AKTIF:false,DIARSIPKAN_PADA:current.DIARSIPKAN_PADA,DIUBAH_PADA:now}},history],actor,old.ID,p.requestId,fingerprint,prior);
}
function hrRequest(action,p){hrOwner_();return hrWithBook_(()=>hrDispatch_(action,p||{},Session.getActiveUser().getEmail()));}
function hrDispatch_(action,p,actor){const lock=LockService.getScriptLock();lock.waitLock(30000);try{hrTxnRecover_();if(['employeeArchive','employeeRestore'].includes(action))return hrEmployeeArchive_(action,p,actor);if(action==='leaveRead')return hrLeaveRead_(p);if(action==='leaveTypeSave')return hrLeaveTypeSave_(p,actor);if(action==='leaveQuotaSave')return hrLeaveQuotaSave_(p,actor);if(action==='leaveRequestSave')return hrLeaveRequestSave_(p,actor);if(action==='leaveDecision')return hrLeaveDecision_(p,actor);if(action==='leaveHistory')return hrLeaveHistory_(p);if(action==='attendanceRead')return hrAttendanceRead_(p);if(action==='attendanceHistory')return hrAttendanceHistory_(p);if(action==='attendanceSave')return hrAttendanceSave_(p,actor);if(action==='attendanceRegularSave')return hrRegularSave_(p,actor);if(action==='attendanceShiftSave')return hrAttendanceShiftSave_(p,actor);if(action==='bootstrap'){const core={user:actor,profilePhotoEnabled:true,employees:p.lite===true&&p.summaryOnly===true?hrRows_('HR_Pegawai'):hrProfileEmployees_(),divisions:hrRows_('HR_Divisi'),positions:hrRows_('HR_Jabatan'),relationshipKinds:hrKindRows_()};if(p.lite===true)return {...core,detailsDeferred:true};return {...core,statuses:hrRows_('HR_Status'),documents:hrDocumentList_(),documentRequirements:hrRows_('HR_PersyaratanDokumen'),contracts:hrContractList_(),storageReady:!!PropertiesService.getScriptProperties().getProperty('HR_DOCS_FOLDER_ID')};}if(action==='saveDocumentRequirement')return hrDocumentRequirementSave_(p,actor);if(action==='saveDocumentExpiry')return hrDocumentExpirySave_(p,actor);if(action==='employmentHistory')return hrEmploymentHistory_(p.PEGAWAI_ID);if(action==='downloadDocument')return hrDownloadDocument_(p);if(action==='saveContract')return hrContractSave_(p,actor);let id=p.ID||Utilities.getUuid();if(p.ID&&!/^[\w-]{1,80}$/.test(p.ID))throw Error('ID_TIDAK_VALID');if(action==='saveMaster'){if(p.kind==='relationshipKinds')return hrKindSave_(p,actor);const names={divisions:'HR_Divisi',positions:'HR_Jabatan',statuses:'HR_Status'};if(!names[p.kind])throw Error('JENIS_TIDAK_VALID');const name=hrText_(p.NAMA);if(!name)throw Error('NAMA_WAJIB');if(hrRows_(names[p.kind]).some(r=>r.ID!==id&&String(r.NAMA).toLowerCase()===name.toLowerCase()))throw Error('NAMA_SUDAH_ADA');hrUpsert_(names[p.kind],{ID:id,NAMA:name,AKTIF:p.AKTIF!==false,REVISI:p.REVISI||0});}
else if(action==='saveEmployee'){
 const requestId=p.requestId===undefined?Utilities.getUuid():p.requestId;if(typeof requestId!=='string'||!/^[a-f0-9-]{20,80}$/.test(requestId))throw Error('REQUEST_ID_TIDAK_VALID');
 const fingerprint=hrEmployeeFingerprint_(p,actor),prior=hrTxnRows_(hrTxnJournal_(false)).find(t=>t.requestId===requestId);
 if(prior){if(prior.fingerprint!==fingerprint)throw Error('REQUEST_CONFLICT');if(prior.status==='COMMITTED')return {ok:true,id:prior.id,duplicate:true};id=prior.id;}
 const name=hrText_(p.NAMA);if(!name)throw Error('NAMA_WAJIB');const email=hrText_(p.EMAIL||'');if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw Error('EMAIL_TIDAK_VALID');
 const employees=hrRows_('HR_Pegawai'),old=employees.find(r=>r.ID===id);if(p.ID&&!old)throw Error('PEGAWAI_TIDAK_DITEMUKAN');if(old?.DIARSIPKAN_PADA)throw Error('PEGAWAI_DIARSIPKAN');if(old&&Number(p.REVISI)!==Number(old.REVISI))throw Error('DATA_BERUBAH_MUAT_ULANG');
 const manager=hrManagerInput_(p.ATASAN_ID,old,id,employees);const masters={};for(const [key,sheet] of HR_EMPLOYMENT_MASTER_){const field=key+'_ID';masters[key]=hrRows_(sheet);if(key==='STATUS'&&p[field]===undefined)continue;if(!masters[key].some(r=>r.ID===p[field]&&(r.AKTIF===true||old&&old[field]===r.ID)))throw Error('PILIH_MASTER_DATA_VALID');}
 if(p.AKTIF!==undefined&&typeof p.AKTIF!=='boolean')throw Error('DATA_TIDAK_VALID');const active=p.AKTIF===undefined?(old?old.AKTIF!==false:true):p.AKTIF,note=hrText_(p.CATATAN_MUTASI===undefined?'':p.CATATAN_MUTASI,300);
 const relationshipKinds=hrKindRows_(),oldProfile=hrRows_('HR_Profil').find(r=>r.PEGAWAI_ID===id),profile=hrProfileInput_(p.PROFIL,oldProfile,relationshipKinds),existingContract=hrContractLatest_(hrRows_('HR_Kontrak'),id);
 if(!old&&p.STATUS_ID===undefined&&!profile.JENIS_KONTRAK)throw Error('JENIS_HUBUNGAN_WAJIB');
 const contractStart=hrDate_(p.MULAI_KONTRAK===undefined?existingContract?.MULAI_PADA||'':p.MULAI_KONTRAK),end=hrDate_(p.BERAKHIR_PADA===undefined?existingContract?.BERAKHIR_PADA||'':p.BERAKHIR_PADA),phone=hrPhone_(p.TELEPON||''),start=hrDate_(p.TANGGAL_MASUK||'');
 if(end&&(start&&end<start||contractStart&&end<contractStart)||start&&contractStart&&contractStart<start)throw Error('KONTRAK_SEBELUM_MASUK');
 if(old&&(contractStart!==(existingContract?.MULAI_PADA||'')||end!==(existingContract?.BERAKHIR_PADA||'')))throw Error('GUNAKAN_MENU_KONTRAK');
 const nip=old?old.NIP:hrNextNip_(start,employees);if(!nip)throw Error('NIP_WAJIB');
 const now=new Date().toISOString();
 const writes=[{name:'HR_Pegawai',data:{ID:id,NIP:nip,NAMA:name,EMAIL:email,TELEPON:phone,DIVISI_ID:p.DIVISI_ID,JABATAN_ID:p.JABATAN_ID,STATUS_ID:p.STATUS_ID===undefined?old?.STATUS_ID||'':p.STATUS_ID,ATASAN_ID:manager,TANGGAL_MASUK:start,AKTIF:active,REVISI:p.REVISI||0,DIBUAT_PADA:old?old.DIBUAT_PADA:now,DIUBAH_PADA:now}},{name:'HR_Profil',data:{...profile,ID:id,PEGAWAI_ID:id,REVISI:oldProfile?oldProfile.REVISI:0,DIUBAH_PADA:now}}];
 if(!old&&(contractStart||end))writes.push({name:'HR_Kontrak',data:{ID:Utilities.getUuid(),PEGAWAI_ID:id,BERAKHIR_PADA:end,MULAI_PADA:contractStart,JENIS_KONTRAK:profile.JENIS_KONTRAK,JENIS_NAMA:hrKindLabel_(profile.JENIS_KONTRAK,relationshipKinds),DIBUAT_PADA:now,AKTOR:actor}});
 const history=hrEmploymentChange_(old,writes[0].data,masters,note,actor,now,employees,{before:oldProfile?.JENIS_KONTRAK||'',after:profile.JENIS_KONTRAK||'',kinds:relationshipKinds});
 hrExtra_();hrEnsureProfile_();hrEnsureEmployee_();
 if(history){hrEnsureEmploymentHistory_();writes.push(history);}
 return hrEmployeeWrite_(writes,actor,id,requestId,fingerprint,prior);
}
else if(action==='uploadDocument')return hrManagedUpload_(p,actor);
else if(action==='saveDocument'){if(!hrRows_('HR_Pegawai').some(r=>r.ID===p.PEGAWAI_ID))throw Error('PILIH_PEGAWAI');if(!/^[\w-]{10,200}$/.test(p.DRIVE_FILE_ID||''))throw Error('ID_FILE_DRIVE_TIDAK_VALID');const name=hrText_(p.NAMA),kind=hrText_(p.JENIS,80);if(!name||!kind)throw Error('LENGKAPI_DOKUMEN');const expiry=hrDate_(p.BERLAKU_SAMPAI);hrEnsureColumns_('HR_Dokumen',HR_DOCUMENT_BASE_HEADERS_,['BERLAKU_SAMPAI']);hrUpsert_('HR_Dokumen',{ID:id,PEGAWAI_ID:p.PEGAWAI_ID,NAMA:name,JENIS:kind,DRIVE_FILE_ID:p.DRIVE_FILE_ID,DIBUAT_PADA:new Date().toISOString(),...(p.BERLAKU_SAMPAI!==undefined?{BERLAKU_SAMPAI:expiry}:{})});}
else throw Error('AKSI_TIDAK_VALID');hrBook_().getSheetByName('HR_Audit').appendRow([new Date().toISOString(),actor,action,id]);return {ok:true};}finally{lock.releaseLock();}}
