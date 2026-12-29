const {test}=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {fixture}=require('./fixture.cjs');
function sample(){const f=fixture();for(const [kind,NAMA] of [['divisions','Divisi Uji'],['positions','Jabatan Uji'],['statuses','Tetap']])f.request('saveMaster',{kind,NAMA});const d=f.request('bootstrap');const base={NAMA:'Pegawai Uji',DIVISI_ID:d.divisions[0].ID,JABATAN_ID:d.positions[0].ID,STATUS_ID:d.statuses[0].ID};const save=(p={})=>f.c.hrRequest('saveEmployee',{...base,requestId:crypto.randomUUID(),...p}),employees=()=>f.request('bootstrap').employees;return{f,save,employees,base};}
test('NIP allocation uses join year, not supplied text; no reuse after inactivity, year correction or row deletion',()=>{
 const {f,save,employees}=sample();
 assert.throws(()=>save(),/TANGGAL_MASUK_WAJIB_NIP/);
 assert.throws(()=>save({TANGGAL_MASUK:'2026-02-30'}),/TANGGAL_TIDAK_VALID/);
 const a=save({TANGGAL_MASUK:'2025-12-31',NIP:'FORGED'}),b=save({TANGGAL_MASUK:'2025-01-01',NIP:'FORGED'}),c=save({TANGGAL_MASUK:'2026-01-01'});
 assert.deepEqual(Array.from(employees(),x=>x.NIP),['BCI-2025-0001','BCI-2025-0002','BCI-2026-0001']);
 const one=employees().find(e=>e.ID===a.id);
 save({...one,TANGGAL_MASUK:'2024-12-31',NIP:'BCI-2024-9999',AKTIF:false});
 assert.equal(employees().find(e=>e.ID===a.id).NIP,'BCI-2025-0001');
 f.sheets.HR_Pegawai.deleteRow(3);const next=save({TANGGAL_MASUK:'2025-10-01'});
 assert.equal(employees().find(e=>e.ID===next.id).NIP,'BCI-2025-0003');
 assert.equal(f.props.get('HR_NIP_LAST_2025'),'3');
});
test('idempotent retry does not consume another NIP and counter detects full year',()=>{
 const {f,save,employees}=sample();const p={TANGGAL_MASUK:'2027-01-01',requestId:crypto.randomUUID()};
 const a=save(p),b=save(p);assert.equal(a.id,b.id);assert.equal(employees()[0].NIP,'BCI-2027-0001');assert.equal(f.props.get('HR_NIP_LAST_2027'),'1');
 f.props.set('HR_NIP_LAST_2027','9999');assert.throws(()=>save({TANGGAL_MASUK:'2027-02-01'}),/NIP_URUTAN_HABIS/);
 assert.equal(employees().length,1);
});
test('owner-only preview and migration convert legacy numbers in hire-date order without touching other employee columns or account links',()=>{
 const {f,save,employees}=sample();const a=save({TANGGAL_MASUK:'2025-08-01'}),b=save({TANGGAL_MASUK:'2025-01-01'}),c=save({TANGGAL_MASUK:'2024-01-01'});
 const sh=f.sheets.HR_Pegawai,head=sh.rows[0],nip=head.indexOf('NIP');sh.rows[1][nip]='LEGACY-A';sh.rows[2][nip]='LEGACY-B';f.props.delete('HR_NIP_LAST_2025');
 const before=JSON.stringify(sh.rows.map(r=>r.filter((_,i)=>i!==nip))),props=JSON.stringify([...f.props]),old=JSON.stringify(sh.rows),other=JSON.stringify(f.sheets.HR_Profil.rows);
 assert.equal(f.c.previewHRNipMigration().changed,2);assert.equal(JSON.stringify(sh.rows),old);assert.equal(JSON.stringify([...f.props]),props);
 f.setUser('other@example.test','owner@example.test');assert.throws(()=>f.c.applyHRNipMigration(),/OWNER_REQUIRED/);f.setUser('owner@example.test');
 assert.equal(f.c.applyHRNipMigration().changed,2);
 assert.equal(employees().find(e=>e.ID===b.id).NIP,'BCI-2025-0001');assert.equal(employees().find(e=>e.ID===a.id).NIP,'BCI-2025-0002');
 assert.equal(employees().find(e=>e.ID===c.id).NIP,'BCI-2024-0001');assert.equal(JSON.stringify(sh.rows.map(r=>r.filter((_,i)=>i!==nip))),before);assert.equal(JSON.stringify(f.sheets.HR_Profil.rows),other);
 assert.equal(f.c.applyHRNipMigration().changed,0);assert.equal(employees().length,3);
 const next=save({TANGGAL_MASUK:'2025-12-31'});assert.equal(employees().find(e=>e.ID===next.id).NIP,'BCI-2025-0003');
});
test('migration fails closed when legacy hire date missing; no partial renumbering',()=>{
 const {f,save}=sample();save({TANGGAL_MASUK:'2025-03-01'});save({TANGGAL_MASUK:'2025-04-01'});const sh=f.sheets.HR_Pegawai,h=sh.rows[0];sh.rows[1][h.indexOf('NIP')]='OLD-A';sh.rows[2][h.indexOf('NIP')]='OLD-B';sh.rows[2][h.indexOf('TANGGAL_MASUK')]='';const stable=JSON.stringify(sh.rows);
 assert.throws(()=>f.c.applyHRNipMigration(),/TANGGAL_MASUK_WAJIB_NIP/);assert.equal(JSON.stringify(sh.rows),stable);
});
