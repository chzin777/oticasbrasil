/* Correios (API CWS do contrato): preço e prazo de frete e rastreio dos objetos.
   Credenciais só no .env do servidor: CORREIOS_USER, CORREIOS_API_CODE e CORREIOS_POSTING_CARD (cartão de postagem). */

const API = 'https://api.correios.com.br';
const user = process.env.CORREIOS_USER || '';
const apiCode = process.env.CORREIOS_API_CODE || '';
const postingCard = process.env.CORREIOS_POSTING_CARD || '0072199733';

export const correiosConfigured = Boolean(user && apiCode && postingCard);

/* Serviços oferecidos na loja (códigos do contrato) */
export const SHIPPING_SERVICES = {
  pac: { code: '03298', name: 'PAC' },
  sedex: { code: '03220', name: 'SEDEX' },
  sedex12: { code: '03140', name: 'SEDEX 12' },
  sedex10: { code: '03158', name: 'SEDEX 10' },
};

export class CorreiosError extends Error {}

let tokenCache = null;

const authenticate = async () => {
  if (tokenCache && tokenCache.expiresAt - Date.now() > 10 * 60 * 1000) return tokenCache;
  const response = await fetch(`${API}/token/v1/autentica/cartaopostagem`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${Buffer.from(`${user}:${apiCode}`).toString('base64')}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ numero: postingCard }),
    signal: AbortSignal.timeout(10000),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.token) {
    throw new CorreiosError(`Falha ao autenticar nos Correios (${response.status}): ${(result.msgs || []).join(' ') || 'sem detalhes'}`);
  }
  const expiresAt = Date.parse(`${result.expiraEm}${result.zoneOffset || '-03:00'}`);
  tokenCache = {
    token: result.token,
    contract: result.cartaoPostagem?.contrato,
    dr: result.cartaoPostagem?.dr,
    cnpj: result.cnpj,
    expiresAt: Number.isFinite(expiresAt) ? expiresAt : Date.now() + 60 * 60 * 1000,
  };
  return tokenCache;
};

const request = async (path) => {
  const auth = await authenticate();
  const response = await fetch(`${API}${path}`, {
    headers: { Authorization: `Bearer ${auth.token}`, 'Accept-Language': 'pt-BR' },
    signal: AbortSignal.timeout(10000),
  });
  const result = await response.json().catch(() => ({}));
  if (response.status === 401) tokenCache = null;
  if (!response.ok) throw new CorreiosError((result.msgs || []).join(' ') || `Correios respondeu ${response.status}`);
  return result;
};

const brNumber = (value) => Number(String(value ?? '').replace(/\./g, '').replace(',', '.'));
const digits = (value) => String(value || '').replace(/\D/g, '');

/* Pacote do pedido: caixa padrão do painel; o peso cresce com a quantidade de itens */
const packageFor = (delivery, quantity) => ({
  weight: Math.max(1, Math.round(delivery.packageWeight * Math.max(1, quantity))),
  length: delivery.packageLength,
  width: delivery.packageWidth,
  height: Math.min(100, delivery.packageHeight * Math.max(1, Math.ceil(quantity / 2))),
});

/* Preço e prazo de um serviço (cache de 6 horas por trecho e pacote) */
const quoteService = async (redis, service, origin, destination, pkg) => {
  const auth = await authenticate();
  const cacheKey = `correios:quote:${service.code}:${origin}:${destination}:${pkg.weight}:${pkg.length}x${pkg.width}x${pkg.height}`;
  const cached = await redis.get(cacheKey).catch(() => null);
  if (cached) return JSON.parse(cached);
  const params = new URLSearchParams({
    cepOrigem: origin,
    cepDestino: destination,
    psObjeto: String(pkg.weight),
    tpObjeto: '2',
    comprimento: String(pkg.length),
    largura: String(pkg.width),
    altura: String(pkg.height),
    nuContrato: String(auth.contract || ''),
    nuDR: String(auth.dr || ''),
  });
  let result;
  try {
    const [price, deadline] = await Promise.all([
      request(`/preco/v1/nacional/${service.code}?${params}`),
      request(`/prazo/v1/nacional/${service.code}?cepOrigem=${origin}&cepDestino=${destination}`),
    ]);
    const value = brNumber(price.pcFinal);
    result = Number.isFinite(value) && value > 0 && Number.isFinite(Number(deadline.prazoEntrega))
      ? { price: Math.round(value * 100) / 100, days: Number(deadline.prazoEntrega) }
      : null;
  } catch (error) {
    // Serviço que não atende o trecho (ex.: SEDEX 10 fora das capitais) só não aparece
    if (!(error instanceof CorreiosError)) throw error;
    result = null;
  }
  await redis.set(cacheKey, JSON.stringify(result), { expiration: { type: 'EX', value: 6 * 60 * 60 } }).catch(() => {});
  return result;
};

