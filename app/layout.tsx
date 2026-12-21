import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import { RegisterServiceWorker } from '@/components/pwa/register-service-worker';
import './globals.css';

const inter = Inter({
  variable: '--font-inter',
  subsets: ['latin'],
  display: 'swap',
});

export const metadata: Metadata = {
  title: { default: 'Zuno', template: '%s · Zuno' },
  description: 'Para onde vai cada real e onde investir no mês.',
  applicationName: 'Zuno',
  appleWebApp: { capable: true, title: 'Zuno', statusBarStyle: 'black-translucent' },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: '#0b0b0f',
  colorScheme: 'dark',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className={`dark ${inter.variable} h-full antialiased`}>
      <body className="min-h-full">
        {children}
        <RegisterServiceWorker />
      </body>
    </html>
  );
}
