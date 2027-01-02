const {test,expect}=require('@playwright/test');
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'../web');
const demo={employees:[{ID:'emp1',NIP:'UJI-001',NAMA:'Andi Contoh',EMAIL:'andi@example.invalid',DIVISI_ID:'d1',JABATAN_ID:'j1',STATUS_ID:'s1',AKTIF:true,REVISI:1,PROFIL:{}},{ID:'emp2',NIP:'UJI-002',NAMA:'Nama Pegawai Contoh dengan Teks Panjang',DIVISI_ID:'d1',JABATAN_ID:'j1',STATUS_ID:'s1',AKTIF:true,ATASAN_ID:'emp1',REVISI:1,PROFIL:{}}],divisions:[{ID:'d1',NAMA:'Operasional',AKTIF:true}],positions:[{ID:'j1',NAMA:'Teknisi',AKTIF:true}],statuses:[{ID:'s1',NAMA:'Kontrak',AKTIF:true}],contracts:[],documents:[],documentRequirements:[],storageReady:false,relationshipKinds:[{ID:'PKWT',NAMA:'PKWT / Kontrak',AKTIF:true,REVISI:0},{ID:'MITRA',NAMA:'Mitra',AKTIF:true,REVISI:1}]};
const core=({employees,divisions,positions,relationshipKinds})=>({employees,divisions,positions,relationshipKinds,detailsDeferred:true});
const month='2026-12',day='2026-12-27';
const response=(action,body,role)=>{switch(action){
case'appStart':return {user:{name:'Akun Uji',email:'uji@example.invalid',role},...(['ADMIN','HR'].includes(role)?{bootstrap:body.lite===true?core(demo):demo}:{})};
case'authConfig':return {setupRequired:false};
case'authMe':return {user:{name:'Akun Uji',email:'uji@example.invalid',role}};
case'bootstrap':return body.lite===true?core(demo):demo;
case'payrollBootstrap':return {initialized:true,schemes:[],references:[],assignments:[]};
case'payrollInitialize':return {ok:true};
case'attendanceRead':return {shifts:[{ID:'shift1',NAMA:'Shift pagi contoh',MULAI:'08:00',SELESAI:'17:00',TOLERANSI_MENIT:10,AKTIF:true}],records:[]};
case'leaveRead':return {types:[],records:[],balances:[],year:2026};
case'payrunRead':return {period:body.period||month,total:{gross:150000000,deductions:5000000,net:145000000},records:[{ID:'run1',STATUS:'SUBMITTED',REVISI:1,snapshot:{name:'Pegawai Contoh',net:145000000},CATATAN_TINDAKAN:'Fixture pengujian'}],assignments:[]};
case'kpiRead':return {periodId:'p1',periods:[{ID:'p1',NAMA:'Evaluasi akhir tahun contoh',AKTIF:true,MULAI_PADA:'2026-12-01',SAMPAI_PADA:day}],records:[{ID:'k1',STATUS:'PLAN',REVISI:1,snapshot:{name:'Pegawai Contoh',total:null}}]};
case'dashboardRead':return {period:body.period||month,today:day,until:'2027-01-26',headcount:{total:2,active:2,inactive:0,withoutManager:1,divisions:[{label:'Operasional',count:2}],statuses:[{label:'Kontrak',count:2}]},contracts:{active:1,expiring:1,expired:0,future:0,missing:1,review:0},documents:{requiredRules:3,requiredChecks:6,missingRequired:1,needsReviewRequired:0,expiringRequired:1,expiredDocuments:0,expiringDocuments:1},attendance:{scheduled:20,complete:18,partial:1,notRecorded:1,lateRecorded:2,lateMeasured:20},leave:{overlaps:1,states:[{label:'PENDING',count:1}]},kpi:{evaluations:1,states:[{label:'PLAN',count:1}],finalCount:0,meanScore:null},...(role==='ADMIN'?{payroll:{records:2,finalCount:1,gross:150000000,deductions:5000000,net:145000000,states:[{label:'FINALIZED',count:1}]}}:{})};
case'saveEmployee':return {ok:true,id:body.ID||'empNew'};
case'uploadDocument':return {ok:true,id:'doc-'+body.requestId};
case'employeePhotoRead':return {photos:(body.ids||[]).map(id=>({id,version:0}))};
case'employeePhotoSave':case'employeePhotoRemove':return {ok:true,id:body.ID,version:body.expectedVersion+1};
case'employmentHistory':return {history:[]};
case'exchangeRead':return {period:body.period||month,batches:[],history:[]};
case'portalClockStamp':return {...body.location,stamp:'synthetic-stamp',issuedAt:Date.now(),wib:'2027-01-02 08:00:10 WIB'};
case'portalClock':return {ok:true,id:'absen-uji'};
case'attendanceRegularSave':return {ok:true};
case'attendanceEvidencePolicySave':return {enabled:body.enabled,maxAccuracy:100};
case'attendanceEvidenceRead':return {evidence:[]};
case'portalRead':return {year:2026,today:day,profile:{NAMA:'Pegawai Contoh',NIP:'UJI-001',DIVISI:'Operasional',JABATAN:'Teknisi',STATUS:'Kontrak',EMAIL:'uji@example.invalid',TELEPON:'080000000000'},attendance:[],leave:[],balances:[],types:[],inbox:[],slips:[],kpiResults:[]};
default:throw new Error('Unexpected action '+action);
}};
async function mount(page,role,override={}){
 const errors=[],calls=[],unexpected=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url());if(u.hostname!=='hr.test')return route.abort();
  if(u.pathname==='/api/hr'){const b=JSON.parse(req.postData()||'{}');calls.push(b.action);try{return route.fulfill({json:override[b.action]?override[b.action](response(b.action,b,role),b):response(b.action,b,role)});}catch(e){unexpected.push(e.message);return route.fulfill({status:400,json:{error:'HR_API_UNAVAILABLE'}});}}
  const rel=u.pathname==='/'?'index.html':u.pathname.slice(1);if(!/^(index.html|app.js|styles.css|manifest.webmanifest|icons\/[a-zA-Z0-9._-]+)$/.test(rel))return route.fulfill({status:404});
  const file=path.join(root,rel);return fs.existsSync(file)?route.fulfill({path:file}):route.fulfill({status:404});
 });
 await page.goto('https://hr.test/');await expect(page.locator('#hr-app')).toBeVisible();await expect(page.locator('#login-view')).toBeHidden();return {errors,calls,unexpected};
}
async function noOverflow(page){expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'page must fit viewport').toBe(true);}
async function snap(page,info,name){await page.evaluate(async()=>{await document.fonts.ready;for(const el of document.getAnimations())el.finish();if(document.activeElement instanceof HTMLElement)document.activeElement.blur();window.scrollTo(0,0);});await page.screenshot({path:info.outputPath(name+'.png'),fullPage:true,animations:'disabled'});}
async function go(page,view,nav='nav'){await page.locator(nav+' a[href="#'+view+'"]:visible').first().click();await expect(page.locator('#'+view)).toBeVisible();}
for(const width of [360,430,768,1366])test('admin modules remain themed, responsive and clickable '+width,async({page},info)=>{
 await page.setViewportSize({width,height:900});const {errors,calls,unexpected}=await mount(page,'ADMIN');
 await expect(page.locator('#overview .stats')).toBeVisible();await expect(page.locator('#overview .home-metric').nth(1)).toContainText('2');await expect(page.locator('#overview .home-ratio')).toHaveText('100%');await expect(page.locator('#overview .insight-composition')).toContainText('Operasional');await expect(page.locator('#overview .home-division-legend strong')).toHaveText('2');expect(calls).not.toContain('dashboardRead');expect(calls).not.toContain('attendanceRead');expect(calls).toEqual(['appStart']);await expect(page.locator('#overview .home-metric').nth(2)).toContainText('—');await expect(page.locator('#overview .home-metric').nth(3)).toContainText('—');await expect(page.locator('#overview .stat').first()).toHaveCSS('background-color','rgb(107, 56, 179)');await expect(page.locator('#overview .stat').first().locator('strong')).toHaveCSS('color','rgb(255, 255, 255)');await noOverflow(page);
 if(width<=900){await expect(page.locator('#mobile-nav')).toBeVisible();await expect(page.locator('#desktop-nav')).toBeHidden();await expect(page.locator('#mobile-nav a')).toHaveCount(4);}else{await expect(page.locator('#desktop-nav')).toBeVisible();await expect(page.locator('#desktop-nav .nav-group-label')).toHaveText(['Ringkasan','Kepegawaian','Operasional','Pengaturan']);await expect(page.locator('#desktop-nav a[href="#organization"]')).toBeVisible();}
 await snap(page,info,'beranda');await go(page,'employees');await expect(page.locator('#employees')).toContainText('Monitoring kontrak');expect(calls.filter(x=>x==='bootstrap')).toHaveLength(1);await noOverflow(page);await snap(page,info,'pegawai');
 await go(page,'documents');await expect(page.locator('#documents .panel').first()).toBeVisible();await noOverflow(page);await snap(page,info,'dokumen');
 await go(page,'masters');await expect(page.locator('#masters>a.pay-entry')).toHaveCount(5);await expect(page.locator('#masters details summary')).toHaveText('Fitur tambahan');await expect(page.locator('#masters a[href="#kpi"]')).toBeHidden();await noOverflow(page);await snap(page,info,'lainnya');
 for(const [view,heading]of [['organization','Bagan organisasi'],['attendance','Jadwal shift'],['leave','Permohonan cuti, izin & sakit'],['payroll','Penetapan per pegawai'],['payruns','Payroll periode'],['kpi','Periode KPI'],['management','Ringkasan Manajemen'],['exchange','Pertukaran data manual']]){
  await go(page,'masters');if(['kpi','management','exchange'].includes(view))await page.locator('#masters details summary').click();await page.locator('#masters a[href="#'+view+'"]').click();await expect(page.locator('#'+view)).toBeVisible();await expect(page.locator('#'+view)).toContainText(heading);await noOverflow(page);await expect(page.locator('#'+view+' .panel').first()).toHaveCSS('border-top-color','rgb(233, 224, 243)');
  if(view==='payroll'){await expect(page.locator('#salary-simulation')).toHaveCount(0);await expect(page.locator('#payroll [data-assign]')).toHaveCount(2);}
  if(view==='payruns'){for(const p of await page.locator('#payruns .pay-total strong').evaluateAll(nodes=>nodes.map(n=>{const r=document.createRange();r.selectNodeContents(n);return {text:n.textContent,lines:new Set(Array.from(r.getClientRects()).filter(x=>x.width>0).map(x=>Math.round(x.top))).size,within:n.scrollWidth<=n.clientWidth+1};}))){expect(p.lines,p.text+' should stay one line').toBe(1);expect(p.within).toBe(true);}}
  if(['attendance','leave','payruns','kpi','management','exchange'].includes(view)){const detail=page.locator('#'+view+' .ui-detail').first();await expect(detail).toBeVisible();await expect(detail).not.toHaveAttribute('open','');await detail.locator('summary').click();await expect(detail.locator('p')).toBeVisible();await detail.locator('summary').click();await expect(detail.locator('p')).toBeHidden();}
  if(view==='payruns'||view==='kpi'){const record=page.locator('#'+view+' .ui-record-detail').first();await expect(record).toBeVisible();await expect(record.locator('p')).toBeHidden();await record.locator('summary').click();await expect(record.locator('p')).toContainText('Revisi 1');await record.locator('summary').click();}
  if(view==='management'){await expect(page.locator('#management .insight-hero')).toContainText('18 / 20');await expect(page.locator('#management .insight-ring-label')).toHaveText('90%');await expect(page.locator('#management .insight-hero')).toContainText('Belum lengkap: 1');await expect(page.locator('#management .insight-hero')).toContainText('Belum dicatat: 1');await expect(page.locator('#management .insight-priority[href="#leave"]')).toContainText('1');await expect(page.locator('#management .insight-priority[href="#payruns"]')).toBeVisible();await expect(page.locator('#management .dash-currency')).toHaveCount(3);for(const a of await page.locator('#management .dash-currency strong').evaluateAll(nodes=>nodes.map(n=>{const r=document.createRange();r.selectNodeContents(n);return {text:n.textContent,lines:new Set(Array.from(r.getClientRects()).filter(x=>x.width>0).map(x=>Math.round(x.top))).size,within:n.scrollWidth<=n.clientWidth+1};}))){expect(a.lines,a.text+' dashboard should stay one line').toBe(1);expect(a.within).toBe(true);}}
  await snap(page,info,view);
 }
 expect(errors).toEqual([]);expect(unexpected).toEqual([]);expect(calls).not.toContain('saveEmployee');
});
for(const [role,width]of [['EMPLOYEE',430],['FINANCE',430],['MANAGER',430],['HR',430]])test('restricted role nav stays scoped '+role,async({page},info)=>{
 await page.setViewportSize({width,height:900});const {errors,calls,unexpected}=await mount(page,role);
 if(role==='HR'){await expect(page.locator('#overview .stats')).toBeVisible();await go(page,'masters');await page.locator('#masters details summary').click();await expect(page.locator('#masters a[href="#management"]')).toBeVisible();for(const href of ['payroll','payruns','exchange'])await expect(page.locator('#masters a[href="#'+href+'"]')).toHaveCount(0);await page.locator('#masters a[href="#management"]').click();await expect(page.locator('#management .insight-ring-label')).toHaveText('90%');await expect(page.locator('#management .insight-priority[href="#payruns"]')).toHaveCount(0);await expect(page.locator('#management .dash-currency')).toHaveCount(0);}
 else{await expect(page.locator('#portal')).toContainText('Profil saya');await expect(page.locator('#mobile-nav a[href="#employees"]')).toHaveCount(0);await expect(page.locator('#mobile-nav a')).toHaveCount(role==='EMPLOYEE'?1:2);if(role==='FINANCE'){await go(page,'payruns');await expect(page.locator('#payruns')).toContainText('Payroll periode');await expect(page.locator('#payrun-add')).toHaveCount(0);}if(role==='MANAGER'){await go(page,'kpi');await expect(page.locator('#kpi')).toContainText('Evaluasi pegawai');await expect(page.locator('#kpi-add-period')).toHaveCount(0);}expect(calls).not.toContain('bootstrap');expect(calls).not.toContain('dashboardRead');await expect(page.locator('#management .insight-grid')).toHaveCount(0);}
 await noOverflow(page);await snap(page,info,role.toLowerCase());expect(errors).toEqual([]);expect(unexpected).toEqual([]);
});

