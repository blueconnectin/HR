const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../apps-script/HRClient.html'),'utf8');
function fixture(){
 const nodes=new Map(),openCalls=[],calls=[];
 const c={data:{employees:[{ID:'a',NAMA:'<Pegawai>',AKTIF:true}]},currentUser:{role:'HR'},route:'leave',authGeneration:1,formState:null,
  $:s=>{if(!nodes.has(s))nodes.set(s,{});return nodes.get(s);},document:{querySelectorAll:()=>[]},esc:s=>String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'),contractDates:()=>({today:'2026-12-27'}),notice:()=>{},message:String,
  crypto:{randomUUID:()=>require('node:crypto').randomUUID()},field:(...args)=>JSON.stringify(args),select:(...args)=>JSON.stringify(args),open:(...args)=>openCalls.push(args),call:(action,p)=>{calls.push({action,p});return Promise.resolve({types:[],records:[],balances:[]});}};
 vm.createContext(c);vm.runInContext(source.slice(source.indexOf('const opsWeekDays='),source.indexOf('function attendanceRowsHTML('))+source.slice(source.indexOf('let leaveState='),source.indexOf('function render(){')),c);return{c,nodes,openCalls,calls};
}
test('leave panel renders escaped employee/type names, distinct pending balance, negative balance and overlap warning',()=>{
 const {c,nodes,openCalls}=fixture();vm.runInContext(`leaveState={year:2026,types:[{ID:'t',NAMA:'<Jenis>',AKTIF:true}],records:[{ID:'one',PEGAWAI_ID:'a',JENIS_ID:'t',JENIS_NAMA:'<Jenis>',MULAI_PADA:'2026-12-05',SAMPAI_PADA:'2026-12-06',HARI:1,STATUS:'PENDING',REVISI:1},{ID:'two',PEGAWAI_ID:'a',JENIS_ID:'t',JENIS_NAMA:'<Jenis>',MULAI_PADA:'2026-12-06',SAMPAI_PADA:'2026-12-07',HARI:2,STATUS:'APPROVED',REVISI:2}],balances:[{PEGAWAI_ID:'a',JENIS_ID:'t',KUOTA:1,SISA:-1,TERPAKAI:2,MENUNGGU:1}]};renderLeave();`,c);
 const html=nodes.get('#leave').innerHTML;assert(html.includes('&lt;Pegawai&gt;'));assert(html.includes('&lt;Jenis&gt;'));assert(!html.includes('<Jenis>'));assert(html.includes('Sisa: -1 (Perlu ditinjau)'));assert(html.includes('Tanggal beririsan'));
 c.openLeaveDecision('two');assert.equal(openCalls.at(-1)[2].REVISI,2);assert(openCalls.at(-1)[1].includes('CANCELLED'));assert(!openCalls.at(-1)[1].includes('APPROVED'));
});
test('leave is lazy loaded; logout/in-flight response is rejected rather than retaining private state',async()=>{
 const {c,calls}=fixture();let resolve;c.call=(action,p)=>{calls.push({action,p});return new Promise(r=>{resolve=r;});};
 const pending=c.loadLeave(2026);assert.equal(calls[0].action,'leaveRead');c.authGeneration++;c.currentUser=null;resolve({types:[{ID:'secret'}],records:[],balances:[]});await pending;assert.equal(vm.runInContext('leaveState',c),null);
});
