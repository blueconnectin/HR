const fs=require('node:fs'),crypto=require('node:crypto'),out='web';
fs.mkdirSync(out+'/icons',{recursive:true});
const read=n=>fs.readFileSync('apps-script/'+n+'.html','utf8');
const unwrap=(n,tag)=>read(n).replace(new RegExp('^\\s*<'+tag+'>'),'').replace(new RegExp('</'+tag+'>\\s*$'),'');
const version=bytes=>crypto.createHash('sha256').update(bytes).digest('hex').slice(0,16);
const styles=unwrap('HRStyles','style');
const app=unwrap('HRClient','script')+'\n'+unwrap('HRPayrollClient','script');
const logo=fs.readFileSync('assets/hr-logo.webp');
const logoUrl='icons/hr-logo.webp?v='+version(logo);
const html=read('HRIndex')
 .replace('<base target="_top">','')
 .replace("<?!= hrInclude_('HRStyles'); ?>",'<link rel="stylesheet" href="styles.css?v='+version(styles)+'">')
 .replace("<?!= hrInclude_('HRClient'); ?>",'<script src="app.js?v='+version(app)+'" defer></script>')
 .replace(/icons\/hr-logo\.webp(?:\?v=[^"]+)?/g,logoUrl)
 .replace('</head>','<title>BCI HR</title><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#7439c9"><link rel="icon" href="'+logoUrl+'" type="image/webp"><link rel="manifest" href="manifest.webmanifest"><meta name="apple-mobile-web-app-title" content="BCI HR"></head>');
if(html.includes('<?'))throw Error('Unresolved template');
fs.writeFileSync(out+'/index.html',html);
fs.writeFileSync(out+'/styles.css',styles);
fs.writeFileSync(out+'/app.js',app);
fs.writeFileSync(out+'/icons/hr-logo.webp',logo);
fs.writeFileSync(out+'/manifest.webmanifest',JSON.stringify({name:'BCI HR',short_name:'BCI HR',id:'/',start_url:'/',scope:'/',display:'standalone',background_color:'#f6f3fc',theme_color:'#7439c9',icons:[{src:logoUrl,sizes:'256x256',type:'image/webp',purpose:'any'}]},null,2));
// All HTML/API and other unknown paths retain no-store. Only public static assets
// receive a short cache lifetime, with content-derived versions in the HTML.
const cacheable=['/styles.css','/app.js','/icons/hr-logo.webp'].map(path=>path+'\n  ! Cache-Control\n  Cache-Control: public, max-age=300, must-revalidate\n').join('\n');
fs.writeFileSync(out+'/_headers',`/*
  Cache-Control: no-store
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  X-Frame-Options: DENY
  Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-src 'none'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'

`+cacheable);
console.log('HR frontend built without private connection identifiers.');
