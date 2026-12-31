const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{execFileSync}=require('node:child_process'),crypto=require('node:crypto');
test('HR build fingerprints public assets and caches only explicit static paths',()=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'hr-cache-'));
 const source=path.resolve(__dirname,'..');
 try{
  fs.cpSync(path.join(source,'apps-script'),path.join(tmp,'apps-script'),{recursive:true});fs.cpSync(path.join(source,'assets'),path.join(tmp,'assets'),{recursive:true});
  const build=()=>execFileSync(process.execPath,[path.join(source,'scripts/build-frontend.cjs')],{cwd:tmp});
  const read=p=>fs.readFileSync(path.join(tmp,'web',p),'utf8');
  const fingerprint=p=>crypto.createHash('sha256').update(fs.readFileSync(path.join(tmp,'web',p))).digest('hex').slice(0,16);
  build();const html=read('index.html'),headers=read('_headers');
  for(const file of ['app.js','styles.css','icons/hr-logo.webp'])assert.ok(html.includes(file+'?v='+fingerprint(file)));
  assert.ok(JSON.parse(read('manifest.webmanifest')).icons[0].src.includes(fingerprint('icons/hr-logo.webp')));
  const blocks=headers.trim().split(/\n\n+/);
  assert.match(blocks[0],/^\/\*\n  Cache-Control: no-store\n/);
  assert.match(blocks[0],/Content-Security-Policy:.*frame-ancestors 'none'/);
  assert.deepEqual(blocks.slice(1).map(b=>b.split('\n')[0]).sort(),['/app.js','/icons/hr-logo.webp','/styles.css']);
  for(const b of blocks.slice(1))assert.match(b,/\n  ! Cache-Control\n  Cache-Control: public, max-age=300, must-revalidate$/);
  const original=fingerprint('app.js'),style=fingerprint('styles.css');
  const payroll=path.join(tmp,'apps-script','HRPayrollClient.html');
  fs.writeFileSync(payroll,fs.readFileSync(payroll,'utf8').replace('</script>','\n// content changed\n</script>'));
  build();assert.notEqual(fingerprint('app.js'),original);assert.equal(fingerprint('styles.css'),style);assert.ok(read('index.html').includes('app.js?v='+fingerprint('app.js')));
 }finally{fs.rmSync(tmp,{recursive:true,force:true});}
});
