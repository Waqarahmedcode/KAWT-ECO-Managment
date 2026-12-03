import { redirect } from 'next/navigation';
import { requireRole } from '@/lib/auth';
import { BrandSettings } from '@/components/BrandSettings';
export const dynamic='force-dynamic';
export default async function SettingsPage(){
 try{await requireRole(['admin']);}catch(error){
  if(error instanceof Error&&error.message==='UNAUTHENTICATED')redirect('/login');
  return <main className="mx-auto max-w-xl p-8"><h1 className="font-serif text-2xl">Administrator access required</h1><p className="mt-4">Only an administrator can change shared branding.</p></main>;
 }
 return <main className="mx-auto max-w-4xl space-y-6 px-4 py-8 text-emerald-950"><div><h1 className="font-serif text-3xl">Main settings</h1><p className="mt-2 text-sm text-slate-600">Manage the logo and website address used across the organization.</p></div><BrandSettings/></main>;
}