/* Opções de entrega para o CEP: [{ service, name, price, days }] do mais barato para o mais caro */
export const quoteShipping = async (redis, delivery, cepDestination, quantity) => {
  const origin = digits(delivery.originCep);
  const destination = digits(cepDestination);
  if (!correiosConfigured || origin.length !== 8) return { configured: false, options: [] };
  if (destination.length !== 8) throw new CorreiosError('Informe um CEP válido.');
  const pkg = packageFor(delivery, quantity);
  const enabled = Object.entries(SHIPPING_SERVICES).filter(([key]) => delivery.services[key]);
  const quotes = await Promise.all(enabled.map(async ([key, service]) => {
    const quote = await quoteService(redis, service, origin, destination, pkg);
    return quote ? { service: key, name: service.name, price: quote.price, days: quote.days + delivery.handlingDays } : null;
  }));
  const options = quotes.filter(Boolean).sort((a, b) => a.price - b.price);
  if (!options.length) throw new CorreiosError('Os Correios não entregam neste CEP. Confira o CEP ou escolha retirar na loja.');
  return { configured: true, options };
};

/* Frete grátis da regra do painel: vale para os serviços escolhidos no painel (ex.: só PAC; SEDEX segue pago)
   ou, sem serviço escolhido, para a opção mais barata */
export const applyFreeShipping = (options, freeShipping, services = []) => {
  if (!freeShipping) return options;
  const isFree = (option, index) => (services.length ? services.includes(option.service) : index === 0);
  return options.map((option, index) => (isFree(option, index) ? { ...option, originalPrice: option.price, price: 0, free: true } : option));
};

/* ---------- Rastreio ---------- */

const DELIVERED = new Set(['BDE', 'BDI', 'BDR']);

export const trackObject = async (redis, code) => {
  const clean = String(code || '').trim().toUpperCase();
  if (!/^[A-Z]{2}\d{9}[A-Z]{2}$/.test(clean)) return null;
  const cacheKey = `correios:track:${clean}`;
  const cached = await redis.get(cacheKey).catch(() => null);
  if (cached) return JSON.parse(cached);
  const result = await request(`/srorastro/v1/objetos/${clean}?resultado=T`);
  const object = Array.isArray(result.objetos) ? result.objetos[0] : null;
  const events = (Array.isArray(object?.eventos) ? object.eventos : []).map((event) => {
    const place = event.unidade?.endereco || {};
    const destination = event.unidadeDestino?.endereco || {};
    return {
      code: event.codigo,
      type: event.tipo,
      description: event.descricao || '',
      detail: event.detalhe || '',
      date: event.dtHrCriado || null,
      place: [event.unidade?.tipo, [place.cidade, place.uf].filter(Boolean).join('/')].filter(Boolean).join(' · '),
      destination: [destination.cidade, destination.uf].filter(Boolean).join('/'),
    };
  });
  const tracking = {
    code: clean,
    message: object?.mensagem || null,
    delivered: events.some((event) => DELIVERED.has(event.code) && ['01', '1'].includes(String(event.type))),
    events,
  };
  await redis.set(cacheKey, JSON.stringify(tracking), { expiration: { type: 'EX', value: 30 * 60 } }).catch(() => {});
  return tracking;
};

/* ---------- Etiqueta (pré-postagem do contrato) ----------
   Pedido pago vira pré-postagem: os Correios devolvem o código de rastreio e o rótulo em PDF.
   Pré-postagem não postada expira sozinha e não é cobrada. */

const send = async (method, path, body) => {
  const auth = await authenticate();
  const response = await fetch(`${API}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${auth.token}`,
      'Accept-Language': 'pt-BR',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30000),
  });
  const result = await response.json().catch(() => ({}));
  if (response.status === 401) tokenCache = null;
  if (!response.ok) {
    throw new CorreiosError((result.msgs || []).join(' ') || result.mensagem || result.detail || `Correios respondeu ${response.status}`);
  }
  return result;
};

