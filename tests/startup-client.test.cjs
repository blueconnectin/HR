const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const source=fs.readFileSync(require('node:path').join(__dirname,'../apps-script/HRClient.html'),'utf8');
function fixture(responses){
 const calls=[],nodes=new Map(),auth=[];
 const ctx={authGeneration:0,HR_LIGHT_MODE:true,route:'overview',$:s=>{if(!nodes.has(s))nodes.set(s,{});return nodes.get(s);},message:String,call:async a=>{calls.push(a);const r=responses[a];if(typeof r==='string')throw Error(r);return r;},authenticated:async(user,bootstrap)=>auth.push([user,bootstrap])};
 vm.createContext(ctx);vm.runInContext(source.slice(source.indexOf('async function start()'),source.indexOf("$('#setup-toggle').onclick")),ctx);
 return {ctx,calls,nodes,auth};
}
test('existing session starts with a single request and does not fetch setup information',async()=>{
 const user={role:'ADMIN'},bootstrap={employees:[]};const {ctx,calls,auth}=fixture({appStart:{user,bootstrap}});
 await ctx.start();assert.deepEqual(calls,['appStart']);assert.deepEqual(auth,[[user,bootstrap]]);
});
test('anonymous session requests setup config only after authentication is denied',async()=>{
 const {ctx,calls,nodes,auth}=fixture({appStart:'AUTH_REQUIRED',authConfig:{setupRequired:true}});
 await ctx.start();assert.deepEqual(calls,['appStart','authConfig']);assert.deepEqual(auth,[]);assert.equal(nodes.get('#setup-toggle').hidden,false);assert.equal(nodes.get('#login-submit').disabled,false);
});
test('rolling release falls back to the old authenticated endpoint, not to client-provided identity',async()=>{
 const user={role:'HR'};const {ctx,calls,auth}=fixture({appStart:'AKSI_TIDAK_VALID',authMe:{user}});
 await ctx.start();assert.deepEqual(calls,['appStart','authMe']);assert.deepEqual(auth,[[user,undefined]]);
});
test('deferred detail loads are deduplicated and cannot re-open a prior login session',async()=>{
 let resolve;const ctx={data:{detailsDeferred:true},detailLoad:null,authGeneration:1,load:()=>new Promise(r=>resolve=r)};
 vm.createContext(ctx);vm.runInContext(source.slice(source.indexOf('function ensureDetails()'),source.indexOf('function waitForDetails(')),ctx);
 const first=ctx.ensureDetails(),second=ctx.ensureDetails();assert.equal(first,second);
 ctx.authGeneration++;ctx.data={detailsDeferred:true};resolve(true);assert.equal(await first,false);assert.equal(ctx.detailLoad,null);
});