test('empty dashboard data stays honest, scoped and responsive',async({page},info)=>{
 await page.setViewportSize({width:360,height:900});
 const emptyHead={total:0,active:0,inactive:0,withoutManager:0,divisions:[],statuses:[]},emptyAttendance={scheduled:0,complete:0,partial:0,notRecorded:0,lateRecorded:0,lateMeasured:0};
 const {errors,calls,unexpected}=await mount(page,'HR',{appStart:d=>({...d,bootstrap:{...d.bootstrap,employees:[],divisions:[]}}),dashboardRead:d=>({...d,headcount:emptyHead,attendance:emptyAttendance})});
 await expect(page.locator('#overview .home-ratio')).toHaveText('—');await expect(page.locator('#overview .home-metric').first()).toContainText('Belum ada pegawai tercatat.');
 await expect(page.locator('#overview .insight-composition')).toContainText('Belum ada data tercatat.');await noOverflow(page);
 await go(page,'masters');await page.locator('#masters details summary').click();await page.locator('#masters a[href="#management"]').click();await expect(page.locator('#management .insight-ring-label')).toHaveText('—');await expect(page.locator('#management .insight-hero')).toContainText('Belum ada jadwal tercatat pada bulan ini.');
 await expect(page.locator('#management .insight-hero')).toContainText('Bukan persentase kehadiran');await expect(page.locator('#management .dash-currency')).toHaveCount(0);await noOverflow(page);await snap(page,info,'empty-management');
 expect(calls.filter(x=>x==='dashboardRead')).toHaveLength(1);expect(calls).not.toContain('attendanceRead');expect(errors).toEqual([]);expect(unexpected).toEqual([]);
});

test('NIP is server-generated and read-only in the employee form',async({page})=>{
 await page.setViewportSize({width:430,height:900});const {errors,calls,unexpected}=await mount(page,'ADMIN');
 await go(page,'employees');await page.locator('#add').click();
 await expect(page.locator('#editor')).toBeVisible();
 const nip=page.locator('#editor input[name="NIP"]');await expect(nip).toHaveAttribute('readonly','');await expect(nip).toHaveValue('');await expect(page.locator('#editor input[name="STATUS_ID"], #editor select[name="STATUS_ID"]')).toHaveCount(0);await expect(page.locator('#editor select[name="profile.JENIS_KONTRAK"] option[value="MITRA"]')).toHaveText('Mitra');await expect(nip).toHaveAttribute('placeholder','Dibuat otomatis saat disimpan');
 await expect(page.locator('#editor input[name="TANGGAL_MASUK"]')).toHaveAttribute('required','');await noOverflow(page);expect(errors).toEqual([]);expect(unexpected).toEqual([]);expect(calls).not.toContain('saveEmployee');
});

test('employee actions and master types are visible, archive view can be opened',async({page})=>{
 await page.setViewportSize({width:430,height:900});const {errors,unexpected}=await mount(page,'ADMIN');await go(page,'employees');
 await expect(page.locator('#employees [data-edit-employee]:visible')).toHaveCount(2);await expect(page.locator('#employees [data-archive-employee]:visible')).toHaveCount(2);
 await page.locator('#employees [data-edit-employee]:visible').first().click();await expect(page.locator('#editor')).toBeVisible();await page.locator('#close').click();
 await page.locator('#toggle-archive').click();await expect(page.locator('#employees')).toContainText('Arsip pegawai');await expect(page.locator('#employees')).toContainText('Tidak ada pegawai di arsip');
 await page.locator('#toggle-archive').click();await expect(page.locator('#employees [data-archive-employee]:visible')).toHaveCount(2);
 await go(page,'masters');await expect(page.locator('#masters')).toContainText('Jenis Hubungan Kerja');await expect(page.locator('#masters')).toContainText('Mitra');await expect(page.locator('#masters [data-master="relationshipKinds"]')).toHaveCount(3);expect(errors).toEqual([]);expect(unexpected).toEqual([]);
});

test('light landing stays usable and a failed detail load does not present empty data as fact',async({page})=>{
 await page.setViewportSize({width:430,height:900});
 let failed=false;
 const {errors,calls,unexpected}=await mount(page,'ADMIN',{bootstrap:d=>{if(!failed){failed=true;return {error:'HR_API_UNAVAILABLE'};}return d;}});
 await expect(page.locator('#overview .home-metric').nth(1)).toContainText('2');expect(calls).toEqual(['appStart']);
 await go(page,'documents');
 await expect(page.locator('#detail-retry')).toBeVisible();
 await expect(page.locator('#documents')).not.toContainText('Belum ada dokumen pegawai');
 await expect(page.locator('#add')).toBeHidden();
 await page.locator('#detail-retry').click();
 await expect(page.locator('#documents')).toContainText('Monitoring dokumen');
 await expect(page.locator('#add')).toBeVisible();
 expect(calls.filter(a=>a==='bootstrap')).toHaveLength(2);
 expect(errors).toEqual([]);expect(unexpected).toEqual([]);
});

