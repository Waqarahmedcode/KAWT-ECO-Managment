'use client';
import { useState } from 'react';
import { buttonClass,operationApi } from '@/components/operations/Shared';
export async function uploadPharmacySource(file:File){
 if(file.size>8*1024*1024)throw Error('Choose a source file up to 8 MB.');
 const signed=await operationApi('/api/pharmacy/source',{filename:file.name});
 const ext=file.name.toLowerCase().split('.').at(-1),types:Record<string,string>={pdf:'application/pdf',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',csv:'text/csv',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg'};
 const response=await fetch(signed.signedUrl,{method:'PUT',headers:{'Content-Type':types[ext??'']||'application/octet-stream'},body:file});
 if(!response.ok)throw Error('Private source upload failed.');return signed.path as string;
}
export function SourceUpload({path,onChange}:{path:string|null;onChange:(path:string|null,name:string)=>void}){
 const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
 return <div className="no-print space-y-2 text-sm"><label className="block">Attach original ERP report / receipt (private)<input type="file" accept=".pdf,.xlsx,.csv,.png,.jpg,.jpeg" disabled={busy} className="mt-2 block w-full rounded-lg border p-2" onChange={async e=>{
  const file=e.target.files?.[0];if(!file)return;setBusy(true);setMessage('');try{const uploaded=await uploadPharmacySource(file);onChange(uploaded,file.name);setMessage('Private source attached. Save the record to retain its reference.');}catch(error){setMessage((error as Error).message);}finally{setBusy(false);}
 }}/></label>{busy&&<p role="status">Uploading private source…</p>}{message&&<p role="status">{message}</p>}{path&&<div className="flex flex-wrap gap-2"><SourceLink path={path}/><button type="button" className={buttonClass} disabled={busy} onClick={()=>onChange(null,'')}>Detach from this record</button></div>}</div>;
}
export function SourceLink({path}:{path:string}){
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 return <span><button type="button" disabled={busy} className="text-sm font-semibold underline" onClick={async()=>{setBusy(true);setError('');try{const response=await fetch('/api/pharmacy/source?path='+encodeURIComponent(path),{cache:'no-store'});const data=await response.json();if(!response.ok)throw Error(data.error);window.open(data.signedUrl,'_blank','noopener,noreferrer');}catch(error){setError((error as Error).message);}finally{setBusy(false);}}}>Open private source</button>{error&&<span role="alert" className="ml-2 text-red-800">{error}</span>}</span>;
}
