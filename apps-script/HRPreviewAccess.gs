// Owner-issued preview codes are a fallback when Apps Script omits active user email.
function hrPreviewHash_(value){return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,value));}
function prepareHRPreviewAccess(){
 hrOwner_();const lock=LockService.getScriptLock();lock.waitLock(30000);
 try{const props=PropertiesService.getScriptProperties(),code=Utilities.getUuid().replace(/-/g,'')+Utilities.getUuid().replace(/-/g,'');props.setProperty('HR_PREVIEW_CODE',JSON.stringify({hash:hrPreviewHash_(code),owner:Session.getActiveUser().getEmail(),expires:Date.now()+15*60000,attempts:0}));console.log('Kode akses preview HR (berlaku 15 menit, sekali pakai): '+code);}finally{lock.releaseLock();}
}
function hrClaimPreview(code){
 if(typeof code!=='string'||!/^[a-f0-9]{64}$/.test(code))throw Error('KODE_PREVIEW_TIDAK_VALID');
 const lock=LockService.getScriptLock();lock.waitLock(30000);
 try{const props=PropertiesService.getScriptProperties(),raw=props.getProperty('HR_PREVIEW_CODE');if(!raw)throw Error('BUAT_KODE_PREVIEW_BARU');const record=JSON.parse(raw);if(record.expires<Date.now()||record.attempts>=10){props.deleteProperty('HR_PREVIEW_CODE');throw Error('BUAT_KODE_PREVIEW_BARU');}if(hrPreviewHash_(code)!==record.hash){record.attempts++;props.setProperty('HR_PREVIEW_CODE',JSON.stringify(record));throw Error('KODE_PREVIEW_TIDAK_VALID');}const token=Utilities.getUuid().replace(/-/g,'')+Utilities.getUuid().replace(/-/g,'');CacheService.getScriptCache().put('HR_PREVIEW_'+hrPreviewHash_(token),JSON.stringify({owner:record.owner,expires:Date.now()+4*3600000}),14400);props.deleteProperty('HR_PREVIEW_CODE');return {token};}finally{lock.releaseLock();}
}
function hrPreviewAuthorize_(token){
 const active=Session.getActiveUser().getEmail(),effective=Session.getEffectiveUser().getEmail();if(active&&active===effective)return active;
 if(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token))throw Error('HR_PREVIEW_ACCESS_REQUIRED');const raw=CacheService.getScriptCache().get('HR_PREVIEW_'+hrPreviewHash_(token));if(!raw)throw Error('HR_PREVIEW_ACCESS_REQUIRED');const session=JSON.parse(raw);if(session.expires<Date.now()||!session.owner)throw Error('HR_PREVIEW_ACCESS_REQUIRED');return session.owner;
}
