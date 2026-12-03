import { readBrandLogo } from '@/lib/branding-server';
export const dynamic='force-dynamic';
export async function GET(request:Request){
 try{
  const logo=await readBrandLogo();const etag='"kawt-logo-'+logo.revision+'"';
  const headers={'Content-Type':logo.mime,'Cache-Control':'public, max-age=0, must-revalidate','ETag':etag,'X-Content-Type-Options':'nosniff'};
  if(request.headers.get('If-None-Match')===etag)return new Response(null,{status:304,headers});
  return new Response(new Uint8Array(logo.bytes),{headers});
 }catch{return new Response(null,{status:503,headers:{'Cache-Control':'no-store'}});}
}
