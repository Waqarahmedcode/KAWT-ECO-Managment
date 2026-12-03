'use client';
import Image from 'next/image';
import { useEffect,useRef,useState } from 'react';
import { DEFAULT_LOGO,MAX_LOGO_BYTES,type Branding } from '@/lib/branding';
import { BrandLogo,useBranding } from './Branding';

export function BrandSettings(){
 const {branding,loaded}=useBranding();
 if(!loaded)return <p role="status">Loading settings…</p>;
 return <BrandingForm initial={branding}/>;
}
function BrandingForm({initial}:{initial:Branding}){
 const {refresh}=useBranding();
 const [websiteUrl,setWebsiteUrl]=useState(initial.websiteUrl),[revision,setRevision]=useState(initial.revision);
 const [file,setFile]=useState<File|null>(null),[preview,setPreview]=useState(''),[resetLogo,setResetLogo]=useState(false);
 const [pending,setPending]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('');
 const input=useRef<HTMLInputElement>(null),objectUrl=useRef('');
 useEffect(()=>()=>{if(objectUrl.current)URL.revokeObjectURL(objectUrl.current);},[]);
 function clearFile(){if(objectUrl.current)URL.revokeObjectURL(objectUrl.current);objectUrl.current='';setFile(null);setPreview('');if(input.current)input.current.value='';}
 async function save(event:React.FormEvent){
  event.preventDefault();setPending(true);setError('');setMessage('');
  try{
   const form=new FormData();form.set('websiteUrl',websiteUrl);form.set('expectedRevision',String(revision));form.set('resetLogo',String(resetLogo));if(file)form.set('logo',file);
   const response=await fetch('/api/branding',{method:'POST',body:form});const result=await response.json();
   if(!response.ok)throw new Error(result.error??'Settings could not be saved.');
   setRevision(result.revision);setWebsiteUrl(result.websiteUrl);clearFile();setResetLogo(false);
   await refresh();window.dispatchEvent(new Event('kawt-branding-updated'));
   try{localStorage.setItem('kawt-branding-revision',String(result.revision));}catch{}
   setMessage('Branding saved. The logo now applies across pages and newly generated receipts. Other open tabs refresh automatically.');
  }catch(error){setError(error instanceof Error?error.message:'Settings could not be saved.');}finally{setPending(false);}
 }
 return <form onSubmit={save} className="max-w-2xl space-y-6 rounded-2xl border border-emerald-900/15 bg-white p-6">
  <div><h2 className="text-lg font-semibold">Shared logo</h2><p className="mt-2 text-sm text-slate-600">One logo for page headers, the donor portal, workspace and new receipt PDFs.</p>
   <div className="my-4 inline-flex h-28 w-36 items-center justify-center rounded-lg border bg-white p-3">
    {preview||resetLogo?<Image src={preview||DEFAULT_LOGO} alt="New logo preview" width={100} height={90} unoptimized className="max-h-24 object-contain"/>:<BrandLogo width={100} height={90} className="max-h-24"/>}
   </div>
   <label className="block text-sm font-semibold">Upload logo<input ref={input} type="file" accept="image/png,image/jpeg" disabled={pending} className="mt-2 block w-full rounded-lg border p-3" onChange={event=>{
    const next=event.target.files?.[0];clearFile();setError('');if(!next)return;
    if(next.size>MAX_LOGO_BYTES){setError('Choose a logo up to 1 MB.');return;}
    objectUrl.current=URL.createObjectURL(next);setFile(next);setPreview(objectUrl.current);setResetLogo(false);
   }}/></label><p className="mt-2 text-xs text-slate-600">PNG or JPEG · up to 1 MB · maximum 4096 × 4096 pixels. This image is public.</p>
   <label className="mt-4 flex items-center gap-2 text-sm"><input type="checkbox" checked={resetLogo} disabled={pending} onChange={event=>{setResetLogo(event.target.checked);if(event.target.checked)clearFile();}}/>Restore the original KAWT logo</label>
  </div>
  <label className="block text-sm font-semibold">Website address<input type="url" value={websiteUrl} onChange={event=>setWebsiteUrl(event.target.value)} disabled={pending} placeholder="https://your-website.example" className="mt-2 block w-full rounded-lg border p-3"/><span className="mt-2 block text-xs font-normal text-slate-600">Shown in the shared header. Leave blank to use this website’s address.</span></label>
  <div className="flex flex-wrap gap-3"><button disabled={pending} className="rounded-lg bg-emerald-900 px-5 py-2.5 font-semibold text-white disabled:opacity-50">{pending?'Saving…':'Save branding'}</button><button type="button" disabled={pending} onClick={()=>window.location.reload()} className="rounded-lg border px-4 py-2 text-sm">Reload settings</button></div>
  {message&&<p role="status" className="text-sm text-emerald-800">{message}</p>}{error&&<p role="alert" className="text-sm text-red-800">{error}</p>}
 </form>;
}
