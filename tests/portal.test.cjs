const {test}=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {fixture}=require('./fixture.cjs');
function sample(){
 const f=fixture();for(const [kind,NAMA] of [['divisions','Operasional'],['positions','Teknisi'],['statuses','Kontrak']])f.request('saveMaster',{kind,NAMA});
 const d=f.request('bootstrap'),base={DIVISI_ID:d.divisions[0].ID,JABATAN_ID:d.positions[0].ID,STATUS_ID:d.statuses[0].ID};
 const make=(name,manager='')=>f.request('saveEmployee',{...base,NAMA:name,NIP:name,ATASAN_ID:manager,requestId:crypto.randomUUID()}).id;
 const manager=make('Atasan Uji'),otherManager=make('Atasan Lain'),staff=make('Pegawai Uji',manager),other=make('Pegawai Lain',otherManager);
 f.c.prepareHRAdminSetup();const code=f.logs.at(-1).split(': ').at(-1),salt=crypto.randomBytes(32).toString('hex'),proof=crypto.pbkdf2Sync(crypto.randomUUID(),salt,100000,32,'sha256').toString('hex');
 f.c.hrAuthDispatch_({action:'authSetup',record:{code,name:'Admin Uji',email:'admin@example.test',salt,proof}});
 const login=email=>f.c.hrAuthDispatch_({action:'authLogin',record:{email,proof}});
 const admin=login('admin@example.test'),post=(session,action,fields={})=>JSON.parse(f.c.doPost({postData:{contents:JSON.stringify({action,...fields,sessionToken:session})}}).text);
 const create=(role,employeeId,email)=>post(admin.sessionToken,'authCreateUser',{record:{name:'Akun Uji',email,role,employeeId,salt,proof}});
 for(const [role,id,email] of [['MANAGER',manager,'manager@example.test'],['MANAGER',otherManager,'other-manager@example.test'],['EMPLOYEE',staff,'staff@example.test'],['EMPLOYEE',other,'other@example.test'],['HR',undefined,'hr@example.test']])assert(create(role,id,email).ok);
 const auth=email=>login(email).sessionToken,staffToken=auth('staff@example.test'),managerToken=auth('manager@example.test'),otherToken=auth('other@example.test'),otherManagerToken=auth('other-manager@example.test'),hrToken=auth('hr@example.test');
 const type=f.request('leaveTypeSave',{NAMA:'Cuti uji',AKTIF:true,REVISI:0,requestId:crypto.randomUUID()}).id;
 const leave=(session,patch={})=>post(session,'portalLeaveRequest',{PEGAWAI_ID:other,JENIS_ID:type,JENIS_REVISI:1,MULAI_PADA:'2026-12-05',SAMPAI_PADA:'2026-12-06',HARI:1,CATATAN:'Catatan pribadi UJI-PRIVAT',requestId:crypto.randomUUID(),...patch});
 const shift=f.request('attendanceShiftSave',{NAMA:'Shift Uji',MULAI:'08:00',SELESAI:'17:00',AKTIF:true}).id;
 const schedule=(person,date='2026-12-05',patch={})=>f.request('attendanceSave',{PEGAWAI_ID:person,TANGGAL:date,SHIFT_ID:shift,SHIFT_REVISI:1,REVISI:0,requestId:crypto.randomUUID(),...patch});
 return{f,proof,manager,otherManager,staff,other,admin,staffToken,managerToken,otherToken,otherManagerToken,hrToken,create,auth,post,leave,type,schedule,shift};
}
test('portal identity is Admin-assigned, unique and active; existing auth schema stays compatible',()=>{
 const {f,admin,staff,staffToken,hrToken,create,post}=sample();
 assert.equal(f.sheets.HR_Akun.rows[0].at(-1),'PEGAWAI_ID');assert.equal(create('EMPLOYEE',staff,'duplicate@example.test').error,'AKUN_PEGAWAI_SUDAH_ADA');assert.equal(create('EMPLOYEE','missing','missing@example.test').error,'PEGAWAI_TIDAK_DITEMUKAN');assert.equal(create('HR',staff,'bad-role@example.test').error,'INVALID_ACCOUNT');
 const me=post(staffToken,'authMe');assert.equal(me.result.user.employeeId,staff);assert.equal(me.result.user.role,'EMPLOYEE');
 const start=post(staffToken,'appStart',{role:'ADMIN',admin:true});assert(start.ok);assert.equal(start.result.user.role,'EMPLOYEE');assert.equal(start.result.bootstrap,undefined);
 assert.equal(post(staffToken,'authUsers').error,'ADMIN_REQUIRED');assert.equal(post(hrToken,'authCreateUser',{record:{role:'MANAGER',employeeId:staff}}).error,'ADMIN_REQUIRED');assert(post(admin.sessionToken,'bootstrap').ok);
});
test('portal data only own projection, manager only pending direct reports, HR API denied even forged role/id',()=>{
 const {f,staff,other,manager,staffToken,managerToken,otherToken,post,leave,type,schedule}=sample();
 schedule(staff);schedule(other);f.request('leaveQuotaSave',{PEGAWAI_ID:staff,JENIS_ID:type,TAHUN:2026,KUOTA:4,CATATAN:'Uji',REVISI:0,requestId:crypto.randomUUID()});
 const r=leave(staffToken),otherReq=leave(otherToken);assert(r.ok);assert(otherReq.ok);assert.notEqual(r.result.id,otherReq.result.id);
 const mine=post(staffToken,'portalRead',{year:2026,PEGAWAI_ID:other,role:'ADMIN'});assert(mine.ok);assert.equal(mine.result.profile.NAMA,'Pegawai Uji');assert.equal(mine.result.attendance.length,1);assert.equal(mine.result.leave.length,1);assert.equal(mine.result.leave[0].ID,r.result.id);assert.equal(mine.result.balances[0].SISA,4);assert.equal(mine.result.inbox.length,0);assert(!JSON.stringify(mine).includes('Pegawai Lain'));assert(!JSON.stringify(mine).includes(otherReq.result.id));
 const inbox=post(managerToken,'portalRead',{year:2026}).result;assert.equal(inbox.profile.NAMA,'Atasan Uji');assert.equal(inbox.inbox.length,1);assert.equal(inbox.inbox[0].ID,r.result.id);assert(!JSON.stringify(inbox).includes('UJI-PRIVAT'));assert(!JSON.stringify(inbox).includes(otherReq.result.id));
 for(const a of ['bootstrap','saveEmployee','downloadDocument','payrollBootstrap','leaveRead','leaveDecision','attendanceRead','attendanceSave','employmentHistory'])assert.equal(post(staffToken,a,{role:'ADMIN',actor:'admin@example.test',PEGAWAI_ID:other}).error,'ADMIN_REQUIRED');
 assert.equal(post('', 'portalRead').error,'AUTH_REQUIRED');
});
test('employee requests are bound to session and manager can only decide own direct reports, no self or cross-team approval',()=>{
 const {f,staff,manager,otherManager,staffToken,managerToken,otherManagerToken,otherToken,post,leave}=sample();
 const mine=leave(staffToken),theirs=leave(otherToken,{MULAI_PADA:'2026-12-08',SAMPAI_PADA:'2026-12-08'}),ownManager=leave(managerToken);assert(mine.ok&&theirs.ok&&ownManager.ok);
 const id=mine.result.id,decision={ID:id,STATUS:'APPROVED',ALASAN_KEPUTUSAN:'Rujukan sintetis',REVISI:1,requestId:crypto.randomUUID(),PEMBERI_KEPUTUSAN:'Forged'};
 assert.equal(post(staffToken,'portalLeaveDecision',decision).error,'ADMIN_REQUIRED');assert.equal(post(otherManagerToken,'portalLeaveDecision',decision).error,'ADMIN_REQUIRED');
 assert.equal(post(managerToken,'portalLeaveDecision',{...decision,ID:ownManager.result.id}).error,'ADMIN_REQUIRED');assert.equal(post(managerToken,'portalLeaveDecision',{...decision,ID:theirs.result.id}).error,'ADMIN_REQUIRED');
 assert(post(managerToken,'portalLeaveDecision',decision).ok);assert(post(managerToken,'portalLeaveDecision',decision).result.duplicate);
 const h=f.request('leaveHistory',{ID:id}).history;assert.equal(h[0].PEGAWAI_ID,staff);assert.equal(h[0].PEMBERI_KEPUTUSAN,'Atasan Uji');assert.equal(h[0].AKTOR,'manager@example.test');assert.equal(h[0].STATUS,'APPROVED');
 const next=leave(staffToken,{MULAI_PADA:'2026-12-10',SAMPAI_PADA:'2026-12-10'});assert(next.ok);
 const e=f.request('bootstrap').employees.find(e=>e.ID===staff);f.request('saveEmployee',{...e,ATASAN_ID:otherManager,requestId:crypto.randomUUID()});
 assert.equal(post(managerToken,'portalLeaveDecision',{...decision,ID:next.result.id,requestId:crypto.randomUUID()}).error,'ADMIN_REQUIRED');assert.equal(post(managerToken,'portalRead').result.inbox.length,0);
 assert.equal(post(otherManagerToken,'portalRead').result.inbox.some(r=>r.ID===next.result.id),true);
});
test('self check-in/out uses server clock, existing schedule and real authenticated employee; retries and correction attempts safe',()=>{
 const {f,staff,other,staffToken,post,schedule}=sample();schedule(staff);schedule(other,'2026-12-06');schedule(staff,'2026-12-04');
 const clock={TANGGAL:'2026-12-05',kind:'IN',REVISI:1,requestId:crypto.randomUUID(),PEGAWAI_ID:other,MASUK:'2026-12-05T00:00',PULANG:'2026-12-05T01:00'};
 assert.equal(post(staffToken,'portalClock',{...clock,TANGGAL:'2026-12-06',requestId:crypto.randomUUID()}).error,'JADWAL_TIDAK_DITEMUKAN');assert.equal(post(staffToken,'portalClock',{...clock,TANGGAL:'2026-12-04',requestId:crypto.randomUUID()}).error,'ABSENSI_MANDIRI_TIDAK_VALID');
 assert(post(staffToken,'portalClock',clock).ok);assert(post(staffToken,'portalClock',clock).result.duplicate);
 assert.equal(post(staffToken,'portalClock',{...clock,kind:'OUT'}).error,'REQUEST_CONFLICT');assert.equal(post(staffToken,'portalClock',{...clock,REVISI:2,requestId:crypto.randomUUID()}).error,'ABSENSI_MANDIRI_TIDAK_VALID');
 f.advance(60000*60);const out={...clock,kind:'OUT',REVISI:2,requestId:crypto.randomUUID()};assert(post(staffToken,'portalClock',out).ok);assert(post(staffToken,'portalClock',out).result.duplicate);
 const current=f.request('attendanceHistory',{PEGAWAI_ID:staff,TANGGAL:'2026-12-05'}).history;assert.equal(current[0].MASUK,'2026-12-05T10:00');assert.equal(current[0].PULANG,'2026-12-05T11:00');assert.equal(current[0].AKTOR,'staff@example.test');assert.equal(current.length,3);
 assert.equal(post(staffToken,'portalClock',{...out,REVISI:3,requestId:crypto.randomUUID()}).error,'ABSENSI_MANDIRI_TIDAK_VALID');
});
test('changing a limited role revokes sessions; disabling account or employee denies portal',()=>{
 const {f,staff,admin,managerToken,staffToken,post,auth}=sample();
 const users=post(admin.sessionToken,'authUsers').result.users,managerAccount=users.find(x=>x.role==='MANAGER'&&x.email==='manager@example.test'),staffAccount=users.find(x=>x.email==='staff@example.test');
 assert.equal(post(staffToken,'authPortalRole',{record:{id:staffAccount.id,role:'MANAGER'}}).error,'ADMIN_REQUIRED');
 assert.equal(post(admin.sessionToken,'authPortalRole',{record:{id:staffAccount.id,role:'ADMIN'}}).error,'INVALID_ACCOUNT');
 assert(post(admin.sessionToken,'authPortalRole',{record:{id:managerAccount.id,role:'EMPLOYEE'}}).ok);assert.equal(post(managerToken,'portalRead').error,'AUTH_REQUIRED');const demoted=auth('manager@example.test');assert.equal(post(demoted,'authMe').result.user.role,'EMPLOYEE');
 assert(post(admin.sessionToken,'authSetActive',{record:{id:staffAccount.id,active:false}}).ok);assert.equal(post(staffToken,'portalRead').error,'AUTH_REQUIRED');assert(post(admin.sessionToken,'authSetActive',{record:{id:staffAccount.id,active:true}}).ok);
 const reauth=auth('staff@example.test');const e=f.request('bootstrap').employees.find(e=>e.ID===staff);f.request('saveEmployee',{...e,AKTIF:false,requestId:crypto.randomUUID()});assert.equal(post(reauth,'portalRead').error,'AUTH_REQUIRED');assert.throws(()=>auth('staff@example.test'),/AUTH_REQUIRED/);
});

