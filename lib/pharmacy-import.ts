import { validDate } from './laboratory';
export type PharmacyImportRow={source_row:number;generic_name:string;brand_name:string;medicine_name:string;strength:string;unit:string;batch_code:string;expiry_date:string;supplier:string;quantity:string;service_date:string};
export type PharmacyFinanceDraft={source_row:number;period_start:string;period_end:string;revenue_minor:string;collections_minor:string;purchases_minor:string;cost_of_sales_minor:string;expenses_minor:string};
const clean=(v:unknown)=>v instanceof Date?v.toISOString().slice(0,10):String(v??'').trim();
const key=(v:unknown)=>clean(v).toLowerCase().replace(/[^a-z0-9]/g,'');
const aliases:Record<string,string[]>={
 generic_name:['generic','genericname','molecule','composition'],brand_name:['brand','brandname'],medicine_name:['medicine','medicinename','product','productname','description','item','itemname'],strength:['strength','dose','packstrength'],unit:['unit','stockunit','uom'],batch_code:['batch','batchno','batchnumber','lot','lotno'],expiry_date:['expiry','expirydate','expirationdate','expdate'],supplier:['supplier','suppliername','vendor'],quantity:['quantity','qty','stock','closingstock','closingquantity','units','receivedqty'],service_date:['date','servicedate','stockdate'],period_start:['periodstart','startdate','fromdate'],period_end:['periodend','enddate','todate'],revenue_minor:['netsales','netrevenue','revenue','salesafterreturns'],collections_minor:['cashreceived','collections','actualcollections','cashcollections'],purchases_minor:['purchases','stockpurchases','inventorypurchases'],cost_of_sales_minor:['costofsales','costofgoodssold','cogs'],expenses_minor:['expenses','operatingexpenses'],
};
function iso(value:unknown){const s=clean(value);return validDate(s)?s:'';}
export function parsePharmacySheets(sheets:{sheet:string;data:unknown[][]}[],mode:'stock'|'finance'){
 const stock:PharmacyImportRow[]=[],finance:PharmacyFinanceDraft[]=[],warnings:string[]=[];let sourceRow=0;
 for(const sheet of sheets){
  let header=-1;const columns:Record<string,number>={};
  for(let i=0;i<Math.min(40,sheet.data.length);i++){
   const mapped:Record<string,number>={};sheet.data[i].forEach((v,j)=>{const name=Object.keys(aliases).find(a=>aliases[a].includes(key(v)));if(name&&mapped[name]===undefined)mapped[name]=j;});
   const labelValue=sheet.data[i].length===2&&/^-?[\d,]+(?:\.\d{1,2})?$/.test(clean(sheet.data[i][1]));
   if(mode==='stock'&&('medicine_name' in mapped||'brand_name' in mapped||'generic_name' in mapped)&&'quantity' in mapped||mode==='finance'&&!labelValue&&['revenue_minor','collections_minor','purchases_minor','cost_of_sales_minor','expenses_minor'].some(k=>k in mapped)){header=i;Object.assign(columns,mapped);break;}
  }
  if(header<0&&mode==='finance'){
   const values:Record<string,string>={};
   for(const row of sheet.data){const field=Object.keys(aliases).find(a=>a.endsWith('_minor')&&aliases[a].includes(key(row[0])));if(field&&row.length>1)values[field]=clean(row[1]);}
   if(Object.keys(values).length){finance.push({source_row:++sourceRow,period_start:'',period_end:'',revenue_minor:'',collections_minor:'',purchases_minor:'',cost_of_sales_minor:'',expenses_minor:'',...values});warnings.push(sheet.sheet+': choose the actual statement dates before saving.');continue;}
  }
  if(header<0){warnings.push(sheet.sheet+': no supported table header found. Extracted text can be reviewed manually.');continue;}
  for(const row of sheet.data.slice(header+1)){
   if(row.every(v=>!clean(v)))continue;sourceRow++;if(sourceRow>500)throw new Error('Import at most 500 source rows at a time.');
   const value=(field:string)=>columns[field]===undefined?'':clean(row[columns[field]]);
   if(/^(grand\s*total|sub\s*total|total)$/i.test(clean(row[0]))){warnings.push('Row '+sourceRow+': source total/footer excluded to avoid double counting. Enter a native total statement separately when needed.');continue;}
   if(mode==='stock'){
    if(!value('medicine_name')&&!value('brand_name')&&!value('generic_name'))continue;
    stock.push({source_row:sourceRow,generic_name:value('generic_name'),brand_name:value('brand_name'),medicine_name:value('medicine_name')||value('brand_name')||value('generic_name'),strength:value('strength'),unit:value('unit'),batch_code:value('batch_code'),expiry_date:iso(value('expiry_date')),supplier:value('supplier'),quantity:value('quantity'),service_date:iso(value('service_date'))});
    if(!value('generic_name'))warnings.push('Row '+sourceRow+': generic is not supplied; enter it from a verified source.');
    if(value('expiry_date')&&!iso(value('expiry_date')))warnings.push('Row '+sourceRow+': expiry date is ambiguous; verify and enter an ISO date.');
   }else{
    finance.push({source_row:sourceRow,period_start:iso(value('period_start'))||iso(value('service_date')),period_end:iso(value('period_end'))||iso(value('service_date')),revenue_minor:value('revenue_minor'),collections_minor:value('collections_minor'),purchases_minor:value('purchases_minor'),cost_of_sales_minor:value('cost_of_sales_minor'),expenses_minor:value('expenses_minor')});
   }
  }
 }
 return {stock,finance,warnings:[...new Set(warnings)],saved:false};
}
export function pharmacyCsv(raw:string){
 const rows:string[][]=[];let row:string[]=[],cell='',quoted=false;
 const text=raw.replace(/^\uFEFF/,'');
 for(let i=0;i<text.length;i++){
  const c=text[i];if(c==='"'){if(quoted&&text[i+1]==='"'){cell+='"';i++;}else quoted=!quoted;}
  else if(c===','&&!quoted){row.push(cell);cell='';}
  else if((c==='\n'||c==='\r')&&!quoted){if(c==='\r'&&text[i+1]==='\n')i++;row.push(cell);rows.push(row);row=[];cell='';}
  else cell+=c;
  if(cell.length>10000||rows.length>10000||row.length>100)throw new Error('Source table is too large.');
 }
 if(quoted)throw new Error('CSV quotes are incomplete.');if(cell||row.length){row.push(cell);rows.push(row);}return rows;
}
