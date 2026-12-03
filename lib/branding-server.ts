import 'server-only';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { PDFDocument } from 'pdf-lib';
import { getPool } from './db';
import { DEFAULT_LOGO,MAX_LOGO_BYTES,defaultBranding } from './branding';

export async function readBranding(){
 if(!process.env.DATABASE_URL)return {...defaultBranding};
 try{
  const row=(await getPool().query('select website_url,revision,logo_data is not null as custom_logo from public.kawt_branding where id=true')).rows[0];
  return row?{...defaultBranding,websiteUrl:row.website_url,revision:row.revision,logoUrl:row.custom_logo?'/api/branding/logo?v='+row.revision:DEFAULT_LOGO}:{...defaultBranding};
 }catch(error){
  if((error as {code?:string}).code==='42P01')return {...defaultBranding};
  throw error;
 }
}

export async function readBrandLogo():Promise<{bytes:Buffer;mime:'image/png'|'image/jpeg';revision:number}>{
 if(process.env.DATABASE_URL){
  try{
   const row=(await getPool().query('select logo_data,logo_mime,revision from public.kawt_branding where id=true')).rows[0];
   if(row?.logo_data)return {bytes:row.logo_data,mime:row.logo_mime,revision:row.revision};
  }catch(error){if((error as {code?:string}).code!=='42P01')throw error;}
 }
 return {bytes:await readFile(join(process.cwd(),'public/brand/kawt-logo.png')),mime:'image/png',revision:0};
}

export async function validateBrandLogo(bytes:Buffer){
 if(!bytes.length||bytes.length>MAX_LOGO_BYTES)throw new Error('Choose a PNG or JPEG logo up to 1 MB.');
 const png=bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
 const jpeg=bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
 if(!png&&!jpeg)throw new Error('Choose a PNG or JPEG image.');
 if(png&&(bytes.length<24||bytes.readUInt32BE(16)>4096||bytes.readUInt32BE(20)>4096))throw new Error('Logo dimensions must be at most 4096 × 4096 pixels.');
 try{
  const pdf=await PDFDocument.create();const image=png?await pdf.embedPng(bytes):await pdf.embedJpg(bytes);
  if(image.width<1||image.height<1||image.width>4096||image.height>4096)throw new Error();
 }catch{throw new Error('Use a readable PNG or JPEG logo, at most 4096 × 4096 pixels.');}
 return png?'image/png' as const:'image/jpeg' as const;
}