test('first-time payroll setup is direct, explicit and role-scoped; no automatic salary assignment',async({page},info)=>{
 await page.setViewportSize({width:430,height:900});
 let initialized=false,received;
 const {errors,calls,unexpected}=await mount(page,'ADMIN',{
 payrollBootstrap:r=>({...r,initialized}),
 payrollInitialize:(r,b)=>{received=b.config;initialized=true;return r;}
 });
 await go(page,'masters');await page.locator('#masters a[href="#payroll"]').click();
 await expect(page.locator('#payroll-setup-form')).toBeVisible();
 await expect(page.locator('#payroll-setup-form [name="fixedBase"]')).toHaveValue('');
 expect(calls).not.toContain('payrollInitialize');
 await noOverflow(page);await snap(page,info,'pengaturan-penghasilan');
 for(const [key,value] of Object.entries({fixedBase:'2000000',variableBase:'1400000',teamRate:'3',salesRate:'5000'}))await page.locator('#payroll-setup-form [name="'+key+'"]').fill(value);
 await page.locator('[name="confirmed"]').check();await page.locator('#save-payroll-setup').click();
 await expect(page.locator('#payroll-setup-error')).toContainText('dibagi rata');
 expect(calls).not.toContain('payrollInitialize');
 await page.locator('[name="teamRate"]').fill('20000');await page.locator('#save-payroll-setup').click();
 await expect(page.locator('#payroll')).toContainText('Penetapan per pegawai');
 expect(calls.filter(x=>x==='payrollInitialize')).toHaveLength(1);
 expect(received.schemes[1].TARIF_TIM).toBe(20000);
 expect(received.references).toEqual([]);expect(calls).not.toContain('payrollAssign');
 expect(errors).toEqual([]);expect(unexpected).toEqual([]);
});
test('empty modules lead to prerequisite forms rather than vague warnings',async({page})=>{
 await page.setViewportSize({width:430,height:900});
 const {errors,unexpected}=await mount(page,'ADMIN',{attendanceRead:r=>({...r,shifts:[]}),leaveRead:r=>({...r,types:[]}),bootstrap:r=>({...r,storageReady:true})});
 await go(page,'documents');await expect(page.locator('#documents')).toContainText('Penyimpanan terhubung');
 await go(page,'masters');await page.locator('#masters a[href="#attendance"]').click();
 await expect(page.locator('#attendance-add')).toHaveText('Siapkan shift');await page.locator('#attendance-add').click();
 await expect(page.locator('#form-title')).toHaveText('Tambah shift');await page.locator('#close').click();
 await go(page,'masters');await page.locator('#masters a[href="#leave"]').click();
 await expect(page.locator('#leave-add')).toHaveText('Siapkan jenis cuti');await page.locator('#leave-add').click();
 await expect(page.locator('#form-title')).toHaveText('Tambah jenis cuti / izin');await page.locator('#close').click();
 await go(page,'masters');await page.locator('#masters a[href="#payruns"]').click();
 await expect(page.locator('#payrun-add')).toHaveText('Atur penghasilan');await page.locator('#payrun-add').click();
 await expect(page.locator('#payroll')).toContainText('Penetapan per pegawai');
 expect(errors).toEqual([]);expect(unexpected).toEqual([]);
});

test('anonymous login is usable while optional setup config is still in flight',async({page})=>{
 let releaseConfig,configStartedResolve;const configBlocked=new Promise(r=>releaseConfig=r),configStarted=new Promise(r=>configStartedResolve=r);
 const errors=[],calls=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url());if(u.hostname!=='hr.test')return route.abort();
  if(u.pathname==='/api/hr'){
   const b=JSON.parse(req.postData()||'{}');calls.push(b.action);
   if(b.action==='appStart')return route.fulfill({status:401,json:{error:'AUTH_REQUIRED'}});
   if(b.action==='authConfig'){configStartedResolve();await configBlocked;return route.fulfill({json:{setupRequired:true}});}
   if(b.action==='authLogin')return route.fulfill({json:{user:{role:'ADMIN',name:'Akun Uji',email:'uji@example.invalid'}}});
   if(b.action==='bootstrap')return route.fulfill({json:core(demo)});
   return route.fulfill({status:400,json:{error:'HR_API_UNAVAILABLE'}});
  }
  const rel=u.pathname==='/'?'index.html':u.pathname.slice(1);
  if(!/^(index.html|app.js|styles.css|manifest.webmanifest|icons\/[a-zA-Z0-9._-]+)$/.test(rel))return route.fulfill({status:404});
  const file=path.join(root,rel);return fs.existsSync(file)?route.fulfill({path:file}):route.fulfill({status:404});
 });
 try{
  await page.goto('https://hr.test/',{waitUntil:'domcontentloaded'});await configStarted;
  await expect(page.locator('#login-submit')).toBeEnabled();await expect(page.locator('#login-submit')).toHaveText('Masuk');
  await page.locator('#login-form [name=email]').fill('uji@example.invalid');await page.locator('#login-password').fill('fixture-only-password');
  await page.locator('#login-submit').click();await expect(page.locator('#hr-app')).toBeVisible();
  releaseConfig();await expect(page.locator('#login-view')).toBeHidden();
  expect(calls).toEqual(['appStart','authConfig','authLogin','bootstrap']);expect(errors).toEqual([]);
 }finally{releaseConfig();}
});

for(const [width,role] of [[360,'HR'],[1366,'ADMIN']])test('employee directory, profile tabs and hierarchy stay accessible '+width,async({page},info)=>{
 await page.setViewportSize({width,height:900});const {errors,calls,unexpected}=await mount(page,role);
 await go(page,'employees');await expect(page.locator('#employees .employee-directory-head')).toContainText('2 tercatat');
 await expect(page.locator('#employees .employee-identity small:visible, #employees .employee-mobile-nip:visible')).toContainText(['UJI-001','UJI-002']);
 await page.locator('#employee-filter-toggle').click();await page.locator('#employee-status').selectOption('Nonaktif');await expect(page.locator('#employees .employee-directory')).toContainText('Tidak ada pegawai yang sesuai pencarian.');
 await page.locator('#employee-status').selectOption('Aktif');await expect(page.locator('#employees .employee-directory-head')).toContainText('2 tercatat');await noOverflow(page);
 const download=page.waitForEvent('download');await page.locator('#employee-export').click();expect((await download).suggestedFilename()).toBe('daftar-pegawai.csv');
 await page.locator('#employees [data-edit="emp1"]:visible').first().click();await expect(page.locator('#editor .profile-enterprise')).toBeVisible();
 await expect(page.locator('#profile-tab-main')).toHaveAttribute('aria-selected','true');await expect(page.locator('#profile-panel-main')).toContainText('UJI-001');expect(calls).not.toContain('employmentHistory');
 await expect(page.locator('#profile-panel-contracts')).toBeHidden();await page.locator('#profile-panel-main [data-profile-jump="documents"]').click();
 await expect(page.locator('#profile-panel-documents')).toBeVisible();await expect(page.locator('#upload-profile')).toBeVisible();
 await page.locator('#profile-tab-contracts').click();await expect(page.locator('#add-contract')).toBeVisible();await expect(page.locator('#profile-panel-documents')).toBeHidden();
 await page.locator('#profile-tab-history').click();await expect(page.locator('#employment-history-content')).toContainText('Belum ada mutasi tercatat');expect(calls.filter(x=>x==='employmentHistory')).toHaveLength(1);await page.locator('#profile-tab-main').click();await page.locator('#profile-tab-history').click();expect(calls.filter(x=>x==='employmentHistory')).toHaveLength(1);
 await expect(page.locator('#editor .profile-actions')).toContainText('Edit pegawai');if(role==='ADMIN')await expect(page.locator('#editor .profile-actions')).toContainText('Atur penghasilan');else await expect(page.locator('#editor .profile-actions')).not.toContainText('Atur penghasilan');
 await page.locator('#profile-tab-main').click();await noOverflow(page);await snap(page,info,'profil-pegawai');await page.locator('#close').click();
 await page.evaluate(()=>location.hash='organization');await expect(page.locator('#organization .org-chart-scroll')).toBeVisible();await expect(page.locator('#organization .org-chart-scroll [data-edit="emp1"]')).toBeVisible();
 await expect(page.locator('#organization .org-chart-scroll .org-branch .org-branch [data-edit="emp2"]')).toBeVisible();await noOverflow(page);await snap(page,info,'bagan-org');
 await page.locator('#organization .org-chart-scroll [data-edit="emp2"]').click();await expect(page.locator('#editor .profile-heading')).toContainText('Nama Pegawai Contoh');await page.locator('#profile-tab-employment').click();await expect(page.locator('#profile-panel-employment')).toContainText('Andi Contoh');await page.locator('#close').click();expect(calls.filter(x=>x==='employmentHistory')).toHaveLength(1);
 expect(calls.filter(x=>x==='bootstrap')).toHaveLength(1);expect(calls).not.toContain('saveEmployee');expect(errors).toEqual([]);expect(unexpected).toEqual([]);
});

