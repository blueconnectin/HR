const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('apps-script/HRClient.html','utf8');
function fixture(){
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const context=vm.createContext({esc,data:{employees:[{ID:'e',NAMA:'Pegawai <Uji>'}]},payrunRp:v=>'Rp '+Number(v),Date});
 const section=(start,end)=>source.slice(source.indexOf(start),source.indexOf(end,source.indexOf(start)));
 vm.runInContext(section('const opsWeekDays=','function attendanceRowsHTML(')+section('function opsLeaveCounts(','function renderLeave(')+section('function opsPayrunTotals(','function renderPayruns('),context);
 return context;
}
test('weekly attendance shows recorded states only and keeps missing dates unclassified',()=>{
 const f=fixture(),records=[
 {ID:'r1',PEGAWAI_ID:'e',TANGGAL:'2026-12-21',MASUK:'08:00',PULANG:'17:00'},
 {ID:'r2',PEGAWAI_ID:'e',TANGGAL:'2026-12-22',MASUK:'08:00',PULANG:''},
 {ID:'r3',PEGAWAI_ID:'e',TANGGAL:'2026-12-23',MASUK:'',PULANG:''},
 ];
 assert.deepEqual(JSON.parse(JSON.stringify(f.opsAttendanceCounts(records))),{scheduled:3,complete:1,incomplete:2});
 const html=f.opsAttendanceWeekHTML({from:'2026-12-21',to:'2026-12-24',records},'2026-12-21');
 assert.match(html,/Pegawai &lt;Uji&gt;/);assert.match(html,/ops-chip ops-complete">Lengkap/);assert.match(html,/ops-chip ops-partial">Belum lengkap/);assert.match(html,/ops-chip ops-pending">Belum dicatat/);
 assert.match(html,/Tidak ada jadwal tercatat/);assert.match(html,/Di luar periode/);assert.doesNotMatch(html,/>Absen</);assert.match(html,/id="ops-attendance-next"[^>]*disabled/);
 assert.equal(f.opsMonday('2026-12-27'),'2026-12-21');assert.equal(f.opsShiftDate('2026-12-31',1),'2027-01-01');assert.equal(f.opsDate('2026-02-29'),null);
});
test('leave calendar represents overlap per date and distinguishes decisions',()=>{
 const f=fixture(),records=[{MULAI_PADA:'2026-12-01',SAMPAI_PADA:'2026-12-02',STATUS:'APPROVED'},{MULAI_PADA:'2026-12-02',SAMPAI_PADA:'2026-12-04',STATUS:'PENDING'},{MULAI_PADA:'2026-12-02',SAMPAI_PADA:'2026-12-02',STATUS:'CANCELLED'}];
 const html=f.opsLeaveCalendarHTML({year:2026,records},11);
 assert.match(html,/2 Des: 1 disetujui, 1 menunggu, 1 ditolak \/ batal/);assert.match(html,/5 Des: tidak ada permohonan tercatat/);assert.match(html,/id="ops-leave-next"[^>]*disabled/);assert.match(html,/bukan jumlah hari cuti atau pegawai tidak hadir/);
 assert.deepEqual(JSON.parse(JSON.stringify(f.opsLeaveCounts(records))),{pending:1,approved:1,other:1});
 assert.match(f.opsLeaveCalendarHTML({year:2024,records:[]},1),/29 Feb: tidak ada permohonan tercatat/);
});
test('payroll meter values come from scoped totals and do not invent zero-denominator comparisons',()=>{
 const f=fixture();const h=f.opsPayrunTotals({gross:100,deductions:20,net:80});
 assert.match(h,/max="100" value="100"/);assert.match(h,/max="100" value="20"/);assert.match(h,/max="100" value="80"/);
 assert.doesNotMatch(f.opsPayrunTotals({gross:0,deductions:0,net:0}),/<meter/);
});
