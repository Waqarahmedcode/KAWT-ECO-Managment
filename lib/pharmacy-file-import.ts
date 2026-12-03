import 'server-only';
import { PDFParse } from 'pdf-parse';
import readXlsx from 'read-excel-file/node';
import { createHash } from 'node:crypto';
import { safeWorkbook } from './laboratory-file-import';
import { recognizeDocumentImage } from './laboratory-ocr';
import { parsePharmacySheets,pharmacyCsv } from './pharmacy-import';
export async function extractPharmacyFile(bytes:Buffer,filename:string,mode:'stock'|'finance'){
 if(!bytes.length||bytes.length>4*1024*1024)throw new Error('Choose a source file up to 4 MB for extraction.');
 const ext=filename.toLowerCase().split('.').at(-1);let sheets:{sheet:string;data:unknown[][]}[]=[],text='';const warnings:string[]=[];
 if(ext==='xlsx'&&bytes[0]===0x50&&bytes[1]===0x4b){safeWorkbook(bytes);sheets=await readXlsx(bytes);if(sheets.length>36||sheets.reduce((n,s)=>n+s.data.length,0)>10000)throw new Error('Use a smaller workbook, at most 10,000 rows.');}
 else if(ext==='csv')sheets=[{sheet:filename,data:pharmacyCsv(bytes.toString('utf8'))}];
 else if(bytes.subarray(0,5).toString()==='%PDF-'){
  const parser=new PDFParse({data:bytes,isEvalSupported:false});
  try{
   const info=await parser.getInfo({parsePageInfo:true});if(info.total>12)throw new Error('Use a PDF of at most 12 pages.');
   const extracted=await parser.getText();text=extracted.text;
   if(text.trim().length<80){const shots=await parser.getScreenshot({partial:[1],desiredWidth:1600,imageDataUrl:false,imageBuffer:true});const ocr=await recognizeDocumentImage(Buffer.from(shots.pages[0].data),35000);text=ocr.text;warnings.push('Scanned PDF: first page extracted with OCR. Review all values; upload other pages separately.');}
  }finally{await parser.destroy();}
 }else if(bytes.subarray(0,4).equals(Buffer.from([137,80,78,71]))||(bytes[0]===255&&bytes[1]===216)){
  const ocr=await recognizeDocumentImage(bytes,35000);text=ocr.text;warnings.push('Image OCR: manually verify names, quantities, dates and amounts.');
 }else throw new Error('Use .xlsx, CSV, PDF, PNG or JPEG. Export legacy .xls as .xlsx.');
 if(text)sheets=[{sheet:filename,data:text.split(/\r?\n/).map(line=>{const match=mode==='finance'?line.trim().match(/^(net\s+sales|net\s+revenue|revenue|collections|cash\s+received|purchases|cost\s+of\s+sales|cost\s+of\s+goods\s+sold|cogs|expenses|operating\s+expenses)[\s:]+(-?[\d,]+(?:\.\d{1,2})?)\s*$/i):null;return match?[match[1],match[2]]:line.trim().split(/\t|\s{2,}/);})}];
 const result=parsePharmacySheets(sheets,mode);
 return {...result,warnings:[...warnings,...result.warnings],text:text.slice(0,18000),source_hash:createHash('sha256').update(bytes).digest('hex')};
}