for(const width of [360,1366])test('attendance week, leave calendar and payroll use scoped snapshots without eager reads or writes '+width,async({page},info)=>{
 await page.setViewportSize({width,height:900});
 const record=(id,date,masuk,pulang)=>({ID:id,PEGAWAI_ID:'emp1',TANGGAL:date,SHIFT_ID:'shift1',SHIFT_NAMA:'Shift pagi contoh',MULAI:'08:00',SELESAI:'17:00',MASUK:masuk,PULANG:pulang,STATUS:masuk&&pulang?'Lengkap':masuk?'Belum pulang':'Belum dicatat',MENIT_HADIR:masuk&&pulang?540:null,MENIT_TERLAMBAT:null,REVISI:1});
 const {errors,calls,unexpected}=await mount(page,'ADMIN',{
  attendanceRead:(r,b)=>({...r,records:[record('a1','2026-12-21','08:00','17:00'),record('a2','2026-12-22','08:00',''),record('a3','2026-12-23','',''),record('a4','2026-12-15','08:00','17:00')].filter(x=>x.TANGGAL>=b.from&&x.TANGGAL<=b.to)}),
  leaveRead:(r,b)=>({...r,year:b.year,types:[{ID:'t1',NAMA:'Cuti tahunan',AKTIF:true}],records:[{ID:'l1',PEGAWAI_ID:'emp1',JENIS_ID:'t1',JENIS_NAMA:'Cuti tahunan',MULAI_PADA:b.year+'-12-21',SAMPAI_PADA:b.year+'-12-23',HARI:3,STATUS:'APPROVED'},{ID:'l2',PEGAWAI_ID:'emp2',JENIS_ID:'t1',JENIS_NAMA:'Cuti tahunan',MULAI_PADA:b.year+'-12-22',SAMPAI_PADA:b.year+'-12-22',HARI:1,STATUS:'PENDING'}]})
 });
 expect(calls).toEqual(['appStart']);
 await go(page,'masters');await page.locator('#masters a[href="#attendance"]').click();await expect(page.locator('#attendance-add')).toBeVisible();
 await page.locator('#attendance [name="attendance-from"]').fill('2026-12-01');await page.locator('#attendance [name="attendance-to"]').fill('2026-12-27');await page.locator('#attendance-filter').click();
 await expect(page.locator('#attendance .ops-attendance-summary')).toContainText('Jadwal tercatat');await expect(page.locator('#attendance .ops-attendance-table tbody')).toContainText('Lengkap');await expect(page.locator('#attendance .ops-attendance-table tbody')).toContainText('Belum lengkap');await expect(page.locator('#attendance .ops-attendance-table tbody')).toContainText('Belum dicatat');
 const before=calls.length;await page.locator('#ops-attendance-prev').click();await expect(page.locator('#attendance .ops-attendance-table tbody')).toContainText('Andi Contoh');expect(calls.length).toBe(before);await page.locator('#ops-attendance-next').click();
 await expect(page.locator('#attendance [data-attendance-edit]')).toHaveCount(4);await noOverflow(page);await snap(page,info,'operations-attendance');
 await go(page,'masters');await page.locator('#masters a[href="#leave"]').click();await expect(page.locator('#ops-leave-calendar')).toBeVisible();
 while(await page.locator('#ops-leave-next').isEnabled())await page.locator('#ops-leave-next').click();
 await expect(page.locator('#ops-leave-calendar')).toContainText('Desember');await expect(page.locator('#ops-leave-calendar [aria-label*="22 Des: 1 disetujui, 1 menunggu"]')).toBeVisible();
 const beforeLeave=calls.length;await page.locator('#ops-leave-prev').click();await expect(page.locator('#ops-leave-calendar')).toContainText('November');expect(calls.length).toBe(beforeLeave);await page.locator('#ops-leave-next').click();
 await expect(page.locator('#leave [data-leave-decision]')).toHaveCount(2);await noOverflow(page);await snap(page,info,'operations-leave');
 await go(page,'masters');await page.locator('#masters a[href="#payruns"]').click();await expect(page.locator('#payruns .ops-pay-meter')).toHaveCount(3);
 await expect(page.locator('#payruns .ops-pay-meter').nth(0)).toHaveAttribute('max','150000000');await expect(page.locator('#payruns .ops-pay-meter').nth(1)).toHaveAttribute('value','5000000');await expect(page.locator('#payruns .ops-pay-meter').nth(2)).toHaveAttribute('value','145000000');
 await expect(page.locator('#payruns [data-payrun-action="detail"]')).toBeVisible();await noOverflow(page);await snap(page,info,'operations-payroll');
 expect(calls.filter(a=>!['appStart','attendanceRead','leaveRead','payrunRead','bootstrap'].includes(a))).toEqual([]);expect(errors).toEqual([]);expect(unexpected).toEqual([]);
});

test('BCI standard: filter recovery, keyboard context, touch size and reduced motion',async({page},info)=>{
 await page.setViewportSize({width:360,height:900});await page.emulateMedia({reducedMotion:'reduce'});const {errors,calls,unexpected}=await mount(page,'ADMIN');
 await go(page,'employees');await expect(page.locator('#employees .employee-directory-head')).toContainText('2 tercatat');
 await page.locator('#search').fill('tidak-ada-pegawai-ini');await expect(page.locator('#employees .employee-directory [role="status"]')).toContainText('Tidak ada pegawai yang sesuai pencarian.');
 await expect(page.locator('#employee-reset')).toBeVisible();await noOverflow(page);await snap(page,info,'filter-kosong');
 await page.locator('#employee-reset').click();await expect(page.locator('#search')).toHaveValue('');await expect(page.locator('#search')).toBeFocused();await expect(page.locator('#employee-reset')).toHaveCount(0);
 await page.locator('#employee-filter-toggle').click();await page.locator('#employee-status').selectOption('Nonaktif');await expect(page.locator('#employee-status')).toBeFocused();await page.locator('#employee-reset').click();
 for(const selector of ['#profile','#employee-export','#employees [data-edit-employee]:visible','#employees [data-archive-employee]:visible']){
  expect((await page.locator(selector).first().boundingBox()).height,selector).toBeGreaterThanOrEqual(44);
 }
 await expect(page.locator('#employee-export')).toHaveCSS('transition-duration','0s');
 await page.locator('#employees [data-edit="emp1"]:visible').first().click();await expect(page.getByRole('dialog')).toHaveAccessibleName('Profil pegawai');await page.locator('#close').click();
 await go(page,'masters');await page.locator('#masters a[href="#attendance"]').click();await expect(page.locator('#attendance .ops-period-nav button').first()).toBeVisible();
 expect((await page.locator('#attendance .ops-period-nav button').first().boundingBox()).height).toBeGreaterThanOrEqual(44);
 await noOverflow(page);expect(errors).toEqual([]);expect(unexpected).toEqual([]);expect(calls).not.toContain('saveEmployee');
});

