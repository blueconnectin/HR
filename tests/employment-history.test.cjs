const {test}=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto'),fs=require('node:fs'),vm=require('node:vm');
const {fixture}=require('./fixture.cjs');
function prepare(){
 const f=fixture();for(const [kind,NAMA] of [['divisions','Project'],['divisions','Planning'],['positions','Teknisi'],['positions','Supervisor'],['statuses','Kontrak'],['statuses','Tetap']])f.request('saveMaster',{kind,NAMA});
 const d=f.request('bootstrap'),payload={NAMA:'Pegawai Sintetis',NIP:'SYNTH-001',DIVISI_ID:d.divisions[0].ID,JABATAN_ID:d.positions[0].ID,STATUS_ID:d.statuses[0].ID,TANGGAL_MASUK:'2025-01-01',MULAI_KONTRAK:'2025-01-01',BERAKHIR_PADA:'2027-01-01',PROFIL:{JENIS_KONTRAK:'PKWT'},requestId:crypto.randomUUID()};
 const id=f.request('saveEmployee',payload).id;
 const employee=()=>f.request('bootstrap').employees.find(e=>e.ID===id);
 const history=()=>f.request('employmentHistory',{PEGAWAI_ID:id}).history;
 const change=(patch={})=>({...employee(),requestId:crypto.randomUUID(),DIVISI_ID:d.divisions[1].ID,JABATAN_ID:d.positions[1].ID,STATUS_ID:d.statuses[1].ID,AKTIF:false,CATATAN_MUTASI:'Mutasi operasional',...patch});
 return {f,d,payload,id,employee,history,change};
}
test('initial assignment is recorded at observation time; mutation stores old and new division, job, status and activity once',()=>{
 const {f,d,id,employee,history,change}=prepare();
 let h=history();assert.equal(h.length,1);assert.equal(h[0].JENIS,'PENCATATAN_AWAL');assert.equal(h[0].DIVISI_DARI_ID,'');assert.equal(h[0].DIVISI_KE_NAMA,'Project');assert.equal(h[0].AKTIF_KE,true);assert.equal(h[0].DICATAT_PADA,'2026-12-05T03:00:00.000Z');
 const contractBefore=JSON.stringify(f.request('bootstrap').contracts),p=change(),result=f.request('saveEmployee',p);assert.equal(result.id,id);assert(f.request('saveEmployee',p).duplicate);
 h=history();assert.equal(h.length,2);assert.equal(h[0].JENIS,'PERUBAHAN');assert.equal(h[0].DIVISI_DARI_NAMA,'Project');assert.equal(h[0].DIVISI_KE_NAMA,'Planning');assert.equal(h[0].JABATAN_DARI_NAMA,'Teknisi');assert.equal(h[0].JABATAN_KE_NAMA,'Supervisor');assert.equal(h[0].STATUS_DARI_NAMA,'Kontrak');assert.equal(h[0].STATUS_KE_NAMA,'Tetap');assert.equal(h[0].AKTIF_DARI,true);assert.equal(h[0].AKTIF_KE,false);assert.equal(h[0].CATATAN,'Mutasi operasional');assert.equal(employee().JABATAN_ID,d.positions[1].ID);assert.equal(employee().AKTIF,false);assert.equal(JSON.stringify(f.request('bootstrap').contracts),contractBefore);
 assert.throws(()=>f.request('saveEmployee',{...p,CATATAN_MUTASI:'Isi berbeda'}),/REQUEST_CONFLICT/);
});
test('legacy employees do not get fabricated history, ordinary edits remain unchanged, first mutation captures old placement',()=>{
 const {f,id,employee,history,change}=prepare();delete f.sheets.HR_RiwayatKepegawaian;
 assert.equal(history().length,0);assert.equal(f.sheets.HR_RiwayatKepegawaian,undefined);
 f.request('saveEmployee',{...employee(),NAMA:'Nama diperbaiki',requestId:crypto.randomUUID()});assert.equal(history().length,0);assert.equal(f.sheets.HR_RiwayatKepegawaian,undefined);
 f.request('saveEmployee',change());assert.equal(history().length,1);assert.equal(history()[0].DIVISI_DARI_NAMA,'Project');assert.equal(history()[0].JENIS,'PERUBAHAN');assert.equal(history()[0].DICATAT_PADA,'2026-12-05T03:00:00.000Z');
});
test('history snapshots survive master rename and records for other employees are not returned or included in bootstrap',()=>{
 const {f,d,payload,id,history,change}=prepare();
 f.request('saveEmployee',change());const prior=JSON.stringify(history());
 f.request('saveMaster',{kind:'positions',ID:d.positions[1].ID,NAMA:'Koordinator',REVISI:d.positions[1].REVISI});
 assert.equal(JSON.stringify(history()),prior);
 const other=f.request('saveEmployee',{...payload,NIP:'SYNTH-002',requestId:crypto.randomUUID()}).id;
 assert.notEqual(other,id);assert(history().every(row=>row.PEGAWAI_ID===id));assert.equal(f.request('employmentHistory',{PEGAWAI_ID:other}).history.length,1);
 assert.equal('history' in f.request('bootstrap'),false);
 assert.throws(()=>f.request('employmentHistory',{PEGAWAI_ID:'missing'}),/PEGAWAI_TIDAK_DITEMUKAN/);
 assert.throws(()=>f.request('employmentHistory',{PEGAWAI_ID:'bad id'}),/ID_TIDAK_VALID/);
});
test('reject stale changes, note-only writes, invalid master or formulas, omitted activity preserves inactive employees',()=>{
 const {f,employee,history,change}=prepare();const old=employee();
 assert.throws(()=>f.request('saveEmployee',{...old,CATATAN_MUTASI:'Catatan saja',requestId:crypto.randomUUID()}),/CATATAN_TANPA_PERUBAHAN/);
 assert.throws(()=>f.request('saveEmployee',change({DIVISI_ID:'unknown'})),/PILIH_MASTER_DATA_VALID/);
 assert.throws(()=>f.request('saveEmployee',change({CATATAN_MUTASI:'=1+1'})),/AWAL_TEKS_TIDAK_VALID/);
 assert.throws(()=>f.request('saveEmployee',change({AKTIF:'false'})),/DATA_TIDAK_VALID/);
 assert.equal(history().length,1);
 f.request('saveEmployee',change());assert.throws(()=>f.request('saveEmployee',{...old,requestId:crypto.randomUUID()}),/DATA_BERUBAH_MUAT_ULANG/);
 const edit={...employee(),NAMA:'Nama diperbaiki',requestId:crypto.randomUUID()};delete edit.AKTIF;
 f.request('saveEmployee',edit);assert.equal(employee().AKTIF,false);assert.equal(history().length,2);
});
test('history write interruption rolls employee and profile back together and can retry idempotently',()=>{
 const {f,employee,history,change}=prepare(),old=JSON.stringify(employee()),oldHistory=JSON.stringify(history()),p=change(),sh=f.sheets.HR_RiwayatKepegawaian,append=sh.appendRow.bind(sh);
 let fail=true;sh.appendRow=row=>{append(row);if(fail){fail=false;throw Error('history response interrupted');}};
 assert.throws(()=>f.request('saveEmployee',p),/history response interrupted/);
 assert.equal(JSON.stringify(employee()),old);assert.equal(JSON.stringify(history()),oldHistory);
 assert(f.request('saveEmployee',p).ok);assert(f.request('saveEmployee',p).duplicate);assert.equal(history().length,2);
});
test('invalid history schema fails closed without changing the employee',()=>{
 const {f,employee,change}=prepare(),old=JSON.stringify(employee());f.sheets.HR_RiwayatKepegawaian.rows[0][0]='UNKNOWN';
 assert.throws(()=>f.request('saveEmployee',change()),/HEADER_TIDAK_SESUAI/);
 assert.equal(JSON.stringify(employee()),old);
});
test('anonymous history read fails even with forged role',()=>{
 const {f,id}=prepare(),r=JSON.parse(f.c.doPost({postData:{contents:JSON.stringify({action:'employmentHistory',PEGAWAI_ID:id,role:'ADMIN'})}}).text);
 assert.equal(r.error,'AUTH_REQUIRED');
});
test('client renders only changed values, escapes notes and master labels, and distinguishes observed date from effective date',()=>{
 const source=fs.readFileSync(require('node:path').join(__dirname,'../apps-script/HRClient.html'),'utf8'),code=source.slice(source.indexOf('function employmentDate'),source.indexOf('function documentsSummary')),c={esc:s=>String(s??'').replace(/[<>]/g,x=>x==='<'?'&lt;':'&gt;')};vm.createContext(c);vm.runInContext(code,c);
 const html=c.employmentHistoryHTML([{JENIS:'PERUBAHAN',DIVISI_DARI_ID:'old',DIVISI_KE_ID:'new',DIVISI_DARI_NAMA:'<script>',DIVISI_KE_NAMA:'Planning',STATUS_DARI_ID:'s',STATUS_KE_ID:'s',AKTIF_DARI:true,AKTIF_KE:false,CATATAN:'<img>',DICATAT_PADA:'2026-12-27'}]);
 assert(html.includes('&lt;script&gt;'));assert(html.includes('&lt;img&gt;'));assert(!html.includes('<script>'));assert(html.includes('Nonaktif'));assert(!html.includes('Status kepegawaian'));assert(!html.includes('WIB'));assert(c.employmentHistoryPanel().includes('bukan tanggal efektif'));assert(c.employmentHistoryHTML([]).includes('tidak direkonstruksi'));
});
