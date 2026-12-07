import { handleHR } from '../functions/api/hr.js';
const json=(error,status)=>Response.json({error},{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
/** Worker + Static Assets entry, sharing the same authenticated API as Pages. */
export async function handleHRWorker(request,env,fetchUpstream=fetch){
 const path=new URL(request.url).pathname;
 if(path==='/api/hr')return handleHR({request,env},fetchUpstream);
 if(path==='/api'||path.startsWith('/api/'))return json('NOT_FOUND',404);
 if(!['GET','HEAD'].includes(request.method))return json('METHOD_NOT_ALLOWED',405);
 if(!env.ASSETS?.fetch)return json('ASSETS_UNAVAILABLE',503);
 return env.ASSETS.fetch(request);
}
export default {fetch(request,env){return handleHRWorker(request,env);}};
