const {test}=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {fixture}=require('./fixture.cjs');
function initial(f){
 for(const [kind,NAMA] of [['divisions','Operasional'],['positions','Teknisi'],['statuses','Kontrak']])f.request('saveMaster',{kind,NAMA});
 const d=f.request('bootstrap');
 return {NAMA:'Pegawai Sintetis',NIP:'TEST001',DIVISI_ID:d.divisions[0].ID,JABATAN_ID:d.positions[0].ID,STATUS_ID:d.statuses[0].ID,TANGGAL_MASUK:'2026-01-01',MULAI_KONTRAK:'2026-01-01',BERAKHIR_PADA:'2026-12-31',PROFIL:{JENIS_KONTRAK:'PKWT',ALAMAT:'alamat uji'},requestId:crypto.randomUUID()};
}
const tx=(f,id)=>f.sheets.HR_TransaksiPegawai.rows.find(r=>r[0]===id);
const audit=(f,id)=>f.sheets.HR_Audit.rows.filter(r=>r[4]===id);
const state=f=>JSON.stringify(f.request('bootstrap'));
test('create and edit are idempotent even when a committed response was lost',()=>{
 const f=fixture(),p=initial(f),first=f.request('saveEmployee',p),retry=f.request('saveEmployee',p);
 assert.equal(first.id,retry.id);assert.equal(retry.duplicate,true);
 assert.equal(f.request('bootstrap').employees.length,1);assert.equal(f.request('bootstrap').contracts.length,1);
 assert.equal(audit(f,p.requestId).length,1);assert.equal(tx(f,p.requestId)[3],'COMMITTED');assert.equal(tx(f,p.requestId)[6],'');
 const e=f.request('bootstrap').employees[0],edit={...e,NAMA:'Nama uji baru',requestId:crypto.randomUUID()};
 assert(f.request('saveEmployee',edit).ok);assert(f.request('saveEmployee',edit).duplicate);
 assert.equal(f.request('bootstrap').employees[0].REVISI,2);
 assert.throws(()=>f.request('saveEmployee',{...edit,NAMA:'Berbeda'}),/REQUEST_CONFLICT/);
 f.setUser('other@example.test');assert.throws(()=>f.request('saveEmployee',edit),/REQUEST_CONFLICT/);
});
test('audit commit marker recovers when the audit appends successfully but acknowledgement is lost',()=>{
 const f=fixture(),p=initial(f),sh=f.sheets.HR_Audit,append=sh.appendRow.bind(sh);
 sh.appendRow=r=>{append(r);if(r[4]===p.requestId)throw Error('lost response');};
 assert(f.request('saveEmployee',p).ok);assert(f.request('saveEmployee',p).duplicate);
 assert.equal(f.request('bootstrap').employees.length,1);assert.equal(audit(f,p.requestId).length,1);
 assert.equal(tx(f,p.requestId)[3],'COMMITTED');assert.equal(tx(f,p.requestId)[6],'');
});
test('failed audit before commit restores the old rows and permits an exact retry',()=>{
 const f=fixture(),p=initial(f);f.request('saveEmployee',p);const old=f.request('bootstrap').employees[0],edit={...old,NAMA:'Edit uji',requestId:crypto.randomUUID()},before=state(f),sh=f.sheets.HR_Audit,append=sh.appendRow.bind(sh);let fail=true;
 sh.appendRow=r=>{if(fail&&r[4]===edit.requestId){fail=false;throw Error('write failed');}return append(r);};
 assert.throws(()=>f.request('saveEmployee',edit),/write failed/);
 assert.equal(state(f),before);assert.equal(tx(f,edit.requestId)[3],'ROLLED_BACK');assert.equal(tx(f,edit.requestId)[6],'');assert.equal(audit(f,edit.requestId).length,0);
 assert(f.request('saveEmployee',edit).ok);assert.equal(audit(f,edit.requestId).length,1);
});
test('interrupted rollback remains PREPARED and next bootstrap recovers before returning data',()=>{
 const f=fixture(),p=initial(f);f.request('saveEmployee',p);const old=f.request('bootstrap').employees[0],edit={...old,NAMA:'Edit uji',requestId:crypto.randomUUID()},before=state(f),emp=f.sheets.HR_Pegawai,prof=f.sheets.HR_Profil,empRange=emp.getRange.bind(emp),profRange=prof.getRange.bind(prof);let writes=0;
 emp.getRange=(...args)=>{const r=empRange(...args);return {...r,setValues(v){writes++;if(writes===2)throw Error('rollback interrupted');return r.setValues(v);}}};
 prof.getRange=(...args)=>{const r=profRange(...args);return {...r,setValues(){throw Error('profile interrupted');}}};
 assert.throws(()=>f.request('saveEmployee',edit),/PEGAWAI_SIMPAN_BELUM_PULIH/);
 assert.equal(tx(f,edit.requestId)[3],'PREPARED');assert.notEqual(tx(f,edit.requestId)[6],'');
 emp.getRange=empRange;prof.getRange=profRange;
 assert.equal(state(f),before);assert.equal(tx(f,edit.requestId)[3],'ROLLED_BACK');assert.equal(tx(f,edit.requestId)[6],'');
 assert(f.request('saveEmployee',edit).ok);
});
test('failure inserting initial contract removes new employee and profile; retry reuses employee ID',()=>{
 const f=fixture(),p=initial(f);f.newSheet('HR_Kontrak',[['ID','PEGAWAI_ID','BERAKHIR_PADA','MULAI_PADA']]);const sh=f.sheets.HR_Kontrak,append=sh.appendRow.bind(sh);let failure=true;
 sh.appendRow=r=>{if(failure){failure=false;throw Error('contract append failed');}return append(r);};
 assert.throws(()=>f.request('saveEmployee',p),/contract append failed/);
 assert.equal(f.request('bootstrap').employees.length,0);assert.equal(f.request('bootstrap').contracts.length,0);assert.equal(f.sheets.HR_Profil.rows.length,1);
 const oldId=tx(f,p.requestId)[2];assert.equal(f.request('saveEmployee',p).id,oldId);assert.equal(f.request('bootstrap').employees.length,1);
});
test('journal preparation failure changes no employee data and anonymous requests never create a journal',()=>{
 const f=fixture(),p=initial(f),before=state(f);
 const response=JSON.parse(f.c.doPost({postData:{contents:JSON.stringify({action:'saveEmployee',...p})}}).text);
 assert.equal(response.error,'AUTH_REQUIRED');assert.equal(f.sheets.HR_TransaksiPegawai,undefined);
 const sh=f.newSheet('HR_TransaksiPegawai',[['ID','FINGERPRINT','PEGAWAI_ID','STATUS','AKTOR','WAKTU','SNAPSHOT']]),range=sh.getRange.bind(sh);
 sh.getRange=(...args)=>{const r=range(...args);return {...r,setValues(){throw Error('journal write failed');}}};
 assert.throws(()=>f.request('saveEmployee',p),/journal write failed/);assert.equal(state(f),before);assert.equal(audit(f,p.requestId).length,0);
});
test('request-scoped workbook handle reduces bootstrap and employee writes to one open, no cross-request cache',()=>{
 const f=fixture(),p=initial(f);f.calls.opens=0;f.request('saveEmployee',p);assert.equal(f.calls.opens,1);
 f.calls.opens=0;f.request('bootstrap');assert.equal(f.calls.opens,1);
 f.calls.opens=0;f.request('bootstrap');assert.equal(f.calls.opens,1);
 f.c.setupHR();assert.equal(f.sheets.HR_Audit.rows[0][4],'REQUEST_ID');
});
test('a failed journal finalization after commit is resolved on the next authenticated read without duplicating rows',()=>{
 const f=fixture(),p=initial(f),sh=f.newSheet('HR_TransaksiPegawai',[['ID','FINGERPRINT','PEGAWAI_ID','STATUS','AKTOR','WAKTU','SNAPSHOT']]),range=sh.getRange.bind(sh);
 sh.getRange=(...args)=>{const r=range(...args);return {...r,setValues(values){if(values[0][3]==='COMMITTED')throw Error('finalization unavailable');return r.setValues(values);}}};
 assert.throws(()=>f.request('saveEmployee',p),/PEGAWAI_SIMPAN_BELUM_PULIH/);
 assert.equal(tx(f,p.requestId)[3],'PREPARED');assert.equal(audit(f,p.requestId).length,1);
 sh.getRange=range;
 assert.equal(f.request('bootstrap').employees.length,1);
 assert.equal(tx(f,p.requestId)[3],'COMMITTED');assert.equal(tx(f,p.requestId)[6],'');
 assert(f.request('saveEmployee',p).duplicate);assert.equal(audit(f,p.requestId).length,1);
});
