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
case'employmentHistory':return {history:[]};
case'exchangeRead':return {period:body.period||month,batches:[],history:[]};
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
 await page.locator('#employee-status').selectOption('Nonaktif');await expect(page.locator('#employees .employee-directory')).toContainText('Tidak ada pegawai yang sesuai pencarian.');
 await page.locator('#employee-status').selectOption('Aktif');await expect(page.locator('#employees .employee-directory-head')).toContainText('2 tercatat');await noOverflow(page);
 const download=page.waitForEvent('download');await page.locator('#employee-export').click();expect((await download).suggestedFilename()).toBe('daftar-pegawai.csv');
 await page.locator('#employees [data-edit="emp1"]:visible').first().click();await expect(page.locator('#editor .profile-enterprise')).toBeVisible();
 await expect(page.locator('#profile-tab-main')).toHaveAttribute('aria-selected','true');await expect(page.locator('#profile-panel-main')).toContainText('UJI-001');
 await expect(page.locator('#profile-panel-contracts')).toBeHidden();await page.locator('#profile-panel-main [data-profile-jump="documents"]').click();
 await expect(page.locator('#profile-panel-documents')).toBeVisible();await expect(page.locator('#upload-profile')).toBeVisible();
 await page.locator('#profile-tab-contracts').click();await expect(page.locator('#add-contract')).toBeVisible();await expect(page.locator('#profile-panel-documents')).toBeHidden();
 await page.locator('#profile-tab-history').click();await expect(page.locator('#employment-history-content')).toContainText('Belum ada mutasi tercatat');
 await expect(page.locator('#editor .profile-actions')).toContainText('Edit pegawai');if(role==='ADMIN')await expect(page.locator('#editor .profile-actions')).toContainText('Atur penghasilan');else await expect(page.locator('#editor .profile-actions')).not.toContainText('Atur penghasilan');
 await page.locator('#profile-tab-main').click();await noOverflow(page);await snap(page,info,'profil-pegawai');await page.locator('#close').click();
 await page.evaluate(()=>location.hash='organization');await expect(page.locator('#organization .org-chart-scroll')).toBeVisible();await expect(page.locator('#organization .org-chart-scroll [data-edit="emp1"]')).toBeVisible();
 await expect(page.locator('#organization .org-chart-scroll .org-branch .org-branch [data-edit="emp2"]')).toBeVisible();await noOverflow(page);await snap(page,info,'bagan-org');
 await page.locator('#organization .org-chart-scroll [data-edit="emp2"]').click();await expect(page.locator('#editor .profile-heading')).toContainText('Nama Pegawai Contoh');await page.locator('#profile-tab-employment').click();await expect(page.locator('#profile-panel-employment')).toContainText('Andi Contoh');await page.locator('#close').click();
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
 await page.locator('#employee-status').selectOption('Nonaktif');await expect(page.locator('#employee-status')).toBeFocused();await page.locator('#employee-reset').click();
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
