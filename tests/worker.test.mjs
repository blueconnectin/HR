import{test}from'node:test';import assert from'node:assert/strict';import fs from'node:fs';
const api='data:text/javascript;base64,'+Buffer.from(fs.readFileSync(new URL('../functions/api/hr.js',import.meta.url))).toString('base64'),source=fs.readFileSync(new URL('../worker/index.js',import.meta.url),'utf8').replace('../functions/api/hr.js',api),{handleHRWorker}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
const origin='https://hr.example.test';
test('Worker serves frontend assets while keeping API endpoints out of asset fallback',async()=>{let assets=0;const env={ASSETS:{fetch:async request=>{assets++;assert.equal(new URL(request.url).pathname,'/');return new Response('<h1>HR</h1>',{headers:{'Content-Type':'text/html'}})}}};let response=await handleHRWorker(new Request(origin+'/'),env);assert.equal(response.status,200);assert((await response.text()).includes('HR'));response=await handleHRWorker(new Request(origin+'/api/hr',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:'{"action":"authConfig"}'}),env);assert.equal(response.status,503);assert.equal((await response.json()).error,'HR_API_NOT_CONFIGURED');assert.equal((await handleHRWorker(new Request(origin+'/api/unknown'),env)).status,404);assert.equal((await handleHRWorker(new Request(origin+'/',{method:'POST'}),env)).status,405);assert.equal(assets,1);});
test('Worker uses authenticated warehouse API and does not accept client-supplied roles or tokens',async()=>{let called=false;const request=new Request(origin+'/api/hr',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({action:'bootstrap',admin:true,sessionToken:'a'.repeat(64)})}),response=await handleHRWorker(request,{HR_APPS_SCRIPT_URL:'https://script.google.com/macros/s/fixture/exec'},async()=>{called=true;throw Error('must not fetch')});assert.equal(response.status,401);assert.equal(called,false);});
test('Wrangler targets the existing worker and routes APIs through the Worker before static assets',()=>{const config=JSON.parse(fs.readFileSync(new URL('../wrangler.jsonc',import.meta.url),'utf8'));assert.equal(config.name,'bci-hr');assert.equal(config.main,'worker/index.js');assert.equal(config.assets.directory,'./web');assert.equal(config.assets.run_worker_first,true);assert.equal(config.keep_vars,true);assert.deepEqual(config.secrets.required,['HR_APPS_SCRIPT_URL']);});
test('authenticated Worker to Apps Script fixture: employee write and retry return one record',async()=>{
 const {fixture}=await import('./fixture.cjs');
 const f=fixture(),env={HR_APPS_SCRIPT_URL:'https://script.google.com/macros/s/fixture/exec'};
 const bridge=async(url,opts)=>new Response(f.c.doPost({postData:{contents:opts.body}}).text,{headers:{'Content-Type':'application/json'}});
 let cookie='';
 const post=async(action,fields={})=>{
  const response=await handleHRWorker(new Request(origin+'/api/hr',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},body:JSON.stringify({action,...fields})}),env,bridge);
  const body=await response.json();return {response,body};
 };
 f.c.prepareHRAdminSetup();const code=f.logs.at(-1).split(': ').at(-1),password=crypto.randomUUID();
 const setup=await post('authSetup',{record:{code,email:'admin@example.test',name:'Admin Test',password}});assert.equal(setup.response.status,200);
 const login=await post('authLogin',{record:{email:'admin@example.test',password}});assert.equal(login.response.status,200);cookie=login.response.headers.get('Set-Cookie').split(';')[0];
 for(const [kind,NAMA] of [['divisions','Operasional'],['positions','Teknisi'],['statuses','Kontrak']])assert.equal((await post('saveMaster',{kind,NAMA})).response.status,200);
 const data=(await post('bootstrap')).body;
 const payload={NAMA:'Pegawai Uji',NIP:'TEST-E2E',DIVISI_ID:data.divisions[0].ID,JABATAN_ID:data.positions[0].ID,STATUS_ID:data.statuses[0].ID,TANGGAL_MASUK:'2026-01-01',requestId:crypto.randomUUID()};
 const first=await post('saveEmployee',payload);assert.equal(first.response.status,200);
 const retry=await post('saveEmployee',payload);assert.equal(retry.response.status,200);assert.equal(retry.body.id,first.body.id);assert(retry.body.duplicate);
 const after=await post('bootstrap');assert.equal(after.body.employees.length,1);assert(!JSON.stringify(after.body).includes('SNAPSHOT'));
 const e=after.body.employees[0],history=await post('employmentHistory',{PEGAWAI_ID:e.ID});assert.equal(history.response.status,200);assert.equal(history.body.history.length,1);assert.equal(history.body.history[0].JENIS,'PENCATATAN_AWAL');
 const inactive=await post('saveEmployee',{...e,AKTIF:false,requestId:crypto.randomUUID(),CATATAN_MUTASI:'Perubahan uji'});assert.equal(inactive.response.status,200);const updated=await post('employmentHistory',{PEGAWAI_ID:e.ID});assert.equal(updated.body.history.length,2);assert.equal(updated.body.history[0].AKTIF_KE,false);
 cookie='';assert.equal((await post('bootstrap')).response.status,401);
});
