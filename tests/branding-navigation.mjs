// Real Auth/API/browser checks with settings stored only in a disposable database.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { spawn,spawnSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { crc32,deflateSync } from 'node:zlib';
import { parse } from 'dotenv';
import { Client } from 'pg';
import { chromium,request } from '@playwright/test';

const bindings=parse(fs.readFileSync('.env.local','utf8')),root=new URL(bindings.DATABASE_URL);
assert(['127.0.0.1','localhost'].includes(root.hostname),'Disposable loopback database required');
const accounts=JSON.parse(fs.readFileSync('.local/accounts.json','utf8'));
const owner=accounts.find(a=>a.role==='admin'),donor=accounts.find(a=>a.role==='donor');assert(owner&&donor);
const name='kawt_init_validation_'+Date.now(),target=new URL(root);target.pathname='/'+name;
// NEXT_PUBLIC_SITE_URL is compiled into this production build. Use the same
// loopback origin while overriding only DATABASE_URL for the disposable target.
const base=bindings.NEXT_PUBLIC_SITE_URL||'http://127.0.0.1:3001';
assert(['127.0.0.1','localhost'].includes(new URL(base).hostname),'Loopback application origin required');
const env={...process.env,...bindings,DATABASE_URL:target.toString(),KAWT_READINESS_DATABASE_URL:target.toString(),KAWT_INITIALIZE_PROJECT_REF:'local-test',NEXT_PUBLIC_SITE_URL:base,NEXT_TELEMETRY_DISABLED:'1'};
const admin=new Client({connectionString:root.toString()});await admin.connect();
let db,server,browser,created=false;const contexts=[];
const pass=name=>console.log('PASS: '+name);
const chunk=(type,data)=>{const label=Buffer.from(type),size=Buffer.alloc(4),checksum=Buffer.alloc(4);size.writeUInt32BE(data.length);checksum.writeUInt32BE(crc32(Buffer.concat([label,data])));return Buffer.concat([size,label,data,checksum]);};
const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(2,0);ihdr.writeUInt32BE(1,4);ihdr[8]=8;ihdr[9]=2;
const logo=Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),chunk('IDAT',deflateSync(Buffer.from([0,255,0,0,0,255,0]))),chunk('IEND',Buffer.alloc(0))]);
try{
 await admin.query('create database "'+name+'"');created=true;db=new Client({connectionString:target.toString()});await db.connect();
 await db.query("create schema auth;create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb,email_confirmed_at timestamptz,confirmation_sent_at timestamptz);create table auth.identities(user_id uuid,provider text,identity_data jsonb);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);create table storage.objects(id uuid primary key,bucket_id text);alter table storage.objects enable row level security;grant usage on schema storage,auth to anon,authenticated;grant select,insert,update,delete on storage.objects,storage.buckets to anon,authenticated");
 for(const script of ['scripts/initialize-database.mjs','scripts/initialize-laboratory.mjs','scripts/initialize-laboratory.mjs']){
  const r=spawnSync(process.execPath,['--import','tsx',script],{env,encoding:'utf8',timeout:60000});assert.equal(r.status,0,r.stdout+r.stderr);
 }
 for(const account of accounts){await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())',[account.user_id,account.role+'@branding-test.invalid']);await db.query('update public.profiles set role=$1 where id=$2',[account.role,account.user_id]);}
 server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port',new URL(base).port||'3001'],{env,stdio:['ignore','ignore','ignore']});
 const anonymous=await request.newContext({baseURL:base});contexts.push(anonymous);
 for(let i=0;i<60;i++){try{if((await anonymous.get('/login',{timeout:2000})).status()===200)break;}catch{}if(server.exitCode!==null)throw Error('Local production server exited');if(i===59)throw Error('Local server unavailable');await delay(500);}
 const signIn=async account=>{const api=await request.newContext({baseURL:base});contexts.push(api);assert.equal((await api.post('/api/auth/session',{data:{action:'signin',email:account.email,password:account.password}})).status(),200);return api;};
 const ownerApi=await signIn(owner),donorApi=await signIn(donor);
 const metadata=await anonymous.get('/api/branding');assert.equal(metadata.status(),200);assert.equal((await metadata.json()).canManage,false);
 assert.equal((await anonymous.post('/api/branding',{multipart:{websiteUrl:'',expectedRevision:'0',resetLogo:'false'}})).status(),401);
 assert.equal((await donorApi.post('/api/branding',{multipart:{websiteUrl:'',expectedRevision:'0',resetLogo:'false'}})).status(),403);
 await db.query('BEGIN');await db.query('SET LOCAL ROLE authenticated');await db.query("select set_config('request.jwt.claim.sub',$1,true)",[donor.user_id]);assert.equal((await db.query("update public.kawt_branding set website_url='https://forbidden.example' where id=true")).rowCount,0);await db.query('ROLLBACK');
 pass('anonymous and non-admin branding writes denied by API and database RLS');
 browser=await chromium.launch({headless:true,executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
 const staff=await browser.newContext({storageState:await ownerApi.storageState()});contexts.push(staff);
 const page=await staff.newPage();await page.goto(base+'/');await page.waitForURL('**/dashboard');
 const header=page.getByRole('banner',{name:'Page navigation'});await header.getByRole('link',{name:'Main settings'}).click();await page.waitForURL('**/settings');
 await page.getByLabel('Upload logo').setInputFiles({name:'branding-test.png',mimeType:'image/png',buffer:logo});
 await page.getByLabel('Website address').fill('https://organization.example');
 const savedResponse=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/branding'&&r.request().method()==='POST');
 await page.getByRole('button',{name:'Save branding',exact:true}).click();
 const saved=await savedResponse;assert.equal(saved.status(),200,await saved.text());
 await page.getByRole('status').filter({hasText:'Branding saved.'}).waitFor();
 assert.equal(await header.locator('img').getAttribute('src'),'/api/branding/logo?v=1');
 await header.getByRole('button',{name:'Go back',exact:true}).click();await page.waitForURL('**/dashboard');
 assert.equal(await header.locator('img').getAttribute('src'),'/api/branding/logo?v=1');
 assert.equal((await page.locator('aside nav').locator(':scope > button').first().innerText()).trim(),'Central dashboard');
 pass('administrator upload updates the shared header and browser Back returns to the dashboard');
 const image=await anonymous.get('/api/branding/logo?v=1');assert.equal(image.status(),200);assert.equal(image.headers()['content-type'],'image/png');assert.deepEqual(await image.body(),logo);
 const invalid=await ownerApi.post('/api/branding',{multipart:{websiteUrl:'javascript:alert(1)',expectedRevision:'1',resetLogo:'false'}});assert.equal(invalid.status(),400);
 const svg=await ownerApi.post('/api/branding',{multipart:{websiteUrl:'',expectedRevision:'1',resetLogo:'false',logo:{name:'unsafe.svg',mimeType:'image/png',buffer:Buffer.from('<svg onload="alert(1)"/>')}}});assert.equal(svg.status(),400);
 const oversized=await ownerApi.post('/api/branding',{multipart:{websiteUrl:'',expectedRevision:'1',resetLogo:'false',logo:{name:'large.png',mimeType:'image/png',buffer:Buffer.alloc(1024*1024+70000)}}});assert.equal(oversized.status(),413);
 const stale=await ownerApi.post('/api/branding',{multipart:{websiteUrl:'',expectedRevision:'0',resetLogo:'false'}});assert.equal(stale.status(),409);
 assert.equal((await anonymous.get('/api/branding').then(r=>r.json())).revision,1);
 assert.equal((await db.query("select count(*)::int n from public.audit_log where entity='kawt_branding'")).rows[0].n,1);
 pass('image bytes validated; unsafe URLs, disguised SVG, oversized uploads and stale updates rejected without changing branding');
 const guest=await browser.newContext();contexts.push(guest);const publicPage=await guest.newPage();
 for(const path of ['/preview','/donate','/login','/lab/login','/unsubscribe']){
  await publicPage.goto(base+path);const publicHeader=publicPage.getByRole('banner',{name:'Page navigation'});
  await publicHeader.locator('img[src="/api/branding/logo?v=1"]').waitFor();assert.equal(await publicHeader.getByRole('link',{name:'Main settings'}).count(),0);
  assert.equal(await publicHeader.getByRole('link',{name:'organization.example',exact:true}).getAttribute('href'),'https://organization.example');
 }
 await publicPage.goto(base+'/login');await publicPage.getByRole('button',{name:'Go back',exact:true}).click();await publicPage.waitForURL('**/preview');
 await publicPage.setViewportSize({width:390,height:844});assert(await publicPage.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 pass('public pages share the saved logo and website; direct-entry Back has a safe fallback and mobile header fits');
 for(const path of ['/medical-centre','/departments','/leads','/lab','/lab/reports','/lab/visits','/lab/access']){
  await page.goto(base+path);await page.getByRole('banner',{name:'Page navigation'}).locator('img[src="/api/branding/logo?v=1"]').waitFor();
 }
 await page.goto(base+'/lab/reports');await header.getByRole('button',{name:'Go back',exact:true}).click();await page.waitForURL('**/lab/visits');
 pass('medical, department, leads and Lab pages use shared branding; direct report Back returns to Lab entry');
 const refusedPage=await guest.newPage();await refusedPage.goto(base+'/settings');await refusedPage.waitForURL('**/login');
 const reset=await ownerApi.post('/api/branding',{multipart:{websiteUrl:'',expectedRevision:'1',resetLogo:'true'}});assert.equal(reset.status(),200);const restored=await reset.json();assert.equal(restored.logoUrl,'/brand/kawt-logo.png');assert.equal(restored.revision,2);
 pass('settings require administrator authentication and the original logo can be restored');
 console.log('PASS: disposable branding/navigation validation complete; no production changes or Auth accounts created.');
}finally{
 for(const context of contexts.reverse()){if('dispose' in context)await context.dispose().catch(()=>{});else await context.close().catch(()=>{});}
 await browser?.close().catch(()=>{});server?.kill('SIGTERM');await db?.end().catch(()=>{});
 if(created)await admin.query('drop database if exists "'+name+'" with (force)');await admin.end();
}
