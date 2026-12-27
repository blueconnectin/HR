const{test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require('node:path').join(__dirname,'../apps-script/HRClient.html'),'utf8');
const contractCode=source.slice(source.indexOf('const contractKinds='),source.indexOf('function documentsSummary'));
function client(contracts){const c={data:{contracts,employees:[{ID:'a',NAMA:'Uji',AKTIF:true},{ID:'b',NAMA:'Nonaktif',AKTIF:false}]},esc:String};vm.createContext(c);vm.runInContext(contractCode,c);vm.runInContext("contractDates=()=>({today:'2026-12-27',until:'2027-01-26'})",c);return c;}
test('dashboard counts only active employees and prioritizes present/expired periods over future ones',()=>{
 const c=client([{ID:'old',PEGAWAI_ID:'a',MULAI_PADA:'2026-01-01',BERAKHIR_PADA:'2026-12-20'},{ID:'future',PEGAWAI_ID:'a',MULAI_PADA:'2027-01-05',BERAKHIR_PADA:'2027-12-31'},{ID:'inactive',PEGAWAI_ID:'b',MULAI_PADA:'2026-01-01',BERAKHIR_PADA:'2026-12-20'}]);
 assert.equal(c.contractDashboard().length,1);assert.equal(c.contractOverview('a').status,'Berakhir');assert.equal(c.contractOverview('a').next.ID,'future');
});
test('superseded rows remain in history but corrected effective dates determine status',()=>{
 const c=client([{ID:'old',PEGAWAI_ID:'a',MULAI_PADA:'2026-01-01',BERAKHIR_PADA:'2026-12-20'},{ID:'correction',KOREKSI_DARI:'old',PEGAWAI_ID:'a',MULAI_PADA:'2026-01-01',BERAKHIR_PADA:'2027-01-26'}]);
 assert.equal(c.contractHistory('a').find(x=>x.ID==='old').corrected,true);
 assert.equal(c.contractOverview('a').status,'Segera berakhir');assert.equal(c.contracts().length,1);
});
test('missing and open date fields are not inferred; label indefinite employment distinctly',()=>{
 const c=client([{ID:'legacy',PEGAWAI_ID:'a',MULAI_PADA:'',BERAKHIR_PADA:'2027-01-10'}]);
 assert.equal(c.contractOverview('a').status,'Belum lengkap');
 assert.equal(c.contractStatus({MULAI_PADA:'2026-01-01',JENIS_KONTRAK:'PKWTT'},'2026-12-27','2027-01-26'),'Aktif (tanpa akhir)');
 assert.equal(c.contractStatus({MULAI_PADA:'2026-01-01',JENIS_KONTRAK:'PKWT'},'2026-12-27','2027-01-26'),'Tanpa tanggal akhir');
});
