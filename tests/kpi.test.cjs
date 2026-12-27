const {test}=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {fixture}=require('./fixture.cjs');
function sample(){
 const f=fixture();for(const [kind,NAMA] of [['divisions','Operasional'],['positions','Teknisi'],['statuses','Kontrak']])f.request('saveMaster',{kind,NAMA});
 const d=f.request('bootstrap'),base={DIVISI_ID:d.divisions[0].ID,JABATAN_ID:d.positions[0].ID,STATUS_ID:d.statuses[0].ID};
 const make=(n,m='')=>f.request('saveEmployee',{...base,NAMA:n,NIP:n,ATASAN_ID:m,requestId:crypto.randomUUID()}).id;
 const manager=make('Atasan Uji'),otherManager=make('Atasan Lain'),staff=make('Pegawai Uji',manager),other=make('Pegawai Lain',otherManager),finance=make('Finance Uji');
 f.c.prepareHRAdminSetup();const code=f.logs.at(-1).split(': ').at(-1),salt=crypto.randomBytes(32).toString('hex'),proof=crypto.pbkdf2Sync(crypto.randomUUID(),salt,100000,32,'sha256').toString('hex');
 f.c.hrAuthDispatch_({action:'authSetup',record:{code,name:'Admin Uji',email:'admin@example.test',salt,proof}});
 const login=email=>f.c.hrAuthDispatch_({action:'authLogin',record:{email,proof}}).sessionToken,admin=login('admin@example.test');
 const post=(token,action,fields={})=>JSON.parse(f.c.doPost({postData:{contents:JSON.stringify({action,...fields,sessionToken:token})}}).text);
 for(const [role,employeeId,email] of [['MANAGER',manager,'manager@example.test'],['MANAGER',otherManager,'other-manager@example.test'],['EMPLOYEE',staff,'staff@example.test'],['EMPLOYEE',other,'other@example.test'],['FINANCE',finance,'finance@example.test'],['HR',undefined,'hr@example.test']])assert(post(admin,'authCreateUser',{record:{name:'Akun Uji',role,employeeId,email,salt,proof}}).ok);
 const hr=login('hr@example.test'),mgr=login('manager@example.test'),mgr2=login('other-manager@example.test'),employee=login('staff@example.test'),otherEmployee=login('other@example.test'),fin=login('finance@example.test');
 const period=(patch={})=>({NAMA:'Periode Uji',MULAI_PADA:'2026-12-01',SAMPAI_PADA:'2026-12-31',AKTIF:true,revision:0,requestId:crypto.randomUUID(),...patch});
 const indicators=[{label:'Kualitas Uji',target:'10 pekerjaan',rubric:'Bukti kualitas teruji',weight:70},{label:'Ketepatan Uji',target:'100%',rubric:'Bukti waktu aktual',weight:30}];
 const plan=(periodId,patch={})=>({employeeId:staff,periodId,periodRevision:1,revision:0,indicators,requestId:crypto.randomUUID(),...patch});
 const scores=[{id:'1',actual:'8 pekerjaan',score:80,reference:'Rujukan internal UJI-PRIVAT'},{id:'2',actual:'9 kegiatan sesuai jadwal',score:90,reference:'Rujukan internal UJI-PRIVAT'}];
 const score=(ID,patch={})=>({ID,revision:1,scores,feedback:'Umpan balik untuk pegawai uji',reason:'Dasar evaluasi uji',requestId:crypto.randomUUID(),...patch});
 const transition=(token,action,ID,revision,patch={})=>post(token,action,{ID,revision,reason:'Rujukan tindakan uji',requestId:crypto.randomUUID(),...patch});
 const read=(token=hr,periodId='')=>post(token,'kpiRead',{periodId});
 return{f,staff,other,manager,otherManager,admin,hr,mgr,mgr2,employee,otherEmployee,fin,post,read,period,plan,score,transition,indicators,scores};
}
test('HR configures actual period, individual indicators, rubrics and exact weights; no defaults',()=>{
 const {f,hr,post,read,period,plan,indicators}=sample();assert.equal(read().result.periods.length,0);assert.equal(f.sheets.HR_PeriodeKPI,undefined);
 const p=period(),a=post(hr,'kpiPeriodSave',p);assert(a.ok);assert(post(hr,'kpiPeriodSave',p).result.duplicate);
 assert.equal(post(hr,'kpiPeriodSave',{...p,NAMA:'Lain'}).error,'REQUEST_CONFLICT');assert.equal(post(hr,'kpiPeriodSave',period({SAMPAI_PADA:'2026-11-01'})).error,'PERIODE_KPI_TIDAK_VALID');
 const pid=a.result.id;
 for(const bad of [[],[{...indicators[0],weight:99}], [{...indicators[0],weight:50},{...indicators[0],weight:50}], [{...indicators[0],weight:100,rubric:''}], [{...indicators[0],weight:100.001}]])assert.equal(post(hr,'kpiPlanSave',plan(pid,{indicators:bad})).ok,false);
 const pp=plan(pid),saved=post(hr,'kpiPlanSave',pp);assert(saved.ok);assert(post(hr,'kpiPlanSave',pp).result.duplicate);assert.equal(post(hr,'kpiPlanSave',plan(pid)).error,'DATA_BERUBAH_MUAT_ULANG');
 const r=read(hr,pid).result.records[0];assert.equal(r.STATUS,'PLAN');assert.equal(r.snapshot.total,null);assert.equal(r.snapshot.indicators.length,2);assert.equal(r.snapshot.indicators[0].weight,70);
 assert.equal(post(hr,'kpiPeriodSave',period({ID:pid,NAMA:'Ubah',revision:1,reason:'Uji'})).error,'PERIODE_KPI_TERKUNCI');
});
test('manager only sees and values current active direct reports; Finance and employees cannot access evaluator API',()=>{
 const {f,staff,other,manager,otherManager,hr,mgr,mgr2,employee,fin,post,read,period,plan,score}=sample(),pid=post(hr,'kpiPeriodSave',period()).result.id;
 const a=post(hr,'kpiPlanSave',plan(pid)).result.id,b=post(hr,'kpiPlanSave',plan(pid,{employeeId:other})).result.id,c=post(hr,'kpiPlanSave',plan(pid,{employeeId:manager})).result.id;
 const inbox=read(mgr,pid).result;assert.equal(inbox.records.length,1);assert.equal(inbox.records[0].ID,a);assert(!('employees'in inbox));assert(!JSON.stringify(inbox).includes(b));assert(!JSON.stringify(inbox).includes(c));
 assert.equal(post(mgr,'kpiPlanSave',plan(pid)).error,'ADMIN_REQUIRED');assert.equal(post(mgr,'kpiScoreSave',score(b)).error,'ADMIN_REQUIRED');assert.equal(post(mgr,'kpiScoreSave',score(c)).error,'ADMIN_REQUIRED');assert.equal(post(mgr2,'kpiScoreSave',score(a)).error,'ADMIN_REQUIRED');assert.equal(post(employee,'kpiRead',{periodId:pid,role:'ADMIN'}).error,'ADMIN_REQUIRED');assert.equal(post(fin,'kpiRead',{periodId:pid,role:'HR'}).error,'ADMIN_REQUIRED');assert.equal(post('','kpiRead',{periodId:pid}).error,'AUTH_REQUIRED');
 const e=f.request('bootstrap').employees.find(x=>x.ID===staff);f.request('saveEmployee',{...e,ATASAN_ID:otherManager,requestId:crypto.randomUUID()});assert.equal(post(mgr,'kpiScoreSave',score(a)).error,'ADMIN_REQUIRED');assert.equal(read(mgr2,pid).result.records.some(r=>r.ID===a),true);
});
test('weighted human scores use all configured rubrics; review and release require HR; no automatic employment changes',()=>{
 const {f,hr,mgr,employee,otherEmployee,fin,post,read,period,plan,score,scores,transition}=sample(),pid=post(hr,'kpiPeriodSave',period()).result.id,id=post(hr,'kpiPlanSave',plan(pid)).result.id;
 assert.equal(transition(mgr,'kpiSubmit',id,1).error,'TRANSISI_KPI_TIDAK_VALID');
 for(const patch of [{scores:[scores[0]]},{scores:[scores[0],scores[0]]},{scores:[{...scores[0],score:101},scores[1]]},{scores:[{...scores[0],reference:''},scores[1]]},{feedback:''}])assert.equal(post(mgr,'kpiScoreSave',score(id,patch)).ok,false);
 const s=score(id);assert(post(mgr,'kpiScoreSave',s).ok);assert(post(mgr,'kpiScoreSave',s).result.duplicate);assert.equal(post(mgr,'kpiScoreSave',{...s,feedback:'Baru'}).error,'REQUEST_CONFLICT');
 let result=read(hr,pid).result.records[0];assert.equal(result.snapshot.total,83);assert.equal(result.AKTOR,'manager@example.test');assert.equal(result.STATUS,'DRAFT_SCORE');
 assert(transition(mgr,'kpiSubmit',id,2).ok);assert.equal(transition(mgr,'kpiFinalize',id,3).error,'ADMIN_REQUIRED');assert.equal(transition(hr,'kpiRelease',id,3).error,'TRANSISI_KPI_TIDAK_VALID');assert(transition(hr,'kpiReturn',id,3).ok);
 assert(post(mgr,'kpiScoreSave',score(id,{revision:4,scores:[{...scores[0],score:90},scores[1]]})).ok);assert(transition(mgr,'kpiSubmit',id,5).ok);
 assert(transition(hr,'kpiFinalize',id,6).ok);assert.equal(post(employee,'portalRead',{year:2026}).result.kpiResults.length,0);assert.equal(read(mgr).result.records.length,0);
 assert(transition(hr,'kpiRelease',id,7).ok);assert.equal(post(hr,'kpiScoreSave',score(id,{revision:8})).error,'TRANSISI_KPI_TIDAK_VALID');result=read(hr,pid).result.records[0];assert.equal(result.snapshot.total,90);assert.equal(result.STATUS,'RELEASED');
 const own=post(employee,'portalRead',{year:2026,employeeId:'forged'}).result.kpiResults;assert.equal(own.length,1);assert.equal(own[0].total,90);assert(!JSON.stringify(own).includes('UJI-PRIVAT'));assert(!JSON.stringify(own).includes('manager@example.test'));
 for(const token of [otherEmployee,mgr,fin])assert.equal(post(token,'portalRead',{year:2026,ID:id}).result.kpiResults.length,0);
 assert.equal(post(mgr,'kpiHistory',{ID:id}).error,'ADMIN_REQUIRED');assert.equal(post(hr,'kpiHistory',{ID:id}).result.history.length,8);assert.equal(f.sheets.HR_PayrollAktual,undefined);
});
