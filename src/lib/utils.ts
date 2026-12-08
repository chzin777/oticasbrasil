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
