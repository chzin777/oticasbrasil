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

/**
 * Telefone fixo e WhatsApp de cada unidade, pelo código do ERP (o cadastro das lojas não traz contato).
 * Araguaína: na lista de atendimento os códigos 307 e 309 estão trocados em relação ao ERP; aqui vale o endereço do ERP.
 */
const STORE_CONTACTS: Record<string, { phone?: string; whatsapp?: string }> = {
  '1': { phone: '(62) 3096-5601', whatsapp: '(62) 99273-4781' },
  '2': { phone: '(62) 3638-4068', whatsapp: '(62) 99273-4796' },
  '3': { phone: '(62) 3638-2948', whatsapp: '(62) 99273-4816' },
  '4': { phone: '(62) 3638-3687', whatsapp: '(62) 99273-4827' },
  '7': { phone: '(62) 3624-9256', whatsapp: '(62) 99273-4842' },
  '8': { phone: '(62) 3638-5641', whatsapp: '(62) 99273-4859' },
  '10': { phone: '(62) 3638-4725', whatsapp: '(62) 99273-4865' },
  '11': { phone: '(62) 3638-4093', whatsapp: '(62) 99273-4878' },
  '12': { phone: '(62) 3638-5381', whatsapp: '(62) 99273-4887' },
  '13': { whatsapp: '(62) 99273-4958' },
  '14': { phone: '(62) 3636-5444', whatsapp: '(62) 99273-4963' },
  '16': { phone: '(62) 3621-2797', whatsapp: '(62) 99375-5386' },
  '17': { whatsapp: '(62) 99273-4999' },
  '18': { phone: '(62) 3638-3166', whatsapp: '(62) 99273-5998' },
  '19': { whatsapp: '(62) 99273-4832' },
  '21': { phone: '(62) 3638-7054', whatsapp: '(62) 99273-5632' },
  '22': { phone: '(62) 3638-3609', whatsapp: '(62) 99273-4985' },
  '23': { whatsapp: '(62) 99273-5405' },
  '25': { whatsapp: '(62) 99273-5514' },
  '27': { phone: '(62) 3638-2039', whatsapp: '(62) 99214-9914' },
  '28': { whatsapp: '(62) 99115-2309' },
  '29': { whatsapp: '(62) 99114-7229' },
  '30': { whatsapp: '(62) 99211-2294' },
  '31': { phone: '(62) 3605-8191', whatsapp: '(62) 99273-5520' },
  '33': { phone: '(62) 3638-5225', whatsapp: '(62) 99649-6864' },
  '35': { phone: '(62) 3281-9739', whatsapp: '(62) 99137-7298' },
  '36': { phone: '(62) 3636-5335', whatsapp: '(62) 99375-4150' },
  '37': { phone: '(62) 3636-7673', whatsapp: '(62) 99273-4977' },
  '201': { whatsapp: '(61) 99842-9117' },
  '202': { whatsapp: '(61) 99858-9236' },
  '203': { phone: '(61) 3326-9202', whatsapp: '(61) 99878-7302' },
  '301': { whatsapp: '(63) 98468-4956' },
  '303': { whatsapp: '(63) 98415-6085' },
  '305': { whatsapp: '(63) 99106-4501' },
  '306': { whatsapp: '(63) 99280-0836' },
  '307': { whatsapp: '(63) 99109-4370' },
  '309': { whatsapp: '(63) 99112-4874' },
};

/** Contato da unidade pelo nome cadastrado ("LJ 13 UNILENTES..."); vazio quando não há número conhecido. */
export const storeContact = (name: string | null | undefined) => STORE_CONTACTS[storeErpCode(name) ?? ''] ?? {};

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