test('linked employee remains bound to native employee and cannot read HR or other profiles',()=>{
 const {f,proof,staff,other,post}=sample();
 f.c.UrlFetchApp={fetch:()=>({getResponseCode:()=>200,getContentText:()=>JSON.stringify({audience:'blueconnect-hr',uid:'syntheticEmployee',portalAdmin:false,expiresAt:Math.floor(f.c.Date.now()/1000)+300})})};
 const r=post('', 'authPortalLink',{record:{portalToken:'a.b.c',email:'staff@example.test',proof,confirmed:true,role:'ADMIN',employeeId:other}});
 assert(r.ok);assert.equal(r.result.user.role,'EMPLOYEE');assert.equal(r.result.user.employeeId,staff);
 const me=post(r.result.sessionToken,'portalRead',{PEGAWAI_ID:other,role:'ADMIN'});assert(me.ok);assert.equal(me.result.profile.NAMA,'Pegawai Uji');assert(!JSON.stringify(me).includes('Pegawai Lain'));
 assert.equal(post(r.result.sessionToken,'bootstrap').error,'ADMIN_REQUIRED');assert.equal(post(r.result.sessionToken,'authUsers').error,'ADMIN_REQUIRED');
 const again=post('', 'authPortalLogin',{record:{portalToken:'a.b.c'}});assert(again.ok);assert.equal(again.result.user.employeeId,staff);
});