for(const width of [360,1366])test('premium violet hierarchy retains real metrics, readable contrast and existing workflow '+width,async({page},info)=>{
 await page.setViewportSize({width,height:900});const {errors,calls,unexpected}=await mount(page,'ADMIN');
 await expect(page.locator('#title')).toHaveCSS('color','rgb(253, 250, 255)');
 await expect(page.locator('#overview .home-metric').first()).toHaveCSS('background-color','rgb(107, 56, 179)');
 await expect(page.locator('#overview .home-metric').nth(2).locator('strong')).toHaveText('—');
 const sizes=await page.locator('#overview .home-metric strong').evaluateAll(nodes=>nodes.map(n=>parseFloat(getComputedStyle(n).fontSize)));
 expect(sizes[0]).toBeGreaterThan(sizes[2]);expect(sizes[1]).toBeGreaterThan(sizes[3]);
 await expect(page.locator('#overview .home-priorities')).toHaveCSS('background-color','rgb(255, 255, 255)');
 const contrast=await page.locator('#overview .home-metric').first().evaluate(el=>{
  const rgb=s=>s.match(/[\d.]+/g).slice(0,3).map(Number),lum=s=>rgb(s).map(n=>n/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
  const background=lum(getComputedStyle(el).backgroundColor),foreground=lum(getComputedStyle(el.querySelector('small')).color);return (Math.max(background,foreground)+.05)/(Math.min(background,foreground)+.05);
 });
 expect(contrast).toBeGreaterThanOrEqual(4.5);await noOverflow(page);await page.screenshot({path:info.outputPath('premium-beranda.png'),animations:'disabled'});
 await go(page,'employees');await expect(page.locator('#employees .employee-directory-head')).toContainText('2 tercatat');await noOverflow(page);await page.screenshot({path:info.outputPath('premium-pegawai.png'),animations:'disabled'});
 await page.locator('#employees [data-edit="emp1"]:visible').first().click();await expect(page.getByRole('dialog')).toHaveAccessibleName('Profil pegawai');
 await expect(page.locator('#editor .profile-heading h3')).toHaveCSS('color','rgb(255, 255, 255)');await expect(page.locator('#profile-panel-main')).toContainText('UJI-001');await noOverflow(page);
 expect(await page.locator('#editor').evaluate(el=>el.scrollWidth<=el.clientWidth+1),'profile dialog must not overflow horizontally').toBe(true);
 const actions=page.locator('#editor .profile-actions button');expect(await actions.count()).toBeGreaterThanOrEqual(2);
 for(const action of await actions.all())expect(await action.evaluate(button=>{const r=button.getBoundingClientRect(),d=button.closest('dialog').getBoundingClientRect();return r.right<=d.right&&r.left>=d.left;}),'every profile action must remain inside dialog').toBe(true);
 await page.screenshot({path:info.outputPath('premium-profil.png'),animations:'disabled'});
 await page.locator('#close').click();expect(calls.filter(x=>x==='bootstrap')).toHaveLength(1);expect(calls).not.toContain('saveEmployee');expect(errors).toEqual([]);expect(unexpected).toEqual([]);
});

const polishLongDemo={...demo,
 divisions:[{ID:'d1',NAMA:'Operasional Jaringan dan Infrastruktur Pelanggan Sangat Panjang',AKTIF:true},{ID:'d2',NAMA:'Keuangan Administrasi Dan Layanan',AKTIF:true}],
 positions:[{ID:'j1',NAMA:'Teknisi Infrastruktur Layanan Pelanggan Regional',AKTIF:true}],
 employees:[...demo.employees.map((x,i)=>({...x,NAMA:i?'NamaPegawaiSangatPanjangTanpaSpasiUntukPengujianResponsif':'Andi Contoh Saputra',PROFIL:{JENIS_KONTRAK:'PKWT'}})),{ID:'emp3',NIP:'UJI-003',NAMA:'Siti Pengujian Nonaktif',DIVISI_ID:'d2',JABATAN_ID:'j1',AKTIF:false,REVISI:1,PROFIL:{JENIS_KONTRAK:'MITRA'}}],
 relationshipKinds:[{ID:'PKWT',NAMA:'Perjanjian Kerja Waktu Tertentu untuk Operasional Regional',AKTIF:true,REVISI:1},{ID:'MITRA',NAMA:'Mitra',AKTIF:true,REVISI:1}]};
const polishOverrides={appStart:(result,body)=>({...result,bootstrap:body.lite===true?core(polishLongDemo):polishLongDemo}),bootstrap:(result,body)=>body.lite===true?core(polishLongDemo):polishLongDemo};
async function assertDialogWithin(page){
 const editor=page.locator('#editor');await expect(editor).toBeVisible();
 expect(await editor.evaluate(e=>e.scrollWidth<=e.clientWidth+1),'dialog must fit long data and controls').toBe(true);
 const controls=editor.locator('button:visible,input:visible,select:visible,textarea:visible');
 for(const c of await controls.all()){expect(await c.evaluate(e=>{const r=e.getBoundingClientRect(),d=e.closest('dialog').getBoundingClientRect();return r.width===0||r.left>=d.left-2&&r.right<=d.right+2;}),'visible dialog controls fit horizontally').toBe(true);}
}
for(const width of [360,390,768,1024,1440])test('HR polish compact filters and long data, all admin routes '+width,async({page},info)=>{
 await page.setViewportSize({width,height:900});const {errors,calls,unexpected}=await mount(page,'ADMIN',polishOverrides);
 await expect(page.locator('#overview .home-metric').first().locator('strong')).toHaveText('3');
 await expect(page.locator('#overview .home-metric').nth(1).locator('strong')).toHaveText('2');
 await page.screenshot({path:info.outputPath('overview.png'),animations:'disabled'});await go(page,'employees');
 const filter=page.locator('#employee-filter-toggle');await expect(filter).toHaveAttribute('aria-expanded','false');await expect(page.locator('#employee-filter-options')).toBeHidden();
 const searchBox=await page.locator('#search').boundingBox(),filterBox=await filter.boundingBox();expect(Math.abs(searchBox.y-filterBox.y)).toBeLessThan(2);expect(filterBox.x).toBeGreaterThan(searchBox.x);expect(filterBox.height).toBeGreaterThanOrEqual(44);
 await expect(page.locator('#employee-export')).toBeVisible();await page.screenshot({path:info.outputPath('employees.png'),animations:'disabled'});
 await filter.click();await expect(filter).toHaveAttribute('aria-expanded','true');await page.locator('#division').selectOption('d2');await expect(page.locator('#division')).toBeFocused();
 await expect(filter.locator('.filter-count')).toHaveText('1');await page.locator('#employee-status').selectOption('Nonaktif');await expect(filter.locator('.filter-count')).toHaveText('2');
 await expect(page.locator('#employees .employee-directory-head')).toContainText('1 tercatat');await noOverflow(page);
 const download=page.waitForEvent('download');await page.locator('#employee-export').click();expect((await download).suggestedFilename()).toBe('daftar-pegawai.csv');
 await page.locator('#employee-reset').click();await expect(page.locator('#search')).toBeFocused();await expect(filter.locator('.filter-count')).toHaveCount(0);await filter.click();await expect(page.locator('#employee-filter-options')).toBeHidden();
 await page.locator('#employees [data-edit="emp2"]:visible').first().click();await assertDialogWithin(page);await expect(page.locator('#profile-panel-main')).toContainText('UJI-002');await page.screenshot({path:info.outputPath('profile.png'),animations:'disabled'});
 await page.locator('#profile-tab-employment').click();await assertDialogWithin(page);await page.locator('#close').click();
 await page.locator('#add').click();await assertDialogWithin(page);await expect(page.locator('#fields input[name="NIP"]')).toHaveAttribute('readonly','');await page.screenshot({path:info.outputPath('employee-form.png'),animations:'disabled'});await page.locator('#close').click();
 const paths=[['documents','Dokumen pegawai'],['masters','Divisi'],['organization','Bagan organisasi'],['attendance','Jadwal shift'],['leave','Permohonan cuti, izin & sakit'],['payroll','Penetapan per pegawai'],['payruns','Payroll periode'],['kpi','Periode KPI'],['management','Ringkasan Manajemen'],['exchange','Pertukaran data manual']];
 for(const [view,heading] of paths){await page.evaluate(view=>location.hash=view,view);await expect(page.locator('#'+view)).toBeVisible();await expect(page.locator('#'+view)).toContainText(heading);await noOverflow(page);if(view==='attendance'){await expect(page.locator('#attendance .ops-week-empty')).toContainText('Belum ada jadwal tercatat');await expect(page.locator('#attendance .ops-attendance-table')).toHaveCount(0);}}
 expect(calls.filter(x=>x==='bootstrap')).toHaveLength(1);expect(calls).not.toContain('saveEmployee');expect(errors).toEqual([]);expect(unexpected).toEqual([]);
});
for(const width of [360,390,768,1024,1440])test('HR polish role-specific routes without overflow '+width,async({browser})=>{
 for(const role of ['EMPLOYEE','FINANCE','MANAGER','HR']){
  const page=await browser.newPage({viewport:{width,height:900}});
  try{const{calls,errors,unexpected}=await mount(page,role);await noOverflow(page);
   if(role==='HR'){await go(page,'masters');await expect(page.locator('#masters a[href="#payroll"]')).toHaveCount(0);await noOverflow(page);}
   else{await expect(page.locator('#portal')).toContainText('Profil saya');await expect(page.locator('#mobile-nav a[href="#employees"]')).toHaveCount(0);
    if(role==='FINANCE'){await go(page,'payruns');await expect(page.locator('#payruns')).toContainText('Payroll periode');await expect(page.locator('#payrun-add')).toHaveCount(0);}
    if(role==='MANAGER'){await go(page,'kpi');await expect(page.locator('#kpi')).toContainText('Evaluasi pegawai');await expect(page.locator('#kpi-add-period')).toHaveCount(0);}
    expect(calls).not.toContain('bootstrap');await noOverflow(page);}
   expect(errors).toEqual([]);expect(unexpected).toEqual([]);
  }finally{await page.close();}
 }
});

// Directory revision: ordinary and exceptional content, with exact action targets and no data writes.
const refinedDirectoryDemo={...demo,divisions:[{ID:'d1',NAMA:'Operasional',AKTIF:true},{ID:'d2',NAMA:'Finance & Accounting',AKTIF:true},{ID:'d3',NAMA:'Project & Partnership',AKTIF:true}],
 positions:[{ID:'j1',NAMA:'Teknisi IKR',AKTIF:true},{ID:'j2',NAMA:'Finance Officer',AKTIF:true},{ID:'j3',NAMA:'Project Coordinator',AKTIF:true},{ID:'j4',NAMA:'Network Operations Specialist',AKTIF:true}],
 relationshipKinds:[{ID:'PKWT',NAMA:'PKWT',AKTIF:true},{ID:'PKWTT',NAMA:'PKWTT',AKTIF:true},{ID:'MITRA',NAMA:'Mitra',AKTIF:true}],
 employees:[
 {ID:'demo1',NIP:'BCI-2026-0001',NAMA:'Ardi Pratama',DIVISI_ID:'d1',JABATAN_ID:'j1',AKTIF:true,REVISI:1,PROFIL:{JENIS_KONTRAK:'MITRA'}},
 {ID:'demo2',NIP:'BCI-2026-0002',NAMA:'Nadia Permatasari',DIVISI_ID:'d2',JABATAN_ID:'j2',AKTIF:true,REVISI:1,PROFIL:{JENIS_KONTRAK:'PKWTT'}},
 {ID:'demo3',NIP:'BCI-2026-0003',NAMA:'Raka Aditya Nugraha',DIVISI_ID:'d3',JABATAN_ID:'j3',AKTIF:true,REVISI:1,PROFIL:{JENIS_KONTRAK:'PKWT'}},
 {ID:'demo4',NIP:'BCI-2026-0004',NAMA:'Dewi Anggraini',DIVISI_ID:'d1',JABATAN_ID:'j4',AKTIF:true,REVISI:1,PROFIL:{JENIS_KONTRAK:'PKWT'}},
 {ID:'demo5',NIP:'BCI-2026-0005',NAMA:'Fajar Ramadhan',DIVISI_ID:'d1',JABATAN_ID:'j1',AKTIF:false,REVISI:1,PROFIL:{JENIS_KONTRAK:'MITRA'}}]};
const previewPhotoRecords=['demo1','demo2','demo4'].map((id,i)=>({id,version:1,mime:'image/png',base64:fs.readFileSync(path.join(__dirname,'fixtures','profile-demo-'+(i+1)+'.png')).toString('base64')}));
const directoryState=body=>({...body.lite===true?core(refinedDirectoryDemo):refinedDirectoryDemo,profilePhotoEnabled:true});
const directoryOverrides={appStart:(result,body)=>({...result,bootstrap:directoryState(body)}),bootstrap:(result,body)=>directoryState(body),employeePhotoRead:(result,body)=>({photos:(body.ids||[]).map(id=>previewPhotoRecords.find(x=>x.id===id)||{id,version:0})})};
for(const width of [360,390,768,1024,1101,1280,1440])test('Refined employee directory '+width,async({page},info)=>{
 await page.setViewportSize({width,height:width<500?844:900});
 const {errors,calls,unexpected}=await mount(page,'ADMIN',directoryOverrides);
 await go(page,'employees');await expect(page.locator('#employees .employee-directory-head')).toContainText('5 tercatat');
 await expect(page.locator('#employees .directory-identity:visible')).toHaveCount(5);
 await expect(page.locator('#employees .directory-actions button:visible')).toHaveCount(15);
 for(const action of ['data-open-profile','data-edit-employee','data-archive-employee'])await expect(page.locator('#employees .directory-actions ['+action+']:visible')).toHaveCount(5);
 const directory=page.locator('#employees .directory-refined');await expect(directory.locator('#search')).toBeVisible();await expect(directory.locator('.employee-card')).toHaveCount(5);
 expect(await directory.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
 for(const row of await page.locator('#employees .employee-card:visible').all()){
  const sizes=await row.evaluate(el=>{const outer=el.getBoundingClientRect();return [...el.querySelectorAll('button, .directory-kind, .directory-position, .directory-division, .contract-pill')].filter(n=>!!n.getClientRects().length).map(n=>{const r=n.getBoundingClientRect();return {text:n.textContent,inside:r.left>=outer.left-1&&r.right<=outer.right+1}})});
  for(const s of sizes)expect(s.inside,s.text).toBe(true);
 }
 await expect(page.locator('#employees .employee-card-avatar img, #employees .employee-photo-avatar img')).toHaveCount(3);await noOverflow(page);await page.screenshot({path:info.outputPath('directory-preview.png'),animations:'disabled'});
 await page.locator('#employees [data-edit-employee="demo2"]:visible').click();await expect(page.locator('#editor')).toBeVisible();await expect(page.locator('#editor input[name=NAMA]')).toHaveValue('Nadia Permatasari');await page.locator('#close').click();
 page.once('dialog',d=>d.dismiss());await page.locator('#employees [data-archive-employee="demo2"]:visible').click();expect(calls).not.toContain('employeeArchive');
 await page.locator('#employee-filter-toggle').click();await page.locator('#employee-status').selectOption('Nonaktif');await expect(page.locator('#employees .directory-identity:visible')).toHaveCount(1);await expect(page.locator('#employees .directory-identity:visible')).toContainText('Fajar Ramadhan');
 await page.locator('#employee-reset').click();await page.locator('#toggle-archive').click();await expect(page.locator('#employees .employee-directory-head')).toContainText('Arsip pegawai');
 await page.locator('#toggle-archive').click();await expect(page.locator('#employees .directory-identity:visible')).toHaveCount(5);expect(errors).toEqual([]);expect(unexpected).toEqual([]);
});

for(const width of [390,1440])test('Private photo upload through the employee profile '+width,async({page},info)=>{
 await page.setViewportSize({width,height:900});let photo=null,version=0,encodedBody,readRequests=[];
 const overrides={...directoryOverrides,employeePhotoRead:(result,body)=>{readRequests.push(body);return {photos:body.ids.map(id=>id==='demo1'?{id,version,...(photo||{})}:{id,version:0})};},employeePhotoSave:(result,body)=>{encodedBody=body;expect(body.expectedVersion).toBe(version);photo={mime:body.mime,base64:body.base64};version++;return {ok:true,id:body.ID,version};},employeePhotoRemove:(result,body)=>{expect(body.expectedVersion).toBe(version);photo=null;version++;return {ok:true,id:body.ID,version};}};
 const {calls,errors,unexpected}=await mount(page,'HR',overrides);expect(calls).toEqual(['appStart']);await go(page,'employees');await expect(page.locator('#employees .employee-card')).toHaveCount(5);await expect.poll(()=>readRequests.length).toBe(1);expect(readRequests[0].ids).toHaveLength(5);
 await page.locator('#employees .employee-card [data-edit="demo1"]:visible').click();await expect(page.locator('#photo-profile')).toBeVisible();await page.locator('#photo-profile').click();await expect(page.locator('#employee-photo-file')).toBeEnabled();
 await page.locator('#employee-photo-file').setInputFiles(path.join(__dirname,'fixtures','profile-demo-1.png'));await expect(page.locator('#employee-photo-save')).toBeEnabled();await expect(page.locator('#editor .photo-editor-preview img')).toBeVisible();await page.screenshot({path:info.outputPath('photo-preview.png'),animations:'disabled'});
 await page.locator('#employee-photo-save').click();await expect(page.locator('#employee-photo-info')).toContainText('berhasil disimpan');expect(encodedBody.mime).toBe('image/jpeg');expect(Buffer.from(encodedBody.base64,'base64').length).toBeLessThanOrEqual(131072);expect(encodedBody.ID).toBe('demo1');await expect(page.locator('#editor .photo-editor-preview img')).toBeVisible();
 await page.locator('#photo-back').click();await expect(page.locator('#editor .profile-photo-avatar img')).toBeVisible();await page.locator('#close').click();await expect(page.locator('#employees [data-employee-photo="demo1"] img')).toBeVisible();
 await page.locator('#employees .employee-card [data-edit="demo1"]').click();await page.locator('#photo-profile').click();await expect(page.locator('#employee-photo-remove')).toBeEnabled();
 page.once('dialog',d=>d.accept());await page.locator('#employee-photo-remove').click();await expect(page.locator('#employee-photo-info')).toContainText('dihapus');await expect(page.locator('#editor .photo-editor-preview img')).toHaveCount(0);await page.locator('#close').click();await expect(page.locator('#employees [data-employee-photo="demo1"] img')).toHaveCount(0);expect(errors).toEqual([]);expect(unexpected).toEqual([]);
});
test('Portal account receives only its own private photo and no edit control',async({page})=>{
 const p=previewPhotoRecords[0];let photos=[];const {calls,errors,unexpected}=await mount(page,'EMPLOYEE',{portalRead:r=>({...r,profilePhotoEnabled:true}),employeePhotoRead:(r,b)=>{photos.push(b);return {photos:[p]};}});
 await expect(page.locator('#portal .profile-photo-avatar img')).toBeVisible();expect(photos).toHaveLength(1);expect(photos[0].own).toBe(true);expect(photos[0].ids).toBeUndefined();await expect(page.locator('#photo-profile')).toHaveCount(0);expect(calls).not.toContain('bootstrap');expect(errors).toEqual([]);expect(unexpected).toEqual([]);
});

for(const width of [320,360,390,768,900,1024,1440])test('Refined HR login form fits and remains functional '+width,async({page},info)=>{
 await page.setViewportSize({width,height:width<=390?780:900});
 const errors=[],requests=[];let releaseSession,startedResolve;const blocked=new Promise(r=>releaseSession=r),started=new Promise(r=>startedResolve=r);
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url());if(u.hostname!=='hr.test')return route.abort();
  if(u.pathname==='/api/hr'){
   const b=JSON.parse(req.postData()||'{}');requests.push(b.action);
   if(b.action==='appStart'){startedResolve();await blocked;return route.fulfill({status:401,json:{error:'AUTH_REQUIRED'}});}
   if(b.action==='authConfig')return route.fulfill({json:{setupRequired:false}});
   if(b.action==='authLogin')return route.fulfill({status:401,json:{error:'LOGIN_INVALID'}});
   return route.fulfill({status:400,json:{error:'HR_API_UNAVAILABLE'}});
  }
  const rel=u.pathname==='/'?'index.html':u.pathname.slice(1);
  if(!/^(index.html|app.js|styles.css|manifest.webmanifest|icons\/[a-zA-Z0-9._-]+)$/.test(rel))return route.fulfill({status:404});
  const file=path.join(root,rel);return fs.existsSync(file)?route.fulfill({path:file}):route.fulfill({status:404});
 });
 try{
  await page.goto('https://hr.test/',{waitUntil:'domcontentloaded'});await started;
  await expect(page.locator('#login-submit')).toBeDisabled();await expect(page.locator('#login-submit')).toHaveText('Masuk');
  await expect(page.getByRole('heading',{name:'Masuk ke HR'})).toBeVisible();await noOverflow(page);if(width<=900){expect((await page.locator('.login-brand').boundingBox()).height).toBeLessThanOrEqual(100);expect(await page.evaluate(()=>document.documentElement.scrollHeight<=innerHeight+2)).toBe(true);}
  releaseSession();await expect(page.locator('#login-submit')).toBeEnabled();await expect(page.locator('#login-submit')).toHaveText('Masuk');await expect(page.locator('#setup-toggle')).toBeHidden();
  await expect(page.getByRole('link',{name:'Masuk dengan Akun BCI'})).toHaveAttribute('href','https://mobile.blueconnect.id/account.html#hr');
  const controls=page.locator('#login-form input:visible,#login-form button:visible,.central-login-link:visible');
  for(const c of await controls.all()){const b=await c.boundingBox();expect(b.height).toBeGreaterThanOrEqual(44);expect(b.x).toBeGreaterThanOrEqual(0);expect(b.x+b.width).toBeLessThanOrEqual(width+1);}
  await page.screenshot({path:info.outputPath('login-preview.png'),animations:'disabled'});
  await page.locator('#toggle-password').click();await expect(page.locator('#login-password')).toHaveAttribute('type','text');await expect(page.locator('#toggle-password')).toHaveAttribute('aria-pressed','true');
  await page.locator('#toggle-password').click();await expect(page.locator('#login-password')).toHaveAttribute('type','password');
  await page.locator('#login-form [name=email]').fill('uji@example.invalid');await page.locator('#login-password').fill('fixture-password');await page.locator('#login-submit').click();
  await expect(page.locator('#login-error')).not.toBeEmpty();await expect(page.locator('#login-submit')).toBeEnabled();await noOverflow(page);expect(errors).toEqual([]);expect(requests).toEqual(['appStart','authConfig','authLogin']);
 }finally{releaseSession();}
});
test('HR login admin setup form remains accessible and returns to normal login',async({page},info)=>{
 await page.setViewportSize({width:390,height:844});
 await page.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url());if(u.hostname!=='hr.test')return route.abort();
  if(u.pathname==='/api/hr'){const b=JSON.parse(req.postData()||'{}');return b.action==='appStart'?route.fulfill({status:401,json:{error:'AUTH_REQUIRED'}}):route.fulfill({json:{setupRequired:true}});}
  const rel=u.pathname==='/'?'index.html':u.pathname.slice(1);if(!/^(index.html|app.js|styles.css|manifest.webmanifest|icons\/[a-zA-Z0-9._-]+)$/.test(rel))return route.fulfill({status:404});
  const file=path.join(root,rel);return fs.existsSync(file)?route.fulfill({path:file}):route.fulfill({status:404});
 });
 await page.goto('https://hr.test/');await expect(page.locator('#setup-toggle')).toBeVisible();await page.locator('#setup-toggle').click();
 await expect(page.getByRole('heading',{name:'Siapkan admin HR'})).toBeVisible();await expect(page.locator('#login-form [name=name]')).toBeVisible();await expect(page.locator('#login-form [name=code]')).toBeVisible();await expect(page.locator('#login-password')).toHaveAttribute('autocomplete','new-password');await noOverflow(page);
 await page.locator('#setup-toggle').click();await expect(page.getByRole('heading',{name:'Masuk ke HR'})).toBeVisible();await expect(page.locator('#login-form [name=name]')).toBeHidden();await expect(page.locator('#login-password')).toHaveAttribute('autocomplete','current-password');
});

