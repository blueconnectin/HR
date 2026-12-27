const {test}=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {fixture}=require('./fixture.cjs');
function sample(){
 const f=fixture();for(const [kind,NAMA] of [['divisions','Operasional'],['positions','Teknisi'],['statuses','Kontrak']])f.request('saveMaster',{kind,NAMA});
 const d=f.request('bootstrap'),base={DIVISI_ID:d.divisions[0].ID,JABATAN_ID:d.positions[0].ID,STATUS_ID:d.statuses[0].ID};
 const manager=f.request('saveEmployee',{...base,NAMA:'Atasan Sintetis',NIP:'UJI-ATASAN',requestId:crypto.randomUUID()}).id;
 const employee=f.request('saveEmployee',{...base,NAMA:'Pegawai Sintetis',NIP:'UJI-PEGAWAI',ATASAN_ID:manager,requestId:crypto.randomUUID()}).id;
 const read=(year=2026)=>f.request('leaveRead',{year});
 const type=(patch={})=>f.request('leaveTypeSave',{NAMA:'Cuti uji',AKTIF:true,REVISI:0,requestId:crypto.randomUUID(),...patch}).id;
 const request=(typeId,patch={})=>({PEGAWAI_ID:employee,JENIS_ID:typeId,JENIS_REVISI:1,MULAI_PADA:'2026-12-05',SAMPAI_PADA:'2026-12-07',HARI:1.5,CATATAN:'Catatan uji',requestId:crypto.randomUUID(),...patch});
 const quota=(typeId,patch={})=>({PEGAWAI_ID:employee,JENIS_ID:typeId,TAHUN:2026,KUOTA:4,CATATAN:'Penetapan uji',REVISI:0,requestId:crypto.randomUUID(),...patch});
 const decision=(id,patch={})=>({ID:id,STATUS:'APPROVED',PEMBERI_KEPUTUSAN:'Pemberi keputusan sintetis',ALASAN_KEPUTUSAN:'Rujukan uji',REVISI:1,requestId:crypto.randomUUID(),...patch});
 return {f,manager,employee,read,type,request,quota,decision};
}
test('leave read creates no policies or data; validates year, requests, active types and exact dates',()=>{
 const {f,read,type,request}=sample();assert.equal(read().types.length,0);assert.equal(read().records.length,0);assert.equal(read().balances.length,0);assert.equal(f.sheets.HR_PermohonanIzin,undefined);assert.throws(()=>read('2026'),/TAHUN/);
 const id=type();for(const patch of [{MULAI_PADA:'2026-02-30'},{SAMPAI_PADA:'2027-01-01'},{SAMPAI_PADA:'2026-12-04'},{HARI:0},{HARI:4},{HARI:1.123},{HARI:'1'},{JENIS_REVISI:2},{PEGAWAI_ID:'unknown'}])assert.throws(()=>f.request('leaveRequestSave',request(id,patch)));
 assert.throws(()=>type({NAMA:'=1+1'}),/AWAL_TEKS/);assert.throws(()=>type({NAMA:'cuti uji'}),/NAMA_SUDAH_ADA/);
 type({ID:id,REVISI:1,NAMA:'Cuti uji',AKTIF:false});assert.throws(()=>f.request('leaveRequestSave',request(id,{JENIS_REVISI:2})),/JENIS_IZIN/);
});
test('recording creates pending request, snapshots manager and type, duplicates are safe',()=>{
 const {f,manager,read,type,request}=sample(),id=type(),p=request(id);
 const r=f.request('leaveRequestSave',p);assert.equal(f.request('leaveRequestSave',p).id,r.id);assert.throws(()=>f.request('leaveRequestSave',{...p,HARI:2}),/REQUEST_CONFLICT/);assert.throws(()=>f.request('leaveRequestSave',request(id)),/PERMOHONAN_SUDAH_ADA/);
 let result=read();assert.equal(result.records.length,1);assert.equal(result.records[0].STATUS,'PENDING');assert.equal(result.records[0].ATASAN_ID,manager);assert.equal(result.records[0].ATASAN_NAMA,'Atasan Sintetis');assert.equal(result.records[0].PEMBERI_KEPUTUSAN,'');assert.equal(result.balances[0].KUOTA,null);assert.equal(result.balances[0].SISA,null);assert.equal(result.balances[0].MENUNGGU,1.5);assert.equal(result.balances[0].TERPAKAI,0);
 type({ID:id,REVISI:1,NAMA:'Nama baru'});result=read();assert.equal(result.records[0].JENIS_NAMA,'Cuti uji');assert.equal(read(2027).records.length,0);assert.equal('REQUEST_ID' in result.records[0],false);
});
test('quota and explicit decisions are revisioned, balances change only from latest approved request',()=>{
 const {f,read,type,request,quota,decision}=sample(),tid=type(),q=quota(tid),r=f.request('leaveRequestSave',request(tid)).id;
 const a=f.request('leaveQuotaSave',q);assert.equal(f.request('leaveQuotaSave',q).id,a.id);assert.throws(()=>f.request('leaveQuotaSave',{...q,KUOTA:5}),/REQUEST_CONFLICT/);
 assert.throws(()=>f.request('leaveQuotaSave',quota(tid)),/DATA_BERUBAH/);assert.throws(()=>f.request('leaveQuotaSave',quota(tid,{REVISI:1,KUOTA:-1})),/JUMLAH_HARI/);
 assert.equal(read().balances[0].SISA,4);
 assert.throws(()=>f.request('leaveDecision',decision(r,{PEMBERI_KEPUTUSAN:''})),/KEPUTUSAN_IZIN/);
 assert.throws(()=>f.request('leaveDecision',decision(r,{ALASAN_KEPUTUSAN:''})),/KEPUTUSAN_IZIN/);
 const d=decision(r);f.request('leaveDecision',d);assert(f.request('leaveDecision',d).duplicate);assert.throws(()=>f.request('leaveDecision',{...d,STATUS:'REJECTED'}),/REQUEST_CONFLICT/);
 assert.equal(read().balances[0].SISA,2.5);assert.equal(read().balances[0].TERPAKAI,1.5);assert.equal(read().balances[0].MENUNGGU,0);
 f.request('leaveQuotaSave',quota(tid,{REVISI:1,KUOTA:1}));assert.equal(read().balances[0].SISA,-.5);
 assert.throws(()=>f.request('leaveDecision',decision(r,{STATUS:'REJECTED',REVISI:2})),/TRANSISI/);
 f.request('leaveDecision',decision(r,{STATUS:'CANCELLED',REVISI:2,PEMBERI_KEPUTUSAN:'Pemberi pembatalan uji'}));assert.equal(read().balances[0].SISA,1);
 const h=f.request('leaveHistory',{ID:r}).history;assert.equal(h.length,3);assert.equal(h[1].STATUS,'APPROVED');assert.equal(h[2].STATUS,'PENDING');assert.equal(h[0].PEMBERI_KEPUTUSAN,'Pemberi pembatalan uji');assert(h.every(x=>x.AKTOR&&x.DICATAT_PADA&&!('FINGERPRINT'in x)));
 assert.throws(()=>f.request('leaveDecision',decision(r,{REVISI:3})),/TRANSISI/);
 const r2=f.request('leaveRequestSave',request(tid)).id;assert.notEqual(r,r2);f.request('leaveDecision',decision(r2,{STATUS:'REJECTED'}));assert.equal(read().balances[0].SISA,1);
 assert.equal(f.sheets.HR_Absensi,undefined);assert.equal(f.sheets.HR_KuotaIzin.getLastRow(),3);
});
test('inactive employees cannot submit new requests; all leave API methods require an authenticated session',()=>{
 const {f,employee,type,request}=sample(),tid=type(),e=f.request('bootstrap').employees.find(x=>x.ID===employee);f.request('saveEmployee',{...e,AKTIF:false,requestId:crypto.randomUUID()});assert.throws(()=>f.request('leaveRequestSave',request(tid)),/PEGAWAI/);
 for(const action of ['leaveRead','leaveTypeSave','leaveQuotaSave','leaveRequestSave','leaveDecision','leaveHistory'])assert.equal(JSON.parse(f.c.doPost({postData:{contents:JSON.stringify({action,role:'ADMIN'})}}).text).error,'AUTH_REQUIRED');
});
test('HR session can record leave but cannot impersonate decision actor or grant payroll privileges',()=>{
 const {f,read,type,request,decision}=sample();const tid=type(),r=f.request('leaveRequestSave',request(tid)).id;
 f.c.prepareHRAdminSetup();const code=f.logs.at(-1).split(': ').at(-1),salt=crypto.randomBytes(32).toString('hex'),proof=crypto.pbkdf2Sync(crypto.randomUUID(),salt,100000,32,'sha256').toString('hex');
 f.c.hrAuthDispatch_({action:'authSetup',record:{code,name:'Admin Uji',email:'admin@example.test',salt,proof}});
 const admin=f.c.hrAuthDispatch_({action:'authLogin',record:{email:'admin@example.test',proof}});
 f.c.hrAuthDispatch_({action:'authCreateUser',sessionToken:admin.sessionToken,record:{name:'HR Uji',email:'hr@example.test',role:'HR',salt,proof}});
 const hr=f.c.hrAuthDispatch_({action:'authLogin',record:{email:'hr@example.test',proof}});
 const post=p=>JSON.parse(f.c.doPost({postData:{contents:JSON.stringify({...p,sessionToken:hr.sessionToken})}}).text);
 assert(post({action:'leaveDecision',...decision(r),actor:'forged@example.test'}).ok);assert.equal(read().records[0].AKTOR,'hr@example.test');
 assert.equal(post({action:'payrollBootstrap',role:'ADMIN'}).error,'ADMIN_REQUIRED');
});
