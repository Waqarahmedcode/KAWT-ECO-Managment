import { labTransaction } from '@/lib/laboratory-server';
import { visitRange } from '@/lib/laboratory-visits';
import { privateHeaders,scopedVisitLaboratory,visitError } from '@/lib/laboratory-visits-server';
export async function GET(request:Request){
 try{
  const q=new URL(request.url).searchParams,range=visitRange.parse({start:q.get('start'),end:q.get('end'),laboratory_name:q.get('laboratory_name')??undefined});
  const result=await labTransaction(false,async(db,actor)=>{
   if(actor.access!=='admin')throw new Error('FORBIDDEN');
   const name=scopedVisitLaboratory(actor,range.laboratory_name);
   const rows=(await db.query("with visits as (select v.id,v.created_by,v.service_date,v.shift,t->>'label' label,(t->>'quantity')::int quantity,(t->>'amount_minor')::bigint amount from public.kawt_lab_visits v cross join lateral jsonb_array_elements(v.tests) t where not v.voided and v.laboratory_key=lower(btrim($1)) and v.service_date between $2 and $3) select v.created_by,coalesce(nullif(p.display_name,''),'Name not supplied') staff_name,v.service_date::text,v.shift,count(distinct v.id)::int visits,sum(v.quantity)::int tests_count,sum(v.quantity) filter(where v.amount is not null)::int priced_tests,coalesce(sum(v.quantity*v.amount),0)::text known_reference_value_minor from visits v left join public.profiles p on p.id=v.created_by group by v.created_by,p.display_name,v.service_date,v.shift order by v.service_date,v.shift,staff_name",[name,range.start,range.end])).rows;
   return {laboratory_name:name,start:range.start,end:range.end,rows:rows.map(r=>({...r,priced_tests:r.priced_tests??0,reference_value_minor:r.priced_tests===r.tests_count?r.known_reference_value_minor:null}))};
  });return Response.json(result,{headers:privateHeaders});
 }catch(error){return visitError(error);}
}