for(const width of [360,430,768,1366])test('GPS and selfie explicit capture, retry and privacy '+width,async({page},info)=>{
 await page.setViewportSize({width,height:900});
 await page.addInitScript(()=>{
  window.cameraStops=0;window.locationRequests=0;window.cameraRequests=0;window.stampText=[];const oldFill=CanvasRenderingContext2D.prototype.fillText;CanvasRenderingContext2D.prototype.fillText=function(value,...args){window.stampText.push(value);return oldFill.call(this,value,...args);};
  Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition(success){window.locationRequests++;success({coords:{latitude:-7.123,longitude:108.123,accuracy:12},timestamp:Date.now()})}}});
  Object.defineProperty(navigator,'mediaDevices',{value:{async getUserMedia(){window.cameraRequests++;const canvas=document.createElement('canvas');canvas.width=320;canvas.height=320;const ctx=canvas.getContext('2d');ctx.fillStyle='#eee8f8';ctx.fillRect(0,0,320,320);ctx.fillStyle='#8163aa';ctx.beginPath();ctx.arc(160,112,45,0,Math.PI*2);ctx.fill();ctx.fillRect(90,175,140,100);const stream=canvas.captureStream(15);const track=stream.getVideoTracks()[0],stop=track.stop.bind(track);track.stop=()=>{window.cameraStops++;stop();};const tick=setInterval(()=>{if(track.readyState==='ended'){clearInterval(tick);return;}ctx.fillRect(90,175,140,100);},80);return stream;}}});
 });
 let clocked=false,submitted=null,attempts=0;
 const {errors,calls,unexpected}=await mount(page,'EMPLOYEE',{portalRead:r=>({...r,today:'2027-01-02',evidencePolicy:{enabled:true,maxAccuracy:100},attendance:[{TANGGAL:'2027-01-02',SHIFT_NAMA:'Shift pagi',MULAI:'08:00',SELESAI:'17:00',MASUK:clocked?'2027-01-02T08:00':'',PULANG:'',REVISI:clocked?2:1,STATUS:clocked?'BELUM LENGKAP':'TERJADWAL',CAN_IN:!clocked,CAN_OUT:clocked}]}),portalClock:(r,b)=>{attempts++;if(attempts===1){submitted=b;throw Error('synthetic network failure');}expect(b.requestId).toBe(submitted.requestId);expect(b.evidence).toEqual(submitted.evidence);clocked=true;return r;}});
 await expect(page.getByRole('button',{name:'Check-in'})).toBeVisible();expect(await page.evaluate(()=>[window.locationRequests,window.cameraRequests])).toEqual([0,0]);
 await page.getByRole('button',{name:'Check-in'}).click();const d=page.locator('.attendance-evidence-dialog');await expect(d).toBeVisible();await expect(d.locator('#evidence-submit')).toBeDisabled();
 await expect(d.locator('#evidence-gps')).toHaveCount(0);await page.screenshot({path:info.outputPath('absensi-selfie-awal.png'),animations:'disabled'});
 expect(await page.evaluate(()=>window.locationRequests)).toBe(0);await expect(d.locator('#evidence-submit')).toBeDisabled();
 await d.locator('#evidence-camera').click();await expect(d.locator('#evidence-capture')).toBeVisible();await expect.poll(()=>page.locator('#evidence-video').evaluate(v=>v.videoWidth)).toBeGreaterThan(0);await d.locator('#evidence-capture').click();
 await expect(d.locator('#evidence-selfie')).toBeVisible();await expect(d.locator('#evidence-submit')).toBeEnabled();expect(await page.evaluate(()=>window.cameraStops)).toBe(1);expect(await page.evaluate(()=>window.locationRequests)).toBe(1);expect(await page.evaluate(()=>window.stampText)).toEqual(expect.arrayContaining(['2027-01-02 08:00:10 WIB','GPS -7.12300, 108.12300 · ±12 m']));expect(calls.filter(a=>a==='portalClockStamp')).toHaveLength(1);await noOverflow(page);
 await page.screenshot({path:info.outputPath('absensi-bukti-siap.png'),animations:'disabled'});
 await d.locator('#evidence-submit').click();await expect(d.locator('#evidence-error')).not.toBeEmpty();await expect(d.locator('#evidence-submit')).toBeEnabled();await d.locator('#evidence-submit').click();
 await expect(d).toHaveCount(0);await expect(page.getByRole('button',{name:'Check-out'})).toBeVisible();
 expect(submitted.evidence.lat).toBe(-7.123);expect(submitted.evidence.accuracy).toBe(12);expect(submitted.evidence.base64.length).toBeLessThan(174764);expect(calls.filter(a=>a==='portalClock')).toHaveLength(2);expect(errors).toEqual([]);expect(unexpected).toEqual(['synthetic network failure']);
 await page.getByRole('button',{name:'Check-out'}).click();await d.locator('#evidence-camera').click();await expect(d.locator('#evidence-capture')).toBeVisible();await d.getByRole('button',{name:'Tutup'}).click();expect(await page.evaluate(()=>window.cameraStops)).toBe(2);
});
test('denied location keeps check-in blocked with actionable error',async({page})=>{
 await page.addInitScript(()=>{Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition(success,error){error({code:1});}}});Object.defineProperty(navigator,'mediaDevices',{value:{async getUserMedia(){const c=document.createElement('canvas');c.width=c.height=120;const ctx=c.getContext('2d');ctx.fillRect(0,0,120,120);const stream=c.captureStream(10);setInterval(()=>ctx.fillRect(0,0,120,120),100);return stream;}}});});
 await mount(page,'EMPLOYEE',{portalRead:r=>({...r,evidencePolicy:{enabled:true,maxAccuracy:100},attendance:[{TANGGAL:r.today,SHIFT_NAMA:'Pagi',MULAI:'08:00',SELESAI:'17:00',REVISI:1,CAN_IN:true,CAN_OUT:false}]})});
 await page.getByRole('button',{name:'Check-in'}).click();await page.locator('#evidence-camera').click();await expect(page.locator('#evidence-capture')).toBeVisible();await expect.poll(()=>page.locator('#evidence-video').evaluate(v=>v.videoWidth)).toBeGreaterThan(0);await page.locator('#evidence-capture').click();await expect(page.locator('#evidence-error')).toContainText('Izinkan akses lokasi');await expect(page.locator('#evidence-submit')).toBeDisabled();
});
test('Admin policy and lazy private evidence review render at 430px',async({page},info)=>{
 await page.setViewportSize({width:430,height:900});
 let enabled=false;
 const sample=fs.readFileSync(path.join(__dirname,'synthetic-evidence-jpeg.txt'),'utf8');
 const {errors,calls,unexpected}=await mount(page,'ADMIN',{
  attendanceRead:(r,b)=>({...r,evidencePolicy:{enabled,maxAccuracy:100},records:[{ID:'a1',PEGAWAI_ID:'emp1',TANGGAL:b.to,SHIFT_ID:'shift1',SHIFT_NAMA:'Shift pagi contoh',MULAI:'08:00',SELESAI:'17:00',MASUK:'08:00',PULANG:'',STATUS:'Belum pulang',REVISI:1,MENIT_HADIR:null,MENIT_TERLAMBAT:null}]}),
  attendanceEvidencePolicySave:(r,b)=>{enabled=b.enabled;return r;},
  attendanceEvidenceRead:(r,b)=>({evidence:[{id:'synthetic-request',kind:'IN',lat:-7.123,lng:108.123,accuracy:12,recorded:'08:00',corrected:false,...(b.photoId?{base64:sample,mime:'image/jpeg'}:{})}]})
 });
 await go(page,'masters');await page.locator('#masters a[href="#attendance"]').click();await expect(page.locator('#evidence-policy-toggle')).toHaveText('Aktifkan');expect(calls).not.toContain('attendanceEvidenceRead');
 page.once('dialog',d=>d.accept());await page.locator('#evidence-policy-toggle').click();await expect(page.locator('#evidence-policy-toggle')).toHaveText('Nonaktifkan');await noOverflow(page);
 await page.getByRole('button',{name:'Bukti',exact:true}).first().click();const d=page.locator('.attendance-evidence-dialog');await expect(d).toContainText('akurasi 12 m');await expect(d.locator('img')).toBeHidden();
 await d.getByRole('button',{name:'Lihat selfie'}).click();await expect(d.locator('img')).toBeVisible();expect(calls.filter(a=>a==='attendanceEvidenceRead')).toHaveLength(2);expect(errors).toEqual([]);expect(unexpected).toEqual([]);
 await page.screenshot({path:info.outputPath('admin-bukti-absensi.png')});
});

