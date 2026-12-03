import { z } from 'zod';
import { sameOrigin } from '@/lib/actor-db';
import { pharmacyTransaction } from '@/lib/pharmacy-server';
import { getSupabase } from '@/lib/supabase';
import { onboardingBody,onboardingError,onboardingHeaders } from '@/lib/laboratory-onboarding-server';
import { randomUUID } from 'node:crypto';
export async function POST(request:Request){
 try{
  sameOrigin(request);await pharmacyTransaction(true,async()=>true);
  const input=z.object({filename:z.string().trim().min(1).max(180)}).parse(await onboardingBody(request));
  const extension=input.filename.toLowerCase().split('.').at(-1);if(!extension||!['pdf','png','jpg','jpeg','xlsx','csv'].includes(extension))return Response.json({error:'Choose PDF, Excel, CSV, PNG or JPEG.'},{status:400,headers:onboardingHeaders});
  const path='pharmacy/'+randomUUID()+'.'+extension,supabase=await getSupabase();const {data,error}=await supabase.storage.from('private-pharmacy-sources').createSignedUploadUrl(path);
  if(error)throw Object.assign(new Error('Source upload is unavailable.'),{code:'P0001'});
  return Response.json({...data,path},{headers:onboardingHeaders});
 }catch(error){return onboardingError(error);}
}
export async function GET(request:Request){
 try{
  await pharmacyTransaction(true,async()=>true);const path=z.string().regex(/^pharmacy\/[a-f0-9-]{36}\.(pdf|png|jpg|jpeg|xlsx|csv)$/).parse(new URL(request.url).searchParams.get('path'));
  const supabase=await getSupabase();const {data,error}=await supabase.storage.from('private-pharmacy-sources').createSignedUrl(path,120);
  if(error)throw Object.assign(new Error('Source file could not be opened.'),{code:'P0001'});return Response.json(data,{headers:onboardingHeaders});
 }catch(error){return onboardingError(error);}
}
