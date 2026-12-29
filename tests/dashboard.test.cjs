const {test}=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {fixture}=require('./fixture.cjs');
function sample(){
 const f=fixture();for(const [kind,NAMA] of [['divisions','Operasional'],['positions','Teknisi'],['statuses','Kontrak']])f.request('saveMaster',{kind,NAMA});
 const d=f.request('bootstrap'),base={DIVISI_ID:d.divisions[0].ID,JABATAN_ID:d.positions[0].ID,STATUS_ID:d.statuses[0].ID};
 const make=(n,nip,extra={})=>f.request('saveEmployee',{...base,NAMA:n,NIP:nip,requestId:crypto.randomUUID(),...extra}).id;
 const staff=make('Pegawai Uji','001'),other=make('Pegawai Lain','002'),finance=make('Finance Uji','003'),inactive=make('Nonaktif Uji','004',{AKTIF:false});
 f.c.prepareHRAdminSetup();const code=f.logs.at(-1).split(': ').at(-1),salt=crypto.randomBytes(32).toString('hex'),proof=crypto.pbkdf2Sync(crypto.randomUUID(),salt,100000,32,'sha256').toString('hex');
 f.c.hrAuthDispatch_({action:'authSetup',record:{code,name:'Admin Uji',email:'admin@example.test',salt,proof}});
 const login=email=>f.c.hrAuthDispatch_({action:'authLogin',record:{email,proof}}).sessionToken,admin=login('admin@example.test');
 const post=(token,action,fields={})=>JSON.parse(f.c.doPost({postData:{contents:JSON.stringify({action,...fields,sessionToken:token})}}).text);
 for(const [role,employeeId,email] of [['EMPLOYEE',staff,'employee@example.test'],['FINANCE',finance,'finance@example.test'],['HR',undefined,'hr@example.test']])assert(post(admin,'authCreateUser',{record:{name:'Akun Uji',role,employeeId,email,salt,proof}}).ok);
 const hr=login('hr@example.test'),employee=login('employee@example.test'),fin=login('finance@example.test');
 assert(post(admin,'payrollInitialize',{config:{version:1,schemes:[{ID:'FIXED',NAMA:'Tetap Uji',TETAP:1000000},{ID:'IKR_SALES',NAMA:'Variabel Uji',TETAP:500000,TARIF_TIM:20000,KOMISI_SALES:5000}],references:[]}}).ok);
 function payrun(employeeId,schemeId,amount,installations,customers){assert(post(admin,'payrollAssign',{employeeId,schemeId,amount,effective:'2026-01-01',schemeRevision:1,requestId:crypto.randomUUID()}).ok);const assignment=post(admin,'payrollBootstrap').result.assignments.filter(x=>x.PEGAWAI_ID===employeeId).at(-1);
  const p=post(admin,'payrunSave',{employeeId,period:'2026-12',asOf:'2026-12-01',assignmentId:assignment.ID,installations,customers,adjustments:[],reference:'Sumber uji',revision:0,requestId:crypto.randomUUID()});assert(p.ok);return p.result.id;}
 const first=payrun(staff,'IKR_SALES',500000,5,2),second=payrun(other,'FIXED',1000000,0,0);
 const transition=(t,action,ID,revision,fields={})=>post(t,action,{ID,revision,reason:'Uji',requestId:crypto.randomUUID(),...fields});
 function finalize(id){assert(transition(admin,'payrunSubmit',id,1).ok);assert(transition(fin,'payrunReview',id,2,{decision:'APPROVED'}).ok);assert(transition(admin,'payrunFinalize',id,3).ok);}
 const dash=(t=admin,period='2026-12')=>post(t,'dashboardRead',{period});
 const preview=(source,csv)=>post(admin,'exchangePreview',{source,period:'2026-12',csv});
 const save=(p,csv,patch={})=>post(admin,'exchangeSave',{source:p.batch.source,period:p.batch.period,csv,previewToken:p.token,revision:p.revision,requestId:crypto.randomUUID(),reason:'Rekap uji',...patch});
 return{f,staff,other,finance,inactive,admin,hr,employee,fin,post,first,second,transition,finalize,dash,preview,save};
}
test('dashboard distinguishes current headcount, recorded attendance, overlapping leave and end-period KPI; payroll totals admin only',()=>{
 const {f,staff,admin,hr,employee,fin,post,first,finalize,dash}=sample();const today=dash().result.today;assert.equal(today,'2026-12-05');
 f.request('saveDocumentRequirement',{NAMA:'Kontrak uji',WAJIB:true,PERLU_TANGGAL:true,AKTIF:true});
 const doc=f.request('saveDocument',{PEGAWAI_ID:staff,NAMA:'Dokumen uji',JENIS:'Kontrak uji',DRIVE_FILE_ID:'fixture-file-id'}).id;
 if(doc)f.request('saveDocumentExpiry',{ID:doc,EXPECTED_BERLAKU_SAMPAI:'',BERLAKU_SAMPAI:'2026-12-20'});
 const shift=f.request('attendanceShiftSave',{NAMA:'Shift uji',MULAI:'08:00',SELESAI:'17:00',AKTIF:true,TOLERANSI_MENIT:10}).id;
 for(const [date,inside,out] of [['2026-12-04','2026-12-04T08:15','2026-12-04T17:00'],['2026-12-05','','']])f.request('attendanceSave',{PEGAWAI_ID:staff,TANGGAL:date,SHIFT_ID:shift,SHIFT_REVISI:1,REVISI:0,MASUK:inside,PULANG:out,requestId:crypto.randomUUID()});
 const leaveType=f.request('leaveTypeSave',{NAMA:'Cuti uji',AKTIF:true,REVISI:0,requestId:crypto.randomUUID()}).id;f.request('leaveRequestSave',{PEGAWAI_ID:staff,JENIS_ID:leaveType,JENIS_REVISI:1,MULAI_PADA:'2026-11-30',SAMPAI_PADA:'2026-12-03',HARI:2,requestId:crypto.randomUUID()});
 const kp=post(hr,'kpiPeriodSave',{NAMA:'Uji',MULAI_PADA:'2026-12-01',SAMPAI_PADA:'2026-12-31',AKTIF:true,revision:0,requestId:crypto.randomUUID()}).result.id;
 assert(post(hr,'kpiPlanSave',{employeeId:staff,periodId:kp,periodRevision:1,revision:0,indicators:[{label:'Uji',target:'Uji',rubric:'Uji',weight:100}],requestId:crypto.randomUUID()}).ok);
 finalize(first);const d=dash().result;assert.equal(d.headcount.total,4);assert.equal(d.headcount.active,3);assert.equal(d.documents.requiredChecks,3);assert.equal(d.documents.missingRequired,2);assert.equal(d.attendance.scheduled,2);assert.equal(d.attendance.complete,1);assert.equal(d.attendance.notRecorded,1);assert.equal(d.attendance.lateMeasured,1);assert.equal(d.attendance.lateRecorded,1);assert.equal(d.leave.overlaps,1);assert.equal(d.kpi.evaluations,1);assert.equal(d.kpi.meanScore,null);assert.equal(d.payroll.finalCount,1);assert.equal(d.payroll.net,560000);
 const hrView=dash(hr).result;assert(!('payroll' in hrView));assert(!JSON.stringify(hrView).includes('560000'));assert.equal(dash(employee).error,'ADMIN_REQUIRED');assert.equal(dash(fin).error,'ADMIN_REQUIRED');
 assert.equal(dash(admin,'2027-01').result.headcount.active,3);assert.equal(dash(admin,'2027-01').result.attendance.scheduled,0);assert.equal(dash(admin,'2026-99').error,'PERIODE_PAYROLL_TIDAK_VALID');
});
test('manual CSV preview validates exact NIP, required references, counts, delimiters, no storage or payment automation',()=>{
 const {f,admin,hr,employee,fin,post,preview}=sample();
 const c='nip,installations,customers,reference\r\nBCI-2026-0001,5,2,"Ref, Uji"\r\nBCI-2026-0002,1,0,REF-UJI';
 const r=preview('OPERATIONS',c);assert(r.ok);assert.equal(r.result.comparison.counts.matched,1);assert.equal(r.result.comparison.counts.different,1);assert.equal(r.result.batch.rows[0].nip,'BCI-2026-0001');assert.equal(r.result.batch.rows[0].reference,'Ref, Uji');assert.equal(f.sheets.HR_PertukaranData,undefined);
 assert(preview('OPERATIONS','nip;installations;customers;reference\nBCI-2026-0001;5;2;Ref uji').ok);
 for(const bad of ['nip,installations,customers,reference\n1,5,2,Uji','nip,installations,customers,reference\nBCI-2026-0001,5,2,Uji\nBCI-2026-0001,5,2,Uji','nip,installations,customers,reference\nBCI-2026-0001,0.1,2,Uji','nip,installations,customers,reference\nBCI-2026-0001,-1,2,Uji','nip,installations,customers,reference\nBCI-2026-0001,5,2,','wrong,columns\nBCI-2026-0001,2','nip,installations,customers,reference\nBCI-2026-0001,5,2,"unfinished'])assert.equal(preview('OPERATIONS',bad).ok,false);
 for(const token of [hr,employee,fin,''])for(const action of ['exchangeRead','exchangePreview','exchangeSave','exchangeExport'])assert.equal(post(token,action,{period:'2026-12',role:'ADMIN',source:'OPERATIONS',csv:c}).ok,false);
});
test('atomic batch revisions, preview required, comparison re-evaluates without altering payroll; final-only export',()=>{
 const {f,admin,post,preview,save,first,second,finalize,transition}=sample();
 const csv='nip,net,reference\nBCI-2026-0001,560000,Finance Uji\nBCI-2026-0002,1000000,Ref Uji';
 let p=preview('FINANCE',csv).result;assert.equal(p.comparison.counts.noPayroll,2);
 finalize(first);assert.equal(save(p,csv).error,'PREVIEW_IMPOR_BERUBAH');p=preview('FINANCE',csv).result;assert.equal(p.comparison.counts.matched,1);assert.equal(p.comparison.counts.noPayroll,1);
 const requestId=crypto.randomUUID();assert.equal(save(p,csv,{previewToken:'wrong'}).error,'PREVIEW_IMPOR_BERUBAH');
 const saved=save(p,csv,{requestId});assert(saved.ok);assert(save(p,csv,{requestId}).result.duplicate);assert.equal(save(p,csv,{requestId,reason:'Ubah'}).error,'REQUEST_CONFLICT');
 assert.equal(f.sheets.HR_PertukaranData.getLastRow(),2);const current=post(admin,'exchangeRead',{period:'2026-12'}).result;assert.equal(current.batches[0].revision,1);assert.equal(current.batches[0].counts.matched,1);
 const different='nip,net,reference\nBCI-2026-0001,550000,Revisi uji';p=preview('FINANCE',different).result;assert.equal(p.revision,1);assert(save(p,different).ok);assert.equal(post(admin,'exchangeRead',{period:'2026-12'}).result.history.length,2);
 const row=post(admin,'payrunRead',{period:'2026-12'}).result.records.find(x=>x.ID===first);assert.equal(row.STATUS,'FINALIZED');assert.equal(row.snapshot.net,560000);
 assert.equal(post(admin,'payrunRead',{period:'2026-12'}).result.records.find(x=>x.ID===second).STATUS,'DRAFT');
 const exported=post(admin,'exchangeExport',{period:'2026-12'}).result;assert.equal(exported.count,1);assert(exported.csv.includes('560000'));assert(!exported.csv.includes('Pegawai Lain'));assert(!exported.csv.includes('Sumber uji'));assert.equal(f.c.hrExchangeCSVCell_(' =1+1'),"\"' =1+1\"");
 finalize(second);assert.equal(post(admin,'exchangeRead',{period:'2026-12'}).result.batches[0].counts.payrollNotImported,1);
 assert.equal(post(admin,'exchangeExport',{period:'2026-12'}).result.count,2);
});
