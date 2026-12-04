import { useEffect, useState } from 'react';

/**
 * Nomes de lojas no mesmo padrão do CRM (lib/stores.ts de lá):
 * o código real da unidade no ERP vem no nome cadastrado ("LJ 13 UNILENTES...", "OPTICA BRASIL LTDA LJ 05 (BAIXADA)")
 * e o rótulo exibido é "Loja 18 · Setor Bueno" (Goiânia mostra o bairro; outra cidade, a cidade, e o bairro junto
 * quando a cidade tem mais de uma loja). Razão social nunca aparece.
 */

export interface StoreRecord {
  id: string;
  name: string;
  address: string | null;
  address_number: string | null;
  complement: string | null;
  postal_code: string | null;
  city: string | null;
  state: string | null;
  neighborhoods: string[] | null;
  kind: string | null;
  lat: number | null;
  lng: number | null;
  number: number;
}

type StorePlace = { name?: string | null; neighborhoods?: string[] | null; city?: string | null };

/** Código da unidade no ERP lido do nome ("LJ 05" -> "5"), ou null quando o nome não traz "LJ <número>". */
export function storeErpCode(name: string | null | undefined): string | null {
  const match = /\bLJ\s*0*(\d+)/i.exec(name ?? '');
  return match ? match[1] || '0' : null;
}

const normalizeCode = (code: string | null | undefined) => (code ?? '').trim().replace(/^0+(?=\d)/, '');

const ACCENTS: Record<string, string> = {
  goiania: 'Goiânia', brasilia: 'Brasília', 'aparecida de goiania': 'Aparecida de Goiânia', 'jardim goias': 'Jardim Goiás',
  'setor leste vila nova': 'Setor Leste Vila Nova', 'setor aeroporto': 'Setor Aeroporto', aeroviario: 'Aeroviário', 'setor oeste': 'Setor Oeste',
  araguaina: 'Araguaína', paraiso: 'Paraíso', uberlandia: 'Uberlândia', 'res jardim campestre': 'Res. Jardim Campestre',
  'areal (aguas claras)': 'Areal (Águas Claras)', 'setor norte ferroviario': 'Setor Norte Ferroviário', 'parque amazonia': 'Parque Amazônia',
};

/** "SETOR BUENO" -> "Setor Bueno" (com acento nos nomes conhecidos). */
export function titlePlace(value: string | null | undefined): string {
  const text = (value ?? '').replace(/\s+/g, ' ').trim();
  if (!text) return '';
  const known = ACCENTS[text.toLowerCase()];
  if (known) return known;
  return text
    .toLowerCase()
    .replace(/(^|\s|\()(\S)/g, (_match, space: string, letter: string) => space + letter.toUpperCase())
    .replace(/(?<=\s)(De|Da|Do|Dos|Das|E|Os|As)(?=\s)/g, (word) => word.toLowerCase());
}

/** Rótulo reconhecível da unidade do ERP: "Loja 18 · Setor Bueno". Sem cadastro: "Loja 18". */
export function storeFriendlyLabel(stores: StorePlace[], code: string | null | undefined): string {
  const normalized = normalizeCode(code);
  if (!normalized) return 'Loja não informada';
  const store = stores.find((item) => storeErpCode(item.name) === normalized);
  const base = `Loja ${normalized}`;
  if (!store) return base;
  const city = titlePlace(store.city);
  const district = titlePlace(store.neighborhoods?.[0]);
  if (!city || /^goi[aâ]nia$/i.test(city)) return district ? `${base} · ${district}` : base;
  const sameCity = stores.filter((item) => storeErpCode(item.name) && titlePlace(item.city) === city).length;
  return sameCity > 1 && district ? `${base} · ${district}, ${city}` : `${base} · ${city}`;
}

/** Ordem natural ("Loja 2" antes de "Loja 10"). */
export const compareStoreNames = (a: string, b: string) => a.localeCompare(b, 'pt-BR', { numeric: true, sensitivity: 'base' });

/** Só unidades de venda (com "LJ <n>" no nome), sem duplicar o mesmo código, ordenadas pelo código. */
export function retailStores<T extends StorePlace>(stores: T[]): T[] {
  const seen = new Set<string>();
  return stores
    .filter((store) => {
      const code = storeErpCode(store.name);
      if (!code || seen.has(code)) return false;
      seen.add(code);
      return true;
    })
    .sort((a, b) => Number(storeErpCode(a.name)) - Number(storeErpCode(b.name)));
}

let storesCache: StoreRecord[] | null = null;
let storesRequest: Promise<StoreRecord[]> | null = null;

export function loadStores(): Promise<StoreRecord[]> {
  if (storesCache) return Promise.resolve(storesCache);
  if (!storesRequest) {
    storesRequest = fetch('/api/stores')
      .then((r) => (r.ok ? r.json() : { stores: [] }))
      .then((data: { stores?: StoreRecord[] }) => {
        storesCache = data.stores ?? [];
        return storesCache;
      })
      .catch(() => [])
      .finally(() => {
        storesRequest = null;
      });
  }
  return storesRequest;
}

/** Lojas cadastradas (carregadas uma vez por sessão). */
export function useStores(): { stores: StoreRecord[]; loading: boolean } {
  const [stores, setStores] = useState<StoreRecord[]>(storesCache ?? []);
  const [loading, setLoading] = useState(!storesCache);
  useEffect(() => {
    let cancelled = false;
    loadStores().then((list) => {
      if (cancelled) return;
      setStores(list);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  return { stores, loading };
}
