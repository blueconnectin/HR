const {test}=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {fixture}=require('./fixture.cjs');
function sample(){
 const f=fixture();for(const [kind,NAMA] of [['divisions','Operasional'],['positions','Teknisi'],['statuses','Kontrak']])f.request('saveMaster',{kind,NAMA});
 const d=f.request('bootstrap'),base={DIVISI_ID:d.divisions[0].ID,JABATAN_ID:d.positions[0].ID,STATUS_ID:d.statuses[0].ID};
 const make=(n,manager='')=>f.request('saveEmployee',{...base,NAMA:n,NIP:n,ATASAN_ID:manager,requestId:crypto.randomUUID()}).id;
 const manager=make('Atasan Uji'),staff=make('Pegawai Uji',manager),other=make('Pegawai Lain'),finance=make('Finance Uji'),pending=make('Tanpa penetapan');
 f.c.prepareHRAdminSetup();const code=f.logs.at(-1).split(': ').at(-1),salt=crypto.randomBytes(32).toString('hex'),proof=crypto.pbkdf2Sync(crypto.randomUUID(),salt,100000,32,'sha256').toString('hex');
 f.c.hrAuthDispatch_({action:'authSetup',record:{code,name:'Admin Uji',email:'admin@example.test',salt,proof}});
 const login=email=>f.c.hrAuthDispatch_({action:'authLogin',record:{email,proof}}).sessionToken,admin=login('admin@example.test');
 const post=(token,action,fields={})=>JSON.parse(f.c.doPost({postData:{contents:JSON.stringify({action,...fields,sessionToken:token})}}).text);
 const create=(role,employeeId,email)=>post(admin,'authCreateUser',{record:{name:'Akun Uji',email,role,employeeId,salt,proof}});
 for(const [role,id,email] of [['MANAGER',manager,'manager@example.test'],['EMPLOYEE',staff,'staff@example.test'],['EMPLOYEE',other,'other@example.test'],['FINANCE',finance,'finance@example.test'],['HR',undefined,'hr@example.test']])assert(create(role,id,email).ok);
 const staffToken=login('staff@example.test'),managerToken=login('manager@example.test'),otherToken=login('other@example.test'),financeToken=login('finance@example.test'),hrToken=login('hr@example.test');
 const config={version:1,schemes:[{ID:'FIXED',NAMA:'Tetap Uji',TETAP:1000000},{ID:'IKR_SALES',NAMA:'Variabel Uji',TETAP:500000,TARIF_TIM:20000,KOMISI_SALES:5000}],references:[]};assert(post(admin,'payrollInitialize',{config}).ok);
 const assign=(employeeId,schemeId,amount,effective='2026-01-01',expectedLatestId='')=>{assert(post(admin,'payrollAssign',{employeeId,schemeId,amount,effective,schemeRevision:1,expectedLatestId,requestId:crypto.randomUUID()}).ok);return post(admin,'payrollBootstrap').result.assignments.filter(x=>x.PEGAWAI_ID===employeeId).at(-1).ID;};
 const staffAssignment=assign(staff,'IKR_SALES',500000),otherAssignment=assign(other,'FIXED',1000000);
 const read=(token=admin,period='2026-12')=>post(token,'payrunRead',{period});
 const req=(patch={})=>({employeeId:staff,period:'2026-12',asOf:'2026-12-01',assignmentId:staffAssignment,installations:10,customers:3,adjustments:[{kind:'ADD',label:'Tambahan uji',amount:20000,reference:'Referensi uji'},{kind:'DEDUCT',label:'Potongan uji',amount:10000,reference:'Referensi uji'}],reference:'Rekap aktual uji',revision:0,requestId:crypto.randomUUID(),...patch});
 const transition=(token,action,ID,revision,patch={})=>post(token,action,{ID,revision,reason:'Rujukan tindakan uji',requestId:crypto.randomUUID(),...patch});
 return {f,admin,staff,other,manager,finance,pending,staffToken,financeToken,otherToken,managerToken,hrToken,read,post,req,transition,assign,staffAssignment,otherAssignment};
}
test('actual payroll snapshot uses entered counts and agreed assignment, not simulated or guessed defaults',()=>{
 const {f,admin,staff,other,pending,read,post,req,staffAssignment,otherAssignment,assign}=sample();assert.equal(read().result.records.length,0);assert.equal(f.sheets.HR_PayrollAktual,undefined);
 for(const patch of [{period:'2026-13'},{asOf:'2027-01-01'},{installations:'10'},{customers:-1},{adjustments:[{kind:'DEDUCT',label:'Potongan',amount:999999,reference:'uji'}]},{adjustments:[{kind:'ADD',label:'=1+1',amount:1,reference:'uji'}]},{reference:''},{assignmentId:'unknown'},{employeeId:pending}])assert.equal(post(admin,'payrunSave',req(patch)).ok,false);
 assert.equal(post(admin,'payrunSave',req({employeeId:other,assignmentId:otherAssignment})).error,'GAJI_TETAP_TANPA_INSENTIF');
 const input=req(),first=post(admin,'payrunSave',input);assert(first.ok);assert(post(admin,'payrunSave',input).result.duplicate);assert.equal(post(admin,'payrunSave',{...input,customers:4}).error,'REQUEST_CONFLICT');
 assert.equal(post(admin,'payrunSave',req()).error,'DATA_BERUBAH_MUAT_ULANG');
 const r=read().result.records[0],s=r.snapshot;assert.equal(r.STATUS,'DRAFT');assert.equal(s.base,500000);assert.equal(s.installation,100000);assert.equal(s.sales,15000);assert.equal(s.gross,635000);assert.equal(s.deductions,10000);assert.equal(s.net,625000);assert.equal(read().result.total.net,625000);
 assign(staff,'IKR_SALES',550000,'2026-12-01',staffAssignment);assert.equal(read().result.records[0].snapshot.base,500000);
 assert.equal(post(admin,'payrunSave',req({revision:1,reason:'Uji'})).error,'DATA_BERUBAH_MUAT_ULANG');
 assert.equal(read(admin,'2027-01').result.records.length,0);assert(!('FINGERPRINT' in r));assert(!('REQUEST_ID' in r));
});
test('Finance only reviews submitted snapshots; Admin cannot approve their own draft as Finance or skip gates',()=>{
 const {admin,financeToken,staffToken,hrToken,managerToken,read,post,req,transition}=sample(),d=post(admin,'payrunSave',req());assert(d.ok);const id=d.result.id;
 assert.equal(read(financeToken).result.records.length,0);assert(!('assignments'in read(financeToken).result));assert(!('employees'in read(financeToken).result));
 assert.equal(post(financeToken,'payrunHistory',{ID:id}).result.history.length,0);assert.equal(post(financeToken,'payrollBootstrap').error,'ADMIN_REQUIRED');assert.equal(post(financeToken,'bootstrap').error,'ADMIN_REQUIRED');assert.equal(post(financeToken,'payrollSaveScheme',{role:'ADMIN'}).error,'ADMIN_REQUIRED');assert.equal(post(financeToken,'payrunSave',req({role:'ADMIN'})).error,'ADMIN_REQUIRED');
 for(const token of [staffToken,hrToken,managerToken,''])assert.equal(read(token).ok,false);
 assert.equal(transition(admin,'payrunReview',id,1,{decision:'APPROVED'}).error,'ADMIN_REQUIRED');assert.equal(transition(admin,'payrunFinalize',id,1).error,'TRANSISI_PAYROLL_TIDAK_VALID');assert.equal(transition(admin,'payrunRelease',id,1).error,'TRANSISI_PAYROLL_TIDAK_VALID');
 assert(transition(admin,'payrunSubmit',id,1).ok);assert.equal(read(financeToken).result.records[0].STATUS,'SUBMITTED');
 assert.equal(transition(financeToken,'payrunFinalize',id,2).error,'ADMIN_REQUIRED');
 assert.equal(transition(financeToken,'payrunReview',id,2,{decision:'APPROVED',reason:''}).error,'ALASAN_PAYROLL_WAJIB');
 assert(transition(financeToken,'payrunReview',id,2,{decision:'RETURNED',amount:1}).ok);assert.equal(read().result.records[0].snapshot.net,625000);
 assert.equal(transition(admin,'payrunFinalize',id,3).error,'TRANSISI_PAYROLL_TIDAK_VALID');assert(post(admin,'payrunSave',req({revision:3,reason:'Perbaikan sesuai review',customers:4})).ok);
 assert.equal(read(financeToken).result.records.length,0);assert.equal(post(financeToken,'payrunHistory',{ID:id}).result.history.length,2);assert.equal(read().result.records[0].snapshot.net,630000);
});
test('review invalidated on reopen; released slip belongs only to its employee, never draft or final before release',()=>{
 const {admin,financeToken,staffToken,otherToken,managerToken,staff,other,read,post,req,transition,otherAssignment}=sample(),id=post(admin,'payrunSave',req()).result.id,otherId=post(admin,'payrunSave',req({employeeId:other,assignmentId:otherAssignment,installations:0,customers:0,adjustments:[]})).result.id;
 assert(transition(admin,'payrunSubmit',id,1).ok);assert(transition(financeToken,'payrunReview',id,2,{decision:'APPROVED'}).ok);
 assert(transition(admin,'payrunReopen',id,3).ok);assert.equal(transition(admin,'payrunFinalize',id,4).error,'TRANSISI_PAYROLL_TIDAK_VALID');
 assert(transition(admin,'payrunSubmit',id,4).ok);const review={ID:id,revision:5,decision:'APPROVED',reason:'Review aktual',requestId:crypto.randomUUID()};assert(post(financeToken,'payrunReview',review).ok);assert(post(financeToken,'payrunReview',review).result.duplicate);
 assert(transition(admin,'payrunFinalize',id,6).ok);assert.equal(post(staffToken,'portalRead',{year:2026}).result.slips.length,0);assert.equal(post(otherToken,'portalRead',{year:2026,employeeId:staff}).result.slips.length,0);
 assert(transition(admin,'payrunRelease',id,7).ok);assert.equal(read().result.records.find(r=>r.ID===id).STATUS,'RELEASED');assert.equal(post(admin,'payrunSave',req({revision:8,reason:'Uji'})).error,'TRANSISI_PAYROLL_TIDAK_VALID');
 const slip=post(staffToken,'portalRead',{year:2026,employeeId:other,ID:otherId}).result.slips;assert.equal(slip.length,1);assert.equal(slip[0].name,'Pegawai Uji');assert.equal(slip[0].net,625000);assert(!JSON.stringify(slip).includes('Rekap aktual uji'));assert(!JSON.stringify(slip).includes('Referensi uji'));assert(!JSON.stringify(slip).includes('assignmentId'));assert.equal(post(managerToken,'portalRead',{year:2026,employeeId:staff}).result.slips.length,0);assert.equal(post(otherToken,'portalRead',{year:2026,employeeId:staff}).result.slips.length,0);
 assert.equal(post(staffToken,'payrunHistory',{ID:otherId}).error,'ADMIN_REQUIRED');assert.equal(post(admin,'payrunHistory',{ID:id}).result.history.length,8);
});
