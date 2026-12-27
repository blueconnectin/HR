const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../apps-script/HRClient.html'),'utf8');
function fixture(role='MANAGER'){
 const nodes=new Map(),openCalls=[];
 const c={currentUser:{role},route:'kpi',authGeneration:1,labels:{overview:'Beranda',payroll:'Gaji',kpi:'KPI'},portalRole:()=>true,$:s=>{if(!nodes.has(s))nodes.set(s,{});return nodes.get(s);},document:{querySelectorAll:()=>[]},esc:s=>String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'),icon:()=>'',select:(...args)=>JSON.stringify(args),open:(...args)=>openCalls.push(args),notice:()=>{},message:String};
 vm.createContext(c);vm.runInContext(source.slice(source.indexOf('let kpiState='),source.indexOf('function render(){')),c);
 vm.runInContext(`kpiState={periodId:'p',periods:[{ID:'p',NAMA:'Uji',AKTIF:true,MULAI_PADA:'2026-12-01',SAMPAI_PADA:'2026-12-31'}],records:[{ID:'r',REVISI:2,STATUS:'DRAFT_SCORE',snapshot:{name:'<Bawahan>',total:85},CATATAN_TINDAKAN:'Uji'}]};`,c);
 return{c,nodes,openCalls};
}
test('manager renders only allowed score/submit actions, no HR plan or finalization and escaped report name',()=>{
 const {c,nodes}=fixture();c.renderKpi();const html=nodes.get('#kpi').innerHTML;assert(html.includes('&lt;Bawahan&gt;'));assert(html.includes('data-kpi-action="submit"'));assert(html.includes('data-kpi-action="score"'));assert(!html.includes('data-kpi-action="release"'));assert(!html.includes('kpi-add-plan'));assert.equal(nodes.get('#payroll').hidden,true);
});
test('own KPI result renders only released projection, personal feedback and actual without internal notes',()=>{
 const {c,openCalls}=fixture('EMPLOYEE');c.portalState={kpiResults:[{id:'r',period:'Uji',from:'2026-12-01',to:'2026-12-31',total:90,feedback:'<Feedback>',indicators:[{label:'Uji',target:'Target',rubric:'Rubrik',actual:'Realisasi',score:90,weight:100}],reference:'INTERNAL'}]};
 c.openOwnKpi('r');assert(openCalls[0][1].includes('&lt;Feedback&gt;'));assert(!openCalls[0][1].includes('INTERNAL'));assert.equal(openCalls[0][2].action,'profileView');
});
