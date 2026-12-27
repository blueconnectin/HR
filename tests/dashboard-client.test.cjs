const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../apps-script/HRClient.html'),'utf8');
function fixture(role='HR'){
 const nodes=new Map(),ctx={currentUser:{role},route:'management',authGeneration:1,portalDate:()=>('2026-12-27'),$:(s)=>{if(!nodes.has(s))nodes.set(s,{});return nodes.get(s);},document:{querySelectorAll:()=>[]},esc:s=>String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'),payrunRp:v=>'Rp '+v,leaveLabels:{PENDING:'Menunggu'},kpiLabels:{PLAN:'Target'},payrunLabels:{FINALIZED:'Final'},notice:()=>{},message:String};
 vm.createContext(ctx);vm.runInContext(source.slice(source.indexOf('let managementState='),source.indexOf('function render(){')),ctx);return {ctx,nodes};
}
test('dashboard renders snapshot versus monthly activity and no payroll panel for HR',()=>{
 const {ctx,nodes}=fixture();vm.runInContext(`managementState={period:'2026-12',today:'2026-12-27',until:'2027-01-26',headcount:{total:2,active:1,inactive:1,withoutManager:0,divisions:[{label:'<Uji>',count:1}],statuses:[]},contracts:{active:1,expiring:0,expired:0,future:0,missing:0,review:0},documents:{requiredRules:0,requiredChecks:0,missingRequired:0,needsReviewRequired:0,expiringRequired:0,expiredDocuments:0,expiringDocuments:0},attendance:{scheduled:2,complete:1,partial:1,notRecorded:0,lateRecorded:0,lateMeasured:0},leave:{overlaps:1,states:[{label:'PENDING',count:1}]},kpi:{evaluations:1,states:[{label:'PLAN',count:1}],finalCount:0,meanScore:null}};renderManagement();`,ctx);
 const html=nodes.get('#management').innerHTML;assert(html.includes('2026-12-27'));assert(html.includes('&lt;Uji&gt;'));assert(html.includes('Hari tanpa jadwal tidak dianggap absen'));assert(!html.includes('Payroll (khusus Admin)'));
 const data=vm.runInContext('managementState',ctx),csv=ctx.managementCSV(data);assert(csv.includes('periode aktivitas'));assert(!csv.includes('payroll_final'));
});
test('manual comparison export includes only specific normalized columns and guards formula injection',()=>{
 const {ctx}=fixture('ADMIN'),csv=ctx.exchangeReconCSV({source:'FINANCE',rows:[{nip:'001',name:'=UJI',reference:'Ref, uji',status:'DIFFERENT',payrollStatus:'FINALIZED',net:10,expected:{net:11}}]});
 assert(csv.includes('payroll_net'));assert(csv.includes("'=UJI"));assert(csv.includes('"Ref, uji"'));assert(csv.includes('"10","11"'));
});
