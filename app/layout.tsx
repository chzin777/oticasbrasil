import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { ClientApp } from '../src/siteRoutes';
import '../src/index.css';

const description = 'Checkout de alta precisão óptica, personalização de lentes graduadas e curadoria exclusiva de armações de luxo.';

export const metadata: Metadata = {
  metadataBase: new URL(process.env.SITE_URL || 'https://loja.oticasbrasil.com.br'),
  // Verificação do site no Google Merchant Center / Search Console (não remover)
  verification: { google: 'OBHYyzs2CNuar6j9cje0wtR8n_qRTsoMTaKrJtiwSEg' },
  title: 'Óticas Brasil | Loja oficial',
  description,
  manifest: '/site.webmanifest',
  icons: {
    icon: [
      { url: '/favicon-32x32.png', sizes: '32x32', type: 'image/png' },
      { url: '/favicon-16x16.png', sizes: '16x16', type: 'image/png' },
    ],
    shortcut: '/favicon.ico',
    apple: { url: '/apple-touch-icon.png', sizes: '180x180' },
  },
  openGraph: { title: 'Óticas Brasil | Loja oficial', description, type: 'website' },
  twitter: { card: 'summary_large_image' },
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@20..48,100..700,0..1,-50..200" rel="stylesheet" />
      </head>
      <body className="bg-[#f7f9fb] text-[#191c1e] antialiased" suppressHydrationWarning>
        <ClientApp>{children}</ClientApp>
      </body>
    </html>
  );
}
