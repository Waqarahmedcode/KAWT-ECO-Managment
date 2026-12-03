'use client';
import { useEffect,useState } from 'react';
import Link from 'next/link';
import { buttonClass,panelClass,operationApi } from '@/components/operations/Shared';
type Request={id:string;status:string;created_at:string};
export default function PharmacyAccess(){
 const [data,setData]=useState<{grant:{active:boolean}|null;requests:Request[]}|null>(null),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 useEffect(()=>{let active=true;operationApi('/api/pharmacy/request').then(v=>{if(active)setData(v);}).catch(e=>{if(active)setMessage(e.message);});return()=>{active=false;};},[]);
 async function requestAccess(){setBusy(true);try{await operationApi('/api/pharmacy/request',{});setData(await operationApi('/api/pharmacy/request'));setMessage('Request sent to the administrator.');}catch(error){setMessage((error as Error).message);}finally{setBusy(false);}}
 return <main className="mx-auto max-w-2xl space-y-5 px-4 py-10 text-emerald-950"><section className={panelClass}><h1 className="font-serif text-3xl">Pharmacy access request</h1><p className="my-4 text-sm">Sign in with your verified staff account. An administrator assigns entry or aggregate-view access for this pharmacy.</p><div className="flex flex-wrap gap-3"><Link href="/pharmacy/login" className={buttonClass}>Pharmacy sign-in</Link>{data?.grant?.active?<Link href="/pharmacy" className={buttonClass}>Open assigned pharmacy</Link>:<button disabled={busy||!data||data.requests.some(r=>r.status==='pending')} onClick={requestAccess} className={buttonClass}>Request pharmacy access</button>}</div>{message&&<p role="status" className="mt-4 text-sm">{message}</p>}<ul className="mt-5 space-y-2 text-sm">{data?.requests.map(r=><li key={r.id}>{r.status} · {new Date(r.created_at).toLocaleDateString('en-GB',{timeZone:'Asia/Karachi'})}</li>)}</ul></section></main>;
}
