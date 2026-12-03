import type { MetadataRoute } from 'next';
export const dynamic='force-dynamic';
export default function manifest():MetadataRoute.Manifest{return {name:'Khidmat-e-Alam Welfare Trust',short_name:'KAWT',description:'Integrated camp operations, care and donor stewardship',start_url:'/',display:'standalone',background_color:'#FDFBF7',theme_color:'#0B5D3B',icons:[{src:'/api/branding/logo',sizes:'any',purpose:'any'}]}}
