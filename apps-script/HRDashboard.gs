// Management aggregates and manual file exchange. No external API, payment
// instruction, credential, or data write to another application.
const HR_EXCHANGE_HEADERS_=['ID','SOURCE','PERIODE','REVISI','SNAPSHOT_JSON','CATATAN_TINDAKAN','AKTOR','DICATAT_PADA','REQUEST_ID','FINGERPRINT'];
function hrDashMonth_(period){const p=hrPayrunPeriod_(period),last=new Date(p+'-01T00:00:00Z');last.setUTCMonth(last.getUTCMonth()+1);last.setUTCDate(0);return {period:p,from:p+'-01',to:last.toISOString().slice(0,10)};}
function hrDashDateValid_(d){try{return !!hrDate_(d);}catch{return false;}}
function hrDashCounts_(rows,key){const m=new Map();for(const row of rows){const k=String(row[key]||'Belum tercatat');m.set(k,(m.get(k)||0)+1);}return [...m].map(([label,count])=>({label,count})).sort((a,b)=>b.count-a.count||a.label.localeCompare(b.label));}
function hrDashContracts_(employees,today,until){
 const records=hrContractActive_(hrRows_('HR_Kontrak')),counts={active:0,expiring:0,expired:0,future:0,missing:0,review:0};
 for(const e of employees){
  const rows=records.filter(r=>r.PEGAWAI_ID===e.ID&&(r.MULAI_PADA||r.BERAKHIR_PADA));
  if(!rows.length){counts.missing++;continue;}
  if(rows.some(r=>r.MULAI_PADA&&!hrDashDateValid_(r.MULAI_PADA)||r.BERAKHIR_PADA&&!hrDashDateValid_(r.BERAKHIR_PADA)||r.MULAI_PADA&&r.BERAKHIR_PADA&&r.MULAI_PADA>r.BERAKHIR_PADA)){counts.review++;continue;}
  const current=rows.filter(r=>(!r.MULAI_PADA||r.MULAI_PADA<=today)&&(!r.BERAKHIR_PADA||r.BERAKHIR_PADA>=today));
  if(current.length>1){counts.review++;continue;}
  const c=current[0];if(c){if(!c.MULAI_PADA||!c.BERAKHIR_PADA&&c.JENIS_KONTRAK!=='PKWTT'){counts.review++;continue;}counts[c.BERAKHIR_PADA&&c.BERAKHIR_PADA<=until?'expiring':'active']++;continue;}
  if(rows.some(r=>r.BERAKHIR_PADA&&r.BERAKHIR_PADA<today))counts.expired++;else if(rows.some(r=>r.MULAI_PADA>today))counts.future++;else counts.review++;
 }
 return counts;
}
function hrDashDocs_(employees,today,until){
 const docs=hrRows_('HR_Dokumen'),rules=hrRows_('HR_PersyaratanDokumen').filter(r=>r.AKTIF!==false&&r.WAJIB===true),ids=new Set(employees.map(e=>e.ID)),activeDocs=docs.filter(d=>ids.has(d.PEGAWAI_ID));
 const types=s=>String(s||'').trim().toLowerCase();
 const counts={requiredRules:rules.length,requiredChecks:employees.length*rules.length,missingRequired:0,needsReviewRequired:0,expiringRequired:0,expiredDocuments:0,expiringDocuments:0};
 for(const d of activeDocs){const date=d.BERLAKU_SAMPAI;if(hrDashDateValid_(date)){if(date<today)counts.expiredDocuments++;else if(date<=until)counts.expiringDocuments++;}}
 for(const e of employees){for(const rule of rules){const matches=activeDocs.filter(d=>d.PEGAWAI_ID===e.ID&&types(d.JENIS)===types(rule.NAMA));if(!matches.length){counts.missingRequired++;continue;}
  if(matches.some(d=>!d.BERLAKU_SAMPAI&&rule.PERLU_TANGGAL!==true||hrDashDateValid_(d.BERLAKU_SAMPAI)&&d.BERLAKU_SAMPAI>until))continue;
  if(matches.some(d=>hrDashDateValid_(d.BERLAKU_SAMPAI)&&d.BERLAKU_SAMPAI>=today))counts.expiringRequired++;else counts.needsReviewRequired++;
 }}
 return counts;
}
function hrDashboardRead_(p,who){
 const {period,from,to}=hrDashMonth_(p.period),today=hrPortalNow_().slice(0,10),until=new Date(Date.parse(today+'T00:00:00Z')+30*86400000).toISOString().slice(0,10);
 const employees=hrRows_('HR_Pegawai').filter(e=>!e.DIARSIPKAN_PADA),active=employees.filter(e=>e.AKTIF!==false),divisions=hrRows_('HR_Divisi'),statuses=hrRows_('HR_Status');
 const kinds=hrKindRows_(),profiles=new Map(hrRows_('HR_Profil').map(r=>[r.PEGAWAI_ID,r.JENIS_KONTRAK]));
 const named=(rows,id)=>rows.find(r=>r.ID===id)?.NAMA||'Belum tercatat';
 const attendance=hrAttendanceLatest_(hrAttendanceTable_('HR_Absensi',HR_ATTENDANCE_HEADERS_)).filter(r=>r.TANGGAL>=from&&r.TANGGAL<=to).map(hrAttendancePublic_);
 const leave=hrLeaveLatest_(hrLeaveRequests_()).filter(r=>r.MULAI_PADA<=to&&r.SAMPAI_PADA>=from);
 const kpi=hrKpiLatestEvals_().map(r=>({STATUS:r.STATUS,snapshot:JSON.parse(r.SNAPSHOT_JSON)})).filter(r=>r.snapshot.to>=from&&r.snapshot.to<=to),kpiFinal=kpi.filter(r=>['FINALIZED','RELEASED'].includes(r.STATUS)),kpiScores=kpiFinal.map(r=>r.snapshot.total).filter(v=>typeof v==='number'&&Number.isFinite(v));
 const result={period,today,until,headcount:{total:employees.length,active:active.length,inactive:employees.length-active.length,withoutManager:active.filter(e=>!e.ATASAN_ID).length,divisions:hrDashCounts_(active.map(e=>({label:named(divisions,e.DIVISI_ID)})),'label'),statuses:hrDashCounts_(active.map(e=>({label:named(statuses,e.STATUS_ID)})),'label'),relationshipKinds:hrDashCounts_(active.map(e=>({label:hrKindLabel_(profiles.get(e.ID),kinds)})),'label')},
 contracts:hrDashContracts_(active,today,until),documents:hrDashDocs_(active,today,until),
 attendance:{scheduled:attendance.length,complete:attendance.filter(r=>r.MASUK&&r.PULANG).length,partial:attendance.filter(r=>!!r.MASUK!==!!r.PULANG).length,notRecorded:attendance.filter(r=>!r.MASUK&&!r.PULANG).length,lateMeasured:attendance.filter(r=>r.MENIT_TERLAMBAT!==null).length,lateRecorded:attendance.filter(r=>r.MENIT_TERLAMBAT>0).length},
 leave:{overlaps:leave.length,states:hrDashCounts_(leave,'STATUS')},kpi:{evaluations:kpi.length,states:hrDashCounts_(kpi,'STATUS'),finalCount:kpiFinal.length,meanScore:kpiScores.length?Math.round(kpiScores.reduce((a,b)=>a+b,0)/kpiScores.length*100)/100:null}};
 if(who.role==='ADMIN'){
  const all=hrPayrunLatest_().filter(r=>r.PERIODE===period),final=all.filter(r=>['FINALIZED','RELEASED'].includes(r.STATUS)).map(hrPayrunPublic_);
  const sums=final.reduce((a,r)=>({gross:a.gross+r.snapshot.gross,deductions:a.deductions+r.snapshot.deductions,net:a.net+r.snapshot.net}),{gross:0,deductions:0,net:0});
  if(!Object.values(sums).every(Number.isSafeInteger))throw Error('HASIL_GAJI_TIDAK_VALID');
  result.payroll={records:all.length,states:hrDashCounts_(all,'STATUS'),finalCount:final.length,...sums};
 }
 return result;
}
function hrExchangeRows_(){return hrAttendanceTable_('HR_PertukaranData',HR_EXCHANGE_HEADERS_);}
function hrExchangeSource_(source){if(!['OPERATIONS','FINANCE'].includes(source))throw Error('SUMBER_IMPOR_TIDAK_VALID');return source;}
function hrExchangeHeaders_(source){return source==='OPERATIONS'?['nip','installations','customers','reference']:['nip','net','reference'];}
function hrExchangeCsv_(csv,headers){
 if(typeof csv!=='string'||csv.length>40000)throw Error('CSV_TIDAK_VALID');
 const input=csv.replace(/^\uFEFF/,'');const first=input.split(/\r?\n/)[0]?.trim();const delimiter=first?.includes(';')&&!first.includes(',')?';':',';
 const records=[];let line=[],field='',quoted=false,afterQuote=false;
 const pushField=()=>{line.push(field.trim());field='';afterQuote=false;};
 const pushLine=()=>{pushField();if(line.some(x=>x!==''))records.push(line);line=[];};
 for(let i=0;i<input.length;i++){const c=input[i];
  if(quoted){if(c==='"'){if(input[i+1]==='"'){field+='"';i++;}else{quoted=false;afterQuote=true;}}else field+=c;continue;}
  if(c===delimiter){pushField();continue;}if(c==='\n'||c==='\r'){if(c==='\r'&&input[i+1]==='\n')i++;pushLine();continue;}
  if(afterQuote){if(c===' '||c==='\t')continue;throw Error('CSV_TIDAK_VALID');}
  if(c==='"'){if(field!=='')throw Error('CSV_TIDAK_VALID');quoted=true;}else field+=c;
 }
 if(quoted)throw Error('CSV_TIDAK_VALID');if(field||line.length||afterQuote)pushLine();
 if(JSON.stringify(records.shift())!==JSON.stringify(headers)||!records.length||records.length>150||records.some(r=>r.length!==headers.length))throw Error('CSV_KOLOM_TIDAK_SESUAI');
 return records.map(r=>Object.fromEntries(headers.map((h,i)=>[h,r[i]])));
}
function hrExchangeInteger_(v,validate){if(typeof v!=='string'||!/^\d+$/.test(v)||v.length>13)throw Error('NOMINAL_IMPOR_TIDAK_VALID');return validate(Number(v));}
function hrExchangeNormalize_(p){
 const source=hrExchangeSource_(p.source),period=hrPayrunPeriod_(p.period),headers=hrExchangeHeaders_(source),rows=hrExchangeCsv_(p.csv,headers),employees=hrRows_('HR_Pegawai'),byNip=new Map(),used=new Set();
 for(const e of employees){const key=String(e.NIP??'').trim();if(!key)continue;if(!byNip.has(key))byNip.set(key,[]);byNip.get(key).push(e);}
 const normalized=rows.map(r=>{const nip=hrText_(r.nip,50),ref=hrText_(r.reference,160),matches=byNip.get(nip)||[];if(!nip||!ref)throw Error('RUJUKAN_IMPOR_WAJIB');if(matches.length!==1)throw Error('NIP_IMPOR_TIDAK_UNIK');const e=matches[0];if(used.has(e.ID))throw Error('NIP_IMPOR_DUPLIKAT');used.add(e.ID);
  return {employeeId:e.ID,nip,name:e.NAMA,reference:ref,...(source==='OPERATIONS'?{installations:hrExchangeInteger_(r.installations,hrPayrollCount_),customers:hrExchangeInteger_(r.customers,hrPayrollCount_)}:{net:hrExchangeInteger_(r.net,hrPayrollMoney_)})};});
 if(JSON.stringify(normalized).length>45000)throw Error('CSV_TIDAK_VALID');return {source,period,rows:normalized};
}
function hrExchangeCompare_(batch){
 const payruns=hrPayrunLatest_().filter(r=>r.PERIODE===batch.period&&(batch.source!=='FINANCE'||['FINALIZED','RELEASED'].includes(r.STATUS))).map(hrPayrunPublic_),byEmployee=new Map(payruns.map(r=>[r.PEGAWAI_ID,r])),covered=new Set();
 const matches=batch.rows.map(row=>{const pay=byEmployee.get(row.employeeId);if(!pay)return {...row,status:'NO_PAYROLL',payrollStatus:null,expected:null};
  covered.add(row.employeeId);const expected=batch.source==='OPERATIONS'?{installations:pay.snapshot.installations,customers:pay.snapshot.customers}:{net:pay.snapshot.net};
  const match=Object.keys(expected).every(k=>row[k]===expected[k]);return {...row,status:match?'MATCH':'DIFFERENT',expected,payrollStatus:pay.STATUS};
 });
 return {rows:matches,counts:{matched:matches.filter(r=>r.status==='MATCH').length,different:matches.filter(r=>r.status==='DIFFERENT').length,noPayroll:matches.filter(r=>r.status==='NO_PAYROLL').length,payrollNotImported:payruns.filter(r=>!covered.has(r.PEGAWAI_ID)).length}};
}
function hrExchangePreview_(p,who){
 const batch=hrExchangeNormalize_(p),previous=hrLeaveLatest_(hrExchangeRows_()).find(r=>r.SOURCE===batch.source&&r.PERIODE===batch.period),revision=previous?Number(previous.REVISI):0,comparison=hrExchangeCompare_(batch);
 const token=hrAuthDigest_(JSON.stringify(['exchange-preview',who.uid,batch,revision,comparison]));
 return {batch,revision,comparison,token};
}
function hrExchangeSave_(p,who){
 const rows=hrExchangeRows_(),fp=hrLeaveFingerprint_(p,who.email,'exchange-save',['source','period','csv','revision','previewToken','reason']),dup=hrLeaveDuplicate_(rows,p,fp);if(dup)return dup;
 const preview=hrExchangePreview_(p,who);if(p.revision!==preview.revision||typeof p.previewToken!=='string'||!hrAuthEqual_(p.previewToken,preview.token))throw Error('PREVIEW_IMPOR_BERUBAH');
 const reason=hrText_(p.reason,300);if(!reason)throw Error('RUJUKAN_IMPOR_WAJIB');
 const previous=hrLeaveLatest_(rows).find(r=>r.SOURCE===preview.batch.source&&r.PERIODE===preview.batch.period);
 return hrLeaveAppend_('HR_PertukaranData',HR_EXCHANGE_HEADERS_,{ID:previous?.ID||Utilities.getUuid(),SOURCE:preview.batch.source,PERIODE:"'"+preview.batch.period,REVISI:preview.revision+1,SNAPSHOT_JSON:JSON.stringify(preview.batch.rows),CATATAN_TINDAKAN:reason},p,who.email,fp);
}
function hrExchangeRead_(p){
 const period=hrPayrunPeriod_(p.period),rows=hrExchangeRows_().filter(r=>r.PERIODE===period);
 return {period,batches:hrLeaveLatest_(rows).map(r=>({source:r.SOURCE,revision:r.REVISI,actor:r.AKTOR,recordedAt:r.DICATAT_PADA,reason:r.CATATAN_TINDAKAN,...hrExchangeCompare_({source:r.SOURCE,period,rows:JSON.parse(r.SNAPSHOT_JSON)})})),history:rows.map(r=>({source:r.SOURCE,revision:r.REVISI,actor:r.AKTOR,recordedAt:r.DICATAT_PADA,reason:r.CATATAN_TINDAKAN})).reverse()};
}
function hrExchangeCSVCell_(v){let s=String(v??'');if(/^[\s]*[=+@\-]|^[\t\r\n]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';}
function hrExchangeExport_(p){
 const period=hrPayrunPeriod_(p.period),records=hrPayrunLatest_().filter(r=>r.PERIODE===period&&['FINALIZED','RELEASED'].includes(r.STATUS)).map(hrPayrunPublic_);
 const headers=['period','nip','name','gross','deductions','net','status'];
 const cells=records.map(r=>[period,r.snapshot.nip,r.snapshot.name,r.snapshot.gross,r.snapshot.deductions,r.snapshot.net,r.STATUS]);
 return {filename:'payroll-final-'+period+'.csv',count:records.length,csv:[headers.join(','),...cells.map(row=>row.map(hrExchangeCSVCell_).join(','))].join('\r\n')};
}
function hrDashboardDispatch_(p){
 const lock=LockService.getScriptLock();lock.waitLock(30000);
 try{
  let who=hrAuthSession_(p.sessionToken);if(!['ADMIN','HR'].includes(who.role))throw Error('ADMIN_REQUIRED');
  hrTxnRecover_();who=hrAuthSession_(p.sessionToken);if(!['ADMIN','HR'].includes(who.role))throw Error('ADMIN_REQUIRED');
  if(p.action==='dashboardRead')return hrDashboardRead_(p,who);
  if(who.role!=='ADMIN')throw Error('ADMIN_REQUIRED');
  if(p.action==='exchangePreview')return hrExchangePreview_(p,who);
  if(p.action==='exchangeSave')return hrExchangeSave_(p,who);
  if(p.action==='exchangeRead')return hrExchangeRead_(p);
  if(p.action==='exchangeExport')return hrExchangeExport_(p);
  throw Error('INVALID_ACTION');
 }finally{lock.releaseLock();}
}
