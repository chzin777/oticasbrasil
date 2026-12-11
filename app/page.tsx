import type { Metadata } from 'next';
import { SeoContent, SiteRoute } from '../src/siteRoutes';

const title = 'Óticas Brasil | Óculos de Sol e Armações de Grau Originais';
const description = 'Loja oficial da Óticas Brasil: óculos de sol e armações de grau originais das melhores marcas, com garantia, parcelamento e entrega para todo o Brasil ou retirada na loja.';

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: '/' },
  openGraph: { title, description, url: '/', type: 'website', siteName: 'Óticas Brasil', locale: 'pt_BR', images: [{ url: '/android-chrome-512x512.png', alt: 'Óticas Brasil' }] },
};

export default function Page() {
  return (
    <>
      <SeoContent>
        <h1>Óticas Brasil: óculos de sol e armações de grau originais</h1>
        <p>{description}</p>
        <nav aria-label="Categorias">
          <a href="/oculos-de-sol">Óculos de sol</a> · <a href="/armacoes">Armações de grau</a> · <a href="/rayban-meta">Ray-Ban Meta</a> · <a href="/todos-os-produtos">Todos os produtos</a> · <a href="/quem-somos">Quem somos</a>
        </nav>
      </SeoContent>
      <SiteRoute name="home" />
    </>
  );
}
