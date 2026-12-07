const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{execFileSync}=require('node:child_process');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'hr-preflight-'));
function files(dir){return fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?files(path.join(dir,e.name)):[path.join(dir,e.name)]);}
function key(file,root){return path.relative(root,file).replace(/\\/g,'/').replace(/\.(gs|js)$/i,'.script');}
try{
 fs.writeFileSync(path.join(temp,'.clasp.json'),JSON.stringify({scriptId:process.env.APPS_SCRIPT_ID,rootDir:'.'}));
 try{execFileSync('clasp',['pull'],{cwd:temp,stdio:['ignore','pipe','pipe']});}catch(error){
  const detail=String(error.stdout||'')+' '+String(error.stderr||'');
  let code='HR_SCRIPT_READ_FAILED';
  if(/invalid_grant|invalid_rapt|expired|revoked|invalid credentials|login required|not logged|unauthenticated/i.test(detail)) code='HR_GOOGLE_LOGIN_REQUIRED';
  else if(/insufficient.*scope|ACCESS_TOKEN_SCOPE_INSUFFICIENT|authentication scopes/i.test(detail)) code='HR_GOOGLE_SCOPE_REQUIRED';
  else if(/could not find script|not found|404|invalid.*script.*id/i.test(detail)) code='HR_SCRIPT_NOT_FOUND';
  else if(/script.googleapis.com.*disabled|accessNotConfigured|SERVICE_DISABLED|Apps Script API.*(enabled|disabled)|has not been used/i.test(detail)) code='HR_APPS_SCRIPT_API_DISABLED';
  else if(/permission|forbidden|403|access.*denied|not have.*access/i.test(detail)) code='HR_SCRIPT_ACCESS_DENIED';
  else if(/not found|404|invalid.*script.*id/i.test(detail)) code='HR_SCRIPT_NOT_FOUND';
  else if(/ENOTFOUND|ETIMEDOUT|ECONNRESET|fetch failed/i.test(detail)) code='HR_GOOGLE_NETWORK_ERROR';
  const signals={
    apiDisabled:/script.googleapis.com|Apps Script API|SERVICE_DISABLED|accessNotConfigured/i.test(detail),
    apiEnableInstruction:/enable|disabled|turned off/i.test(detail),
    scopes:/scope/i.test(detail),
    scriptMissing:/could not find script|not found|404/i.test(detail),
    permissionDenied:/permission|forbidden|403|access.*denied/i.test(detail),
    tokenRejected:/invalid_grant|unauthenticated|401/i.test(detail)
  };
  console.log('HR_ACCESS_SIGNALS '+JSON.stringify(signals));
  // Only a fixed diagnostic code is printed, never Google response bodies or identifiers.
  throw Error(code+': Tidak dapat membaca proyek Apps Script; sumber belum dikirim.');
 }
 const local=path.resolve('apps-script'),localKeys=new Set(files(local).map(f=>key(f,local))),remote=files(temp).filter(f=>!path.basename(f).startsWith('.')&&path.basename(f)!=='appsscript.json'),managed=remote.some(f=>/\.(gs|js)$/.test(f)&&fs.readFileSync(f,'utf8').includes('// BLUECONNECT_HR_MANAGED_V1'));
 const significant=remote.filter(f=>{if(!/\.(gs|js|html)$/.test(f))return true;const content=fs.readFileSync(f,'utf8').replace(/\/\*[\s\S]*?\*\//g,'').replace(/\/\/[^\n]*/g,'').trim();return content&&!/^function\s+myFunction\s*\(\s*\)\s*\{\s*\}\s*;?$/.test(content);});
 if(significant.length&&(!managed||remote.some(f=>!localKeys.has(key(f,temp)))))throw Error('Proyek tujuan memiliki kode yang belum dikelola repository ini. Sinkronisasi dihentikan agar kode lama tidak tertimpa.');
 console.log('Pemeriksaan proyek tujuan berhasil.');
}finally{fs.rmSync(temp,{recursive:true,force:true});}

