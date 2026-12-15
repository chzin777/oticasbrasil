import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { ClientApp } from '../src/siteRoutes';
import { JsonLd } from '../src/lib/jsonLd';
import { VersionWatcher } from '../src/components/VersionWatcher';
import '../src/index.css';

const description = 'Óculos de sol e armações de grau originais das melhores marcas, com garantia, parcelamento e entrega para todo o Brasil ou retirada na loja.';
const siteBase = (process.env.SITE_URL || 'https://oticasbrasil.com.br').replace(/\/$/, '');

/* Quem é a loja para o Google (painel da marca, logo nos resultados) e o nome do site */
const organizationData = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Organization',
      '@id': `${siteBase}/#organizacao`,
      name: 'Óticas Brasil',
      legalName: 'UNILENTES INDUSTRIAL COMERCIAL DE LENTES LTDA',
      taxID: '01.536.747/0001-21',
      url: siteBase,
      logo: `${siteBase}/logos/logo-blue.png`,
      email: 'contato@oticasbrasil.com.br',
      sameAs: ['https://www.instagram.com/oticasbrasil.oficial/', 'https://www.facebook.com/oticasbrasilgo'],
    },
    {
      '@type': 'WebSite',
      '@id': `${siteBase}/#site`,
      name: 'Óticas Brasil',
      url: siteBase,
      inLanguage: 'pt-BR',
      publisher: { '@id': `${siteBase}/#organizacao` },
    },
  ],
};

export const metadata: Metadata = {
  metadataBase: new URL(process.env.SITE_URL || 'https://oticasbrasil.com.br'),
  // Verificação do site no Google Merchant Center / Search Console (não remover)
  verification: { google: 'OBHYyzs2CNuar6j9cje0wtR8n_qRTsoMTaKrJtiwSEg' },
  title: 'Óticas Brasil | Óculos de Sol e Armações de Grau Originais',
  description,
  applicationName: 'Óticas Brasil',
  robots: { index: true, follow: true, googleBot: { index: true, follow: true, 'max-image-preview': 'large', 'max-snippet': -1 } },
  manifest: '/site.webmanifest',
  icons: {
    icon: [
      { url: '/favicon-32x32.png', sizes: '32x32', type: 'image/png' },
      { url: '/favicon-16x16.png', sizes: '16x16', type: 'image/png' },
    ],
    shortcut: '/favicon.ico',
    apple: { url: '/apple-touch-icon.png', sizes: '180x180' },
  },
  openGraph: { title: 'Óticas Brasil | Óculos de Sol e Armações de Grau Originais', description, type: 'website', siteName: 'Óticas Brasil', locale: 'pt_BR' },
  twitter: { card: 'summary_large_image' },
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1, colorScheme: 'only light' };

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
        <JsonLd data={organizationData} />
        <ClientApp>{children}</ClientApp>
        <VersionWatcher />
      </body>
    </html>
  );
}
