const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../apps-script/HRClient.html'),'utf8');
function fixture(role='EMPLOYEE'){
 const nodes=new Map(),calls=[],openCalls=[];
 const c={currentUser:{role},route:'overview',authGeneration:1,labels:{overview:'Beranda',employees:'Pegawai',documents:'Dokumen',payroll:'Gaji'},$:(s)=>{if(!nodes.has(s))nodes.set(s,{});return nodes.get(s);},document:{querySelectorAll:()=>[]},esc:s=>String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'),icon:()=>'',detail:(label,val)=>label+':'+String(val??''),leaveLabels:{PENDING:'Menunggu'},contractDates:()=>({today:'2026-12-27'}),notice:()=>{},message:String,
 crypto:{randomUUID:()=>require('node:crypto').randomUUID()},field:(...a)=>JSON.stringify(a),select:(...a)=>JSON.stringify(a),leaveNumber:(...a)=>JSON.stringify(a),open:(...a)=>openCalls.push(a),
 call:(action,p)=>{calls.push({action,p});return Promise.resolve({year:p.year,today:'2026-12-27',profile:{NAMA:'Uji'},attendance:[],leave:[],balances:[],types:[],inbox:[]});}};
 vm.createContext(c);vm.runInContext(source.slice(source.indexOf('let portalState='),source.indexOf('function render(){')),c);return {c,nodes,calls,openCalls};
}
test('limited portal navigation hides HR routes and only loads portal data',async()=>{
 const {c,nodes,calls}=fixture();c.portalShell();assert.equal(nodes.get('#payroll').hidden,true);assert.equal(nodes.get('#employees').hidden,true);assert.equal(nodes.get('#portal').hidden,false);assert(!nodes.get('#desktop-nav').innerHTML.includes('payroll'));await c.loadPortal(2026);assert.equal(calls[0].action,'portalRead');assert.equal(calls.length,1);assert(nodes.get('#portal').innerHTML.includes('Profil saya'));assert(!nodes.get('#portal').innerHTML.includes('Permohonan bawahan langsung'));
});
test('manager portal shows only scoped inbox provided by server; profile and labels escaped',()=>{
 const {c,nodes,openCalls}=fixture('MANAGER');vm.runInContext(`portalState={year:2026,today:'2026-12-27',profile:{NAMA:'Uji'},attendance:[],leave:[],balances:[],types:[],inbox:[{ID:'request',PEGAWAI_NAMA:'<Pegawai>',JENIS_NAMA:'<Izin>',MULAI_PADA:'2026-12-27',SAMPAI_PADA:'2026-12-27',HARI:1,REVISI:1}]};renderPortal();`,c);
 assert(nodes.get('#portal').innerHTML.includes('&lt;Pegawai&gt;'));assert(!nodes.get('#portal').innerHTML.includes('<Pegawai>'));c.openPortalDecision('request');assert.equal(openCalls[0][2].action,'portalLeaveDecision');assert(!('PEMBERI_KEPUTUSAN' in openCalls[0][2]));
});
