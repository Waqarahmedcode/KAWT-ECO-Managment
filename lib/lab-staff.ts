import { z } from 'zod';
export const staffId=z.string().trim().toLowerCase().regex(/^[a-z][a-z0-9._-]{2,39}$/,'Use 3–40 letters, numbers, dots, underscores or dashes, starting with a letter.');
export const staffLogin=z.object({username:staffId,password:z.string().min(12).max(200)}).strict();
export const staffAction=z.discriminatedUnion('action',[
 z.object({action:z.literal('create'),username:staffId,full_name:z.string().trim().min(2).max(140),laboratory_name:z.string().trim().min(1).max(180)}).strict(),
 z.object({action:z.enum(['reset','disable','enable']),user_id:z.uuid(),revision:z.number().int().positive()}).strict(),
]);
// Only decode IDs from tokens already validated by Supabase getUser(), or
// tokens just returned by signInWithPassword(). This does not verify a token.
export function sessionId(token:string){try{return z.uuid().parse(JSON.parse(Buffer.from(token.split('.')[1],'base64url').toString()).session_id);}catch{return null;}}
