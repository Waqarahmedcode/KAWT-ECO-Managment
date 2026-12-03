// Guarded disposable SQL/API/browser validation. Never uses a remote database.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { spawn,spawnSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { crc32 } from 'node:zlib';
import { parse } from 'dotenv';
import { Client } from 'pg';
import { PDFDocument,StandardFonts } from 'pdf-lib';
import { chromium,request } from '@playwright/test';

const bindings=parse(fs.readFileSync('.env.local','utf8')),root=new URL(bindings.DATABASE_URL),storageUrl=new URL(bindings.NEXT_PUBLIC_SUPABASE_URL);
for(const u of [root,storageUrl])assert(['127.0.0.1','localhost'].includes(u.hostname),'Loopback fixtures only');
const base=bindings.NEXT_PUBLIC_SITE_URL||'http://127.0.0.1:3001';assert(['127.0.0.1','localhost'].includes(new URL(base).hostname));
const accounts=JSON.parse(fs.readFileSync('.local/accounts.json','utf8')),owner=accounts.find(a=>a.role==='admin'),staff=accounts.find(a=>a.role==='donor');assert(owner&&staff);
const name='kawt_init_validation_'+Date.now(),target=new URL(root);target.pathname='/'+name;
const env={...process.env,...bindings,DATABASE_URL:target.toString(),KAWT_READINESS_DATABASE_URL:target.toString(),KAWT_INITIALIZE_PROJECT_REF:'local-test',NEXT_PUBLIC_SITE_URL:base,NEXT_TELEMETRY_DISABLED:'1'};
const admin=new Client({connectionString:root.toString()});await admin.connect();
let db,server,browser,created=false;const contexts=[],files=[];fs.mkdirSync('.local/pharmacy-validation',{recursive:true,mode:0o700});
const log=fs.openSync('.local/pharmacy-validation/server.log','w',0o600);
const pass=name=>console.log('PASS: '+name),range='start=2026-11-01&end=2026-11-30';
const financial=(start,end,more={})=>({id:randomUUID(),period_kind:start===end?'day':'month',period_start:start,period_end:end,revenue_minor:10000,collections_minor:null,purchases_minor:null,cost_of_sales_minor:null,expenses_minor:null,source_reference:'SYNTHETIC ERP statement',source_path:null,notes:'Synthetic disposable validation only',voided:false,...more});
function workbook(rows){
 const xml=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
 const sheet='<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'+rows.map((row,i)=>'<row r="'+(i+1)+'">'+row.map((v,j)=>'<c r="'+String.fromCharCode(65+j)+(i+1)+'" t="inlineStr"><is><t>'+xml(v)+'</t></is></c>').join('')+'</row>').join('')+'</sheetData></worksheet>';
 const parts=[['[Content_Types].xml','<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'],['_rels/.rels','<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],['xl/workbook.xml','<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Pharmacy" sheetId="1" r:id="rId1"/></sheets></workbook>'],['xl/_rels/workbook.xml.rels','<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>'],['xl/worksheets/sheet1.xml',sheet]];
 const local=[],central=[];let offset=0;
 for(const [name,content] of parts){const filename=Buffer.from(name),data=Buffer.from(content),head=Buffer.alloc(30),entry=Buffer.alloc(46);head.writeUInt32LE(0x04034b50);head.writeUInt16LE(20,4);head.writeUInt32LE(crc32(data),14);head.writeUInt32LE(data.length,18);head.writeUInt32LE(data.length,22);head.writeUInt16LE(filename.length,26);entry.writeUInt32LE(0x02014b50);entry.writeUInt16LE(20,4);entry.writeUInt16LE(20,6);entry.writeUInt32LE(crc32(data),16);entry.writeUInt32LE(data.length,20);entry.writeUInt32LE(data.length,24);entry.writeUInt16LE(filename.length,28);entry.writeUInt32LE(offset,42);const item=Buffer.concat([head,filename,data]);local.push(item);central.push(Buffer.concat([entry,filename]));offset+=item.length;}
 const directory=Buffer.concat(central),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(parts.length,8);end.writeUInt16LE(parts.length,10);end.writeUInt32LE(directory.length,12);end.writeUInt32LE(offset,16);return Buffer.concat([...local,directory,end]);
}
try{
 await admin.query('create database "'+name+'"');created=true;db=new Client({connectionString:target.toString()});await db.connect();
 await db.query("create schema auth;create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb,email_confirmed_at timestamptz,confirmation_sent_at timestamptz);create table auth.identities(user_id uuid,provider text,identity_data jsonb);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);create table storage.objects(id uuid primary key,bucket_id text);alter table storage.objects enable row level security;grant usage on schema storage,auth to anon,authenticated;grant select,insert,update,delete on storage.objects,storage.buckets to anon,authenticated");
 for(const script of ['scripts/initialize-database.mjs','scripts/initialize-laboratory.mjs','scripts/initialize-laboratory.mjs']){const r=spawnSync(process.execPath,['--import','tsx',script],{env,encoding:'utf8',timeout:60000});assert.equal(r.status,0,r.stdout+r.stderr);}
 for(const account of accounts){await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())',[account.user_id,account.role+'@pharmacy-test.invalid']);await db.query('update public.profiles set role=$1,display_name=$2 where id=$3',[account.role,'Synthetic '+account.role,account.user_id]);}
 const originalCampStock=(await db.query('select count(*)::int n from public.camp_pharmacy_inventory')).rows[0].n;
 server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port',new URL(base).port||'3001'],{env,stdio:['ignore',log,log]});
 const anon=await request.newContext({baseURL:base});contexts.push(anon);
 for(let i=0;i<60;i++){try{if((await anon.get('/pharmacy/login',{timeout:2000})).status()===200)break;}catch{}if(server.exitCode!==null)throw Error('Production server exited; inspect .local/pharmacy-validation/server.log');if(i===59)throw Error('Local server unavailable');await delay(500);}
 const signIn=async account=>{const api=await request.newContext({baseURL:base});contexts.push(api);assert.equal((await api.post('/api/auth/session',{data:{action:'signin',email:account.email,password:account.password}})).status(),200);return api;};
 const ownerApi=await signIn(owner),staffApi=await signIn(staff);
 const save=async(kind,value,status=200,api=ownerApi)=>{const r=await api.post('/api/pharmacy',{data:{kind,value}});const v=await r.json();assert.equal(r.status(),status,JSON.stringify(v));return v;};
 const state=async(api=ownerApi,query=range)=>{const r=await api.get('/api/pharmacy?'+query);assert.equal(r.status(),200);return r.json();};
 const item={id:randomUUID(),generic_name:'Paracetamol',brand_name:'SYNTHETIC source brand',medicine_name:'SYNTHETIC stock tablet',strength:'500 mg',unit:'tablet',batch_code:'SYNTHETIC-LOT',expiry_date:'2027-11-30',supplier:'Synthetic supplier',active:true};
 const opening={id:randomUUID(),item_id:item.id,service_date:'2026-11-01',kind:'opening',quantity:100,source_reference:'SYNTHETIC opening source',source_path:null,source_key:null,notes:'Disposable fixture only',voided:false};
 assert.equal((await anon.get('/api/pharmacy?'+range)).status(),401);assert.equal((await staffApi.get('/api/pharmacy?'+range)).status(),403);await save('item',item,403,staffApi);
 await save('item',item);await save('stock',opening);assert.equal((await save('stock',opening)).replayed,true);
 await save('stock',{...opening,id:randomUUID(),kind:'issue',service_date:'2026-11-02',quantity:20});
 const concurrent=await Promise.all([1,2].map(()=>ownerApi.post('/api/pharmacy',{data:{kind:'stock',value:{...opening,id:randomUUID(),kind:'issue',service_date:'2026-11-03',quantity:60}}})));assert.deepEqual(concurrent.map(r=>r.status()).sort(),[200,400]);
 assert.equal(Number((await state()).inventory.find(r=>r.id===item.id).balance),20);
 await save('stock',{...opening,id:randomUUID(),service_date:'2026-10-31',kind:'issue',quantity:1},400);
 await save('stock',{...opening,revision:1,voided:true,notes:'Synthetic cancellation attempt'},400);
 await save('stock',{...opening,revision:1,quantity:120});await save('stock',{...opening,revision:1,quantity:121},409);
 await save('item',{...item,revision:1,unit:'box'},400);
 await save('stock',{...opening,id:randomUUID(),service_date:'2026-11-04',kind:'count',quantity:39});
 const inventory=(await state()).inventory.find(r=>r.id===item.id);assert.equal(Number(inventory.balance),40);assert.equal(inventory.physical_count.quantity,39);assert.equal(inventory.physical_count.difference,-1);
 pass('stock retry, concurrent issues, backdated negatives, stale corrections and physical-count reconciliation');
 const daily=financial('2026-11-01','2026-11-01'),monthly=financial('2026-11-01','2026-11-30',{revenue_minor:120000,cost_of_sales_minor:80000,expenses_minor:10000,purchases_minor:500000,collections_minor:90000});
 await save('finance',daily);await save('finance',monthly);
 let summary=(await state()).finance;assert.equal(summary.totals.revenue_minor,120000);assert.equal(summary.superseded,1);assert.equal(summary.gross_margin_minor,40000);assert.equal(summary.operating_result_minor,30000);
 const day=(await state(ownerApi,'start=2026-11-05&end=2026-11-05')).finance;assert.equal(day.totals.revenue_minor,null);assert.equal(day.partial_sources,1);
 const crossing=financial('2026-11-15','2026-12-05',{period_kind:'custom'});await save('finance',crossing);summary=(await state(ownerApi,'start=2026-11-01&end=2026-12-31')).finance;assert(summary.conflicts.length>0);assert.equal(summary.totals.revenue_minor,null);
 await save('finance',{...crossing,revision:1,voided:true,notes:'Synthetic overlapping source cancelled'});await save('finance',{...monthly,id:randomUUID(),period_kind:'custom'},409);
 pass('native financial periods, monthly precedence, source coverage and safe overlap handling');
 assert.equal((await staffApi.post('/api/pharmacy/request',{data:{}})).status(),200);assert.equal((await staffApi.post('/api/pharmacy/request',{data:{}})).status(),200);
 let access=await ownerApi.get('/api/pharmacy/access').then(r=>r.json());assert.equal(access.requests.length,1);
 const grant={email:'donor@pharmacy-test.invalid',access:'viewer',active:true,revision:null,request_id:access.requests[0].id};
 assert.equal((await ownerApi.post('/api/pharmacy/access',{data:grant})).status(),200);
 const viewer=await state(staffApi);assert.equal(viewer.canWrite,false);assert.deepEqual(viewer.stock,[]);assert.deepEqual(viewer.reports,[]);assert.deepEqual(viewer.items,[]);assert.equal(viewer.finance.totals.revenue_minor,120000);
 await save('item',{...item,id:randomUUID()},403,staffApi);assert.equal((await staffApi.get('/api/pharmacy/source?path=pharmacy/'+randomUUID()+'.pdf')).status(),403);
 assert.equal((await staffApi.get('/api/central-dashboard?'+range)).status(),403);assert.equal((await staffApi.get('/api/lab/visits/summary?'+range)).status(),403);
 const workspace=await staffApi.get('/api/workspace').then(r=>r.json());assert.equal(workspace.tables.camp_patients,undefined);assert.equal(workspace.tables.camp_financial_ledgers,undefined);
 await db.query('BEGIN');await db.query('SET LOCAL ROLE authenticated');await db.query("select set_config('request.jwt.claim.sub',$1,true)",[staff.user_id]);assert.equal((await db.query('select * from public.kawt_pharmacy_stock')).rowCount,0);await db.query('ROLLBACK');
 pass('signup requests remain scoped; approved viewers receive only pharmacy aggregates and no main clinical/finance data');
 access=await ownerApi.get('/api/pharmacy/access').then(r=>r.json());assert.equal((await ownerApi.post('/api/pharmacy/access',{data:{...grant,request_id:undefined,access:'operator',revision:access.grants[0].revision}})).status(),200);
 assert.equal((await state(staffApi)).canWrite,true);assert.equal((await ownerApi.post('/api/pharmacy/access',{data:{...grant,request_id:undefined,active:false,revision:1}})).status(),409);
 const csv=Buffer.from('Generic,Brand,Medicine,Strength,Unit,Batch,Expiry,Quantity,Date\nSynthetic generic,Synthetic import brand,Synthetic import medicine,,tablet,IMPORT-1,2028-01-01,10,2026-11-01\n,Unknown supplied brand,Unmapped source product,,tablet,IMPORT-2,,5,2026-11-01');
 const extracted=await ownerApi.post('/api/pharmacy/import',{multipart:{mode:'stock',file:{name:'source.csv',mimeType:'text/csv',buffer:csv}}});assert.equal(extracted.status(),200,await extracted.text());const draft=await extracted.json();assert.equal(draft.stock.length,2);assert.equal(draft.stock[1].generic_name,'');assert.equal(draft.saved,false);assert.equal((await state()).items.length,1);
 const xlsx=workbook([['Generic','Brand','Medicine','Unit','Quantity','Date'],['Synthetic Excel generic','Synthetic brand','Synthetic Excel medicine','tablet','7','2026-11-02']]);
 const excel=await ownerApi.post('/api/pharmacy/import',{multipart:{mode:'stock',file:{name:'source.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:xlsx}}});assert.equal(excel.status(),200,await excel.text());assert.equal((await excel.json()).stock[0].quantity,'7');
 const pdf=await PDFDocument.create(),p=pdf.addPage(),font=await pdf.embedFont(StandardFonts.Helvetica);p.drawText('Net Sales  1,200.00\nCost of Sales  800.00\nOperating Expenses  100.00',{x:30,y:700,font,size:12});
 const pdfResult=await ownerApi.post('/api/pharmacy/import',{multipart:{mode:'finance',file:{name:'statement.pdf',mimeType:'application/pdf',buffer:Buffer.from(await pdf.save())}}});assert.equal(pdfResult.status(),200,await pdfResult.text());assert.equal((await pdfResult.json()).finance[0].revenue_minor,'1,200.00');
 pass('CSV, real XLSX and PDF extraction produce review drafts without saving or guessing generic names');
 browser=await chromium.launch({headless:true,executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
 const staffBrowser=await browser.newContext({storageState:await staffApi.storageState()});contexts.push(staffBrowser);const limited=await staffBrowser.newPage();await limited.goto(base+'/dashboard');await limited.waitForURL('**/pharmacy');
 assert.equal(await limited.getByRole('link',{name:'Central dashboard',exact:true}).count(),0);await limited.getByRole('banner',{name:'Page navigation'}).getByRole('link',{name:'Open main workspace'}).click();await limited.getByRole('heading',{name:'Khidmat-e-Alam Pharmacy',exact:true}).waitFor();await limited.waitForURL('**/pharmacy');
 const ownerBrowser=await browser.newContext({storageState:await ownerApi.storageState()});contexts.push(ownerBrowser);const page=await ownerBrowser.newPage();await page.goto(base+'/pharmacy');await page.getByRole('table',{name:'Pharmacy inventory'}).waitFor();
 await page.locator('details').filter({has:page.locator('summary',{hasText:'Upload medicine / stock'})}).first().locator('summary').click();
 await page.getByLabel('Import stock source').setInputFiles({name:'reviewed-stock.csv',mimeType:'text/csv',buffer:Buffer.from('Generic,Brand,Medicine,Unit,Quantity,Date\nSynthetic reviewed generic,Synthetic reviewed brand,Synthetic reviewed medicine,tablet,12,2026-11-03')});
 const signedResponse=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/pharmacy/source'&&r.request().method()==='POST');await page.getByRole('button',{name:'Extract and review',exact:true}).click();
 const uploaded=await (await signedResponse).json();if(uploaded.path)files.push(uploaded.path);
 await page.getByRole('table',{name:'Review stock import'}).waitFor();assert.equal((await state()).items.length,1);
 await page.getByLabel('I checked generic/brand names, units, quantities, dates and amounts against the original source.').check();
 await page.getByRole('button',{name:'Save reviewed rows',exact:true}).click();await page.getByRole('status').filter({hasText:'reviewed source row(s) saved'}).waitFor();
 assert.equal((await state()).items.length,2);const imported=(await state()).stock.find(r=>r.source_key);assert(imported?.source_path);assert.equal(Number((await state()).inventory.find(r=>r.id===imported.item_id).balance),12);
 const repeated={kind:'stock',rows:[{item:{...item,id:randomUUID(),generic_name:'Synthetic reviewed generic',brand_name:'Synthetic reviewed brand',medicine_name:'Synthetic reviewed medicine',strength:'',unit:'tablet',batch_code:'',expiry_date:null,supplier:''},entry:{...opening,id:randomUUID(),item_id:randomUUID(),quantity:12,source_key:imported.source_key,source_path:imported.source_path}}]};
 assert.equal((await ownerApi.post('/api/pharmacy/import/save',{data:repeated})).status(),409);assert.equal((await state()).items.length,2);
 await page.getByRole('button',{name:'Finance & performance',exact:true}).click();await page.getByRole('table',{name:'Pharmacy financial performance'}).waitFor();assert(await page.getByRole('button',{name:'Finance & performance',exact:true}).evaluate(el=>getComputedStyle(el).color!==getComputedStyle(el).backgroundColor));
 const downloaded=page.waitForEvent('download');await page.getByRole('button',{name:'Download finance CSV',exact:true}).click();await (await downloaded).saveAs('.local/pharmacy-validation/finance.csv');assert(fs.readFileSync('.local/pharmacy-validation/finance.csv','utf8').includes('Reported net sales'));
 await page.setViewportSize({width:390,height:844});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 await page.screenshot({path:'.local/pharmacy-validation/pharmacy-mobile.png',fullPage:true});
 pass('separate staff landing, reviewed private-source import, duplicate protection, exports and mobile reports');
 await page.goto(base+'/dashboard');await page.locator('aside nav details').getByRole('button',{name:'Camp pharmacy & stock',exact:true}).waitFor();await page.locator('aside nav').getByRole('link',{name:'Khidmat-e-Alam Pharmacy',exact:true}).waitFor();
 const overview=await ownerApi.get('/api/central-dashboard?'+range).then(r=>r.json());assert.equal(overview.pharmacy.finance.totals.revenue_minor,120000);assert.equal((await db.query('select count(*)::int n from public.camp_pharmacy_inventory')).rows[0].n,originalCampStock);
 access=await ownerApi.get('/api/pharmacy/access').then(r=>r.json());assert.equal((await ownerApi.post('/api/pharmacy/access',{data:{email:grant.email,access:'operator',active:false,revision:access.grants[0].revision}})).status(),200);assert.equal((await staffApi.get('/api/pharmacy?'+range)).status(),403);await limited.goto(base+'/dashboard');await limited.waitForURL('**/pharmacy/access');
 pass('camp inventory unchanged, central pharmacy totals connected and revocation immediately enforced');
 await db.query('BEGIN');await db.query('SET LOCAL ROLE authenticated');await db.query("select set_config('request.jwt.claim.sub',$1,true)",[owner.user_id]);await db.query("insert into public.kawt_lab_access(user_id,access,active,granted_by,laboratory_name) values($1,'operator',true,$2,'Synthetic assigned lab')",[staff.user_id,owner.user_id]);await db.query('COMMIT');
 const visit={id:randomUUID(),patient_name:'SYNTHETIC patient fixture',patient_reference:'SYNTHETIC',occurred_at:'2026-11-01T05:00:00Z',shift:'morning',referral_source:'IN_HOUSE',referral_name:'SYNTHETIC doctor reference',payment_category:'paid',panel_name:'',tests:[{label:'CBC',quantity:2,amount_minor:10000}],notes:'Disposable local fixture',voided:false,laboratory_name:'Synthetic assigned lab'};
 const entered=await staffApi.post('/api/lab/visits',{data:visit});assert.equal(entered.status(),200,await entered.text());assert.equal((await staffApi.get('/api/lab/visits/summary?'+range+'&laboratory_name=Other%20lab')).status(),403);
 const performance=await ownerApi.get('/api/lab/visits/performance?'+range+'&laboratory_name=Synthetic%20assigned%20lab');assert.equal(performance.status(),200);const performanceRows=(await performance.json()).rows;assert.equal(performanceRows[0].staff_name,'Synthetic donor');assert.equal(performanceRows[0].tests_count,2);assert.equal(Number(performanceRows[0].reference_value_minor),20000);
 assert.equal((await staffApi.get('/api/lab/visits/performance?'+range)).status(),403);await limited.goto(base+'/dashboard');await limited.waitForURL('**/lab/visits');
 const central=await ownerApi.get('/api/central-dashboard?'+range).then(r=>r.json());assert.equal(central.lab.shifts.find(r=>r.shift==='morning').tests,2);
 pass('Lab-only account lands in its assigned Lab; doctor reference, tests, prices and staff/shift counts feed admin summaries');
 const guest=await browser.newContext();contexts.push(guest);const signup=await guest.newPage();let signupBody;
 await signup.route('**/api/auth/session',async route=>{signupBody=route.request().postDataJSON();await route.fulfill({json:{authenticated:false,confirmationRequired:true}});});
 await signup.goto(base+'/pharmacy/login');await signup.getByRole('button',{name:'Create staff account',exact:true}).click();await signup.getByLabel('Full name',{exact:true}).fill('Synthetic staff signup');await signup.getByLabel('Work email',{exact:true}).fill('synthetic@pharmacy.invalid');await signup.getByLabel('Password',{exact:true}).fill('Synthetic-local-test-password');await signup.getByRole('button',{name:'Create account',exact:true}).click();await signup.getByRole('status').filter({hasText:'Confirm your email'}).waitFor();assert.equal(signupBody.entrypoint,'pharmacy');assert.equal(signupBody.action,'signup');
 pass('pharmacy signup confirmation flow tested with a stub; no real signup or email sent');
 console.log('PASS: pharmacy/Lab workflow validation complete in disposable storage/database fixtures only.');
}finally{
 for(const context of contexts.reverse()){if('dispose' in context)await context.dispose().catch(()=>{});else await context.close().catch(()=>{});}
 await browser?.close().catch(()=>{});server?.kill('SIGTERM');await db?.end().catch(()=>{});
 for(const path of files){assert(/^pharmacy\/[a-f0-9-]{36}\.(pdf|png|jpg|jpeg|xlsx|csv)$/.test(path));const response=await fetch(storageUrl.origin+'/storage/v1/object/private-pharmacy-sources',{method:'DELETE',headers:{Authorization:'Bearer '+bindings.SUPABASE_SERVICE_ROLE_KEY,apikey:bindings.NEXT_PUBLIC_SUPABASE_ANON_KEY,'Content-Type':'application/json'},body:JSON.stringify({prefixes:[path]})});if(!response.ok)console.log('Local synthetic source cleanup requires retry; path retained in private test log.');}
 if(created)await admin.query('drop database if exists "'+name+'" with (force)');await admin.end();fs.closeSync(log);
}
