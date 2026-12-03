import 'server-only';
import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import { actorTransaction,allRoles,type Actor } from './actor-db';
import { financialCoverage,type PharmacyFinance } from './pharmacy';

export async function pharmacyTransaction<T>(write:boolean,action:(db:PoolClient,actor:Actor,canWrite:boolean)=>Promise<T>){
 return actorTransaction(allRoles,async(db,actor)=>{
  const rights=(await db.query('select public.kawt_pharmacy_allowed(false) allowed,public.kawt_pharmacy_allowed(true) operator')).rows[0];
  if(!rights.allowed||(write&&!rights.operator))throw new Error('FORBIDDEN');
  return action(db,actor,rights.operator);
 });
}
export async function pharmacySummary(db:PoolClient,start:string,end:string){
 const result=(await db.query('select public.kawt_pharmacy_summary($1::date,$2::date) data',[start,end])).rows[0].data;
 const finance=financialCoverage(result.financial_sources as PharmacyFinance[],start,end);
 return {inventory:result.inventory,finance};
}
const tables={item:'kawt_pharmacy_items',stock:'kawt_pharmacy_stock',finance:'kawt_pharmacy_finance'} as const;
export async function savePharmacyRecord(db:PoolClient,actor:Actor,kind:keyof typeof tables,value:Record<string,unknown>){
 const table=tables[kind],{revision,...fields}=value;
 const creationHash=createHash('sha256').update(JSON.stringify(fields)).digest('hex');
 // Serialize retries before checking existence. Table names/columns are fixed by
 // the validated schemas at the caller; values always use query parameters.
 await db.query('select pg_advisory_xact_lock(hashtext($1))',[table+':'+fields.id]);
 const current=(await db.query(`select revision,creation_hash from public.${table} where id=$1 for update`,[fields.id])).rows[0];
 if(current&&revision===undefined&&current.creation_hash===creationHash)return {id:fields.id,revision:current.revision,replayed:true};
 if((current?.revision??undefined)!==revision)throw Object.assign(new Error('Record changed; reload before saving.'),{code:'23505'});
 const columns=Object.keys(fields);
 if(current){
  const values=columns.filter(c=>c!=='id');
  const row=(await db.query(`update public.${table} set ${values.map((c,i)=>c+'=$'+(i+1)).join(',')} where id=$${values.length+1} returning id,revision`,[...values.map(c=>fields[c]),fields.id])).rows[0];return row;
 }
 const insert={...fields,creation_hash:creationHash,created_by:actor.id,updated_by:actor.id};const names=Object.keys(insert);
 return (await db.query(`insert into public.${table}(${names.join(',')}) values(${names.map((_,i)=>'$'+(i+1)).join(',')}) returning id,revision`,Object.values(insert))).rows[0];
}
