const {test}=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {fixture}=require('./fixture.cjs');
function sample(){
 const f=fixture();for(const [kind,NAMA] of [['divisions','Operasional'],['positions','Teknisi'],['statuses','Kontrak']])f.request('saveMaster',{kind,NAMA});
 const d=f.request('bootstrap'),id=f.request('saveEmployee',{NAMA:'Pegawai Sintetis',NIP:'UJI-01',DIVISI_ID:d.divisions[0].ID,JABATAN_ID:d.positions[0].ID,STATUS_ID:d.statuses[0].ID,requestId:crypto.randomUUID()}).id;
 const read=()=>f.request('attendanceRead',{from:'2026-12-01',to:'2026-12-31'}),shift=(patch={})=>f.request('attendanceShiftSave',{NAMA:'Shift uji',MULAI:'08:00',SELESAI:'17:00',TOLERANSI_MENIT:10,AKTIF:true,...patch}).id;
 const record=(sid,patch={})=>({PEGAWAI_ID:id,TANGGAL:'2026-12-04',SHIFT_ID:sid,SHIFT_REVISI:1,REVISI:0,requestId:crypto.randomUUID(),...patch});
 return{f,id,read,shift,record};
}
test('no default shifts or attendance, range bounded and absence never inferred',()=>{
 const {f,read,shift,record}=sample();assert.equal(read().shifts.length,0);assert.equal(read().records.length,0);assert.equal(f.sheets.HR_Shift,undefined);
 assert.throws(()=>f.request('attendanceRead',{from:'2026-01-01',to:'2026-03-01'}),/RENTANG/);assert.throws(()=>f.request('attendanceRead',{from:'2026-99-99',to:'2026-12-01'}),/TANGGAL/);
 const sid=shift({TOLERANSI_MENIT:''});f.request('attendanceSave',record(sid));
 const r=read().records[0];assert.equal(r.STATUS,'Belum dicatat');assert.equal(r.MENIT_HADIR,null);assert.equal(r.MENIT_TERLAMBAT,null);
});
test('shift snapshots, actual duration and grace, one logical row and idempotent retries',()=>{
 const {f,read,shift,record,id}=sample(),sid=shift(),p=record(sid,{MASUK:'2026-12-04T08:15',PULANG:'2026-12-04T17:00'});
 const a=f.request('attendanceSave',p);assert.equal(f.request('attendanceSave',p).id,a.id);assert.throws(()=>f.request('attendanceSave',{...p,CATATAN:'changed'}),/REQUEST_CONFLICT/);
 assert.throws(()=>f.request('attendanceSave',record(sid)),/DATA_BERUBAH/);
 const r=read().records[0];assert.equal(r.MENIT_HADIR,525);assert.equal(r.MENIT_TERLAMBAT,5);assert.equal(r.STATUS,'Lengkap');assert.equal(read().records.length,1);assert.equal('FINGERPRINT' in r,false);
 const old=read().shifts[0];f.request('attendanceShiftSave',{...old, MULAI:'09:00'});assert.equal(read().records[0].MULAI,'08:00');
});
test('correction keeps previous revision, preserves snapshot and requires reason for altered actuals',()=>{
 const {f,id,read,shift,record}=sample(),sid=shift(),p=record(sid,{MASUK:'2026-12-04T08:15'});f.request('attendanceSave',p);
 const s=read().shifts[0];f.request('attendanceShiftSave',{...s,MULAI:'09:00'});
 f.request('attendanceSave',record(sid,{REVISI:1,SHIFT_REVISI:2,MASUK:p.MASUK,PULANG:'2026-12-04T17:00'}));assert.equal(read().records[0].MULAI,'08:00');
 const correction=record(sid,{REVISI:2,SHIFT_REVISI:2,MASUK:'2026-12-04T08:00',PULANG:'2026-12-04T17:00'});
 assert.throws(()=>f.request('attendanceSave',correction),/ALASAN_KOREKSI_WAJIB/);
 const fixed={...correction,ALASAN_KOREKSI:'Koreksi jam berdasarkan catatan uji'};assert(f.request('attendanceSave',fixed).ok);assert(f.request('attendanceSave',fixed).duplicate);
 const h=f.request('attendanceHistory',{PEGAWAI_ID:id,TANGGAL:p.TANGGAL}).history;assert.equal(h.length,3);assert.equal(h[2].MASUK,'2026-12-04T08:15');assert.equal(h[0].MASUK,'2026-12-04T08:00');assert.equal(h[0].REVISI,3);
});
test('overnight, order/future checks, and overlap protection',()=>{
 const {f,read,shift,record}=sample(),sid=shift({MULAI:'22:00',SELESAI:'06:00',TOLERANSI_MENIT:0});
 for(const patch of [{MASUK:'2026-12-05T01:00'},{PULANG:'2026-12-04T23:00'},{MASUK:'2026-12-04T22:00',PULANG:'2026-12-04T21:00'},{MASUK:'2026-12-04T22:00',PULANG:'2026-12-05T23:00'}])assert.throws(()=>f.request('attendanceSave',record(sid,patch)));
 f.request('attendanceSave',record(sid,{MASUK:'2026-12-04T22:00',PULANG:'2026-12-05T06:00'}));assert.equal(read().records[0].MENIT_HADIR,480);
 assert.throws(()=>f.request('attendanceSave',record(sid,{TANGGAL:'2026-12-05',MASUK:'2026-12-05T05:00',PULANG:'2026-12-05T07:00'})),/ABSENSI_TUMPANG_TINDIH/);
});
test('invalid shifts and anonymous API rejected, inactive employee not scheduled',()=>{
 const {f,id,shift,record}=sample();assert.throws(()=>shift({SELESAI:'08:00'}),/SHIFT_TIDAK_VALID/);assert.throws(()=>shift({TOLERANSI_MENIT:-1}),/TOLERANSI/);const sid=shift();
 const e=f.request('bootstrap').employees[0];f.request('saveEmployee',{...e,AKTIF:false,requestId:crypto.randomUUID()});assert.throws(()=>f.request('attendanceSave',record(sid)),/PEGAWAI/);
 for(const action of ['attendanceRead','attendanceHistory','attendanceSave','attendanceShiftSave'])assert.equal(JSON.parse(f.c.doPost({postData:{contents:JSON.stringify({action,role:'ADMIN'})}}).text).error,'AUTH_REQUIRED');
});
