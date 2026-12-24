import http from 'node:http';
import fs from 'node:fs/promises';
import fssync from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import 'dotenv/config';

const HERE=path.dirname(fileURLToPath(import.meta.url));
const ROOT=path.resolve(HERE,'../..');
const ADMIN_DIR=path.resolve(HERE,'..');
const PUBLIC=path.join(ADMIN_DIR,'public');
const DATA=path.join(ADMIN_DIR,'private-data');
const ADMINS_FILE=path.join(DATA,'admins.json');
const PORT=Number(process.env.PORT||4173);
const HOST=process.env.HOST||'127.0.0.1';
const sessions=new Map();
const attempts=new Map();
const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.webmanifest':'application/manifest+json','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.svg':'image/svg+xml','.ico':'image/x-icon'};
const send=(res,status,data,headers={})=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',...headers});res.end(JSON.stringify(data));};
const random=(n=24)=>crypto.randomBytes(n).toString('base64url');
const hashPassword=async p=>{const salt=crypto.randomBytes(16).toString('hex');const derived=await new Promise((ok,fail)=>crypto.scrypt(p,salt,64,(e,d)=>e?fail(e):ok(d)));return {salt,hash:derived.toString('hex')};};
const verifyPassword=async(p,rec)=>{const d=await new Promise((ok,fail)=>crypto.scrypt(p,rec.salt,64,(e,v)=>e?fail(e):ok(v)));return crypto.timingSafeEqual(d,Buffer.from(rec.hash,'hex'));};
function validateUsername(value){
 const username=String(value||'').trim();
 if(!/^[A-Za-z0-9_.-]{3,32}$/.test(username))return 'Usernames must be 3-32 characters and use letters, numbers, dots, underscores or hyphens.';
 return '';
}
function validatePassword(value){
 const password=String(value||'');
 if(password.length<12)return 'Passwords must contain at least 12 characters.';
 if(!/[a-z]/.test(password)||!/[A-Z]/.test(password)||!/[0-9]/.test(password)||!/[!@#$%^&*?+\-_]/.test(password))return 'Passwords must include uppercase, lowercase, numbers and symbols.';
 return '';
}
async function readAdmins(){try{return JSON.parse(await fs.readFile(ADMINS_FILE,'utf8'));}catch{return {admins:[],audit:[]};}}
async function writeAdmins(d){await fs.mkdir(DATA,{recursive:true,mode:0o700});await fs.writeFile(ADMINS_FILE,JSON.stringify(d,null,2),{mode:0o600});}
function cookie(req){return (req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('krcs_session='))?.slice(13);}
function auth(req){const s=sessions.get(cookie(req));return s&&s.expires>Date.now()?s:null;}
async function body(req,limit=12*1024*1024){let a=[];let n=0;for await(const c of req){n+=c.length;if(n>limit)throw Error('Request too large');a.push(c);}return Buffer.concat(a);}
async function json(req){return JSON.parse((await body(req,2*1024*1024)).toString('utf8')||'{}');}
function safePage(name){return typeof name==='string'&&/^[a-z0-9][a-z0-9-]*\.html$/i.test(name)&&fssync.existsSync(path.join(ROOT,name));}
function audit(d,who,action,detail=''){d.audit=(d.audit||[]).slice(-499);d.audit.push({at:new Date().toISOString(),by:who,action,detail});}
function makeUsername(){return ['Harbor','Summit','Cedar','Falcon','Orbit','Amber','Pacific','Quartz'][crypto.randomInt(8)]+crypto.randomInt(1000,9999);}
function makePassword(){const chars='ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*+-_';let out='';for(let i=0;i<22;i++)out+=chars[crypto.randomInt(chars.length)];return out+'aA7!';}
function getCookieOpts(req){return `Path=/; HttpOnly; SameSite=Strict${(req.socket.encrypted||req.headers['x-forwarded-proto']==='https')?'; Secure':''}`;}
async function githubCommit(filePath,content,message){
 const token=process.env.GITHUB_TOKEN,owner=process.env.GITHUB_OWNER||'marketplace-pg',repo=process.env.GITHUB_REPO||'krcs',branch=process.env.GITHUB_BRANCH||'main';
 if(!token)throw Error('GitHub publishing is not configured. Set GITHUB_TOKEN on the backend only.');
 const api=`https://api.github.com/repos/${owner}/${repo}/contents/${filePath}`;
 const headers={'Authorization':`Bearer ${token}`,'Accept':'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','User-Agent':'KRCS-Admin'};
 let sha;const old=await fetch(api,{headers});if(old.ok){sha=(await old.json()).sha;}else if(old.status!==404)throw Error(`GitHub lookup failed (${old.status})`);
 const payload={message,content:Buffer.from(content).toString('base64'),branch,...(sha?{sha}:{})};
 const r=await fetch(api,{method:'PUT',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify(payload)});
 if(!r.ok){const t=await r.text();throw Error(`GitHub commit failed (${r.status}): ${t.slice(0,300)}`);}return (await r.json()).content?.html_url;
}
async function route(req,res){
 const url=new URL(req.url,`http://${req.headers.host||'localhost'}`);const p=url.pathname;
 if(req.method==='GET'&&p==='/api/status'){const d=await readAdmins();return send(res,200,{initialized:d.admins.length===2,adminCount:d.admins.length,githubConfigured:!!process.env.GITHUB_TOKEN});}
 if(req.method==='POST'&&p==='/api/setup'){
  const d=await readAdmins();if(d.admins.length) return send(res,409,{error:'Initial setup has already been completed.'});
  const b=await json(req);if(!process.env.KRCS_SETUP_KEY||b.setupKey!==process.env.KRCS_SETUP_KEY)return send(res,403,{error:'Invalid setup key.'});
  const first={username:String(b.username1||'').trim(),password:String(b.password1||'')};
  const second={username:String(b.username2||'').trim(),password:String(b.password2||'')};
  const usernameError=validateUsername(first.username)||validateUsername(second.username);
  if(usernameError)return send(res,400,{error:usernameError});
  if(first.username.toLowerCase()===second.username.toLowerCase())return send(res,400,{error:'The two administrator usernames must be unique.'});
  const passwordError=validatePassword(first.password)||validatePassword(second.password);
  if(passwordError)return send(res,400,{error:passwordError});
  const accounts=[first,second];
  const creds=[];
  for(let i=0;i<accounts.length;i++){
   const record=await hashPassword(accounts[i].password);
   d.admins.push({id:random(10),username:accounts[i].username,...record,role:i===0?'owner':'administrator',createdAt:new Date().toISOString()});
   creds.push({username:accounts[i].username,password:accounts[i].password});
  }
  audit(d,'system','initial_setup','Two administrator accounts generated');await writeAdmins(d);return send(res,201,{message:'Two administrator accounts created. Save these credentials securely; they are shown only once.',credentials:creds});
 }
 if(req.method==='POST'&&p==='/api/login'){
  const ip=req.socket.remoteAddress||'unknown',now=Date.now(),a=attempts.get(ip)||{count:0,until:0};if(a.until>now)return send(res,429,{error:'Too many login attempts. Try again later.'});
  const b=await json(req),d=await readAdmins(),user=d.admins.find(x=>x.username.toLowerCase()===String(b.username||'').toLowerCase());
  if(!user||!await verifyPassword(String(b.password||''),user)){a.count++;if(a.count>=6){a.until=now+10*60*1000;a.count=0;}attempts.set(ip,a);return send(res,401,{error:'Username or password is incorrect.'});}
  attempts.delete(ip);const sid=random(32),csrf=random(24);sessions.set(sid,{adminId:user.id,username:user.username,csrf,expires:now+8*60*60*1000});audit(d,user.username,'login');await writeAdmins(d);
  return send(res,200,{username:user.username,role:user.role,csrf},{'Set-Cookie':`krcs_session=${sid}; ${getCookieOpts(req)}; Max-Age=28800`});
 }
 if(req.method==='POST'&&p==='/api/logout'){const s=auth(req);if(s)sessions.delete(cookie(req));return send(res,200,{ok:true},{'Set-Cookie':'krcs_session=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0'});}
 const session=auth(req);
 if(session){const active=await readAdmins();if(!active.admins.some(x=>x.id===session.adminId)){sessions.delete(cookie(req));return send(res,401,{error:'This administrator account is no longer active.'});}}
 if(p.startsWith('/api/')&&p!=='/api/status'&&!session)return send(res,401,{error:'Please sign in.'});
 if(p.startsWith('/api/')&&req.method!=='GET'&&p!=='/api/login'&&p!=='/api/setup'&&p!=='/api/logout'&&req.headers['x-krcs-csrf']!==session.csrf)return send(res,403,{error:'Security token missing or invalid.'});
 if(req.method==='GET'&&p==='/api/me'){const d=await readAdmins();const me=d.admins.find(x=>x.id===session.adminId);return send(res,200,{username:session.username,role:me?.role,csrf:session.csrf,admins:d.admins.map(x=>({username:x.username,role:x.role,createdAt:x.createdAt})),audit:(d.audit||[]).slice(-30).reverse()});}
 if(req.method==='GET'&&p==='/api/pages'){const files=(await fs.readdir(ROOT)).filter(x=>x.endsWith('.html')).sort();return send(res,200,{pages:files});}
 if(req.method==='GET'&&p==='/api/page'){const name=url.searchParams.get('name');if(!safePage(name))return send(res,404,{error:'Page not found.'});return send(res,200,{name,html:await fs.readFile(path.join(ROOT,name),'utf8')});}
 if(req.method==='POST'&&p==='/api/create-page'){
  const b=await json(req);if(!/^[a-z0-9][a-z0-9-]{0,70}\.html$/.test(b.name||''))return send(res,400,{error:'Invalid page filename.'});const dest=path.join(ROOT,b.name);try{await fs.access(dest);return send(res,409,{error:'A page with that filename already exists.'});}catch{}
  const title=String(b.title||'New page').replace(/[<>]/g,'').slice(0,100);const html=`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} | KR CLEANING SERVICE NCD</title><link rel="stylesheet" href="styles.css"><link rel="icon" href="favicon.svg"></head><body><header><div class="container navwrap"><a class="brand" href="index.html"><img class="brand-logo" src="assets/logo/krcs-logo.png" alt="KR Cleaning Service official logo"><span>KR CLEANING SERVICE NCD<small>CLEAN SPACES, HEALTHY LIVING!</small></span></a><a class="navcta" href="request-a-quote.html">Request a Quote</a></div></header><main><section class="pagehero"><div class="container"><div class="crumb"><a href="index.html">Home</a> / ${title}</div><h1>${title}</h1><p>Use the visual administration editor to add approved page information.</p></div></section><section><div class="container content"><h2>Page content</h2><p>Select Enable visual editing to update this page.</p></div></section></main><footer><div class="container"><p>© <span id="year"></span> KR CLEANING SERVICE NCD. All rights reserved. · <a href="/admin/">Administration Login</a></p></div></footer><script src="site.js" defer></script></body></html>`;
  await fs.writeFile(dest,html,'utf8');const d=await readAdmins();audit(d,session.username,'create_page',b.name);await writeAdmins(d);return send(res,201,{ok:true,name:b.name});
 }
 if(req.method==='DELETE'&&p==='/api/page'){
  const name=url.searchParams.get('name');if(!safePage(name)||name==='index.html')return send(res,400,{error:'This page cannot be deleted.'});await fs.unlink(path.join(ROOT,name));const d=await readAdmins();audit(d,session.username,'delete_page',name);await writeAdmins(d);return send(res,200,{ok:true});
 }
 if(req.method==='PUT'&&p==='/api/page'){
  const b=await json(req);if(!safePage(b.name)||typeof b.html!=='string'||b.html.length>2_000_000)return send(res,400,{error:'Invalid page or content.'});
  // Prevent editor writes outside the page root. HTML is edited only through the visual editor UI.
  await fs.writeFile(path.join(ROOT,b.name),b.html,'utf8');const d=await readAdmins();audit(d,session.username,'save_page',b.name);await writeAdmins(d);
  let github=null;if(b.publish){try{github=await githubCommit(b.name,b.html,`Update ${b.name} via KRCS Administration`);}catch(e){return send(res,200,{ok:true,savedLocally:true,githubUrl:null,warning:e.message});}}
  return send(res,200,{ok:true,githubUrl:github});
 }
 if(req.method==='POST'&&p==='/api/upload'){
  const b=await json(req);if(!/^[a-zA-Z0-9._-]{1,100}$/.test(b.name||'')||typeof b.data!=='string'||!b.data.startsWith('data:image/'))return send(res,400,{error:'Invalid image upload.'});
  const m=b.data.match(/^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=]+)$/);if(!m)return send(res,400,{error:'Only PNG, JPEG, WEBP and GIF images are accepted.'});const bytes=Buffer.from(m[2],'base64');if(bytes.length>8*1024*1024)return send(res,413,{error:'Image exceeds 8 MB.'});
  const png=bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
  const jpg=bytes.length>=3&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
  const gif=bytes.subarray(0,6).toString('ascii').match(/^GIF8[7|9]a$/);
  const webp=bytes.length>=12&&bytes.subarray(0,4).toString('ascii')==='RIFF'&&bytes.subarray(8,12).toString('ascii')==='WEBP';
  if(!png&&!jpg&&!gif&&!webp)return send(res,400,{error:'The uploaded file contents are not a supported PNG, JPEG, WEBP or GIF image.'});
  const ext=({ 'image/png':'png','image/jpeg':'jpg','image/webp':'webp','image/gif':'gif'})[m[1]],name=path.basename(b.name).replace(/\.[^.]+$/,'').replace(/[^a-z0-9_-]/gi,'-')+'.'+ext,dir=path.join(ROOT,'assets','uploads');await fs.mkdir(dir,{recursive:true});await fs.writeFile(path.join(dir,name),bytes);const d=await readAdmins();audit(d,session.username,'upload_image',name);await writeAdmins(d);return send(res,201,{url:`/assets/uploads/${name}`});
 }
 if(req.method==='POST'&&p==='/api/replace-admin'){
  const b=await json(req),d=await readAdmins();const me=d.admins.find(x=>x.id===session.adminId);if(!me||me.role!=='owner')return send(res,403,{error:'Only the owner can replace an administrator.'});
  const target=d.admins.find(x=>x.username===b.replaceUsername);if(!target||target.id===me.id)return send(res,400,{error:'Select the other active administrator to replace.'});
  const username=makeUsername(),password=makePassword(),record=await hashPassword(password);d.admins=d.admins.filter(x=>x.id!==target.id);if(b.transferOwnership){const current=d.admins.find(x=>x.id===me.id);if(current)current.role='administrator';}d.admins.push({id:random(10),username,...record,role:b.transferOwnership?'owner':'administrator',createdAt:new Date().toISOString(),replaces:target.username});audit(d,me.username,b.transferOwnership?'ownership_transfer':'administrator_replacement',`${target.username} replaced by ${username}`);await writeAdmins(d);return send(res,200,{message:b.transferOwnership?'Ownership transferred; exactly two active administrators remain.':'Replacement account created; exactly two active administrators remain.',credential:{username,password},ownershipTransferred:!!b.transferOwnership});
 }
 if(req.method==='GET'&&p==='/api/audit'){const d=await readAdmins();return send(res,200,{audit:(d.audit||[]).slice(-200).reverse()});}
 if(p==='/.env'||p.startsWith('/.env.')||p.startsWith('/administration/private-data/')||p.startsWith('/node_modules/')||p.startsWith('/.git/'))return send(res,403,{error:'Forbidden'});
 // Static website and admin app
 let target;if(p==='/')target=path.join(ROOT,'index.html');else if(p==='/admin'||p==='/admin/')target=path.join(PUBLIC,'index.html');else if(p==='/admin/setup')target=path.join(PUBLIC,'setup.html');else if(p==='/admin/login')target=path.join(PUBLIC,'login.html');else if(p==='/admin/dashboard')target=path.join(PUBLIC,'dashboard.html');else if(p.startsWith('/admin/'))target=path.join(PUBLIC,p.slice(7));else target=path.resolve(ROOT,'.'+decodeURIComponent(p));
 if(!target.startsWith(ROOT+path.sep)&&target!==ROOT)return send(res,403,{error:'Forbidden'});
 try{const stat=await fs.stat(target);if(!stat.isFile())throw Error('not file');const ext=path.extname(target).toLowerCase();res.writeHead(200,{'Content-Type':mime[ext]||'application/octet-stream','X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin'});fssync.createReadStream(target).pipe(res);}catch{return send(res,404,{error:'Not found'});}
}
http.createServer((req,res)=>route(req,res).catch(e=>{console.error(e);if(!res.headersSent)send(res,500,{error:'An internal error occurred.'});else res.end();})).listen(PORT,HOST,()=>console.log(`KRCS server running at http://${HOST}:${PORT}`));
