import { z } from 'zod';

export const DEFAULT_LOGO='/brand/kawt-logo.png';
export const MAX_LOGO_BYTES=1024*1024;
export type Branding={logoUrl:string;websiteUrl:string;revision:number;canManage:boolean};
export const defaultBranding:Branding={logoUrl:DEFAULT_LOGO,websiteUrl:'',revision:0,canManage:false};
export const brandingInput=z.object({
 websiteUrl:z.string().trim().max(2048).refine(value=>{
  if(!value)return true;
  try{const url=new URL(value);return !url.username&&!url.password&&(url.protocol==='https:'||(url.protocol==='http:'&&['localhost','127.0.0.1'].includes(url.hostname)));}catch{return false;}
 },'Use a full HTTPS website address, or leave blank to use this site.'),
 expectedRevision:z.coerce.number().int().min(0),
 resetLogo:z.boolean(),
});

export function backFallback(pathname:string){
 if(pathname.startsWith('/departments/'))return '/departments';
 if(pathname.startsWith('/lab/')&&pathname!=='/lab/login'&&pathname!=='/lab/visits')return '/lab/visits';
 if(pathname==='/lab'||pathname==='/lab/visits')return '/departments';
 if(['/dashboard','/login','/lab/login'].includes(pathname))return '/preview';
 return '/dashboard';
}
