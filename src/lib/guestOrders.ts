/* Pedidos feitos sem cadastro neste navegador. Cada um tem um código secreto (o mesmo do link do e-mail)
   que abre só aquele pedido; ele vai no cabeçalho das chamadas em vez do login. */

const STORAGE_KEY = 'oticas:pedidos-sem-cadastro';
const MAX_ORDERS = 10;

export interface GuestOrderRef {
  id: string;
  token: string;
  savedAt: number;
}

// Cópia em memória: navegador que bloqueia o localStorage ainda acompanha o pedido até fechar a página
let memory: GuestOrderRef[] = [];

export const guestOrders = (): GuestOrderRef[] => {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]') as GuestOrderRef[];
    if (Array.isArray(saved) && saved.length) return saved.filter((order) => order?.id && order?.token);
  } catch {
    // sem localStorage: usa a memória
  }
  return memory;
};

const store = (orders: GuestOrderRef[]) => {
  memory = orders.slice(0, MAX_ORDERS);
  try {
    if (memory.length) localStorage.setItem(STORAGE_KEY, JSON.stringify(memory));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // sem localStorage: fica só na memória
  }
};

export const saveGuestOrder = (id: string, token: string) =>
  store([{ id, token, savedAt: Date.now() }, ...guestOrders().filter((order) => order.id !== id)]);

/* Pedidos que passaram para uma conta: o código deixa de valer */
export const clearGuestOrders = () => store([]);

export const orderHeaders = (orderId: string): Record<string, string> => {
  const token = guestOrders().find((order) => order.id === orderId)?.token;
  return token ? { 'X-Order-Token': token } : {};
};

/* Página do pedido: a da conta ou, para quem comprou sem cadastro, a que abre com o código */
export const orderPath = (orderId: string) =>
  (guestOrders().some((order) => order.id === orderId) ? `/pedido/${orderId}` : `/minhas-compras?pedido=${orderId}`);
