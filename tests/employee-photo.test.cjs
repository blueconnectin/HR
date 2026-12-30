const {test}=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto'),{fixture}=require('./fixture.cjs');
const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jX1cAAAAASUVORK5CYII=';
function sample(){
 const f=fixture();for(const [kind,NAMA] of [['divisions','Ops'],['positions','Teknisi'],['statuses','Kontrak']])f.request('saveMaster',{kind,NAMA});
 const d=f.request('bootstrap'),base={DIVISI_ID:d.divisions[0].ID,JABATAN_ID:d.positions[0].ID,STATUS_ID:d.statuses[0].ID};
 const make=NAMA=>f.request('saveEmployee',{...base,NAMA,requestId:crypto.randomUUID()}).id,staff=make('Pegawai'),other=make('Lainnya');
 f.c.prepareHRAdminSetup();const code=f.logs.at(-1).split(': ').at(-1),salt=crypto.randomBytes(32).toString('hex'),proof=crypto.randomBytes(32).toString('hex');
 f.c.hrAuthDispatch_({action:'authSetup',record:{code,name:'Admin Uji',email:'admin@example.test',salt,proof}});
 const login=email=>f.c.hrAuthDispatch_({action:'authLogin',record:{email,proof}}).sessionToken,admin=login('admin@example.test');
 const post=(session,action,fields={})=>JSON.parse(f.c.doPost({postData:{contents:JSON.stringify({...fields,action,sessionToken:session})}}).text);
 for(const [role,id,email] of [['EMPLOYEE',staff,'staff@example.test'],['HR',undefined,'hr@example.test']])assert(post(admin,'authCreateUser',{record:{name:'Akun Uji',email,role,employeeId:id,salt,proof}}).ok);
 return {f,admin,staff,other,staffToken:login('staff@example.test'),hr:login('hr@example.test'),post};
}
const save=(ID,expectedVersion=0)=>({ID,expectedVersion,requestId:crypto.randomUUID(),mime:'image/png',base64:png});
test('photo lifecycle does not touch bootstrap data, version conflicts and idempotency protect replacements',()=>{
 const {f,admin,staff,other,hr,post}=sample();
 assert.equal(post(admin,'bootstrap',{lite:true}).result.profilePhotoEnabled,true);
 assert(!f.sheets.HR_FotoProfil);
 assert.deepEqual(post(admin,'employeePhotoRead',{ids:[staff,other]}).result.photos,[{id:staff,version:0},{id:other,version:0}]);
 const p=save(staff);assert.equal(post(admin,'employeePhotoSave',p).error,'PENYIMPANAN_HR_BELUM_DISIAPKAN');f.c.setupHRDocumentStorage();
 assert.deepEqual(post(hr,'employeePhotoSave',p).result,{ok:true,id:staff,version:1});
 assert.deepEqual(post(hr,'employeePhotoSave',p).result,{ok:true,id:staff,version:1});assert.equal(f.drive.created,1);
 assert.deepEqual(post(admin,'employeePhotoRead',{ids:[staff]}).result.photos,[{id:staff,version:1,base64:png,mime:'image/png'}]);
 assert.equal(post(admin,'employeePhotoSave',save(staff)).error,'DATA_BERUBAH_MUAT_ULANG');
 assert.equal(post(hr,'employeePhotoSave',{...p,ID:other}).error,'REQUEST_CONFLICT');
 const replacement=save(staff,1);assert(post(admin,'employeePhotoSave',replacement).ok);assert.equal(f.drive.created,2);
 assert.equal(post(hr,'employeePhotoSave',p).error,'DATA_BERUBAH_MUAT_ULANG');
 const remove={ID:staff,expectedVersion:2,requestId:crypto.randomUUID()};assert(post(admin,'employeePhotoRemove',remove).ok);assert(post(admin,'employeePhotoRemove',remove).ok);
 assert.deepEqual(post(admin,'employeePhotoRead',{ids:[staff]}).result.photos,[{id:staff,version:3}]);
 assert.equal(f.request('bootstrap').documents.length,0);assert.equal(f.request('bootstrap').employees.length,2);
});
test('photo authorization and file privacy fail closed, own portal read only',()=>{
 const {f,admin,staff,other,staffToken,post}=sample();f.c.setupHRDocumentStorage();
 for(const action of ['employeePhotoSave','employeePhotoRemove','employeePhotoRead'])assert.equal(post(undefined,action,save(staff)).error,'AUTH_REQUIRED');
 assert.equal(post(staffToken,'employeePhotoSave',save(staff)).error,'ADMIN_REQUIRED');assert.equal(post(staffToken,'employeePhotoRemove',{ID:staff}).error,'ADMIN_REQUIRED');
 assert.equal(post(staffToken,'employeePhotoRead',{ids:[other]}).error,'ADMIN_REQUIRED');
 assert.equal(post(staffToken,'employeePhotoRead',{ids:[staff,other]}).error,'ADMIN_REQUIRED');
 assert.equal(post(admin,'employeePhotoRead',{ids:[staff,staff]}).error,'DATA_TIDAK_VALID');
 assert(post(admin,'employeePhotoSave',save(staff)).ok);
 const own=post(staffToken,'employeePhotoRead',{own:true});assert.equal(own.result.photos[0].base64,png);assert(!JSON.stringify(own).includes('DRIVE_FILE_ID'));
 const file=[...f.drive.files.values()][0];file.access='ANYONE';assert.equal(post(staffToken,'employeePhotoRead',{own:true}).error,'BERKAS_HR_HARUS_PRIVAT');file.access='PRIVATE';
 const folder=[...f.drive.folders.values()][0];folder.access='ANYONE';assert.equal(post(admin,'employeePhotoRead',{ids:[staff]}).error,'FOLDER_HR_HARUS_PRIVAT');assert.equal(post(admin,'employeePhotoSave',save(other)).error,'FOLDER_HR_HARUS_PRIVAT');
});
test('photo validation rejects malformed data and reuses orphaned private file after metadata write failure',()=>{
 const {f,admin,staff,post}=sample();f.c.setupHRDocumentStorage();
 for(const patch of [{mime:'image/svg+xml'},{mime:'image/jpeg'},{base64:'not!base64'},{base64:Buffer.alloc(129*1024).toString('base64')},{ID:'missing'}])assert(!post(admin,'employeePhotoSave',{...save(staff),...patch}).ok);assert.equal(f.drive.created,0);
 const sh=f.newSheet('HR_FotoProfil',[['ID','PEGAWAI_ID','VERSI','REQUEST_ID','FINGERPRINT','DRIVE_FILE_ID','MIME_TYPE','AKTOR','DIUBAH_PADA']]),append=sh.appendRow.bind(sh);let fail=true;
 sh.appendRow=row=>{if(fail){fail=false;throw Error('simulated');}return append(row);};const p=save(staff);
 assert(!post(admin,'employeePhotoSave',p).ok);assert.equal(f.drive.created,1);assert(post(admin,'employeePhotoSave',p).ok);assert.equal(f.drive.created,1);
});

test('real JPEG and WebP containers round trip; truncated streams denied',()=>{const {f,admin,staff,post}=sample();f.c.setupHRDocumentStorage();let version=0;for(const [format,base64] of [['jpeg', '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAAUABQDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDlKKKK+vO0KKKKACiiigAooooA/9k='], ['webp', 'UklGRkQAAABXRUJQVlA4IDgAAAAQAwCdASoUABQAPm00lkekIyIhKAgAgA2JZQB2AACAoKAA/u+ax//8zR+k30m78f9zrYtQAAAAAA==']]) {const p={...save(staff,version),mime:'image/'+format,base64};assert(post(admin,'employeePhotoSave',p).ok);version++;assert.equal(post(admin,'employeePhotoRead',{ids:[staff]}).result.photos[0].base64,base64);const truncated=Buffer.from(base64,'base64').subarray(0,20).toString('base64');assert(!post(admin,'employeePhotoSave',{...save(staff,version),mime:p.mime,base64:truncated}).ok);}});
