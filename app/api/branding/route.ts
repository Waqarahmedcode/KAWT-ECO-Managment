import { actorTransaction,sameOrigin,workspaceError } from '@/lib/actor-db';
import { requireRole } from '@/lib/auth';
import { brandingInput,MAX_LOGO_BYTES } from '@/lib/branding';
import { readBranding,validateBrandLogo } from '@/lib/branding-server';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store'};

export async function GET(){
 try{
  const branding=await readBranding();
  const admin=await requireRole(['admin']).catch(()=>null);
  return Response.json({...branding,canManage:Boolean(admin)},{headers});
 }catch{return Response.json({error:'Brand settings could not be loaded.'},{status:503,headers});}
}

export async function POST(request:Request){
 try{
  sameOrigin(request);await requireRole(['admin']);
  const reader=request.body?.getReader();if(!reader)return Response.json({error:'Choose settings to save.'},{status:400,headers});
  const chunks:Uint8Array[]=[];let size=0;
  for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>MAX_LOGO_BYTES+65536){await reader.cancel();return Response.json({error:'Choose a logo up to 1 MB.'},{status:413,headers});}chunks.push(value);}
  let form:FormData;
  try{form=await new Response(Buffer.concat(chunks),{headers:{'Content-Type':request.headers.get('Content-Type')??''}}).formData();}catch{return Response.json({error:'Valid form data is required.'},{status:400,headers});}
  const parsed=brandingInput.safeParse({websiteUrl:form.get('websiteUrl'),expectedRevision:form.get('expectedRevision'),resetLogo:form.get('resetLogo')==='true'});
  if(!parsed.success)return Response.json({error:parsed.error.issues[0].message},{status:400,headers});
  const file=form.get('logo');let bytes:Buffer|null=null,mime:'image/png'|'image/jpeg'|null=null;
  if(file instanceof File&&file.size){
   bytes=Buffer.from(await file.arrayBuffer());
   try{mime=await validateBrandLogo(bytes);}catch(error){return Response.json({error:(error as Error).message},{status:400,headers});}
  }
  if(bytes&&parsed.data.resetLogo)return Response.json({error:'Choose either a new logo or reset.'},{status:400,headers});
  const changed=await actorTransaction(['admin'],async db=>{
   const result=await db.query('update public.kawt_branding set website_url=$1,logo_data=case when $2 then $3::bytea else logo_data end,logo_mime=case when $2 then $4::text else logo_mime end where id=true and revision=$5 returning revision',[parsed.data.websiteUrl,Boolean(bytes)||parsed.data.resetLogo,bytes,mime,parsed.data.expectedRevision]);
   return result.rowCount===1;
  });
  if(!changed)return Response.json({error:'Settings changed in another session. Reload before saving.'},{status:409,headers});
  return Response.json({...await readBranding(),canManage:true},{headers});
 }catch(error){return workspaceError(error);}
}