for(const width of [360,430,1366])test('regular work hours setup and participant selection '+width,async({page},info)=>{
 await page.setViewportSize({width,height:900});let policy={enabled:false,revision:0,days:[],employees:[],start:'',end:'',tolerance:'',effective:''},saved;
 const {errors,unexpected}=await mount(page,'ADMIN',{
 attendanceRead:r=>({...r,regularPolicy:policy,regularToday:[]}),
 attendanceRegularSave:(r,b)=>{saved=b;policy={...b,revision:b.revision+1};return r;}
 });
 await go(page,'masters');await page.locator('#masters a[href="#attendance"]').click();await expect(page.locator('.regular-hours-panel')).toBeVisible();await noOverflow(page);
 await page.locator('#regular-edit').click();await expect(page.locator('#form-title')).toHaveText('Atur jam kerja reguler');
 await page.locator('[name=start]').fill('08:00');await page.locator('[name=end]').fill('17:00');await page.locator('[name=tolerance]').fill('10');
 for(const d of [1,2,3,4,5])await page.locator('[name=regularDay][value="'+d+'"]').check();
 await page.locator('[name=regularEmployee][value=emp1]').check();
 await noOverflow(page);await snap(page,info,'regular-setup-'+width);
 await page.locator('#save').click();await expect(page.locator('#editor')).toBeHidden();
 await expect(page.locator('.regular-hours-main')).toContainText('08:00 – 17:00');await expect(page.locator('.regular-days')).toContainText('Senin, Selasa, Rabu, Kamis, Jumat');
 expect(saved.employees).toEqual(['emp1']);expect(saved.days).toEqual([1,2,3,4,5]);expect(saved.tolerance).toBe(10);expect(saved.enabled).toBe(true);
 await noOverflow(page);await snap(page,info,'regular-active-'+width);
 await page.locator('#regular-edit').click();await page.locator('[name=regularEnabled]').selectOption('false');await expect(page.locator('[name=start]')).toBeDisabled();await page.locator('#save').click();await expect(page.locator('.regular-hours-panel')).toContainText('Atur hari dan jam kerja sekali');expect(saved.enabled).toBe(false);expect(errors).toEqual([]);expect(unexpected).toEqual([]);
});
test('employee sees regular schedule check-in without precreated shift record',async({page},info)=>{
 await page.setViewportSize({width:430,height:900});let checked=false,clock;
 const {errors,unexpected}=await mount(page,'EMPLOYEE',{
 portalRead:r=>({...r,attendance:[{TANGGAL:day,SHIFT_NAMA:'Jam kerja reguler',MULAI:'08:00',SELESAI:'17:00',MASUK:checked?'2026-12-27T08:03':'',PULANG:'',REVISI:checked?1:-1,CAN_IN:!checked,CAN_OUT:checked,STATUS:checked?'Belum pulang':'Belum dicatat'}]}),
 portalClock:(r,b)=>{checked=true;clock=b;return r;}
 });
 await expect(page.locator('#portal')).toContainText('Jam kerja reguler');await snap(page,info,'regular-employee-430');await page.locator('[data-clock=IN]').click();await expect(page.locator('[data-clock=OUT]')).toBeVisible();expect(clock.REVISI).toBe(-1);await noOverflow(page);expect(errors).toEqual([]);expect(unexpected).toEqual([]);
});

