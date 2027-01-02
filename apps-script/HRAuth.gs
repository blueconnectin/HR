/** Independent HR accounts. Password PBKDF2 is computed by the edge, then peppered here. */
const HR_AUTH_HEADERS_=['ID','EMAIL','NAMA','ROLE','AKTIF','SALT','VERIFIER','VERSI_SESI','GAGAL_LOGIN','DIBLOKIR_SAMPAI','DIBUAT_PADA','DIUBAH_PADA'];
function hrAuthSheets_(){
 const ss=hrBook_();let users=ss.getSheetByName('HR_Akun'),sessions=ss.getSheetByName('HR_Sesi');
 if(!users){users=ss.insertSheet('HR_Akun');users.appendRow(HR_AUTH_HEADERS_);users.setFrozenRows(1);}
 if(!sessions){sessions=ss.insertSheet('HR_Sesi');sessions.appendRow(['TOKEN_HASH','USER_ID','VERSI_SESI','BERAKHIR_PADA','DIBUAT_PADA']);sessions.setFrozenRows(1);}
 return {users,sessions};
}
function hrAuthSecret_(){const props=PropertiesService.getScriptProperties();let value=props.getProperty('HR_PASSWORD_PEPPER');if(!value){value=Utilities.getUuid()+Utilities.getUuid();props.setProperty('HR_PASSWORD_PEPPER',value);}return value;}
function hrAuthDigest_(value){return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(String(value),hrAuthSecret_())).replace(/=+$/,'');}
function hrAuthRandom_(){return (Utilities.getUuid()+Utilities.getUuid()).replace(/-/g,'');}
function hrAuthEqual_(a,b){a=String(a);b=String(b);let d=a.length^b.length;for(let i=0;i<Math.max(a.length,b.length);i++)d|=(a.charCodeAt(i)||0)^(b.charCodeAt(i)||0);return d===0;}
function hrAuthEmail_(v){if(typeof v!=='string'||v.length>254||!/^\S+@[^\s@]+\.[^\s@]+$/.test(v.trim()))throw Error('INVALID_EMAIL');const email=v.trim().toLowerCase();if(/^[=+@-]/.test(email))throw Error('INVALID_EMAIL');return email;}
function hrAuthProof_(v){if(typeof v!=='string'||!/^[a-f0-9]{64}$/.test(v))throw Error('INVALID_PASSWORD_PROOF');return v;}
function hrAuthPortalRole_(role){return ['EMPLOYEE','MANAGER','FINANCE'].includes(role);}
function hrAuthPublic_(r){return {id:r[0],email:r[1],name:String(r[2]).replace(/^'/,''),role:r[3],active:r[4]===true||r[4]===1,...(hrAuthPortalRole_(r[3])?{employeeId:String(r[12]||'')}: {})};}
function hrAuthBoundEmployee_(row,rows){
 if(!hrAuthPortalRole_(row[3]))return null;
 const sh=hrBook_().getSheetByName('HR_Akun');if(!sh||JSON.stringify(sh.getRange(1,1,1,sh.getLastColumn()).getValues()[0])!==JSON.stringify(HR_AUTH_HEADERS_.concat(['PEGAWAI_ID'])))throw Error('AUTH_REQUIRED');
 const id=row[12];if(typeof id!=='string'||!/^[-\w]{1,80}$/.test(id)||rows.filter(r=>hrAuthPortalRole_(r[3])&&r[12]===id).length!==1)throw Error('AUTH_REQUIRED');
 const e=hrRows_('HR_Pegawai').find(r=>r.ID===id&&r.AKTIF!==false);if(!e)throw Error('AUTH_REQUIRED');return e;
}
// BCI SSO links are explicit, one-to-one and separate from the financial ledger
// and native accounts. No identity or role is inferred from email similarity.
const HR_PORTAL_HEADERS_=['LINK_ID','PORTAL_UID','HR_USER_ID','ACTIVE','CREATED_AT'];
function hrPortalIdentity_(token){
 if(typeof token!=='string'||token.length>16000||!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token))throw Error('PORTAL_ACCESS_DENIED');
 let response;try{response=UrlFetchApp.fetch('https://mobile.blueconnect.id/api/hr/identity',{method:'get',headers:{Authorization:'Bearer '+token,'X-BCI-Policy-Version':'1','X-BCI-Profile-Version':'1'},muteHttpExceptions:true,followRedirects:false,validateHttpsCertificates:true});}catch{throw Error('PORTAL_UNAVAILABLE');}
 if(response.getResponseCode()===503)throw Error('PORTAL_UNAVAILABLE');
 if(response.getResponseCode()!==200)throw Error('PORTAL_ACCESS_DENIED');
 let d;try{d=JSON.parse(response.getContentText());}catch{throw Error('PORTAL_ACCESS_DENIED');}
 if(!d||d.audience!=='blueconnect-hr'||typeof d.uid!=='string'||!/^[-\w]{1,128}$/.test(d.uid)||/^[-=+@]/.test(d.uid)||typeof d.portalAdmin!=='boolean'||!Number.isInteger(d.expiresAt)||d.expiresAt<=Math.floor(Date.now()/1000))throw Error('PORTAL_ACCESS_DENIED');
 return d;
}
function hrPortalLinks_(create=false){
 const ss=hrBook_();let sheet=ss.getSheetByName('Portal_HR_Links');
 if(!sheet){if(!create)return {sheet:null,rows:[]};sheet=ss.insertSheet('Portal_HR_Links');sheet.appendRow(HR_PORTAL_HEADERS_);sheet.setFrozenRows(1);}
 const values=sheet.getDataRange().getValues(),headers=values[0]||[];
 if(JSON.stringify(headers)!==JSON.stringify(HR_PORTAL_HEADERS_))throw Error('HR_SCHEMA_CONFLICT');
 return {sheet,rows:values.slice(1)};
}
function hrPortalRole_(u,identity){
 if(!u||!hrAuthPublic_(u).active||!['ADMIN','HR','EMPLOYEE','MANAGER','FINANCE'].includes(u[3])||(u[3]==='ADMIN'&&!identity.portalAdmin)||(identity.requiredRole!==undefined&&identity.requiredRole!==u[3]))throw Error('PORTAL_ACCESS_DENIED');
}
function hrAuthPasswordUser_(sh,rows,x,now){
 const email=hrAuthEmail_(x.email),u=rows.find(r=>r[1]===email),cache=CacheService.getScriptCache(),key='hr-login-'+hrAuthDigest_(email),attempts=Number(cache.get(key)||0);
 if(attempts>=10||u&&Number(u[9])>now)throw Error('TOO_MANY_ATTEMPTS');
 const proof=hrAuthProof_(x.proof),valid=u&&hrAuthPublic_(u).active&&hrAuthEqual_(u[6],hrAuthDigest_('password:'+proof));
 if(!valid){cache.put(key,String(attempts+1),900);if(u){u[8]=Number(u[8]||0)+1;if(u[8]>=10){u[9]=now+900000;u[8]=0;}sh.users.getRange(rows.indexOf(u)+2,9,1,2).setValues([[u[8],u[9]]]);}throw Error('INVALID_CREDENTIALS');}
 if(hrAuthPortalRole_(u[3]))hrAuthBoundEmployee_(u,rows);
 sh.users.getRange(rows.indexOf(u)+2,9,1,2).setValues([[0,0]]);cache.remove(key);return u;
}
function hrAuthIssue_(sh,u,now,linkId='',snapshot=null){
 // Caller holds the script lock; one pre-append snapshot covers schema and expiry cleanup.
 const all=snapshot||sh.sessions.getDataRange().getValues();
 const token=hrAuthRandom_(),row=[hrAuthDigest_('session:'+token),u[0],u[7],now+28800000,new Date()];
 if(linkId){
  const headers=all[0]||[];
  if(headers[5]&&headers[5]!=='PORTAL_LINK_ID')throw Error('HR_SCHEMA_CONFLICT');
  if(!headers[5])sh.sessions.getRange(1,6,1,1).setValues([['PORTAL_LINK_ID']]);
  row.push(linkId);
 }
 sh.sessions.appendRow(row);
 for(let i=all.length-1;i>=1;i--)if(Number(all[i][3])<=now)sh.sessions.deleteRow(i+1);
 hrAuthAudit_(u[0],linkId?'LOGIN_HR_BCI':'LOGIN_HR',u[0]);
 return {user:hrAuthPublic_(u),sessionToken:token};
}
// Explicit new-profile intent comes only from the verified BCI identity response.
function hrProvisionProfile_(sh,rows,identity,now){
 const grant=identity.profileProvision;
 if(!grant||typeof grant.grantId!=='string'||!/^[-a-f0-9]{36}$/.test(grant.grantId)||!["HR", "EMPLOYEE", "MANAGER", "FINANCE"].includes(grant.role)||grant.role!==identity.requiredRole||identity.expiresAt<=Math.floor(now/1000))throw Error('PORTAL_LINK_REQUIRED');
 const email=hrAuthEmail_(grant.email),name=String(grant.name||'').trim(),id='HRU-BCI-'+grant.grantId;
 if(!name||name.length>100||/^[=+@-]/.test(email)||/[\r\n\x00-\x1f]/.test(name))throw Error('PORTAL_LINK_REQUIRED');
 const marker=hrAuthDigest_('portal-provision:'+grant.grantId+':'+identity.uid);
 const links=hrPortalLinks_();
 // Do not resurrect revoked links or silently take over an existing native record.
 if(links.rows.some(r=>r[1]===identity.uid||r[2]===id))throw Error('PORTAL_LINK_REQUIRED');
 const matches=rows.filter(r=>r[0]===id||String(r[1]||'').trim().toLowerCase()===email);
 if(matches.length>1)throw Error('PORTAL_LINK_CONFLICT');
 const existing=matches[0];
 if(existing&&(existing[0]!==id||existing[1]!==email||existing[3]!==grant.role||!hrAuthPublic_(existing).active||!hrAuthEqual_(existing[6],marker)))throw Error('PORTAL_LINK_REQUIRED');

 let employeeId='';
 if(hrAuthPortalRole_(grant.role)){
  if(typeof grant.nip!=='string'||!/^BCI-\d{4}-\d{4}$/.test(grant.nip))throw Error('PORTAL_LINK_REQUIRED');
  const matches=hrRows_('HR_Pegawai').filter(e=>e.NIP===grant.nip&&String(e.EMAIL||'').trim().toLowerCase()===email&&(e.AKTIF===true||e.AKTIF===1));
  if(matches.length!==1||!/^[-\w]{1,80}$/.test(matches[0].ID))throw Error('PORTAL_LINK_REQUIRED');
  employeeId=matches[0].ID;
  if(rows.some(r=>r!==existing&&hrAuthPortalRole_(r[3])&&r[12]===employeeId)||existing&&existing[12]!==employeeId)throw Error('PORTAL_LINK_REQUIRED');
  hrEnsureColumns_('HR_Akun',HR_AUTH_HEADERS_,['PEGAWAI_ID']);
 }else if(grant.nip)throw Error('PORTAL_LINK_REQUIRED');
 const header=sh.users.getDataRange().getValues()[0]||[];
 if(HR_AUTH_HEADERS_.some((h,i)=>header[i]!==h))throw Error('PORTAL_LINK_CONFLICT');
 let u=existing;
 if(!u){u=[id,email,"'"+name,grant.role,true,hrAuthRandom_(),marker,1,0,0,new Date(),new Date(),...(hrAuthPortalRole_(grant.role)?[employeeId]:[])];sh.users.appendRow(u);rows.push(u);}
 hrPortalRole_(u,identity);
 if(hrAuthPortalRole_(u[3]))hrAuthBoundEmployee_(u,rows);
 const binding=['LINK-'+Utilities.getUuid(),identity.uid,id,true,new Date()];
 hrPortalLinks_(true).sheet.appendRow(binding);
 hrAuthAudit_(id,'PROVISION_BCI_PROFILE',id);
 return {u,binding};
}
function hrPortalExchange_(sh,rows,x,identity,now,link,sessionToken){
 if(identity.expiresAt<=Math.floor(now/1000))throw Error('PORTAL_ACCESS_DENIED');
 let active=hrPortalLinks_().rows.filter(r=>r[3]===true);
 let uidMatches=active.filter(r=>r[1]===identity.uid),u,binding;
 if(uidMatches.length>1)throw Error('PORTAL_LINK_CONFLICT');
 if(link){
  if(x.confirmed!==true)throw Error('PORTAL_CONFIRM_REQUIRED');
  u=hrAuthPasswordUser_(sh,rows,x,now);hrPortalRole_(u,identity);
  if(rows.filter(r=>r[0]===u[0]).length!==1||rows.filter(r=>r[1]===u[1]).length!==1)throw Error('PORTAL_LINK_CONFLICT');
  const nativeMatches=active.filter(r=>r[2]===u[0]);
  if(nativeMatches.length>1||uidMatches.length&&uidMatches[0][2]!==u[0]||nativeMatches.length&&nativeMatches[0][1]!==identity.uid)throw Error('PORTAL_LINK_CONFLICT');
  binding=uidMatches[0];
  if(!binding){binding=['LINK-'+Utilities.getUuid(),identity.uid,u[0],true,new Date()];hrPortalLinks_(true).sheet.appendRow(binding);hrAuthAudit_(u[0],'LINK_HR_BCI',u[0]);}
 }else{
  binding=uidMatches[0];if(!binding){const prepared=hrProvisionProfile_(sh,rows,identity,now);u=prepared.u;binding=prepared.binding;active.push(binding);}
  const sameNative=active.filter(r=>r[2]===binding[2]);if(sameNative.length!==1)throw Error('PORTAL_LINK_CONFLICT');
  const matches=rows.filter(r=>r[0]===binding[2]);if(matches.length!==1)throw Error('PORTAL_ACCESS_DENIED');u=matches[0];hrPortalRole_(u,identity);
 }
 if(hrAuthPortalRole_(u[3]))hrAuthBoundEmployee_(u,rows);
 // A fresh, server-verified BCI identity and the exact active native binding
 // are required even when reusing the browser's existing HttpOnly session.
 // Never reuse standalone sessions, another account's session or a stale revision.
 let snapshot=null;
 if(!link&&typeof sessionToken==='string'&&/^[a-f0-9]{64}$/.test(sessionToken)){
  snapshot=sh.sessions.getDataRange().getValues();
  const hash=hrAuthDigest_('session:'+sessionToken),matches=snapshot.slice(1).filter(r=>hrAuthEqual_(r[0],hash));
  if(matches.length===1){
   const session=matches[0],remaining=Math.floor((Number(session[3])-now)/1000);
   if(session[1]===u[0]&&Number(session[2])===Number(u[7])&&session[5]===binding[0]&&remaining>=300&&remaining<=28800){
    return {user:hrAuthPublic_(u),sessionToken,sessionAge:remaining};
   }
  }
 }
 return hrAuthIssue_(sh,u,now,binding[0],snapshot);
}
function hrAuthSession_(token,context){
 if(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token))throw Error('AUTH_REQUIRED');
 const sh=hrAuthSheets_(),hash=hrAuthDigest_('session:'+token),now=Date.now();
 const s=sh.sessions.getDataRange().getValues().slice(1).find(r=>hrAuthEqual_(r[0],hash)&&Number(r[3])>now);if(!s)throw Error('AUTH_REQUIRED');
 const rows=sh.users.getDataRange().getValues().slice(1),u=rows.find(r=>r[0]===s[1]);if(!u||!hrAuthPublic_(u).active||Number(u[7])!==Number(s[2]))throw Error('AUTH_REQUIRED');
 if(s[5]){const matches=hrPortalLinks_().rows.filter(r=>r[0]===s[5]&&r[2]===u[0]&&r[3]===true);if(matches.length!==1)throw Error('AUTH_REQUIRED');}
 const employee=hrAuthPortalRole_(u[3])?hrAuthBoundEmployee_(u,rows):null;if(context)context.employee=employee;return {...hrAuthPublic_(u),uid:u[0],admin:u[3]==='ADMIN'};
}
function hrAuthAudit_(who,action,target){const audit=hrBook_().getSheetByName('HR_Audit');if(audit)audit.appendRow([new Date(),who,action,target]);}
function hrAuthDispatch_(p){
 const portalAction=['authPortalLogin','authPortalLink'].includes(p.action);
 const identity=portalAction?hrPortalIdentity_(p.record?.portalToken):null;
 const lock=LockService.getScriptLock();lock.waitLock(20000);
 try{
  const sh=hrAuthSheets_(),rows=sh.users.getDataRange().getValues().slice(1),x=p.record||{},action=p.action,now=Date.now();hrAuthSecret_();
  if(action==='authConfig')return {method:'password',setupRequired:rows.length===0};
  if(action==='authChallenge'){
   const email=hrAuthEmail_(x.email),u=rows.find(r=>r[1]===email);
   return {salt:u?u[5]:hrAuthRandom_(),iterations:100000};
  }
  if(action==='authSetup'){
   if(rows.length)throw Error('ADMIN_ALREADY_CONFIGURED');
   const props=PropertiesService.getScriptProperties(),code=props.getProperty('HR_SETUP_HASH'),expiry=Number(props.getProperty('HR_SETUP_EXPIRES'));
   const cache=CacheService.getScriptCache(),key='hr-setup-attempts',attempts=Number(cache.get(key)||0);if(attempts>=10)throw Error('TOO_MANY_ATTEMPTS');cache.put(key,String(attempts+1),900);
   if(!code||expiry<now||typeof x.code!=='string'||!hrAuthEqual_(code,hrAuthDigest_('setup:'+x.code.trim())))throw Error('SETUP_CODE_INVALID');
   const email=hrAuthEmail_(x.email),salt=String(x.salt||'');if(!/^[a-f0-9]{64}$/.test(salt))throw Error('INVALID_PASSWORD_PROOF');
   const id='HRU-'+Utilities.getUuid(),name=String(x.name||'Admin HR').trim().slice(0,100);
   sh.users.appendRow([id,email,"'"+name,'ADMIN',true,salt,hrAuthDigest_('password:'+hrAuthProof_(x.proof)),1,0,0,new Date(),new Date()]);
   props.deleteProperty('HR_SETUP_HASH');props.deleteProperty('HR_SETUP_EXPIRES');hrAuthAudit_(id,'SETUP_HR_ADMIN',id);return {configured:true};
  }
  if(action==='authLogin')return hrAuthIssue_(sh,hrAuthPasswordUser_(sh,rows,x,now),now);
  if(portalAction)return hrPortalExchange_(sh,rows,x,identity,now,action==='authPortalLink',p.sessionToken);
  if(action==='authPortalLogout'){
   if(typeof p.sessionToken!=='string'||!/^[a-f0-9]{64}$/.test(p.sessionToken))return {signedOut:false};
   const values=sh.sessions.getDataRange().getValues(),hash=hrAuthDigest_('session:'+p.sessionToken);let closed=false;
   for(let i=values.length-1;i>=1;i--)if(values[i][5]&&hrAuthEqual_(values[i][0],hash)){sh.sessions.deleteRow(i+1);closed=true;}
   return {signedOut:closed};
  }
  const who=hrAuthSession_(p.sessionToken);
  if(action==='authMe')return {user:who};
  if(action==='authLogout'){
   const values=sh.sessions.getDataRange().getValues(),hash=hrAuthDigest_('session:'+p.sessionToken);for(let i=values.length-1;i>=1;i--)if(hrAuthEqual_(values[i][0],hash))sh.sessions.deleteRow(i+1);return {signedOut:true};
  }
  if(who.role!=='ADMIN')throw Error('ADMIN_REQUIRED');
  if(action==='authUsers'){const links=hrPortalLinks_().rows;return {users:rows.map(r=>({...hrAuthPublic_(r),portalLinked:links.some(l=>l[2]===r[0]&&l[3]===true)}))};}
  if(action==='authPortalRevoke'){
   if(x.confirmed!==true)throw Error('PORTAL_CONFIRM_REQUIRED');
   if(!rows.some(r=>r[0]===x.id))throw Error('ACCOUNT_NOT_FOUND');
   const links=hrPortalLinks_();let changed=false;
   for(let i=0;i<links.rows.length;i++)if(links.rows[i][2]===x.id&&links.rows[i][3]===true){links.sheet.getRange(i+2,4,1,1).setValues([[false]]);changed=true;}
   if(changed)hrAuthAudit_(who.uid,'UNLINK_HR_BCI',x.id);return {updated:changed};
  }
  if(action==='authCreateUser'){
   const email=hrAuthEmail_(x.email),name=String(x.name||'').trim(),salt=String(x.salt||'');if(!name||name.length>100||!['ADMIN','HR','EMPLOYEE','MANAGER','FINANCE'].includes(x.role)||!/^[a-f0-9]{64}$/.test(salt))throw Error('INVALID_ACCOUNT');
   if(rows.some(r=>r[1]===email))throw Error('EMAIL_EXISTS');const id='HRU-'+Utilities.getUuid();
   let employeeId='';if(hrAuthPortalRole_(x.role)){
    employeeId=x.employeeId;const e=hrRows_('HR_Pegawai').find(e=>e.ID===employeeId&&e.AKTIF!==false);if(typeof employeeId!=='string'||!e)throw Error('PEGAWAI_TIDAK_DITEMUKAN');
    if(rows.some(r=>hrAuthPortalRole_(r[3])&&r[12]===employeeId))throw Error('AKUN_PEGAWAI_SUDAH_ADA');
    hrEnsureColumns_('HR_Akun',HR_AUTH_HEADERS_,['PEGAWAI_ID']);
   }else if(x.employeeId)throw Error('INVALID_ACCOUNT');
   sh.users.appendRow([id,email,"'"+name,x.role,true,salt,hrAuthDigest_('password:'+hrAuthProof_(x.proof)),1,0,0,new Date(),new Date(),...(hrAuthPortalRole_(x.role)?[employeeId]:[])]);hrAuthAudit_(who.uid,'CREATE_HR_ACCOUNT',id);return {id};
  }
  const user=rows.find(r=>r[0]===x.id);if(!user)throw Error('ACCOUNT_NOT_FOUND');const index=rows.indexOf(user)+2;
  if(action==='authPortalRole'){
   if(!hrAuthPortalRole_(user[3])||!hrAuthPortalRole_(x.role))throw Error('INVALID_ACCOUNT');
   hrAuthBoundEmployee_(user,rows);if(user[3]===x.role)return {updated:true};
   user[3]=x.role;user[7]=Number(user[7])+1;user[11]=new Date();sh.users.getRange(index,4,1,9).setValues([user.slice(3,12)]);hrAuthAudit_(who.uid,'CHANGE_PORTAL_ROLE',user[0]);return {updated:true};
  }
  if(action==='authPassword'){
   if(!/^[a-f0-9]{64}$/.test(String(x.salt||'')))throw Error('INVALID_PASSWORD_PROOF');
   user[5]=x.salt;user[6]=hrAuthDigest_('password:'+hrAuthProof_(x.proof));user[7]=Number(user[7])+1;user[8]=0;user[9]=0;user[11]=new Date();sh.users.getRange(index,6,1,7).setValues([user.slice(5,12)]);hrAuthAudit_(who.uid,'RESET_HR_PASSWORD',user[0]);return {updated:true};
  }
  if(action==='authSetActive'){
   if(typeof x.active!=='boolean')throw Error('INVALID_ACCOUNT');if(x.active&&hrAuthPortalRole_(user[3]))hrAuthBoundEmployee_(user,rows);if(user[0]===who.uid&&!x.active)throw Error('CANNOT_DISABLE_SELF');
   if(!x.active&&user[3]==='ADMIN'&&rows.filter(r=>r[3]==='ADMIN'&&hrAuthPublic_(r).active).length<=1)throw Error('LAST_ADMIN_REQUIRED');
   user[4]=x.active;user[7]=Number(user[7])+1;user[11]=new Date();sh.users.getRange(index,5,1,8).setValues([user.slice(4,12)]);hrAuthAudit_(who.uid,x.active?'ENABLE_HR_ACCOUNT':'DISABLE_HR_ACCOUNT',user[0]);return {updated:true};
  }
  throw Error('INVALID_ACTION');
 }finally{lock.releaseLock();}
}
/** Run once in the Apps Script editor as the owner; never exposes credentials publicly. */
function prepareHRAdminSetup(){
 hrOwner_();setupHR();
 const lock=LockService.getScriptLock();lock.waitLock(20000);try{
  if(hrAuthSheets_().users.getLastRow()>1)throw Error('ADMIN_ALREADY_CONFIGURED');
  const code=hrAuthRandom_(),props=PropertiesService.getScriptProperties();props.setProperty('HR_SETUP_HASH',hrAuthDigest_('setup:'+code));props.setProperty('HR_SETUP_EXPIRES',String(Date.now()+900000));
  console.log('Kode penyiapan admin HR (berlaku 15 menit): '+code);
 }finally{lock.releaseLock();}
}


/** Owner-only, read-only diagnostic for the deployed central identity callback.
 * Sends only a synthetic invalid token; no account or employee data. */
function testHRPortalConnection(){
 hrOwner_();
 ScriptApp.requireScopes(ScriptApp.AuthMode.FULL,['https://www.googleapis.com/auth/script.external_request']);
 try{
  const response=UrlFetchApp.fetch('https://mobile.blueconnect.id/api/hr/identity',{method:'get',headers:{Authorization:'Bearer a.b.c'},muteHttpExceptions:true,followRedirects:false,validateHttpsCertificates:true});
  const status=response.getResponseCode();
  console.log('HR portal callback HTTP '+status+'; expected anonymous denial 401/403.');
  if(![401,403].includes(status))throw Error('HR_PORTAL_CALLBACK_UNEXPECTED');
 }catch(err){
  const detail=String(err.message||err);
  if(/permission|authorization|scope|izin|otorisasi/i.test(detail))throw Error('HR_PORTAL_EXTERNAL_REQUEST_PERMISSION_REQUIRED');
  if(detail==='HR_PORTAL_CALLBACK_UNEXPECTED')throw err;
  throw Error('HR_PORTAL_CALLBACK_NETWORK_ERROR');
 }
}