test('GPS and selfie policy is Admin-controlled; valid capture persists once, read only by HR/Admin',()=>{
 const {f,admin,staff,other,staffToken,otherToken,hrToken,post,schedule}=sample();
 schedule(staff);schedule(other);
 const toggle={enabled:true};assert.equal(post(staffToken,'attendanceEvidencePolicySave',toggle).error,'ADMIN_REQUIRED');
 assert.equal(post(hrToken,'attendanceEvidencePolicySave',toggle).error,'ADMIN_REQUIRED');
 assert.equal(post(admin.sessionToken,'attendanceEvidencePolicySave',toggle).error,'PENYIMPANAN_HR_BELUM_DISIAPKAN');
 f.c.setupHRDocumentStorage();assert(post(admin.sessionToken,'attendanceEvidencePolicySave',toggle).ok);
 const p={TANGGAL:'2026-12-05',kind:'IN',REVISI:1,requestId:crypto.randomUUID()};
 const base64=require('node:fs').readFileSync(require('node:path').join(__dirname,'synthetic-evidence-jpeg.txt'),'utf8');
 const location={lat:-7.123,lng:108.123,accuracy:18};
 const issue=(token,clock)=>post(token,'portalClockStamp',{...clock,location});
 const expired=issue(staffToken,p);assert(expired.ok);f.advance(360001);
 assert.equal(post(staffToken,'portalClock',{...p,evidence:{...expired.result,mime:'image/jpeg',base64}}).error,'STAMP_ABSENSI_KEDALUWARSA');
 const stamp=issue(staffToken,p);assert(stamp.ok);assert.match(stamp.result.wib,/WIB$/);
 const evidence={...stamp.result,mime:'image/jpeg',base64};
 assert.equal(post('', 'portalClockStamp',{...p,location}).error,'AUTH_REQUIRED');
 assert.equal(post(admin.sessionToken,'portalClockStamp',{...p,location}).error,'AKSI_TIDAK_VALID');
 assert.equal(post(otherToken,'portalClock',{...p,evidence}).error,'STAMP_ABSENSI_TIDAK_VALID');
 assert.equal(post(staffToken,'portalClock',{...p,evidence:{...evidence,issuedAt:evidence.issuedAt-1}}).error,'STAMP_ABSENSI_TIDAK_VALID');
 assert.equal(post(staffToken,'portalClock',p).error,'BUKTI_ABSENSI_WAJIB');
 assert.equal(post(staffToken,'portalClock',{...p,evidence:{...evidence,accuracy:110}}).error,'LOKASI_ABSENSI_TIDAK_VALID');
 assert.equal(f.drive.created,0);
 const saved=post(staffToken,'portalClock',{...p,evidence,PEGAWAI_ID:other});assert(saved.ok,JSON.stringify(saved));
 assert.equal(post(staffToken,'portalClock',{...p,evidence}).result.duplicate,true);assert.equal(f.drive.created,1);
 assert.equal(post(staffToken,'portalClock',{...p,evidence:{...evidence,lat:-7.8}}).error,'STAMP_ABSENSI_TIDAK_VALID');
 const rd={PEGAWAI_ID:staff,TANGGAL:p.TANGGAL},detail=post(hrToken,'attendanceEvidenceRead',rd);
 assert(detail.ok);assert.equal(detail.result.evidence.length,1);assert.equal(detail.result.evidence[0].lat,evidence.lat);assert(!JSON.stringify(detail).includes('base64'));
 const image=post(admin.sessionToken,'attendanceEvidenceRead',{...rd,photoId:p.requestId});assert.equal(image.result.evidence[0].base64,base64);assert(!JSON.stringify(image).includes('DRIVE_FILE_ID'));
 for(const token of [staffToken,otherToken])assert.equal(post(token,'attendanceEvidenceRead',{...rd,photoId:p.requestId}).error,'ADMIN_REQUIRED');
 assert.equal(post(hrToken,'attendanceEvidenceRead',{...rd,PEGAWAI_ID:other}).result.evidence.length,0);
 assert(!JSON.stringify(post(staffToken,'portalRead')).includes('base64'));
 f.advance(3600000);const out={...p,kind:'OUT',REVISI:2,requestId:crypto.randomUUID()};out.evidence={...issue(staffToken,out).result,mime:'image/jpeg',base64};
 assert(post(staffToken,'portalClock',out).ok);assert.equal(f.drive.created,2);
 assert.equal(post(hrToken,'attendanceEvidenceRead',rd).result.evidence.length,2);
 const folder=[...f.drive.folders.values()][0];folder.access='ANYONE';assert.equal(post(hrToken,'attendanceEvidenceRead',{...rd,photoId:p.requestId}).error,'FOLDER_HR_HARUS_PRIVAT');folder.access='PRIVATE';
 assert(post(admin.sessionToken,'attendanceEvidencePolicySave',{enabled:false}).ok);assert.equal(post(staffToken,'portalClock',out).result.duplicate,true);
});
test('evidence only appears on a committed attendance event; failed append safely retries',()=>{
 const {f,admin,staff,staffToken,hrToken,post,schedule}=sample();schedule(staff);f.c.setupHRDocumentStorage();assert(post(admin.sessionToken,'attendanceEvidencePolicySave',{enabled:true}).ok);
 const base64=require('node:fs').readFileSync(require('node:path').join(__dirname,'synthetic-evidence-jpeg.txt'),'utf8');
 const p={TANGGAL:'2026-12-05',kind:'IN',REVISI:1,requestId:crypto.randomUUID()};p.evidence={...post(staffToken,'portalClockStamp',{...p,location:{lat:-7.123,lng:108.123,accuracy:18}}).result,mime:'image/jpeg',base64};
 const sheet=f.sheets.HR_Absensi,append=sheet.appendRow.bind(sheet);sheet.appendRow=()=>{throw Error('TEST_FAILURE');};
 assert.equal(post(staffToken,'portalClock',p).error,'TEST_FAILURE');assert.equal(f.drive.created,1);
 const rd={PEGAWAI_ID:staff,TANGGAL:p.TANGGAL};assert.equal(post(hrToken,'attendanceEvidenceRead',rd).result.evidence.length,0);
 sheet.appendRow=append;assert(post(staffToken,'portalClock',p).ok);assert.equal(f.drive.created,1);assert.equal(post(hrToken,'attendanceEvidenceRead',rd).result.evidence.length,1);
});