for(const authorized of [true,false])test('embedded HR waits silently for native session verification '+authorized,async({page})=>{
 let release;const delayed=new Promise(r=>release=r),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.setViewportSize({width:430,height:900});
 await page.route('**/*',async route=>{
  const req=route.request(),url=new URL(req.url());if(url.hostname!=='hr.test')return route.abort();
  if(url.pathname==='/hr/api/hr'){
   const body=JSON.parse(req.postData());
   if(body.action==='appStart'){await delayed;return authorized?route.fulfill({json:response('appStart',body,'ADMIN')}):route.fulfill({status:401,json:{error:'AUTH_REQUIRED'}});}
   if(body.action==='authConfig')return route.fulfill({json:{setupRequired:false}});
   return route.fulfill({json:response(body.action,body,'ADMIN')});
  }
  const relative=url.pathname.replace(/^\/hr\//,'')||'index.html';const file=path.join(root,relative);if(!fs.existsSync(file))return route.abort();
  if(relative==='index.html'){const html=fs.readFileSync(file,'utf8').replace('<section id="login-view" data-portal-session-ready="true"','<section hidden id="login-view" data-portal-session-ready="true"');return route.fulfill({contentType:'text/html',body:html});}
  return route.fulfill({path:file});
 });
 await page.addInitScript(()=>{window.loginFlashFrames=0;const sample=()=>{const login=document.getElementById('login-view');if(login&&getComputedStyle(login).display!=='none'&&login.getBoundingClientRect().height>0)window.loginFlashFrames++;requestAnimationFrame(sample);};requestAnimationFrame(sample);});
 await page.goto('https://hr.test/hr/');await expect(page.locator('#login-view')).toBeHidden();await expect(page.locator('#hr-app')).toBeHidden();await page.waitForTimeout(400);expect(await page.evaluate(()=>window.loginFlashFrames)).toBe(0);release();
 if(authorized){await expect(page.locator('#hr-app')).toBeVisible();await page.waitForTimeout(150);await expect(page.locator('#login-view')).toBeHidden();expect(await page.evaluate(()=>window.loginFlashFrames)).toBe(0);}else{await expect(page.locator('#login-view')).toBeVisible();await expect(page.locator('#login-submit')).toBeEnabled();await expect(page.locator('#hr-app')).toBeHidden();}
 expect(errors).toEqual([]);
});
for(const width of [430,1366])test('employee combined startup displays own portal without a second data request '+width,async({page})=>{
 await page.setViewportSize({width,height:850});
 const {calls,errors,unexpected}=await mount(page,'EMPLOYEE',{appStart:(r,b)=>({...r,portal:response('portalRead',b,'EMPLOYEE')})});
 await expect(page.locator('#portal')).toContainText('Pegawai Contoh');
 expect(calls).toEqual(['appStart']);expect(errors).toEqual([]);expect(unexpected).toEqual([]);await noOverflow(page);
});
async function fillNewEmployee(page){
 await go(page,'employees');await page.locator('#add').click();
 await page.locator('[name=NAMA]').fill('Pegawai Dokumen Uji');await page.locator('[name=DIVISI_ID]').selectOption('d1');await page.locator('[name=JABATAN_ID]').selectOption('j1');await page.locator('[name=TANGGAL_MASUK]').fill('2026-12-01');await page.locator('[name="profile.JENIS_KONTRAK"]').selectOption('PKWT');
}
const syntheticPDF={name:'KTP-uji.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4\n% synthetic fixture\n%%EOF')};
for(const width of [430,1366])test('inline employee documents optional, private upload and idempotent partial retry '+width,async({page},info)=>{
 await page.setViewportSize({width,height:900});let employee=null,uploads=[],saved=0,fail=true;
 const {calls,errors,unexpected}=await mount(page,'ADMIN',{bootstrap:r=>({...r,storageReady:true,employees:employee?[...demo.employees,employee]:demo.employees,documents:uploads.filter(x=>x.ok).map(x=>({ID:x.requestId,PEGAWAI_ID:'empNew',NAMA:x.NAMA,JENIS:x.JENIS,MANAGED_UPLOAD:true,UKURAN_BYTES:20}))}),saveEmployee:(r,b)=>{saved++;expect(b.base64).toBeUndefined();expect(b.employeeDocumentBatch).toBeUndefined();employee={...b,ID:'empNew',NIP:'BCI-2026-0099',AKTIF:true,REVISI:1};return r;},uploadDocument:(r,b)=>{const ok=b.JENIS==='KTP'||!fail;uploads.push({...b,ok});if(!ok){fail=false;return {error:'HR_API_UNAVAILABLE'};}return r;}});
 await fillNewEmployee(page);await expect(page.locator('#employee-documents')).toBeVisible();await expect(page.locator('[data-doc-kind]').first()).toHaveValue('KTP');
 await page.locator('[data-doc-file]').first().setInputFiles(syntheticPDF);await page.locator('#employee-doc-add').click();await page.locator('[data-doc-kind]').nth(1).fill('Ijazah');
 await page.locator('[data-doc-file]').nth(1).setInputFiles({...syntheticPDF,name:'Ijazah-uji.pdf'});
 await page.locator('#save').scrollIntoViewIfNeeded();await page.evaluate(()=>document.activeElement?.blur());await page.screenshot({path:info.outputPath('inline-documents-preview.png'),animations:'disabled'});await noOverflow(page);
 await page.locator('#save').click();await expect(page.locator('#form-error')).toContainText('Data pegawai sudah tersimpan');await expect(page.locator('#save')).toHaveText('Ulangi unggahan');await expect(page.locator('[name=NAMA]')).toBeDisabled();expect(saved).toBe(1);expect(uploads).toHaveLength(2);expect(uploads[0].PEGAWAI_ID).toBe('empNew');expect(uploads[1].PEGAWAI_ID).toBe('empNew');expect(uploads[0].mime).toBe('application/pdf');
 page.once('dialog',d=>d.dismiss());await page.locator('#close').click();await expect(page.locator('#editor')).toBeVisible();
 await page.locator('#save').click();await expect(page.locator('#editor')).toContainText('Pegawai Dokumen Uji');await expect.poll(()=>uploads.length).toBe(3);expect(saved).toBe(1);expect(uploads[2].requestId).toBe(uploads[1].requestId);expect(uploads.filter(x=>x.JENIS==='KTP')).toHaveLength(1);expect(errors).toEqual([]);expect(unexpected).toEqual([]);
});
test('invalid inline document stops before saving employee, empty default KTP does not block',async({page})=>{
 let saved=0;const {calls,errors,unexpected}=await mount(page,'HR',{bootstrap:r=>({...r,storageReady:true}),saveEmployee:r=>{saved++;return r;}});
 await fillNewEmployee(page);await page.locator('[data-doc-file]').first().setInputFiles({name:'invalid.pdf',mimeType:'application/pdf',buffer:Buffer.from('not a PDF')});
 await page.locator('#save').click();await expect(page.locator('#form-error')).not.toBeEmpty();expect(saved).toBe(0);expect(calls).not.toContain('uploadDocument');
 await page.locator('[data-doc-file]').first().setInputFiles([]);await page.locator('#save').click();await expect.poll(()=>saved).toBe(1);expect(calls).not.toContain('uploadDocument');expect(errors).toEqual([]);expect(unexpected).toEqual([]);
});
test('edit employee retains existing documents, private attachment and expiry use existing employee id',async({page})=>{
 let uploaded;const {errors,unexpected}=await mount(page,'ADMIN',{bootstrap:r=>({...r,storageReady:true,documents:[{ID:'old',PEGAWAI_ID:'emp1',NAMA:'KTP lama',JENIS:'KTP',MANAGED_UPLOAD:true}]}),uploadDocument:(r,b)=>{uploaded=b;return r;}});
 await go(page,'employees');await page.locator('[data-edit-employee="emp1"]:visible').click();await expect(page.locator('#employee-documents')).toContainText('Sudah tersimpan: KTP');
 await page.locator('[data-doc-kind]').first().fill('NPWP');await page.locator('[data-doc-file]').first().setInputFiles({...syntheticPDF,name:'NPWP-uji.pdf'});await page.locator('.employee-doc-expiry summary').first().click();await page.locator('[data-doc-expiry]').first().fill('2027-12-31');
 await page.locator('#save').click();await expect.poll(()=>uploaded?.PEGAWAI_ID).toBe('emp1');expect(uploaded.BERLAKU_SAMPAI).toBe('2027-12-31');expect(errors).toEqual([]);expect(unexpected).toEqual([]);
});
for(const width of [360,1366])test('clear employee profile button reopens profile and resets dialog position '+width,async({page},info)=>{
 await page.setViewportSize({width,height:900});const {errors,unexpected}=await mount(page,'HR',{bootstrap:r=>({...r,storageReady:true})});await go(page,'employees');
 const button=page.locator('[data-open-profile="emp1"]');await expect(button).toHaveText('Lihat profil');await noOverflow(page);await page.screenshot({path:info.outputPath('profile-button.png'),animations:'disabled'});
 await button.click();await expect(page.locator('#form-title')).toHaveText('Profil pegawai');await expect(page.locator('.profile-heading h3')).toHaveText('Andi Contoh');
 await page.locator('#editor').evaluate(el=>el.scrollTop=el.scrollHeight);await page.locator('#close').click();
 await button.click();await expect(page.locator('#form-title')).toHaveText('Profil pegawai');expect(await page.locator('#editor').evaluate(el=>el.scrollTop)).toBe(0);await expect(page.locator('.profile-heading h3')).toBeVisible();await noOverflow(page);expect(errors).toEqual([]);expect(unexpected).toEqual([]);
});
