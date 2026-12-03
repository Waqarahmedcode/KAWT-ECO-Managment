import { z } from 'zod';
import { sameOrigin } from '@/lib/actor-db';
import { pharmacyItemInput,pharmacyStockInput,pharmacyFinanceInput } from '@/lib/pharmacy';
import { pharmacyTransaction,savePharmacyRecord } from '@/lib/pharmacy-server';
import { onboardingError,onboardingHeaders } from '@/lib/laboratory-onboarding-server';
const input=z.discriminatedUnion('kind',[z.object({kind:z.literal('stock'),rows:z.array(z.object({item:pharmacyItemInput,entry:pharmacyStockInput})).min(1).max(200)}).strict(),z.object({kind:z.literal('finance'),rows:z.array(pharmacyFinanceInput).min(1).max(200)}).strict()]);
export const maxDuration=60;
export async function POST(request:Request){
 try{
  sameOrigin(request);await pharmacyTransaction(true,async()=>true);const raw=await request.text();if(raw.length>500000)return Response.json({error:'Review at most 200 rows per batch.'},{status:413,headers:onboardingHeaders});
  const v=input.parse(JSON.parse(raw));
  const count=await pharmacyTransaction(true,async(db,actor)=>{
   if(v.kind==='finance'){for(const row of v.rows)await savePharmacyRecord(db,actor,'finance',row);return v.rows.length;}
   for(const {item,entry} of v.rows){
    await db.query('select pg_advisory_xact_lock(hashtext($1))',[JSON.stringify([item.generic_name,item.brand_name,item.medicine_name,item.strength,item.unit,item.batch_code,item.expiry_date]).toLowerCase()]);
    const current=(await db.query('select id from public.kawt_pharmacy_items where lower(btrim(generic_name))=lower($1) and lower(btrim(brand_name))=lower($2) and lower(btrim(medicine_name))=lower($3) and lower(btrim(strength))=lower($4) and lower(btrim(unit))=lower($5) and lower(btrim(batch_code))=lower($6) and expiry_date is not distinct from $7::date',[item.generic_name,item.brand_name,item.medicine_name,item.strength,item.unit,item.batch_code,item.expiry_date])).rows[0];
    if(!current)await savePharmacyRecord(db,actor,'item',item);
    await savePharmacyRecord(db,actor,'stock',{...entry,item_id:current?.id??item.id});
   }
   return v.rows.length;
  });return Response.json({saved:count},{headers:onboardingHeaders});
 }catch(error){return onboardingError(error);}
}
