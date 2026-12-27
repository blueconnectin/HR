const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../apps-script/HRClient.html'),'utf8');
function sample(role='FINANCE'){
 const nodes=new Map(),openCalls=[];
 const c={currentUser:{role},route:'payruns',authGeneration:1,labels:{overview:'Home',payroll:'Master Gaji',payruns:'Aktual'},portalDate:()=>('2026-12-27'),portalRole:()=>true,$:s=>{if(!nodes.has(s))nodes.set(s,{});return nodes.get(s);},document:{querySelectorAll:()=>[]},esc:s=>String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'),icon:()=>'',detail:(label,value)=>label+':'+value,open:(...args)=>openCalls.push(args),notice:()=>{},message:String};
 vm.createContext(c);vm.runInContext(source.slice(source.indexOf('let payrunState='),source.indexOf('function render(){')),c);
 vm.runInContext(`payrunState={period:'2026-12',records:[{ID:'pay',STATUS:'SUBMITTED',REVISI:2,snapshot:{name:'<Pegawai>',net:50},CATATAN_TINDAKAN:'Uji'}],total:{gross:60,deductions:10,net:50}};`,c);
 return{c,nodes,openCalls};
}
test('Finance renders review only, no admin draft/final/release buttons or master route',()=>{
 const {c,nodes}=sample();c.renderPayruns();const html=nodes.get('#payruns').innerHTML;assert(html.includes('&lt;Pegawai&gt;'));assert(html.includes('data-payrun-action="review"'));assert(!html.includes('data-payrun-action="finalize"'));assert(!html.includes('data-payrun-action="release"'));assert(!html.includes('payrun-add'));assert.equal(nodes.get('#payroll').hidden,true);
});
test('released slip panel is private display, no payrun review or internal reference rendering',()=>{
 const {c,nodes,openCalls}=sample('EMPLOYEE');const html=c.portalSlipPanel([{period:'2026-12',net:500000}]);assert(html.includes('data-own-slip'));assert(!html.includes('review'));
 c.portalState={slips:[{period:'2026-12',name:'Uji',nip:'UJI',job:'Uji',scheme:'Uji',base:500000,installations:0,installationRate:0,installation:0,customers:0,salesRate:0,sales:0,adjustments:[],gross:500000,deductions:0,net:500000,reference:'INTERNAL'}]};
 c.openOwnSlip('2026-12');assert(openCalls[0][1].includes('Slip Gaji'));assert(!openCalls[0][1].includes('INTERNAL'));assert.equal(openCalls[0][2].action,'profileView');
});
