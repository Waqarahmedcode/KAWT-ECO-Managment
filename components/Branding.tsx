'use client';
import Image from 'next/image';
import { createContext,useCallback,useContext,useEffect,useState,type ReactNode } from 'react';
import { DEFAULT_LOGO,defaultBranding,type Branding } from '@/lib/branding';

const BrandingContext=createContext({branding:defaultBranding,loaded:false,refresh:()=>Promise.resolve()});
export function BrandingProvider({children}:{children:ReactNode}){
 const [branding,setBranding]=useState<Branding>(defaultBranding),[loaded,setLoaded]=useState(false);
 const refresh=useCallback(async()=>{
  try{const response=await fetch('/api/branding',{cache:'no-store'});if(response.ok)setBranding(await response.json());}finally{setLoaded(true);}
 },[]);
 useEffect(()=>{
  const update=()=>{void refresh().catch(()=>{});};
  const storage=(event:StorageEvent)=>{if(event.key==='kawt-branding-revision')update();};
  update();const timer=setInterval(update,30000);
  window.addEventListener('focus',update);window.addEventListener('kawt-branding-updated',update);window.addEventListener('storage',storage);
  return()=>{clearInterval(timer);window.removeEventListener('focus',update);window.removeEventListener('kawt-branding-updated',update);window.removeEventListener('storage',storage);};
 },[refresh]);
 useEffect(()=>{
  const icons=document.querySelectorAll<HTMLLinkElement>('link[rel="icon"],link[rel="apple-touch-icon"]');
  icons.forEach(icon=>{icon.href=branding.logoUrl;});
 },[branding.logoUrl]);
 return <BrandingContext.Provider value={{branding,loaded,refresh}}>{children}</BrandingContext.Provider>;
}
export const useBranding=()=>useContext(BrandingContext);
export function BrandLogo({width=40,height=40,className=''}:{width?:number;height?:number;className?:string}){
 const {branding}=useBranding();const [failed,setFailed]=useState('');
 const src=failed===branding.logoUrl?DEFAULT_LOGO:branding.logoUrl;
 return <Image src={src} alt="Organization logo" width={width} height={height} unoptimized className={'object-contain '+className} onError={()=>setFailed(branding.logoUrl)}/>;
}
