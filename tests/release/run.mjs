// Private loopback stack. All records, JWTs and roles belong to this run.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHmac,randomBytes } from 'node:crypto';
import { cp,mkdtemp,readFile,readdir,symlink,rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { resolve,join } from 'node:path';
import { fileURLToPath } from 'node:url';
import EmbeddedPostgres from 'embedded-postgres';
import { chromium } from '@playwright/test';
import bundledChromium from '@sparticuz/chromium';

const here=fileURLToPath(new URL('.',import.meta.url));
const root=resolve(here,'../..');
const work=await mkdtemp(join(tmpdir(),'seis-release-'));
const base='http://127.0.0.1';
const frontend=base+':16473', api=base+':16472', gateway=base+':16471', rest=base+':16470';
const secret=randomBytes(32).toString('hex');
function token(role,sub) {
  const encode=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
  const content=encode({alg:'HS256',typ:'JWT'})+'.'+encode({role,sub,exp:Math.floor(Date.now()/1000)+3600});
  return content+'.'+createHmac('sha256',secret).update(content).digest('base64url');
}
const identities=['registrar','viewer'].map((name,i)=>{
  const id='00000000-1111-4000-8000-00000000000'+(i+1);
  return {id,email:name+'@example.test',token:token('authenticated',id)};
});
const [registrar,viewer]=identities;
const children=[];
let browser,connection,proxy,started=false;
const db=new EmbeddedPostgres({databaseDir:join(work,'db'),port:16469,password:secret,persistent:false,
  postgresFlags:['-c','listen_addresses=127.0.0.1','-c','unix_socket_directories='+work],onLog:()=>{}});
function launch(binary,args,cwd,env) {
  const child=spawn(binary,args,{cwd,env:{...process.env,...env},stdio:'inherit',detached:true});
  children.push(child);
  child.on('error',error=>console.error(error.message));
}
async function ready(url) {
  for(let i=0;i<180;i++){
    try { if ((await fetch(url)).status < 500) return; } catch {}
    await new Promise(r=>setTimeout(r,500));
  }
  throw Error('Timed out waiting for '+url);
}
function request(path,user=registrar,method='GET',body) {
  return fetch(api+'/api/'+path,{method,headers:{authorization:'Bearer '+user.token,'content-type':'application/json'},body:JSON.stringify(body)});
}
try {
  await db.initialise(); await db.start(); started=true;
  connection=db.getPgClient(); await connection.connect();
  const sql=path=>readFile(path,'utf8').then(s=>connection.query(s));
  await sql(join(here,'fixtures.sql'));
  for(const file of (await readdir(join(root,'supabase/migrations'))).sort()) await sql(join(root,'supabase/migrations',file));
  await sql(join(here,'records.sql'));
  launch(process.env.POSTGREST_BIN||'postgrest',[],work,{PGRST_DB_URI:'postgres://postgres:'+secret+'@127.0.0.1:16469/postgres',PGRST_DB_SCHEMAS:'public',PGRST_DB_ANON_ROLE:'anon',PGRST_JWT_SECRET:secret,PGRST_SERVER_HOST:'127.0.0.1',PGRST_SERVER_PORT:'16470'});
  await ready(rest);
  // Only Auth is simulated. Database requests pass unchanged to real PostgREST.
  proxy=createServer(async(req,res)=>{
    if(req.url==='/auth/v1/user'){
      const user=identities.find(u=>'Bearer '+u.token===req.headers.authorization);
      res.writeHead(user?200:401,{'content-type':'application/json'});
      res.end(JSON.stringify(user?{id:user.id,email:user.email}:{}));return;
    }
    let body=''; for await(const part of req) body+=part;
    const remote=await fetch(rest+req.url.replace(/^\/rest\/v1/,''),{method:req.method,headers:req.headers,body:body||undefined});
    res.writeHead(remote.status,Object.fromEntries(remote.headers));res.end(Buffer.from(await remote.arrayBuffer()));
  });
  await new Promise((ok,fail)=>proxy.once('error',fail).listen(16471,'127.0.0.1',ok));
  const anon=token('anon'), service=token('service_role');
  // Isolate Next's dev lock and generated files from any running developer server.
  const apiRoot=join(work,'backend');
  for(const file of ['app','lib','components','next.config.ts','tsconfig.json','proxy.ts','package.json'])
    await cp(join(root,'backend',file),join(apiRoot,file),{recursive:true});
  await symlink(join(root,'backend/node_modules'),join(apiRoot,'node_modules'));
  launch(process.execPath,['node_modules/next/dist/bin/next','dev','--webpack','-H','127.0.0.1','-p','16472'],apiRoot,{NEXT_PUBLIC_SUPABASE_URL:gateway,NEXT_PUBLIC_SUPABASE_ANON_KEY:anon,SUPABASE_SERVICE_ROLE_KEY:service,FRONTEND_URL:frontend});
  launch(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','16473','--strictPort'],join(root,'frontend'),{VITE_API_URL:api,VITE_SUPABASE_URL:gateway,VITE_SUPABASE_ANON_KEY:anon});
  await Promise.all([ready(api+'/api/me'),ready(frontend)]);
  const direct=path=>fetch(rest+'/'+path,{headers:{authorization:'Bearer '+viewer.token}});
  assert.deepEqual(await (await direct('students?select=*')).json(),[]);
  const rosterFields=['first_name','id','last_name','status','student_no'];
  for(const records of [await (await direct('student_roster')).json(),await (await request('students',viewer)).json()]){
    assert.equal(records.length,4);assert.deepEqual(Object.keys(records[0]).sort(),rosterFields);
  }
  assert.equal((await request('enrollments',viewer,'POST',{})).status,403);
  const claim=student_id=>request('enrollments',registrar,'POST',{student_id,course_id:1,semester_id:1});
  const attempts=await Promise.all([claim(1),claim(2)]);
  assert.deepEqual(attempts.map(r=>r.status).sort(),[201,409]);
  assert.match((await attempts.find(r=>r.status===409).json()).error,/Course full/);
  const winner=await attempts.find(r=>r.status===201).json();
  const change=(id,status)=>request('enrollments',registrar,'PATCH',{id,status});
  assert.equal((await change(winner.id,'Dropped')).status,200);
  const third=await (await claim(3)).json();
  assert.equal((await change(winner.id,'Enrolled')).status,409);
  assert.equal((await change(third.id,'Dropped')).status,200);
  console.log('PASS viewer API and RLS, simultaneous final seat, full-course restoration');
  browser=await chromium.launch({executablePath:await bundledChromium.executablePath(),args:bundledChromium.args,headless:true});
  async function screen(user,width){
    const page=await browser.newPage({viewport:{width,height:850}});
    page.setDefaultTimeout(15000);
    await page.addInitScript(({user})=>localStorage.setItem('sb-127-auth-token',JSON.stringify({access_token:user.token,refresh_token:'fixture',expires_at:Math.floor(Date.now()/1000)+3600,token_type:'bearer',user:{id:user.id,email:user.email}})),{user});
    await page.goto(frontend+'/dashboard');
    await page.getByRole('heading',{name:'Enrollment overview'}).waitFor();
    return page;
  }
  const page=await screen(registrar,1280);
  await page.getByRole('textbox',{name:'Search students'}).fill('FIX-4');
  await page.getByRole('textbox',{name:'Search students'}).press('Enter');
  await page.getByRole('cell',{name:'FIX-4'}).waitFor();
  await page.goto(frontend+'/dashboard');
  await page.getByRole('link',{name:'Enroll student',exact:true}).click();
  await page.getByLabel('Student',{exact:true}).selectOption('4');
  await page.getByLabel('Course',{exact:true}).selectOption('1');
  await page.getByRole('button',{name:'Create enrollment'}).click();
  await page.getByRole('row').filter({hasText:'FIX-4'}).waitFor();
  await page.goto(frontend+'/dashboard');
  await page.getByRole('cell',{name:'Fixture 4, Student'}).waitFor();
  const full=page.getByRole('link',{name:/LAST.*Final seat/}).filter({hasText:'Full'});
  await full.click();
  const row=page.getByRole('row').filter({hasText:'FIX-4'});
  await row.getByRole('button',{name:'Drop'}).click();
  await row.waitFor({state:'detached'});
  await page.goto(frontend+'/dashboard');
  await page.getByText('No active courses are at or above 80% capacity.').waitFor();
  const overview=await (await request('dashboard')).json();
  assert.deepEqual([overview.stats.enrolledStudents,overview.stats.enrollments,overview.stats.available],[2,12,49]);
  const mobile=await screen(viewer,390);
  await mobile.getByRole('link',{name:'View enrollments',exact:true}).waitFor();
  assert.equal(await mobile.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await mobile.goto(frontend+'/students');
  await mobile.getByRole('cell',{name:'FIX-4'}).waitFor();
  assert.equal(await mobile.getByRole('columnheader',{name:'Email'}).count(),0);
  await connection.query('update semesters set is_active=false');
  await mobile.goto(frontend+'/dashboard');await mobile.getByText('No active semester',{exact:true}).waitFor();
  console.log('PASS browser search, enrollment, semester roster, drop, released seat, viewer mobile and inactive term');
} catch(error) {
  for(const context of browser?.contexts()||[]) for(const page of context.pages()) console.error((await page.locator("main").innerText({timeout:1500}).catch(()=>"")).slice(0,1500));
  throw error;
} finally {
  await browser?.close();proxy?.close();
  for(const child of children.reverse()) {try{process.kill(-child.pid,'SIGTERM')}catch{}}
  await connection?.end();if(started)await db.stop();
  await rm(work,{recursive:true,force:true});
}