const cut = (value, size) => String(value ?? '').trim().slice(0, size);

const party = ({ name, document, phone, address }) => {
  const doc = digits(document);
  const tel = digits(phone).replace(/^55(?=\d{10,11}$)/, '');
  return {
    nome: cut(name, 50),
    ...(doc.length === 11 || doc.length === 14 ? { cpfCnpj: doc } : {}),
    ...(tel.length === 11 ? { dddCelular: tel.slice(0, 2), celular: tel.slice(2) } : {}),
    ...(tel.length === 10 ? { dddTelefone: tel.slice(0, 2), telefone: tel.slice(2) } : {}),
    endereco: {
      cep: digits(address.cep),
      logradouro: cut(address.street, 50),
      numero: cut(address.number, 6) || 'S/N',
      complemento: cut(address.complement, 30),
      bairro: cut(address.neighborhood, 30),
      cidade: cut(address.city, 30),
      uf: cut(address.state, 2).toUpperCase(),
    },
  };
};

/* Cria a pré-postagem do pedido: { id, trackingCode } */
export const createShippingLabel = async ({ delivery, serviceKey, sender, recipient, items, orderId }) => {
  const service = SHIPPING_SERVICES[serviceKey];
  if (!service) throw new CorreiosError(`Serviço de entrega desconhecido: ${serviceKey || 'nenhum'}.`);
  const auth = await authenticate();
  const quantity = items.reduce((sum, item) => sum + item.quantity, 0);
  const pkg = packageFor(delivery, quantity);
  const result = await send('POST', '/prepostagem/v1/prepostagens', {
    idCorreios: user,
    numeroCartaoPostagem: postingCard,
    remetente: party({ ...sender, document: auth.cnpj }),
    destinatario: party(recipient),
    codigoServico: service.code,
    pesoInformado: String(pkg.weight),
    codigoFormatoObjetoInformado: '2',
    alturaInformada: String(pkg.height),
    larguraInformada: String(pkg.width),
    comprimentoInformado: String(pkg.length),
    diametroInformado: '0',
    cienteObjetoNaoProibido: 1,
    itensDeclaracaoConteudo: items.map((item) => ({
      conteudo: cut(item.name || 'Óculos', 80),
      quantidade: String(item.quantity),
      valor: (Math.round(item.value * 100) / 100).toFixed(2),
    })),
    observacao: `Pedido ${orderId.slice(0, 8).toUpperCase()}`,
    modalidadePagamento: '2',
    solicitarColeta: 'N',
    logisticaReversa: 'N',
  });
  if (!result.id || !result.codigoObjeto) throw new CorreiosError('Os Correios não devolveram o código da etiqueta.');
  return { id: String(result.id), trackingCode: String(result.codigoObjeto) };
};

/* Rótulo em PDF (os Correios geram em segundo plano; o recibo leva alguns segundos para ficar pronto) */
export const shippingLabelPdf = async (trackingCode) => {
  const { idRecibo } = await send('POST', '/prepostagem/v1/prepostagens/rotulo/assincrono/pdf', {
    codigosObjeto: [trackingCode],
    idCorreios: user,
    numeroCartaoPostagem: postingCard,
    tipoRotulo: 'P',
    formatoRotulo: 'ET',
    imprimeRemetente: 'S',
    layoutImpressao: 'PADRAO',
  });
  if (!idRecibo) throw new CorreiosError('Os Correios não geraram o rótulo.');
  let message = '';
  for (let attempt = 0; attempt < 8; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    const file = await send('GET', `/prepostagem/v1/prepostagens/rotulo/download/assincrono/${encodeURIComponent(idRecibo)}`);
    if (file.dados) return Buffer.from(file.dados, 'base64');
    message = file.mensagem || '';
    if (/PPN-288/.test(message)) break;
  }
  throw new CorreiosError(/PPN-288/.test(message)
    ? 'Os Correios ainda estão liberando esta etiqueta. Tente de novo em alguns segundos.'
    : message || 'Os Correios ainda estão gerando o rótulo. Tente de novo em alguns segundos.');
};

/* Cancela a pré-postagem (só dá enquanto o objeto não foi postado) */
export const cancelShippingLabel = async (labelId) => {
  await send('DELETE', `/prepostagem/v1/prepostagens/${encodeURIComponent(labelId)}`);
};
