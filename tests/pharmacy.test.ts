import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { pharmacyMoney,pharmacyStockInput,pharmacyFinanceInput,financialCoverage,type PharmacyFinance } from '../lib/pharmacy';
import { parsePharmacySheets,pharmacyCsv } from '../lib/pharmacy-import';

function report(start:string,end:string,values:Partial<PharmacyFinance>={}):PharmacyFinance{
 return {id:randomUUID(),revision:1,period_kind:start===end?'day':'custom',period_start:start,period_end:end,revenue_minor:10000,collections_minor:null,purchases_minor:null,cost_of_sales_minor:null,expenses_minor:null,source_reference:'Synthetic ERP source',source_path:null,notes:'',voided:false,...values};
}
test('pharmacy PKR values remain exact, preserve unknowns and allow source reversals',()=>{
 assert.equal(pharmacyMoney('1,234.05'),123405);assert.equal(pharmacyMoney(''),null);assert.equal(pharmacyMoney('-0.25'),-25);
 assert.throws(()=>pharmacyMoney('2e3'));assert.throws(()=>pharmacyMoney('1.005'));assert.throws(()=>pharmacyMoney('not reported'));
});
test('monthly pharmacy source takes precedence over its contained daily rows',()=>{
 const month=report('2026-01-01','2026-01-31',{period_kind:'month',revenue_minor:120000,cost_of_sales_minor:80000,expenses_minor:10000,purchases_minor:400000});
 const day=report('2026-01-15','2026-01-15',{revenue_minor:50000,cost_of_sales_minor:20000});
 const summary=financialCoverage([day,month],'2026-01-01','2026-01-31');
 assert.equal(summary.totals.revenue_minor,120000);assert.equal(summary.superseded,1);assert.equal(summary.covered_days,31);
 assert.equal(summary.gross_margin_minor,40000);assert.equal(summary.operating_result_minor,30000);assert.equal(summary.totals.purchases_minor,400000);
});
test('monthly pharmacy revenue is never prorated into an invented daily report',()=>{
 const summary=financialCoverage([report('2026-01-01','2026-01-31',{period_kind:'month'})],'2026-01-15','2026-01-15');
 assert.equal(summary.selected.length,0);assert.equal(summary.partial_sources,1);assert.equal(summary.totals.revenue_minor,null);assert.equal(summary.covered_days,0);
});
test('crossing source periods withhold totals; absent costs never become zero profit costs',()=>{
 const conflicted=financialCoverage([report('2026-01-01','2026-01-20'),report('2026-01-15','2026-01-31')],'2026-01-01','2026-01-31');
 assert.equal(conflicted.conflicts.length,2);assert.equal(conflicted.totals.revenue_minor,null);
 const known=financialCoverage([report('2026-01-01','2026-01-01',{purchases_minor:8000})],'2026-01-01','2026-01-31');
 assert.equal(known.totals.revenue_minor,10000);assert.equal(known.gross_margin_minor,null);assert.equal(known.covered_days,1);assert.equal(known.range_days,31);
});
test('pharmacy statements require real source periods and explicit amounts',()=>{
 const month=report('2026-02-01','2026-02-28',{period_kind:'month'});assert(pharmacyFinanceInput.safeParse(month).success);
 assert(!pharmacyFinanceInput.safeParse({...month,period_end:'2026-02-27'}).success);
 assert(!pharmacyFinanceInput.safeParse({...month,period_start:'invalid'}).success);
 assert(!pharmacyFinanceInput.safeParse({...month,revenue_minor:null}).success);
 const stock={id:randomUUID(),item_id:randomUUID(),service_date:'2026-01-01',kind:'issue',quantity:-3,source_reference:'Test source',source_path:null,source_key:null,notes:'',voided:false};
 assert(!pharmacyStockInput.safeParse(stock).success);assert(pharmacyStockInput.safeParse({...stock,kind:'adjustment'}).success);
 assert(pharmacyStockInput.safeParse({...stock,kind:'count',quantity:0}).success);
 assert(!pharmacyStockInput.safeParse({...stock,kind:'receipt',quantity:3,voided:true}).success);
});
test('medicine imports preserve generic/brand source fields without guessing missing mappings',()=>{
 const parsed=parsePharmacySheets([{sheet:'Stock',data:[['Generic','Brand','Medicine','Strength','Unit','Batch','Expiry','Quantity','Date'],['Paracetamol','Source brand','Source tablet','500 mg','tablet','LOT-1',new Date('2027-06-30T00:00:00Z'),50,new Date('2026-01-01T00:00:00Z')],['','Unknown brand','Product without supplied generic','','tablet','','04/05/27',5,'']]}],'stock');
 assert.equal(parsed.stock.length,2);assert.equal(parsed.stock[0].generic_name,'Paracetamol');assert.equal(parsed.stock[0].expiry_date,'2027-06-30');
 assert.equal(parsed.stock[1].generic_name,'');assert.equal(parsed.stock[1].expiry_date,'');assert(parsed.warnings.some(w=>w.includes('generic is not supplied')));assert.equal(parsed.saved,false);
});
test('quoted CSV and native financial headers retain actual values and missing fields',()=>{
 const rows=pharmacyCsv('Generic,Medicine,Quantity\r\n"Generic, source","Quoted ""brand""",12');
 assert.equal(rows[1][0],'Generic, source');assert.equal(rows[1][1],'Quoted "brand"');assert.throws(()=>pharmacyCsv('"unclosed'));
 const parsed=parsePharmacySheets([{sheet:'ERP',data:[['Date','Net Sales','Collections'],['2026-01-01','1,234.05','900.00']]}],'finance');
 assert.equal(parsed.finance[0].revenue_minor,'1,234.05');assert.equal(parsed.finance[0].cost_of_sales_minor,'');assert.equal(parsed.finance[0].period_start,'2026-01-01');
 const statement=parsePharmacySheets([{sheet:'Statement',data:[['Net Sales','1,234.05'],['Cost of Sales','700.00']]}],'finance');
 assert.equal(statement.finance.length,1);assert.equal(statement.finance[0].revenue_minor,'1,234.05');assert.equal(statement.finance[0].cost_of_sales_minor,'700.00');
});
