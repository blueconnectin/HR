const {test}=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto'),fs=require('node:fs'),vm=require('node:vm');
const {fixture}=require('./fixture.cjs');
function setup(){
 const f=fixture();for(const [kind,NAMA] of [['divisions','Operasional'],['positions','Teknisi'],['statuses','Kontrak']])f.request('saveMaster',{kind,NAMA});
 let d=f.request('bootstrap');
 const create=(NIP,NAMA,ATASAN_ID='')=>f.request('saveEmployee',{NAMA,NIP,DIVISI_ID:d.divisions[0].ID,JABATAN_ID:d.positions[0].ID,STATUS_ID:d.statuses[0].ID,ATASAN_ID,requestId:crypto.randomUUID()}).id;
 const e=id=>f.request('bootstrap').employees.find(x=>x.ID===id);
 const edit=(id,patch={})=>f.request('saveEmployee',{...e(id),...patch,requestId:crypto.randomUUID()});
 const history=id=>f.request('employmentHistory',{PEGAWAI_ID:id}).history;
 return {f,create,e,edit,history};
}
test('manager assignments use stable employee IDs, record changes, and never invent hierarchy',()=>{
 const {f,create,e,edit,history}=setup(),a=create('T1','Pimpinan'),b=create('T2','Teknisi');
 assert.equal(e(b).ATASAN_ID,'');edit(b,{ATASAN_ID:a,CATATAN_MUTASI:'Penempatan uji'});
 assert.equal(e(b).ATASAN_ID,a);let h=history(b);assert.equal(h.length,2);assert.equal(h[0].ATASAN_DARI_ID,'');assert.equal(h[0].ATASAN_KE_ID,a);assert.equal(h[0].ATASAN_KE_NAMA,'Pimpinan');assert.equal(h[0].ATASAN_DICATAT,true);
 edit(a,{NAMA:'Pimpinan Baru'});assert.equal(history(b)[0].ATASAN_KE_NAMA,'Pimpinan');
 edit(b,{ATASAN_ID:''});assert.equal(e(b).ATASAN_ID,'');assert.equal(history(b)[0].ATASAN_DARI_NAMA,'Pimpinan Baru');
 assert.deepEqual(f.sheets.HR_Pegawai.rows[0].slice(-2),['ATASAN_ID','DIARSIPKAN_PADA']);
 f.c.setupHR();assert.equal(e(b).ATASAN_ID,'');
});
test('circular, self, nonexistent and inactive managers are rejected; old inactive manager is preserved on unrelated edits',()=>{
 const {create,e,edit,history}=setup(),a=create('A','A'),b=create('B','B',a),c=create('C','C',b);
 assert.throws(()=>edit(a,{ATASAN_ID:c}),/ATASAN_SIKLUS/);assert.throws(()=>edit(b,{ATASAN_ID:b}),/ATASAN_SIKLUS/);assert.throws(()=>edit(c,{ATASAN_ID:'missing'}),/ATASAN_TIDAK_VALID/);
 edit(a,{AKTIF:false});assert.throws(()=>edit(c,{ATASAN_ID:a}),/ATASAN_TIDAK_VALID/);
 edit(b,{NAMA:'B diperbaiki'});assert.equal(e(b).ATASAN_ID,a);assert.equal(history(b).length,1);
});
test('legacy employee/header and history rows remain unchanged on manager-column migration',()=>{
 const {f,create,e,edit,history}=setup(),a=create('A','A'),b=create('B','B');
 f.sheets.HR_Pegawai.rows.forEach(r=>r.splice(-2));f.sheets.HR_RiwayatKepegawaian.rows.forEach(r=>r.splice(-10));
 const old=f.sheets.HR_RiwayatKepegawaian.rows.slice(1).map(r=>r.slice());
 assert.equal(history(b).length,1);assert.equal(history(b)[0].ATASAN_DICATAT,undefined);
 edit(b,{ATASAN_ID:a});assert.equal(e(b).ATASAN_ID,a);assert.equal(history(b)[0].ATASAN_DICATAT,true);
 assert.deepEqual(f.sheets.HR_RiwayatKepegawaian.rows.slice(1,3).map(r=>r.slice(0,20)),old);
 assert.notEqual(history(b)[1].ATASAN_DICATAT,true);
});
test('organization mutation is rolled back with profile and history when a history write fails',()=>{
 const {f,create,e,history}=setup(),a=create('A','A'),b=create('B','B'),before=JSON.stringify(e(b)),hist=JSON.stringify(history(b)),sh=f.sheets.HR_RiwayatKepegawaian,append=sh.appendRow.bind(sh),p={...e(b),ATASAN_ID:a,requestId:crypto.randomUUID()};let fail=true;
 sh.appendRow=r=>{append(r);if(fail){fail=false;throw Error('history failed');}};
 assert.throws(()=>f.request('saveEmployee',p),/history failed/);assert.equal(JSON.stringify(e(b)),before);assert.equal(JSON.stringify(history(b)),hist);
 assert(f.request('saveEmployee',p).ok);assert(f.request('saveEmployee',p).duplicate);assert.equal(history(b).length,2);
});
test('document requirements are unconfigured by default, validated, editable and do not change employee data',()=>{
 const {f,create}=setup();create('D','Dokumen Uji');const employees=JSON.stringify(f.request('bootstrap').employees);
 assert.equal(f.request('bootstrap').documentRequirements.length,0);assert.equal(f.sheets.HR_PersyaratanDokumen,undefined);
 const p={NAMA:'Kontrak',WAJIB:true,PERLU_TANGGAL:true,AKTIF:true},r=f.request('saveDocumentRequirement',p);assert(r.ok);const old=f.request('bootstrap').documentRequirements[0];
 assert.throws(()=>f.request('saveDocumentRequirement',{...p,NAMA:'kontrak'}),/NAMA_SUDAH_ADA/);assert.throws(()=>f.request('saveDocumentRequirement',{...p,WAJIB:'true',NAMA:'Lain'}),/DATA_TIDAK_VALID/);
 f.request('saveDocumentRequirement',{...old,AKTIF:false});assert.equal(f.request('bootstrap').documentRequirements[0].AKTIF,false);assert.equal(JSON.stringify(f.request('bootstrap').employees),employees);
});
test('expiry metadata is additive, stale edits rejected and clearing dates does not remove documents',()=>{
 const {f,create}=setup(),employee=create('D','Dokumen Uji');
 f.newSheet('HR_Dokumen',[['ID','PEGAWAI_ID','NAMA','JENIS','DRIVE_FILE_ID','DIBUAT_PADA'],['legacy',employee,'Berkas lama','Kontrak','fixture-drive-id','2026-01-01']]);
 const old=f.sheets.HR_Dokumen.rows[1].slice(),p={ID:'legacy',BERLAKU_SAMPAI:'2027-01-01',EXPECTED_BERLAKU_SAMPAI:''};
 assert(f.request('saveDocumentExpiry',p).ok);assert(f.request('saveDocumentExpiry',p).duplicate);assert.deepEqual(f.sheets.HR_Dokumen.rows[1].slice(0,6),old);
 assert.throws(()=>f.request('saveDocumentExpiry',{...p,BERLAKU_SAMPAI:'2027-02-01'}),/DATA_BERUBAH/);assert.throws(()=>f.request('saveDocumentExpiry',{...p,BERLAKU_SAMPAI:'2027-99-99'}),/TANGGAL_TIDAK_VALID/);
 f.request('saveDocumentExpiry',{...p,EXPECTED_BERLAKU_SAMPAI:'2027-01-01',BERLAKU_SAMPAI:''});assert.equal(f.request('bootstrap').documents[0].BERLAKU_SAMPAI,'');assert.equal(f.request('bootstrap').documents.length,1);
 f.c.setupHR();assert.equal(f.sheets.HR_Dokumen.rows[0].at(-1),'BERLAKU_SAMPAI');
});
test('upload records expiry, rejects changing expiry with same request ID and does not create another private file',()=>{
 const {f,create}=setup(),employee=create('D','Dokumen Uji');f.c.setupHRDocumentStorage();
 const p={requestId:crypto.randomUUID(),PEGAWAI_ID:employee,NAMA:'Kontrak',JENIS:'Kontrak',fileName:'uji.pdf',mime:'application/pdf',base64:Buffer.from('%PDF-1.4').toString('base64'),BERLAKU_SAMPAI:'2027-01-01'};
 const r=f.request('uploadDocument',p);assert(r.ok);assert(f.request('uploadDocument',p).duplicate);assert.equal(f.request('bootstrap').documents[0].BERLAKU_SAMPAI,'2027-01-01');assert.throws(()=>f.request('uploadDocument',{...p,BERLAKU_SAMPAI:'2027-02-01'}),/REQUEST_CONFLICT/);assert.equal(f.drive.created,1);
});
test('anonymous new APIs are denied',()=>{
 const {f}=setup();for(const action of ['saveDocumentRequirement','saveDocumentExpiry']){const r=JSON.parse(f.c.doPost({postData:{contents:JSON.stringify({action,role:'ADMIN'})}}).text);assert.equal(r.error,'AUTH_REQUIRED');}
});
test('organization renderer handles roots, cycles and missing references without dropping or duplicating employees',()=>{
 const source=fs.readFileSync(require('node:path').join(__dirname,'../apps-script/HRClient.html'),'utf8'),code=source.slice(source.indexOf('function organizationRows'),source.indexOf('const contractKinds=')),c={};vm.createContext(c);vm.runInContext(code,c);
 const rows=c.organizationRows([{ID:'a'},{ID:'b',ATASAN_ID:'a'},{ID:'c',ATASAN_ID:'missing'},{ID:'d',ATASAN_ID:'e'},{ID:'e',ATASAN_ID:'d'}]);
 assert.equal(rows.length,5);assert.equal(new Set(rows.map(r=>r.e.ID)).size,5);assert.equal(rows.find(r=>r.e.ID==='b').depth,1);assert.equal(rows.find(r=>r.e.ID==='c').issue,'Atasan tidak ditemukan');assert.equal(rows.find(r=>r.e.ID==='d').issue,'Rantai atasan tidak valid');
});
test('checklist checks exact case-insensitive type, expiry inclusive, valid replacement, required date and missing records',()=>{
 const source=fs.readFileSync(require('node:path').join(__dirname,'../apps-script/HRClient.html'),'utf8'),code=source.slice(source.indexOf('const DOC_ATTENTION='),source.indexOf('function render()')),c={data:{documents:[],documentRequirements:[{NAMA:'Kontrak',WAJIB:true,PERLU_TANGGAL:true},{NAMA:'Identitas',WAJIB:true,PERLU_TANGGAL:false},{NAMA:'Sertifikat',WAJIB:true,PERLU_TANGGAL:true},{NAMA:'Opsional',WAJIB:false}]}};
 vm.createContext(c);vm.runInContext(code,c);
 const dates=['2026-12-27','2027-01-26'];
 const docs=[{ID:'a',JENIS:'kontrak',BERLAKU_SAMPAI:'2026-12-26'},{ID:'b',JENIS:' KONTRAK ',BERLAKU_SAMPAI:'2027-12-31'},{ID:'c',JENIS:'Identitas'},{ID:'d',JENIS:'Sertifikat'}];
 const rows=c.documentChecklist('id',docs,...dates);assert.equal(rows.length,3);assert.equal(rows[0].doc.ID,'b');assert.equal(rows[0].status,'Berlaku');assert.equal(rows[1].status,'Tercatat');assert.equal(rows[2].status,'Tanggal belum diisi');assert.equal(c.documentChecklist('id',[],...dates)[0].status,'Belum lengkap');assert.equal(c.documentValidity({BERLAKU_SAMPAI:'2026-12-27'},...dates),'Segera berakhir');assert.equal(c.documentValidity({BERLAKU_SAMPAI:'2026-99-99'},...dates),'Tanggal tidak valid');
});