test('regular work is explicitly configured, optional per employee and does not write on read; shift overrides',()=>{
 const {f,admin,staff,other,staffToken,otherToken,hrToken,post,schedule}=sample();
 const today='2026-12-05',base={enabled:true,revision:0,start:'08:00',end:'17:00',tolerance:10,days:[6],employees:[staff,other]};
 const save=p=>post(hrToken,'attendanceRegularSave',p);
 assert.equal(post(staffToken,'attendanceRegularSave',base).error,'ADMIN_REQUIRED');
 assert.equal(post('','attendanceRegularSave',base).error,'AUTH_REQUIRED');
 assert.equal(save({...base,days:[]}).error,'JAM_REGULER_TIDAK_VALID');
 assert.equal(save({...base,end:'07:00'}).error,'JAM_REGULER_TIDAK_VALID');
 assert.equal(save({...base,employees:['missing']}).error,'PEGAWAI_TIDAK_DITEMUKAN');
 assert.equal(save({...base,employees:[]}).error,'PEGAWAI_REGULER_WAJIB');
 assert.equal(post(staffToken,'portalRead').result.attendance.length,0);
 assert(save(base).ok);assert.equal(save(base).error,'DATA_BERUBAH_MUAT_ULANG');
 schedule(other,today);const before=f.sheets.HR_Absensi.rows.length;
 const mine=post(staffToken,'portalRead').result.attendance[0];assert.equal(mine.SHIFT_NAMA,'Jam kerja reguler');assert.equal(mine.REVISI,-1);assert(mine.CAN_IN);
 assert.equal(post(otherToken,'portalRead').result.attendance[0].SHIFT_NAMA,'Shift Uji');
 const adminRead=post(admin.sessionToken,'attendanceRead',{from:today,to:today}).result;assert.equal(adminRead.records.length,1);assert.equal(adminRead.regularToday.length,1);assert.equal(adminRead.regularToday[0],staff);assert.equal(f.sheets.HR_Absensi.rows.length,before);
 assert(save({...base,revision:1,start:'09:00'}).ok);
 let p={TANGGAL:today,kind:'IN',REVISI:-1,requestId:crypto.randomUUID()};
 assert.equal(post(staffToken,'portalClock',p).error,'DATA_BERUBAH_MUAT_ULANG');
 p={...p,REVISI:-2,requestId:crypto.randomUUID()};assert(post(staffToken,'portalClock',p).ok);assert(post(staffToken,'portalClock',p).result.duplicate);
 assert.equal(f.sheets.HR_Absensi.rows.length,before+1);
 let history=f.request('attendanceHistory',{PEGAWAI_ID:staff,TANGGAL:today}).history;assert.equal(history.length,1);assert.equal(history[0].REVISI,1);assert.equal(history[0].MULAI,'09:00');assert.equal(history[0].MENIT_TERLAMBAT,50);
 assert(save({enabled:false,revision:2}).ok);f.advance(3600000);
 assert(post(staffToken,'portalClock',{TANGGAL:today,kind:'OUT',REVISI:1,requestId:crypto.randomUUID()}).ok);
 history=f.request('attendanceHistory',{PEGAWAI_ID:staff,TANGGAL:today}).history;assert.equal(history.length,2);assert.equal(history[0].MULAI,'09:00');assert.equal(history[0].MENIT_HADIR,60);
 assert.equal(post(staffToken,'portalRead').result.attendance[0].STATUS,'Lengkap');
});
test('regular attendance honors days and participant scope, leaves old days unmaterialized and works with timestamp selfie',()=>{
 const {f,admin,staff,other,staffToken,otherToken,post,auth}=sample();
 const today='2026-12-05',policy={enabled:true,revision:0,start:'08:00',end:'17:00',tolerance:'',days:[0,6],employees:[staff]};
 assert(post(admin.sessionToken,'attendanceRegularSave',policy).ok);
 assert.equal(post(otherToken,'portalRead').result.attendance.length,0);
 assert.equal(post(otherToken,'portalClock',{TANGGAL:today,kind:'IN',REVISI:-1,requestId:crypto.randomUUID()}).error,'JADWAL_TIDAK_DITEMUKAN');
 assert.equal(f.sheets.HR_Absensi,undefined);
 f.c.setupHRDocumentStorage();assert(post(admin.sessionToken,'attendanceEvidencePolicySave',{enabled:true}).ok);
 let p={TANGGAL:today,kind:'IN',REVISI:-1,requestId:crypto.randomUUID()};
 const issue=()=>post(staffToken,'portalClockStamp',{...p,location:{lat:-7.123,lng:108.123,accuracy:18}});
 const stamp=issue();assert(stamp.ok);assert.equal(f.sheets.HR_Absensi,undefined);
 const base64=require('node:fs').readFileSync(require('node:path').join(__dirname,'synthetic-evidence-jpeg.txt'),'utf8');
 p.evidence={...stamp.result,mime:'image/jpeg',base64};
 assert(post(admin.sessionToken,'attendanceRegularSave',{...policy,revision:1,start:'09:00'}).ok);
 assert.equal(post(staffToken,'portalClock',p).error,'DATA_BERUBAH_MUAT_ULANG');assert.equal(f.drive.created,0);
 p={TANGGAL:today,kind:'IN',REVISI:-2,requestId:crypto.randomUUID()};p.evidence={...issue().result,mime:'image/jpeg',base64};
 assert(post(staffToken,'portalClock',p).ok);assert.equal(f.drive.created,1);assert(post(staffToken,'portalClock',p).result.duplicate);
 f.advance(86400000);const rows=post(auth('staff@example.test'),'portalRead').result.attendance;assert.equal(rows.length,2);assert.equal(rows.find(r=>r.TANGGAL==='2026-12-06').REVISI,-2);
 f.advance(86400000);assert.equal(post(auth('staff@example.test'),'portalRead').result.attendance.length,1);
 assert.equal(f.request('attendanceRead',{from:today,to:'2026-12-07'}).records.length,1);
});
test('employee/manager startup combines own data without trusting supplied employee, role or year; unchanged access checks',()=>{
 const {f,staffToken,managerToken,other,admin,post,schedule,staff}=sample();schedule(staff);
 for(const token of [staffToken,managerToken]){
  const old=post(token,'portalRead').result;
  const start=post(token,'appStart',{includePortal:true,PEGAWAI_ID:other,role:'ADMIN',year:1900});
  assert(start.ok);assert.deepEqual(start.result.portal,old);assert.equal(start.result.bootstrap,undefined);
  assert(!JSON.stringify(start).includes('Pegawai Lain'));
 }
 assert.equal(post('','appStart',{includePortal:true}).error,'AUTH_REQUIRED');
 assert.equal(post(admin.sessionToken,'appStart',{includePortal:true,lite:true}).result.portal,undefined);
 f.advance(28800001);assert.equal(post(staffToken,'appStart',{includePortal:true}).error,'AUTH_REQUIRED');
});
