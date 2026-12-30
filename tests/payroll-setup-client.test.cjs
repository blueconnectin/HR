const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const source=fs.readFileSync(require('node:path').join(__dirname,'../apps-script/HRPayrollClient.html'),'utf8');
const ctx={};vm.createContext(ctx);vm.runInContext(source.slice(source.indexOf('function payrollSetupConfig'),source.indexOf('function payrollSetupPanel')),ctx);
const input={fixedName:'Gaji tetap uji',fixedBase:'2000000',variableName:'IKR dan Sales uji',variableBase:'1400000',teamRate:'20000',salesRate:'5000'};
test('manual setup builds the established two-scheme configuration, without employee assignment',()=>{
 const config=JSON.parse(JSON.stringify(ctx.payrollSetupConfig(input)));
 assert.deepEqual(config,{version:1,schemes:[{ID:'FIXED',NAMA:input.fixedName,TETAP:2000000},{ID:'IKR_SALES',NAMA:input.variableName,TETAP:1400000,TARIF_TIM:20000,KOMISI_SALES:5000}],references:[]});
 assert.equal('assignments' in config,false);
});
test('empty, fractional, negative and oversized values must be corrected before activation; explicit zero is valid',()=>{
 for(const value of ['',undefined,'-1','2.5','1e5','1000000000001'])assert.throws(()=>ctx.payrollSetupConfig({...input,fixedBase:value}),/NOMINAL_GAJI_TIDAK_VALID/);
 assert.throws(()=>ctx.payrollSetupConfig({...input,teamRate:'3'}),/TARIF_TIM_HARUS_HABIS_DIBAGI_DUA/);
 assert.throws(()=>ctx.payrollSetupConfig({...input,variableName:'=formula'}),/CONFIG_GAJI_TIDAK_VALID/);
 assert.equal(ctx.payrollSetupConfig({...input,teamRate:'0',salesRate:'0'}).schemes[1].KOMISI_SALES,0);
});
