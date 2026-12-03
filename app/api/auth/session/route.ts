import { z } from 'zod';
import { getSupabase } from '@/lib/supabase';
import { bootstrapFirstAdministrator } from '@/lib/first-administrator';
import { sameOrigin,workspaceError } from '@/lib/actor-db';
import { getPool } from '@/lib/db';
import { sessionId } from '@/lib/lab-staff';
import { departmentSignupRedirect } from '@/lib/laboratory-onboarding';

export async function POST(request:Request){try{
 sameOrigin(request);
 const input=z.object({action:z.enum(['signin','signup','signout']),email:z.string().email().optional(),password:z.string().min(12).max(200).optional(),full_name:z.string().trim().min(2).max(140).optional(),entrypoint:z.enum(['main','lab','pharmacy']).optional()}).parse(await request.json());
 const supabase=await getSupabase();
 if(input.action==='signout'){const {data:{user}}=await supabase.auth.getUser();const session=(await supabase.auth.getSession()).data.session;if(user){const pool=getPool();await pool.query("update public.kawt_lab_duty set ended_at=now(),end_reason='Signed out' where user_id=$1 and ended_at is null",[user.id]);if(session)await pool.query('delete from public.kawt_lab_staff_sessions where user_id=$1 and session_id=$2',[user.id,sessionId(session.access_token)]);}await supabase.auth.signOut();return Response.json({signedOut:true})}
 if(!input.email||!input.password)return Response.json({error:'Email and password are required; passwords must contain at least 12 characters'},{status:400});
 const site=process.env.NEXT_PUBLIC_SITE_URL??request.url;
 const result=input.action==='signup'?await supabase.auth.signUp({email:input.email,password:input.password,options:{data:{full_name:input.full_name,...(input.entrypoint&&input.entrypoint!=='main'?{department_portal:input.entrypoint}:{})},emailRedirectTo:input.entrypoint==='lab'?departmentSignupRedirect(site):input.entrypoint==='pharmacy'?departmentSignupRedirect(site,'/pharmacy/access'):new URL('/auth/callback',site).toString()}}):await supabase.auth.signInWithPassword({email:input.email,password:input.password});
 if(result.error)return Response.json({error:input.action==='signin'?'Unable to sign in. Check your credentials and email confirmation.':result.error.message},{status:400});
 if(result.data.session&&result.data.user)await bootstrapFirstAdministrator(result.data.user);
 return Response.json({authenticated:Boolean(result.data.session),confirmationRequired:!result.data.session});
}catch(error){if(error instanceof z.ZodError)return Response.json({error:'Check your email and password format'},{status:400});return workspaceError(error)}}
