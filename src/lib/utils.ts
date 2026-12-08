/**
 * Utility function for conditional class names.
 * Simplified version without clsx/tailwind-merge dependencies.
 */
export function cn(...classes: (string | undefined | null | false)[]): string {
  return classes.filter(Boolean).join(' ');
}
/* CPF com dígitos verificadores válidos (espelha isValidCpf em server/index.js) */
export function isValidCpf(value: string): boolean {
  const cpf = String(value || '').replace(/\D/g, '');
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  const digit = (length: number) => {
    let sum = 0;
    for (let i = 0; i < length; i += 1) sum += Number(cpf[i]) * (length + 1 - i);
    const rest = (sum * 10) % 11;
    return rest === 10 ? 0 : rest;
  };
  return digit(9) === Number(cpf[9]) && digit(10) === Number(cpf[10]);
}

/* Lê a resposta como JSON; páginas de erro do proxy (HTML) viram uma mensagem amigável */
export async function readJsonResponse<T>(response: Response): Promise<T & { error?: string }> {
  try {
    return await response.json() as T & { error?: string };
  } catch {
    return { error: `O servidor não respondeu corretamente (erro ${response.status}). Tente novamente em instantes.` } as T & { error?: string };
  }
}

/* Máscaras de exibição: os dados continuam guardados só com números */
export function formatCpf(value: string): string {
  const d = String(value || '').replace(/\D/g, '').slice(0, 11);
  if (d.length > 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
  if (d.length > 6) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`;
  if (d.length > 3) return `${d.slice(0, 3)}.${d.slice(3)}`;
  return d;
}

export function formatPhone(value: string): string {
  const d = String(value || '').replace(/\D/g, '').slice(0, 11);
  if (d.length > 10) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length > 6) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  if (d.length > 2) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length > 0) return `(${d}`;
  return d;
}

/* Dados mínimos do comprador para cobrar: nome, e-mail, CPF válido e WhatsApp */
export function isCustomerComplete(customer: { name: string; email: string; cpf: string; phone: string }): boolean {
  return customer.name.trim().length >= 2
    && Boolean(customer.email.trim())
    && isValidCpf(customer.cpf)
    && customer.phone.replace(/\D/g, '').length >= 10;
}
