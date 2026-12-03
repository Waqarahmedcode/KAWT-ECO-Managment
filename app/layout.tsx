import './globals.css';
import type { Metadata } from 'next';
import { PwaRegistration } from '@/components/PwaRegistration';
import { BrandingProvider } from '@/components/Branding';
import { AppHeader } from '@/components/AppHeader';
export const metadata: Metadata = { title: 'KAWT | Camp Operations & Growth', description:'Khidmat-e-Alam Welfare Trust — medical camp management, financial stewardship and donor impact',icons:{icon:'/api/branding/logo',apple:'/api/branding/logo'} };
export default function RootLayout({children}:{children:React.ReactNode}) {return <html lang="en"><body><BrandingProvider><AppHeader/>{children}</BrandingProvider><PwaRegistration/></body></html>}
