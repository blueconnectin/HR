const {test}=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto'),{fixture}=require('./fixture.cjs');
function sample(){const f=fixture();f.request('saveMaster',{kind:'divisions',NAMA:'Operasional'});f.request('saveMaster',{kind:'positions',NAMA:'Teknisi'});const snapshot=f.request('bootstrap');return {f,snapshot,base:{NAMA:'Pegawai Uji',DIVISI_ID:snapshot.divisions[0].ID,JABATAN_ID:snapshot.positions[0].ID,TANGGAL_MASUK:'2026-01-01',PROFIL:{JENIS_KONTRAK:'PKWT'}}};}
const createKind=(f,name='Mitra')=>f.request('saveMaster',{kind:'relationshipKinds',NAMA:name,AKTIF:true,REVISI:0}).id;
test('relationship master has read-only defaults, supports custom IDs, optimistic revisions, duplicate and inactive validation',()=>{
 const {f,snapshot,base}=sample();assert.equal(snapshot.relationshipKinds.length,5);assert.equal(f.sheets.HR_JenisHubunganKerja,undefined);
 const kind=createKind(f);const master=()=>f.request('bootstrap').relationshipKinds.find(r=>r.ID===kind);
 assert.equal(master().NAMA,'Mitra');assert.throws(()=>createKind(f,'mitra'),/NAMA_SUDAH_ADA/);
 const id=f.request('saveEmployee',{...base,PROFIL:{JENIS_KONTRAK:kind},MULAI_KONTRAK:'2026-01-01',BERAKHIR_PADA:'2026-03-01'}).id;
 let d=f.request('bootstrap'),emp=d.employees.find(r=>r.ID===id);assert.equal(emp.STATUS_ID,'');assert.equal(emp.PROFIL.JENIS_KONTRAK,kind);assert.equal(d.contracts[0].JENIS_NAMA,'Mitra');
 f.request('saveMaster',{kind:'relationshipKinds',ID:kind,NAMA:'Mitra Lapangan',AKTIF:false,REVISI:master().REVISI});
 d=f.request('bootstrap');assert.equal(d.contracts[0].JENIS_NAMA,'Mitra');assert.equal(master().NAMA,'Mitra Lapangan');
 assert.throws(()=>f.request('saveEmployee',{...base,PROFIL:{JENIS_KONTRAK:kind}}),/JENIS_KONTRAK_TIDAK_VALID/);
 const {STATUS_ID,...edit}=emp;f.request('saveEmployee',{...edit,NAMA:'Nama Baru'});assert.equal(f.request('bootstrap').employees[0].PROFIL.JENIS_KONTRAK,kind);
 assert.throws(()=>f.request('saveMaster',{kind:'relationshipKinds',ID:kind,NAMA:'Coba',AKTIF:true,REVISI:1}),/DATA_BERUBAH_MUAT_ULANG/);
 assert.throws(()=>f.request('saveEmployee',{...base,PROFIL:{}}),/JENIS_HUBUNGAN_WAJIB/);
});
test('legacy status ID survives edits where the new form no longer sends the old status',()=>{
 const {f,base}=sample();f.request('saveMaster',{kind:'statuses',NAMA:'Kontrak Lama'});const s=f.request('bootstrap').statuses[0].ID;
 const id=f.request('saveEmployee',{...base,STATUS_ID:s}).id;const old=f.request('bootstrap').employees[0];const {STATUS_ID,...edit}=old;
 f.request('saveEmployee',{...edit,NAMA:'Nama Baru'});assert.equal(f.request('bootstrap').employees[0].STATUS_ID,s);assert.equal(f.request('bootstrap').employees[0].ID,id);
});
test('archive and restore preserve NIP, profile, contracts, documents, require confirmation and version; restore remains inactive',()=>{
 const {f,base}=sample(),id=f.request('saveEmployee',{...base,MULAI_KONTRAK:'2026-01-01',BERAKHIR_PADA:'2026-03-01'}).id;const before=f.request('bootstrap'),e=before.employees[0];
 f.request('saveDocument',{PEGAWAI_ID:id,NAMA:'Dokumen Uji',JENIS:'Kontrak',DRIVE_FILE_ID:'fixture-document-123'});
 const request={ID:id,REVISI:e.REVISI,requestId:crypto.randomUUID(),confirmed:true};
 assert.throws(()=>f.request('employeeArchive',{...request,confirmed:false}),/KONFIRMASI_ARSIP_WAJIB/);
 assert.throws(()=>f.request('employeeArchive',{...request,REVISI:0}),/DATA_BERUBAH_MUAT_ULANG/);
 assert(f.request('employeeArchive',request).ok);assert(f.request('employeeArchive',request).duplicate);
 let d=f.request('bootstrap'),archived=d.employees[0];
 assert.equal(archived.ID,id);assert.equal(archived.NIP,e.NIP);assert.equal(archived.AKTIF,false);assert(archived.DIARSIPKAN_PADA);assert.deepEqual(archived.PROFIL,e.PROFIL);assert.deepEqual(d.contracts,before.contracts);assert.equal(d.documents.length,1);
 assert.equal(f.request('employmentHistory',{PEGAWAI_ID:id}).history[0].JENIS,'ARSIP');
 assert.throws(()=>f.request('saveEmployee',{...archived,AKTIF:true}),/PEGAWAI_DIARSIPKAN/);
 assert(f.request('employeeRestore',{ID:id,REVISI:archived.REVISI,confirmed:true,requestId:crypto.randomUUID()}).ok);
 d=f.request('bootstrap');assert.equal(d.employees[0].DIARSIPKAN_PADA,'');assert.equal(d.employees[0].AKTIF,false);assert.equal(f.request('employmentHistory',{PEGAWAI_ID:id}).history[0].JENIS,'PULIHKAN');
 const next=f.request('saveEmployee',{...base,NAMA:'Pegawai Baru'}).id;assert.notEqual(f.request('bootstrap').employees.find(e=>e.ID===next).NIP,e.NIP);
});
test('archive blocks active direct reports and unauthenticated forged requests',()=>{
 const {f,base}=sample(),manager=f.request('saveEmployee',{...base,NAMA:'Atasan'}).id;
 f.request('saveEmployee',{...base,NAMA:'Bawahan',ATASAN_ID:manager});const e=f.request('bootstrap').employees.find(e=>e.ID===manager),payload={ID:manager,REVISI:e.REVISI,confirmed:true,requestId:crypto.randomUUID()};
 assert.throws(()=>f.request('employeeArchive',payload),/ATASAN_MASIH_MEMILIKI_BAWAHAN/);
 const denied=JSON.parse(f.c.doPost({postData:{contents:JSON.stringify({action:'employeeArchive',...payload,role:'ADMIN'})}}).text);assert.equal(denied.error,'AUTH_REQUIRED');
});

test('relationship changes appear in immutable history and retain the old label after a master rename',()=>{
 const {f,base}=sample(),kind=createKind(f),id=f.request('saveEmployee',base).id;
 const row=f.request('bootstrap').employees[0],{STATUS_ID,...edit}=row;
 f.request('saveEmployee',{...edit,PROFIL:{...row.PROFIL,JENIS_KONTRAK:kind},CATATAN_MUTASI:'Perubahan hubungan kerja'});
 let history=f.request('employmentHistory',{PEGAWAI_ID:id}).history;assert.equal(history[0].HUBUNGAN_DARI_ID,'PKWT');assert.equal(history[0].HUBUNGAN_KE_ID,kind);assert.equal(history[0].HUBUNGAN_KE_NAMA,'Mitra');
 f.request('saveMaster',{kind:'relationshipKinds',ID:kind,NAMA:'Mitra Lapangan',AKTIF:true,REVISI:1});
 assert.equal(f.request('employmentHistory',{PEGAWAI_ID:id}).history[0].HUBUNGAN_KE_NAMA,'Mitra');
});
