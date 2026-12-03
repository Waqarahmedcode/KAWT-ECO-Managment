import 'server-only';
import { createClient } from '@supabase/supabase-js';
export function credentialManagementAvailable(){return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL&&process.env.SUPABASE_SERVICE_ROLE_KEY);}
export function labAuthAdministrator(){
 if(!credentialManagementAvailable())throw Object.assign(new Error('Configure the Supabase service-role credential securely in hosting settings to manage staff passwords.'),{code:'P0001'});
 return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.SUPABASE_SERVICE_ROLE_KEY!,{auth:{persistSession:false,autoRefreshToken:false}});
}
