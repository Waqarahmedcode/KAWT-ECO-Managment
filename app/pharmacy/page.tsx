import { redirect } from 'next/navigation';
import { pharmacyTransaction } from '@/lib/pharmacy-server';
import PharmacyWorkspace from '@/components/pharmacy/PharmacyWorkspace';
export const dynamic='force-dynamic';
export default async function PharmacyPage(){
 try{await pharmacyTransaction(false,async()=>true);}catch(error){if(error instanceof Error&&error.message==='UNAUTHENTICATED')redirect('/pharmacy/login');if(error instanceof Error&&error.message==='FORBIDDEN')redirect('/pharmacy/access');throw error;}
 return <PharmacyWorkspace/>;
}
