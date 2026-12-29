const {test}=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const{fixture}=require('./fixture.cjs');
function employee(f){
 for(const [kind,NAMA]of [['divisions','Operasional'],['positions','Teknisi'],['statuses','Kontrak']])f.request('saveMaster',{kind,NAMA});
 const d=f.request('bootstrap'),p={NAMA:'Pegawai Uji',NIP:'HR-001',DIVISI_ID:d.divisions[0].ID,JABATAN_ID:d.positions[0].ID,STATUS_ID:d.statuses[0].ID,TANGGAL_MASUK:'2026-01-01',MULAI_KONTRAK:'2026-01-05',BERAKHIR_PADA:'2026-12-20',PROFIL:{JENIS_KONTRAK:'PKWT'}};
 f.request('saveEmployee',p);return {...p,...f.request('bootstrap').employees[0]};
}
const add=(f,e,patch={})=>f.request('saveContract',{PEGAWAI_ID:e.ID,MULAI_PADA:'2026-12-21',BERAKHIR_PADA:'2027-12-20',JENIS_KONTRAK:'PKWT',requestId:crypto.randomUUID(),...patch});
test('extension appends a new period and old employee edit cannot silently overwrite contract',()=>{
 const f=fixture(),e=employee(f),old=f.request('bootstrap').contracts[0];
 const result=add(f,e);assert(result.ok);
 const all=f.request('bootstrap').contracts;
 assert.equal(all.length,2);assert.equal(all[0].ID,old.ID);assert.equal(all[0].BERAKHIR_PADA,'2026-12-20');
 assert.equal(all[1].MULAI_PADA,'2026-12-21');assert.equal(all[1].BERAKHIR_PADA,'2027-12-20');
 assert.equal('FINGERPRINT' in all[1],false);assert.equal('REQUEST_ID' in all[1],false);
 assert.throws(()=>f.request('saveEmployee',{...e,MULAI_KONTRAK:'2028-01-01',BERAKHIR_PADA:'2028-12-31'}),/GUNAKAN_MENU_KONTRAK/);
 assert.equal(f.request('bootstrap').contracts.length,2);
 const edit={...e};delete edit.MULAI_KONTRAK;delete edit.BERAKHIR_PADA;
 f.request('saveEmployee',edit);
 assert.equal(f.request('bootstrap').contracts.length,2);
});
test('contract dates reject overlap, reversed interval and unknown employee; idempotent retries',()=>{
 const f=fixture(),e=employee(f),id=crypto.randomUUID();
 assert.throws(()=>add(f,e,{MULAI_PADA:'2026-12-20'}),/BERTABRAKAN/);
 assert.throws(()=>add(f,e,{BERAKHIR_PADA:'2026-12-01'}),/KONTRAK_SEBELUM/);
 assert.throws(()=>add(f,e,{MULAI_PADA:''}),/MULAI_KONTRAK_WAJIB/);
 assert.throws(()=>add(f,e,{PEGAWAI_ID:'unknown'}),/PEGAWAI_TIDAK_DITEMUKAN/);
 const r=add(f,e,{requestId:id});assert.equal(add(f,e,{requestId:id}).id,r.id);
 assert.throws(()=>add(f,e,{requestId:id,BERAKHIR_PADA:'2027-12-31'}),/REQUEST_CONFLICT/);
 assert.equal(f.request('bootstrap').contracts.length,2);
});
test('correction keeps old record, supersedes only selected period and rejects stale correction',()=>{
 const f=fixture(),e=employee(f),old=f.request('bootstrap').contracts[0];
 const r=add(f,e,{KOREKSI_DARI:old.ID,MULAI_PADA:'2026-01-05',BERAKHIR_PADA:'2026-12-19'});
 const all=f.request('bootstrap').contracts;
 assert.equal(all.length,2);assert.equal(all[0].BERAKHIR_PADA,'2026-12-20');
 assert.equal(all[1].KOREKSI_DARI,old.ID);assert.equal(all[1].ID,r.id);
 assert.throws(()=>add(f,e,{KOREKSI_DARI:old.ID}),/SUDAH_DIKOREKSI/);
 assert(add(f,e,{MULAI_PADA:'2026-12-20'}).ok);
});
test('legacy missing date preserved and additive migration accepts original 4 columns',()=>{
 const f=fixture(),e=employee(f);
 f.newSheet('HR_Kontrak',[['ID','PEGAWAI_ID','BERAKHIR_PADA','MULAI_PADA'],['legacy',e.ID,'2026-12-20','']]);
 const r=add(f,e);assert(r.ok);
 const all=f.request('bootstrap').contracts;
 assert.equal(all[0].ID,'legacy');assert.equal(all[0].MULAI_PADA,'');assert.equal(all[0].BERAKHIR_PADA,'2026-12-20');
 assert.equal(f.sheets.HR_Kontrak.rows[0].length,11);assert.equal(f.sheets.HR_Kontrak.rows[0].at(-1),'JENIS_NAMA');
});
test('profile edit failure rolls back already-updated employee; does not change contract rows',()=>{
 const f=fixture(),e=employee(f),before=f.request('bootstrap');
 const sh=f.sheets.HR_Profil,range=sh.getRange.bind(sh);let fail=true;
 sh.getRange=(...args)=>{const r=range(...args);return {...r,setValues(values){if(fail){fail=false;throw Error('simulated profile failure');}return r.setValues(values);}};};
 const edit={...e,NAMA:'Changed'};assert.throws(()=>f.request('saveEmployee',edit),/simulated profile failure/);
 const after=f.request('bootstrap');assert.equal(after.employees[0].NAMA,before.employees[0].NAMA);assert.equal(after.employees[0].REVISI,before.employees[0].REVISI);assert.equal(JSON.stringify(after.contracts),JSON.stringify(before.contracts));
 assert(f.request('saveEmployee',edit).ok);
});
test('new employee failure removes only the inserted record; no orphan profile or contract',()=>{
 const f=fixture(),e=employee(f);const sh=f.sheets.HR_Profil,append=sh.appendRow.bind(sh);let fail=true;
 sh.appendRow=row=>{if(fail){fail=false;throw Error('simulated add failure');}return append(row);};
 const p={...e,NIP:'HR002',NAMA:'New'};delete p.ID;delete p.REVISI;
 assert.throws(()=>f.request('saveEmployee',p),/simulated add failure/);
 assert.equal(f.request('bootstrap').employees.length,1);assert.equal(f.request('bootstrap').contracts.length,1);assert.equal(f.sheets.HR_Profil.rows.length,2);
 assert(f.request('saveEmployee',p).ok);
});
test('contract save retries repair failed audit without adding duplicate contract',()=>{
 const f=fixture(),e=employee(f),id=crypto.randomUUID(),sh=f.sheets.HR_Audit,append=sh.appendRow.bind(sh);let fail=true;
 sh.appendRow=row=>{if(fail){fail=false;throw Error('simulated audit failure');}return append(row);};
 assert.throws(()=>add(f,e,{requestId:id}),/KONTRAK_TERSIMPAN_AUDIT_GAGAL/);
 const r=add(f,e,{requestId:id});assert(r.duplicate);
 assert.equal(f.request('bootstrap').contracts.length,2);
 assert.equal(sh.rows.filter(row=>row[2]==='ADD_CONTRACT'&&row[3]===r.id).length,1);
});
test('anonymous contract write denied; inactive employee cannot add new contract period',()=>{
 const f=fixture(),e=employee(f);
 const denied=JSON.parse(f.c.doPost({postData:{contents:JSON.stringify({action:'saveContract',PEGAWAI_ID:e.ID,role:'ADMIN'})}}).text);assert.equal(denied.error,'AUTH_REQUIRED');
 f.request('saveEmployee',{...e,AKTIF:false});
 assert.throws(()=>add(f,e),/PEGAWAI_NONAKTIF/);
});
