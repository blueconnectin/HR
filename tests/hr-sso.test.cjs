const {test}=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {fixture}=require('./fixture.cjs');
function authFixture(){const f=fixture();f.c.prepareHRAdminSetup();f.code=f.logs.at(-1).split(': ').at(-1);f.auth=(action,record={},sessionToken)=>{try{return {ok:true,result:f.c.hrAuthDispatch_({action,record,sessionToken})}}catch(e){return {ok:false,error:e.message}}};return f;}
const proof=(p,s)=>crypto.pbkdf2Sync(p,s,100000,32,'sha256').toString('hex');
test('explicit HR link requires verified portal admin and native password; revoke preserves manual session',()=>{
 const f=authFixture(),salt='a'.repeat(64),password='Synthetic-123',email='admin@example.test';
 assert(f.auth('authSetup',{code:f.code,name:'Admin HR',email,salt,proof:proof(password,salt)}).ok);
 const manual=f.auth('authLogin',{email,proof:proof(password,salt)}).result;
 let uid='centralA',portalAdmin=false,requiredRole,status=200,audience='blueconnect-hr';
 f.c.UrlFetchApp={fetch:(url,opts)=>{assert.equal(url,'https://mobile.blueconnect.id/api/hr/identity');assert.equal(opts.headers.Authorization,'Bearer a.b.c');assert.equal(opts.followRedirects,false);assert.equal(opts.headers['X-BCI-Policy-Version'],'1');return {getResponseCode:()=>status,getContentText:()=>JSON.stringify({audience,uid,portalAdmin,requiredRole,expiresAt:Math.floor(f.c.Date.now()/1000)+300})}}};
 const link={email,proof:proof(password,salt),confirmed:true,portalToken:'a.b.c'};
 assert.equal(f.auth('authPortalLogin',{portalToken:'bad'}).error,'PORTAL_ACCESS_DENIED');
 assert.equal(f.auth('authPortalLink',link).error,'PORTAL_ACCESS_DENIED');
 assert(!f.sheets.Portal_HR_Links);
 portalAdmin=true;assert.equal(f.auth('authPortalLogin',{portalToken:'a.b.c'}).error,'PORTAL_LINK_REQUIRED');
 assert.equal(f.auth('authPortalLink',{...link,confirmed:false}).error,'PORTAL_CONFIRM_REQUIRED');
 assert.equal(f.auth('authPortalLink',{...link,proof:'f'.repeat(64)}).error,'INVALID_CREDENTIALS');
 requiredRole='HR';assert.equal(f.auth('authPortalLink',link).error,'PORTAL_ACCESS_DENIED');requiredRole='ADMIN';
 const linked=f.auth('authPortalLink',link).result;assert.equal(linked.user.id,manual.user.id);
 assert.equal(f.sheets.Portal_HR_Links.rows.length,2);
 const second=f.auth('authPortalLogin',{portalToken:'a.b.c'}).result;assert.equal(second.user.role,'ADMIN');
 requiredRole='HR';assert.equal(f.auth('authPortalLogin',{portalToken:'a.b.c'}).error,'PORTAL_ACCESS_DENIED');requiredRole=undefined;
 uid='centralB';assert.equal(f.auth('authPortalLink',link).error,'PORTAL_LINK_CONFLICT');
 uid='centralA';audience='wrong';assert.equal(f.auth('authPortalLogin',{portalToken:'a.b.c'}).error,'PORTAL_ACCESS_DENIED');audience='blueconnect-hr';
 assert.equal(f.auth('authPortalLogout',{},manual.sessionToken).result.signedOut,false);
 assert(f.auth('authMe',{},manual.sessionToken).ok);
 assert(f.auth('authPortalRevoke',{id:manual.user.id,confirmed:true},manual.sessionToken).ok);
 assert.equal(f.auth('authMe',{},linked.sessionToken).error,'AUTH_REQUIRED');assert.equal(f.auth('authMe',{},second.sessionToken).error,'AUTH_REQUIRED');
 assert(f.auth('authMe',{},manual.sessionToken).ok);
 assert(f.auth('authPortalLink',link).ok);assert.equal(f.auth('authMe',{},linked.sessionToken).error,'AUTH_REQUIRED');
});
test('owner diagnostic sends only synthetic token and never mutates HR data',()=>{
 const f=authFixture();
 let calls=0,scopeChecks=0;
 f.c.ScriptApp={AuthMode:{FULL:'full'},requireScopes:(mode,scopes)=>{scopeChecks++;assert.equal(mode,'full');assert.equal(scopes.length,1);assert.equal(scopes[0],'https://www.googleapis.com/auth/script.external_request');}};
 f.c.UrlFetchApp={fetch:(url,opts)=>{calls++;assert.equal(url,'https://mobile.blueconnect.id/api/hr/identity');assert.equal(opts.headers.Authorization,'Bearer a.b.c');return {getResponseCode:()=>401}}};
 f.setUser('not-owner@example.test','owner@example.test');assert.throws(()=>f.c.testHRPortalConnection(),/OWNER_REQUIRED/);assert.equal(calls,0);
 f.setUser('owner@example.test');f.c.testHRPortalConnection();assert.equal(calls,1);assert.equal(scopeChecks,1);assert.match(f.logs.at(-1),/HTTP 401/);assert(!f.sheets.Portal_HR_Links);
});
