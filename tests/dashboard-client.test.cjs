const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../apps-script/HRClient.html'),'utf8');
function fixture(role='HR'){
 const nodes=new Map(),ctx={currentUser:{role},route:'management',authGeneration:1,portalDate:()=>('2026-12-27'),$:(s)=>{if(!nodes.has(s))nodes.set(s,{});return nodes.get(s);},document:{querySelectorAll:()=>[]},icon:()=>'<svg aria-hidden="true"></svg>',esc:s=>String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'),payrunRp:v=>'Rp '+v,leaveLabels:{PENDING:'Menunggu'},kpiLabels:{PLAN:'Target'},payrunLabels:{FINALIZED:'Final'},notice:()=>{},message:String};
 vm.createContext(ctx);vm.runInContext(source.slice(source.indexOf('let managementState='),source.indexOf('function render(){')),ctx);return {ctx,nodes};
}
test('dashboard renders snapshot versus monthly activity and no payroll panel for HR',()=>{
 const {ctx,nodes}=fixture();vm.runInContext(`managementState={period:'2026-12',today:'2026-12-27',until:'2027-01-26',headcount:{total:2,active:1,inactive:1,withoutManager:0,divisions:[{label:'<Uji>',count:1}],statuses:[]},contracts:{active:1,expiring:0,expired:0,future:0,missing:0,review:0},documents:{requiredRules:0,requiredChecks:0,missingRequired:0,needsReviewRequired:0,expiringRequired:0,expiredDocuments:0,expiringDocuments:0},attendance:{scheduled:2,complete:1,partial:1,notRecorded:0,lateRecorded:0,lateMeasured:0},leave:{overlaps:1,states:[{label:'PENDING',count:1}]},kpi:{evaluations:1,states:[{label:'PLAN',count:1}],finalCount:0,meanScore:null}};renderManagement();`,ctx);
 const html=nodes.get('#management').innerHTML;assert(html.includes('2026-12-27'));assert(html.includes('&lt;Uji&gt;'));assert(html.includes('Hari tanpa jadwal tidak dianggap absen'));assert(html.includes('Kelengkapan catatan absensi'));assert(html.includes('1 / 2'));assert(html.includes('stroke-dasharray="50.00 100"'));assert(html.includes('50%'));assert(html.includes('Komposisi divisi'));assert(html.includes('Cuti / izin menunggu keputusan'));assert(!html.includes('Payroll (khusus Admin)'));assert(!html.includes('Payroll menunggu review Finance'));
 const data=vm.runInContext('managementState',ctx),csv=ctx.managementCSV(data);assert(csv.includes('periode aktivitas'));assert(!csv.includes('payroll_final'));
});
test('manual comparison export includes only specific normalized columns and guards formula injection',()=>{
 const {ctx}=fixture('ADMIN'),csv=ctx.exchangeReconCSV({source:'FINANCE',rows:[{nip:'001',name:'=UJI',reference:'Ref, uji',status:'DIFFERENT',payrollStatus:'FINALIZED',net:10,expected:{net:11}}]});
 assert(csv.includes('payroll_net'));assert(csv.includes("'=UJI"));assert(csv.includes('"Ref, uji"'));assert(csv.includes('"10","11"'));
});

test('visual summaries represent record completeness, empty data and active division counts accurately',()=>{
 const {ctx}=fixture(),good=ctx.insightRing(18,20),empty=ctx.insightRing(0,0),none=ctx.insightRing(0,5),invalid=ctx.insightRing(6,5);
 assert.match(good,/90%/);assert.match(good,/stroke-dasharray="90.00 100"/);
 assert.match(empty,/insight-ring-label">—/);assert.doesNotMatch(empty,/0%/);
 assert.match(none,/insight-ring-label">0%/);assert.match(invalid,/insight-ring-label">—/);
 const rows=ctx.insightDivisionRows([{DIVISI_ID:'d',AKTIF:true},{DIVISI_ID:'d',AKTIF:false},{DIVISI_ID:'x',AKTIF:true},{DIVISI_ID:'d'}],[{ID:'d',NAMA:'<Uji>'}]);
 assert.deepEqual(JSON.parse(JSON.stringify(rows)),[{label:'<Uji>',count:2},{label:'Belum tercatat',count:1}]);
 const html=ctx.insightDivisions(rows);assert.match(html,/&lt;Uji&gt;/);assert.match(html,/max="2" value="2"/);
 assert.match(ctx.insightHero('Kelengkapan catatan absensi',0,0,'masuk & pulang lengkap / jadwal tercatat',[],'Belum ada jadwal tercatat pada bulan ini.','Periode 2026-12'),/Belum ada jadwal tercatat pada bulan ini/);
});
test('role guard never renders payroll highlights to HR or management dashboard for a restricted role',()=>{
 const sample={period:'2026-12',today:'2026-12-27',until:'2027-01-26',headcount:{total:1,active:1,inactive:0,withoutManager:0,divisions:[],statuses:[]},contracts:{active:1,expiring:0,expired:0,future:0,missing:0,review:0},documents:{requiredRules:0,requiredChecks:0,missingRequired:0,needsReviewRequired:0,expiringRequired:0,expiredDocuments:0,expiringDocuments:0},attendance:{scheduled:0,complete:0,partial:0,notRecorded:0,lateRecorded:0,lateMeasured:0},leave:{overlaps:0,states:[]},kpi:{evaluations:0,states:[],finalCount:0,meanScore:null},payroll:{records:1,finalCount:0,gross:0,deductions:0,net:0,states:[{label:'SUBMITTED',count:1}]}};
 for(const role of ['ADMIN','HR','FINANCE','EMPLOYEE','MANAGER']){
  const {ctx,nodes}=fixture(role);ctx.sample=sample;vm.runInContext('managementState=sample;renderManagement()',ctx);
  const html=nodes.get('#management')?.innerHTML||'';
  if(role==='ADMIN'){assert.match(html,/Payroll menunggu review Finance/);assert.match(html,/Payroll \(khusus Admin\)/);}
  else if(role==='HR'){assert.match(html,/Kelengkapan catatan absensi/);assert.doesNotMatch(html,/Payroll menunggu review Finance|Payroll \(khusus Admin\)/);}
  else assert.equal(html,'');
 }
});
test('light dashboard renders no invented deferred counts and uses actual division segments',()=>{
 const {ctx}=fixture('ADMIN');
 ctx.data={detailsDeferred:true,employees:[{ID:'e1',AKTIF:true,DIVISI_ID:'a'},{ID:'e2',AKTIF:true,DIVISI_ID:'b'},{ID:'e3',AKTIF:false,DIVISI_ID:'a'},{ID:'e4',AKTIF:true,DIVISI_ID:'a',DIARSIPKAN_PADA:'2026-12-01'}],divisions:[{ID:'a',NAMA:'Teknik'},{ID:'b',NAMA:'HR'}]};
 ctx.contracts=()=>{throw Error('unneeded fetch');};
 const html=ctx.overviewLite();
 assert.match(html,/Kontrak segera berakhir<\/small><strong>—<\/strong>/);
 assert.match(html,/Dokumen perlu ditinjau<\/small><strong>—<\/strong>/);
 assert.match(html,/66,7%/);
 assert.equal((html.match(/stroke-dasharray="50.0000 100"/g)||[]).length,2);
 assert.match(html,/Teknik/);
 assert.match(html,/href="#payruns"/);
 const restricted=fixture('HR').ctx;restricted.data=ctx.data;
 assert.doesNotMatch(restricted.overviewLite(),/href="#payruns"/);
});
