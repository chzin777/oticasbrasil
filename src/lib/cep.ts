export interface CepAddress {
  street: string;
  neighborhood: string;
  city: string;
  state: string;
}

export const cepDigits = (value: string) => value.replace(/\D/g, '').slice(0, 8);

/* Máscara 00000-000 enquanto a pessoa digita */
export const formatCep = (value: string) => {
  const digits = cepDigits(value);
  return digits.length > 5 ? `${digits.slice(0, 5)}-${digits.slice(5)}` : digits;
};

/* Busca rua, bairro, cidade e UF no ViaCEP; null quando o CEP não existe ou o serviço falha */
export const lookupCepAddress = async (value: string): Promise<CepAddress | null> => {
  const cep = cepDigits(value);
  if (cep.length !== 8) return null;
  try {
    const response = await fetch(`https://viacep.com.br/ws/${cep}/json/`);
    if (!response.ok) return null;
    const data = await response.json() as { erro?: boolean | string; logradouro?: string; bairro?: string; localidade?: string; uf?: string };
    if (data.erro) return null;
    return {
      street: data.logradouro || '',
      neighborhood: data.bairro || '',
      city: data.localidade || '',
      state: data.uf || '',
    };
  } catch {
    return null;
  }
};
