const{test}=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');const{fixture}=require('./fixture.cjs');
const salt=()=>crypto.randomBytes(32).toString('hex'),proof=(p,s)=>crypto.pbkdf2Sync(p,s,100000,32,'sha256').toString('hex');
function authFixture(){const f=fixture();f.c.prepareHRAdminSetup();f.code=f.logs.at(-1).split(': ').at(-1);f.auth=(action,record={},sessionToken)=>{try{return {ok:true,result:f.c.hrAuthDispatch_({action,record,sessionToken})}}catch(e){return {ok:false,error:e.message}}};f.post=p=>JSON.parse(f.c.doPost({postData:{contents:JSON.stringify(p)}}).text);return f;}
function admin(f){const s=salt();assert(f.auth('authSetup',{code:f.code,name:'Admin HR',email:'admin@example.test',salt:s,proof:proof('HR-Test-123',s)}).ok);const r=f.auth('authLogin',{email:'admin@example.test',proof:proof('HR-Test-123',s)});assert(r.ok);return r.result;}
test('HR setup code is owner-issued and single-use; anonymous employee access stays denied',()=>{const f=authFixture();f.setUser('');assert.throws(()=>f.c.prepareHRAdminSetup(),/OWNER_REQUIRED/);assert(!JSON.stringify(f.auth('authConfig')).includes(f.code));assert.equal(f.post({action:'bootstrap',admin:true,uid:'owner'}).error,'AUTH_REQUIRED');const a=admin(f);assert.equal(f.auth('authSetup',{code:f.code}).error,'ADMIN_ALREADY_CONFIGURED');const result=f.post({action:'bootstrap',sessionToken:a.sessionToken});assert(result.ok);assert.equal(result.result.user,'admin@example.test');});
test('staff cannot administer accounts; password reset and disable revoke HR sessions',()=>{const f=authFixture(),a=admin(f),s=salt();const created=f.auth('authCreateUser',{name:'Tim HR',email:'staff@example.test',role:'HR',salt:s,proof:proof('Staff-12345',s)},a.sessionToken);assert(created.ok);const staff=f.auth('authLogin',{email:'staff@example.test',proof:proof('Staff-12345',s)}).result;assert.equal(f.auth('authUsers',{},staff.sessionToken).error,'ADMIN_REQUIRED');assert(f.post({action:'bootstrap',sessionToken:staff.sessionToken}).ok);const t=salt();assert(f.auth('authPassword',{id:created.result.id,salt:t,proof:proof('Changed-123',t)},a.sessionToken).ok);assert.equal(f.auth('authMe',{},staff.sessionToken).error,'AUTH_REQUIRED');assert(!JSON.stringify(f.sheets.HR_Akun.rows).includes('Staff-12345'));assert(!JSON.stringify(f.sheets.HR_Akun.rows).includes(staff.sessionToken));assert.equal(f.auth('authSetActive',{id:a.user.id,active:false},a.sessionToken).error,'CANNOT_DISABLE_SELF');});
test('HR login throttles repeated failures and expires native sessions',()=>{const f=authFixture(),a=admin(f);for(let i=0;i<10;i++)assert.equal(f.auth('authLogin',{email:'admin@example.test',proof:'f'.repeat(64)}).error,'INVALID_CREDENTIALS');assert.equal(f.auth('authLogin',{email:'admin@example.test',proof:'f'.repeat(64)}).error,'TOO_MANY_ATTEMPTS');f.advance(28800001);assert.equal(f.auth('authMe',{},a.sessionToken).error,'AUTH_REQUIRED');});
module.exports={authFixture};
test('appStart returns user and the existing bootstrap together without trusting client roles',()=>{
 const f=authFixture(),a=admin(f);
 assert.equal(f.post({action:'appStart',admin:true,role:'ADMIN'}).error,'AUTH_REQUIRED');
 const old=f.post({action:'bootstrap',sessionToken:a.sessionToken}).result;
 const before=f.calls.opens;
 const start=f.post({action:'appStart',sessionToken:a.sessionToken,role:'EMPLOYEE'});
 assert(start.ok);assert.equal(start.result.user.role,'ADMIN');
 assert.deepEqual(start.result.bootstrap,old);
 assert.equal(f.calls.opens-before,1);
 const s=salt();f.auth('authCreateUser',{name:'Tim HR',email:'staff@example.test',role:'HR',salt:s,proof:proof('Staff-12345',s)},a.sessionToken);
 const staff=f.auth('authLogin',{email:'staff@example.test',proof:proof('Staff-12345',s)}).result;
 const hr=f.post({action:'appStart',sessionToken:staff.sessionToken,role:'ADMIN'});
 assert(hr.ok);assert.equal(hr.result.user.role,'HR');assert(hr.result.bootstrap);
 f.advance(28800001);assert.equal(f.post({action:'appStart',sessionToken:a.sessionToken}).error,'AUTH_REQUIRED');
});
test('opt-in lite startup avoids five detail sheet reads; full snapshot remains available and auth stays enforced',()=>{
 const f=authFixture(),a=admin(f),token=a.sessionToken;
 const omitted=['HR_Status','HR_Kontrak','HR_Dokumen','HR_Unggahan','HR_PersyaratanDokumen'];
 const requested=[];const old=f.ss.getSheetByName;f.ss.getSheetByName=name=>{requested.push(name);return old(name);};
 assert.equal(f.post({action:'appStart',lite:true}).error,'AUTH_REQUIRED');
 requested.length=0;const light=f.post({action:'appStart',lite:true,sessionToken:token});assert(light.ok);
 assert.equal(light.result.bootstrap.detailsDeferred,true);
 for(const sheet of omitted)assert(!requested.includes(sheet),sheet+' should be deferred');
 const liteReads=requested.length;requested.length=0;const full=f.post({action:'appStart',sessionToken:token});
 assert(full.ok);assert.equal(full.result.bootstrap.detailsDeferred,undefined);
 for(const sheet of omitted)assert(requested.includes(sheet),sheet+' must be available in full snapshot');
 assert.equal(requested.length-liteReads,5);
 for(const key of ['employees','divisions','positions','relationshipKinds'])assert.deepEqual(light.result.bootstrap[key],full.result.bootstrap[key]);
 for(const key of ['statuses','contracts','documents','documentRequirements','storageReady'])assert.equal(key in light.result.bootstrap,false);
 assert(f.post({action:'bootstrap',lite:true,sessionToken:token}).result.detailsDeferred);
 f.advance(28800001);assert.equal(f.post({action:'bootstrap',lite:true,sessionToken:token}).error,'AUTH_REQUIRED');
});
test('overview-only startup skips profile table and preserves actual dashboard inputs; details load on request',()=>{
 const f=authFixture(),a=admin(f);for(const [kind,NAMA] of [['divisions','Operasional'],['positions','Teknisi'],['statuses','Aktif']])f.request('saveMaster',{kind,NAMA});const d=f.request('bootstrap'),div=d.divisions[0].ID,pos=d.positions[0].ID,status=d.statuses[0].ID;f.request('saveEmployee',{NAMA:'Pegawai Ringkasan Uji',DIVISI_ID:div,JABATAN_ID:pos,STATUS_ID:status,requestId:crypto.randomUUID()});const requested=[],old=f.ss.getSheetByName;f.ss.getSheetByName=name=>{requested.push(name);return old(name);};
 const summary=f.post({action:'appStart',sessionToken:a.sessionToken,lite:true,summaryOnly:true}).result.bootstrap;
 assert(summary.detailsDeferred);assert(!requested.includes('HR_Profil'));
 requested.length=0;const full=f.post({action:'bootstrap',sessionToken:a.sessionToken}).result;assert(requested.includes('HR_Profil'));
 assert.equal(summary.employees.length,1);assert.equal(full.employees.length,1);assert.deepEqual(summary.employees,full.employees.map(({PROFIL,...r})=>r));
 for(const key of ['divisions','positions','relationshipKinds'])assert.deepEqual(summary[key],full[key]);
});
