const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{execFileSync}=require('node:child_process');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'hr-preflight-'));
function files(dir){return fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?files(path.join(dir,e.name)):[path.join(dir,e.name)]);}
function key(file,root){return path.relative(root,file).replace(/\\/g,'/').replace(/\.(gs|js)$/i,'.script');}
try{
 fs.writeFileSync(path.join(temp,'.clasp.json'),JSON.stringify({scriptId:process.env.APPS_SCRIPT_ID,rootDir:'.'}));
 try{execFileSync('clasp',['pull'],{cwd:temp,stdio:['ignore','pipe','pipe']});}catch{throw Error('Tidak dapat membaca proyek Apps Script. Periksa otorisasi dan akses akun; sumber belum dikirim.');}
 const local=path.resolve('apps-script'),localKeys=new Set(files(local).map(f=>key(f,local))),remote=files(temp).filter(f=>!path.basename(f).startsWith('.')&&path.basename(f)!=='appsscript.json'),managed=remote.some(f=>/\.(gs|js)$/.test(f)&&fs.readFileSync(f,'utf8').includes('// BLUECONNECT_HR_MANAGED_V1'));
 const significant=remote.filter(f=>{if(!/\.(gs|js|html)$/.test(f))return true;const content=fs.readFileSync(f,'utf8').replace(/\/\*[\s\S]*?\*\//g,'').replace(/\/\/[^\n]*/g,'').trim();return content&&!/^function\s+myFunction\s*\(\s*\)\s*\{\s*\}\s*;?$/.test(content);});
 if(significant.length&&(!managed||remote.some(f=>!localKeys.has(key(f,temp)))))throw Error('Proyek tujuan memiliki kode yang belum dikelola repository ini. Sinkronisasi dihentikan agar kode lama tidak tertimpa.');
 console.log('Pemeriksaan proyek tujuan berhasil.');
}finally{fs.rmSync(temp,{recursive:true,force:true});}

