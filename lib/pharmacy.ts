import { z } from 'zod';
import { validDate } from './laboratory';
import { periodInput } from './departments';

export const pharmacyName='Khidmat-e-Alam Pharmacy';
const text=(max=180)=>z.string().trim().min(1).max(max);
const money=z.number().int().min(-100_000_000_000).max(100_000_000_000).nullable();
const date=z.string().refine(validDate,'Enter a real date');
const sourcePath=z.string().regex(/^pharmacy\/[a-f0-9-]{36}\.(pdf|png|jpg|jpeg|xlsx|csv)$/).nullable().default(null);
const base={id:z.uuid(),revision:z.number().int().positive().optional()};
export const pharmacyItemInput=z.object({...base,generic_name:text(),brand_name:z.string().trim().max(180),medicine_name:text(),strength:z.string().trim().max(100),unit:text(40),batch_code:z.string().trim().max(100),expiry_date:date.nullable(),supplier:z.string().trim().max(180),active:z.boolean()}).strict();
export const stockKinds=['opening','receipt','issue','return_in','return_out','wastage','adjustment','count'] as const;
export const pharmacyStockInput=z.object({...base,item_id:z.uuid(),service_date:date,kind:z.enum(stockKinds),quantity:z.number().int().min(-1_000_000_000).max(1_000_000_000),source_reference:text(300),source_path:sourcePath,source_key:z.string().regex(/^[a-f0-9]{64}:\d+$/).nullable().default(null),notes:z.string().trim().max(2000),voided:z.boolean()}).strict().superRefine((v,c)=>{
 if(v.kind!=='adjustment'&&v.quantity<0)c.addIssue({code:'custom',message:'Use a positive quantity; the movement type determines stock in or out.'});
 if(v.kind!=='count'&&v.quantity===0)c.addIssue({code:'custom',message:'Enter a non-zero stock quantity.'});
 if(v.voided&&!v.notes)c.addIssue({code:'custom',message:'Record the cancellation reason.'});
});
export const financeFields=['revenue_minor','collections_minor','purchases_minor','cost_of_sales_minor','expenses_minor'] as const;
export const pharmacyFinanceInput=z.object({...base,period_kind:z.enum(['day','month','custom']),period_start:date,period_end:date,revenue_minor:money,collections_minor:money,purchases_minor:money,cost_of_sales_minor:money,expenses_minor:money,source_reference:text(300),source_path:sourcePath,notes:z.string().trim().max(2000),voided:z.boolean()}).strict().superRefine((v,c)=>{
 if(!periodInput.safeParse({start:v.period_start,end:v.period_end}).success)c.addIssue({code:'custom',message:'Use a valid reporting range of at most ten years.'});
 if(v.period_kind==='day'&&v.period_start!==v.period_end)c.addIssue({code:'custom',message:'A daily report must cover one day.'});
 if(v.period_kind==='month'&&validDate(v.period_start)){
  const d=new Date(v.period_start+'T00:00:00Z');const end=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).toISOString().slice(0,10);
  if(!v.period_start.endsWith('-01')||v.period_end!==end)c.addIssue({code:'custom',message:'A monthly report must cover the complete calendar month.'});
 }
 if(financeFields.every(f=>v[f]===null))c.addIssue({code:'custom',message:'Enter at least one amount reported by the ERP; leave unknown figures blank.'});
 if(v.voided&&!v.notes)c.addIssue({code:'custom',message:'Record the cancellation reason.'});
});
export type PharmacyItem=z.infer<typeof pharmacyItemInput>&{revision:number};
export type PharmacyStock=z.infer<typeof pharmacyStockInput>&{revision:number};
export type PharmacyFinance=z.infer<typeof pharmacyFinanceInput>&{revision:number};
export function pharmacyMoney(value:string):number|null{
 const s=value.trim().replaceAll(',','');if(!s)return null;
 if(!/^-?\d{1,9}(\.\d{1,2})?$/.test(s))throw new Error('Enter a PKR amount with at most two decimal places.');
 const negative=s.startsWith('-'),[whole,fraction='']=(negative?s.slice(1):s).split('.');return (Number(whole)*100+Number(fraction.padEnd(2,'0')))*(negative?-1:1);
}
export function financialCoverage(rows:PharmacyFinance[],start:string,end:string){
 const intersects=(a:PharmacyFinance,b:PharmacyFinance)=>a.period_start<=b.period_end&&b.period_start<=a.period_end;
 const active=rows.filter(r=>!r.voided&&r.period_start<=end&&r.period_end>=start);
 const candidates=active.filter(r=>r.period_start>=start&&r.period_end<=end).sort((a,b)=>(Date.parse(b.period_end)-Date.parse(b.period_start))-(Date.parse(a.period_end)-Date.parse(a.period_start))||a.period_start.localeCompare(b.period_start)||a.id.localeCompare(b.id));
 const selected:PharmacyFinance[]=[],conflicts:string[]=[];let superseded=0;
 for(const row of candidates){
  const overlaps=selected.filter(r=>intersects(r,row));
  if(!overlaps.length)selected.push(row);
  else if(overlaps.some(r=>r.period_start<=row.period_start&&r.period_end>=row.period_end))superseded++;
  else conflicts.push(row.id,...overlaps.map(r=>r.id));
 }
 const totals=Object.fromEntries(financeFields.map(field=>[field,selected.length&&!conflicts.length&&selected.every(r=>r[field]!==null)?selected.reduce((n,r)=>n+Number(r[field]),0):null])) as Record<typeof financeFields[number],number|null>;
 const grossMargin=totals.revenue_minor!==null&&totals.cost_of_sales_minor!==null?totals.revenue_minor-totals.cost_of_sales_minor:null;
 return {selected,totals,gross_margin_minor:grossMargin,operating_result_minor:grossMargin!==null&&totals.expenses_minor!==null?grossMargin-totals.expenses_minor:null,covered_days:selected.reduce((n,r)=>n+Math.round((Date.parse(r.period_end)-Date.parse(r.period_start))/86400000)+1,0),range_days:Math.round((Date.parse(end)-Date.parse(start))/86400000)+1,superseded,partial_sources:active.length-candidates.length,conflicts:[...new Set(conflicts)]};
}
