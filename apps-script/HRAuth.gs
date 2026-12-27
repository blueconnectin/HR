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
function hrAuthSession_(token){
 if(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token))throw Error('AUTH_REQUIRED');
 const sh=hrAuthSheets_(),hash=hrAuthDigest_('session:'+token),now=Date.now();
 const s=sh.sessions.getDataRange().getValues().slice(1).find(r=>hrAuthEqual_(r[0],hash)&&Number(r[3])>now);if(!s)throw Error('AUTH_REQUIRED');
 const rows=sh.users.getDataRange().getValues().slice(1),u=rows.find(r=>r[0]===s[1]);if(!u||!hrAuthPublic_(u).active||Number(u[7])!==Number(s[2]))throw Error('AUTH_REQUIRED');
 if(hrAuthPortalRole_(u[3]))hrAuthBoundEmployee_(u,rows);return {...hrAuthPublic_(u),uid:u[0],admin:u[3]==='ADMIN'};
}
function hrAuthAudit_(who,action,target){const audit=hrBook_().getSheetByName('HR_Audit');if(audit)audit.appendRow([new Date(),who,action,target]);}
function hrAuthDispatch_(p){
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
  if(action==='authLogin'){
   const email=hrAuthEmail_(x.email),u=rows.find(r=>r[1]===email),cache=CacheService.getScriptCache(),key='hr-login-'+hrAuthDigest_(email),attempts=Number(cache.get(key)||0);
   if(attempts>=10||u&&Number(u[9])>now)throw Error('TOO_MANY_ATTEMPTS');
   const proof=hrAuthProof_(x.proof),valid=u&&hrAuthPublic_(u).active&&hrAuthEqual_(u[6],hrAuthDigest_('password:'+proof));
   if(!valid){cache.put(key,String(attempts+1),900);if(u){u[8]=Number(u[8]||0)+1;if(u[8]>=10){u[9]=now+900000;u[8]=0;}sh.users.getRange(rows.indexOf(u)+2,9,1,2).setValues([[u[8],u[9]]]);}throw Error('INVALID_CREDENTIALS');}
   if(hrAuthPortalRole_(u[3]))hrAuthBoundEmployee_(u,rows);
   sh.users.getRange(rows.indexOf(u)+2,9,1,2).setValues([[0,0]]);cache.remove(key);
   const token=hrAuthRandom_();sh.sessions.appendRow([hrAuthDigest_('session:'+token),u[0],u[7],now+28800000,new Date()]);
   const all=sh.sessions.getDataRange().getValues();for(let i=all.length-1;i>=1;i--)if(Number(all[i][3])<=now)sh.sessions.deleteRow(i+1);
   hrAuthAudit_(u[0],'LOGIN_HR',u[0]);return {user:hrAuthPublic_(u),sessionToken:token};
  }
  const who=hrAuthSession_(p.sessionToken);
  if(action==='authMe')return {user:who};
  if(action==='authLogout'){
   const values=sh.sessions.getDataRange().getValues(),hash=hrAuthDigest_('session:'+p.sessionToken);for(let i=values.length-1;i>=1;i--)if(hrAuthEqual_(values[i][0],hash))sh.sessions.deleteRow(i+1);return {signedOut:true};
  }
  if(who.role!=='ADMIN')throw Error('ADMIN_REQUIRED');
  if(action==='authUsers')return {users:rows.map(hrAuthPublic_)};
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

