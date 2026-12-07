const fs=require('node:fs'),{execFileSync}=require('node:child_process');
const manifest=JSON.parse(fs.readFileSync('apps-script/appsscript.json','utf8'));
if(manifest.webapp?.access!=='MYSELF'||manifest.webapp?.executeAs!=='USER_ACCESSING')throw Error('Preview HR harus khusus pemilik proyek.');
function clasp(args){try{return JSON.parse(execFileSync('clasp',['--json',...args],{encoding:'utf8',stdio:['ignore','pipe','pipe']}));}catch{throw Error('Deployment HR belum berhasil. Periksa izin deployment Google; ID koneksi tidak dicetak ke log.');}}
const prefix='BCI HR owner preview',list=clasp(['list-deployments']);if(!Array.isArray(list))throw Error('Daftar deployment belum dapat dibaca.');
const matches=list.filter(d=>d.versionNumber&&String(d.description||'').startsWith(prefix));if(!process.env.CLASP_DEPLOYMENT_ID&&matches.length>1)throw Error('Ada beberapa deployment HR. Tentukan CLASP_DEPLOYMENT_ID agar URL yang diperbarui tidak keliru.');
const deployment=process.env.CLASP_DEPLOYMENT_ID||matches[0]?.deploymentId,args=['create-deployment','--description',prefix+' '+String(process.env.GITHUB_SHA||'manual').slice(0,12)];if(deployment)args.push('--deploymentId',deployment);const result=clasp(args);if(!result.deploymentId)throw Error('Deployment belum terkonfirmasi.');console.log('Web App HR '+(deployment?'diperbarui':'dibuat')+' khusus akun Google pemilik proyek.');
