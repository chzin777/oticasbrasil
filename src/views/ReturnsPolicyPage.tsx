import React from 'react';
import Link from 'next/link';

const UPDATED_AT = '14 de dezembro de 2026';
const CONTACT_EMAIL = 'suporte@oticasbrasil.com.br';

/* Política de trocas e devoluções da loja online (mesmas regras do pedido em Minhas compras: 30 dias após o recebimento,
   resposta em até 2 dias úteis). Exigida pelo Google Merchant Center. */
const SECTIONS: { title: string; body: React.ReactNode }[] = [
  {
    title: '1. Prazo',
    body: (
      <>
        <p>
          Você pode pedir a <strong>troca ou a devolução</strong> de produtos comprados na loja online em até{' '}
          <strong>30 dias corridos após o recebimento</strong>, com ou sem defeito.
        </p>
        <p>
          Esse prazo já inclui o direito de arrependimento de 7 dias previsto no Código de Defesa do Consumidor (art. 49) para
          compras feitas pela internet.
        </p>
      </>
    ),
  },
  {
    title: '2. Como pedir',
    body: (
      <ul>
        <li>
          Entre em <Link href="/minhas-compras">Minhas compras</Link>, abra o pedido e toque em <strong>Trocar ou devolver</strong>.
        </li>
        <li>Escolha o produto, se quer troca ou devolução e o motivo.</li>
        <li>Respondemos em até <strong>2 dias úteis</strong> por e-mail com as instruções de envio.</li>
        <li>
          Se preferir, fale com a gente pelo e-mail <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
        </li>
      </ul>
    ),
  },
  {
    title: '3. Condições do produto',
    body: (
      <ul>
        <li>O produto deve voltar sem sinais de uso indevido, com estojo, flanela, etiquetas e acessórios que o acompanharam.</li>
        <li>Envie junto a nota fiscal ou o número do pedido.</li>
        <li>
          Lentes de grau são feitas sob medida para a sua receita. Se você tiver dificuldade de adaptação, refazemos as lentes
          conforme as condições informadas na compra; defeitos de fabricação são sempre trocados.
        </li>
      </ul>
    ),
  },
  {
    title: '4. Frete da devolução',
    body: (
      <p>
        Em caso de defeito, produto errado ou arrependimento dentro de 7 dias após o recebimento, o frete de volta é por
        nossa conta: enviamos as instruções de postagem sem custo para você. Nos demais casos, informamos as condições de
        envio na resposta ao seu pedido.
      </p>
    ),
  },
  {
    title: '5. Troca',
    body: (
      <p>
        Na troca, você escolhe outro modelo, cor ou tamanho. Se o novo produto tiver valor diferente, a diferença é paga ou
        devolvida a você. O novo produto é enviado depois que recebermos e conferirmos o item devolvido.
      </p>
    ),
  },
  {
    title: '6. Reembolso',
    body: (
      <>
        <p>Depois que recebermos e conferirmos o produto, devolvemos o valor pago pela mesma forma de pagamento:</p>
        <ul>
          <li><strong>Cartão de crédito:</strong> estorno pedido à operadora; aparece na fatura em até 2 ciclos.</li>
          <li><strong>Pix:</strong> devolução para a conta que fez o pagamento.</li>
          <li><strong>Boleto:</strong> transferência para a conta bancária que você informar.</li>
        </ul>
      </>
    ),
  },
  {
    title: '7. Pedido cancelado antes do envio',
    body: (
      <p>
        Se o pedido ainda não foi enviado, você pode cancelá-lo em Minhas compras e o valor é devolvido pela mesma forma de
        pagamento, sem necessidade de devolver nada.
      </p>
    ),
  },
];

export const ReturnsPolicyPage: React.FC = () => (
  <div className="max-w-[860px] mx-auto px-4 sm:px-8 pb-20">
    <header className="mb-10">
      <span className="inline-block text-xs font-bold uppercase tracking-widest text-[#061748] bg-[#dbee2c] px-3 py-1 rounded-full">
        Institucional
      </span>
      <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#061748] mt-4">Trocas e Devoluções</h1>
      <p className="text-sm text-[#45464f] mt-2">Última atualização: {UPDATED_AT}</p>
    </header>

    <div className="space-y-8 rounded-3xl bg-white border border-[#eceef0] p-6 sm:p-10 text-sm leading-relaxed text-[#2a2f3a] [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:space-y-1.5 [&_p+ul]:mt-2 [&_ul+p]:mt-3 [&_p+p]:mt-3 [&_a]:text-[#4156b8] [&_a]:font-semibold [&_a:hover]:underline">
      {SECTIONS.map((section) => (
        <section key={section.title}>
          <h2 className="text-lg font-bold text-[#061748] mb-3">{section.title}</h2>
          {section.body}
        </section>
      ))}
    </div>
  </div>
);
