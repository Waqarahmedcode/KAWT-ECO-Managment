import { sameOrigin } from '@/lib/actor-db';
import { pharmacyTransaction } from '@/lib/pharmacy-server';
import { extractPharmacyFile } from '@/lib/pharmacy-file-import';
import { onboardingError,onboardingHeaders } from '@/lib/laboratory-onboarding-server';
export const runtime='nodejs';
export const maxDuration=60;
export async function POST(request:Request){
 try{
  sameOrigin(request);await pharmacyTransaction(true,async()=>true);
  const reader=request.body?.getReader();if(!reader)throw new Error('Choose a source file.');const chunks:Uint8Array[]=[];let size=0;
  for(;;){const r=await reader.read();if(r.done)break;size+=r.value.length;if(size>4*1024*1024+65536){await reader.cancel();return Response.json({error:'Choose a source file up to 4 MB for extraction.'},{status:413,headers:onboardingHeaders});}chunks.push(r.value);}
  const form=await new Response(Buffer.concat(chunks),{headers:{'Content-Type':request.headers.get('Content-Type')??''}}).formData(),file=form.get('file'),mode=form.get('mode');
  if(!(file instanceof File)||!['stock','finance'].includes(String(mode)))return Response.json({error:'Choose a file and report type.'},{status:400,headers:onboardingHeaders});
  const result=await extractPharmacyFile(Buffer.from(await file.arrayBuffer()),file.name,mode as 'stock'|'finance');return Response.json(result,{headers:onboardingHeaders});
 }catch(error){if(error instanceof Error&&!['FORBIDDEN','UNAUTHENTICATED'].includes(error.message))return Response.json({error:error.message.slice(0,300)},{status:400,headers:onboardingHeaders});return onboardingError(error);}
}
