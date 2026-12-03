'use client';
import Link from 'next/link';
import { usePathname,useRouter } from 'next/navigation';
import { useEffect,useRef,useSyncExternalStore } from 'react';
import { ArrowLeft,Settings } from 'lucide-react';
import { backFallback } from '@/lib/branding';
import { BrandLogo,useBranding } from './Branding';

const subscribe=()=>()=>{};
export function AppHeader(){
 const pathname=usePathname(),router=useRouter(),history=useRef<string[]>([]);
 const {branding,refresh}=useBranding();
 const origin=useSyncExternalStore(subscribe,()=>window.location.origin,()=>'');
 useEffect(()=>{
  const stack=history.current;
  if(stack.at(-1)!==pathname){const previous=stack.lastIndexOf(pathname);if(previous>=0)stack.splice(previous+1);else stack.push(pathname);}
  void refresh().catch(()=>{});
 },[pathname,refresh]);
 function back(){
  const stack=history.current;
  if(stack.length>1){stack.pop();router.back();return;}
  if(document.referrer){
   try{const referrer=new URL(document.referrer);if(referrer.origin===window.location.origin&&referrer.pathname!==pathname){router.back();return;}}catch{}
  }
  router.replace(backFallback(pathname));
 }
 const website=branding.websiteUrl||origin;
 const websiteLabel=website?website.replace(/^https?:\/\//,'').replace(/\/$/,''):'Website';
 return <header aria-label="Page navigation" className="no-print flex min-h-14 items-center gap-3 border-b border-emerald-900/15 bg-white px-4 py-2 text-emerald-950 sm:px-6">
  <button type="button" onClick={back} className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-emerald-900/20 px-3 py-2 text-sm font-semibold hover:bg-emerald-50" aria-label="Go back"><ArrowLeft size={16} aria-hidden="true"/>Back</button>
  <Link href="/" aria-label="Open main workspace" className="shrink-0"><BrandLogo width={36} height={36}/></Link>
  <a href={website||'/'} className="min-w-0 flex-1 truncate text-xs underline underline-offset-4" title={website||undefined}>{websiteLabel}</a>
  {branding.canManage&&<Link href="/settings" aria-label="Main settings" className="inline-flex shrink-0 items-center gap-2 rounded-lg border border-emerald-900/20 p-2 text-sm hover:bg-emerald-50"><Settings size={18} aria-hidden="true"/><span className="hidden sm:inline">Settings</span></Link>}
 </header>;
}
