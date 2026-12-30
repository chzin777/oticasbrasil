import React from 'react';

const UPDATED_AT = '30 de dezembro de 2026';
const CONTACT_EMAIL = 'suporte@oticasbrasil.com.br';

const SECTIONS: { title: string; body: React.ReactNode }[] = [
  {
    title: '1. Quem somos',
    body: (
      <p>
        Esta política explica como a Óticas Brasil trata os dados pessoais de quem navega, cria conta ou compra na
        nossa loja online, em conformidade com a Lei Geral de Proteção de Dados (Lei nº 13.709/2018 — LGPD).
      </p>
    ),
  },
  {
    title: '2. Dados que coletamos',
    body: (
      <ul>
        <li><strong>Cadastro:</strong> nome, e-mail, CPF, telefone e endereço de entrega.</li>
        <li><strong>Login com Google:</strong> nome, e-mail e identificador da sua conta Google. Não temos acesso à sua senha do Google.</li>
        <li><strong>Compras:</strong> itens do pedido, valores, forma de pagamento e endereço de entrega.</li>
        <li><strong>Navegação:</strong> carrinho, lista de desejos e preferências salvos no seu navegador, além de dados técnicos de acesso (como endereço IP e tipo de dispositivo). Se você permitir, também medimos páginas visitadas, cliques e origem da visita com um código anônimo, guardado por até 180 dias.</li>
      </ul>
    ),
  },
  {
    title: '3. Para que usamos os dados',
    body: (
      <ul>
        <li>Criar e manter sua conta e permitir o acesso com e-mail ou Google.</li>
        <li>Processar pagamentos, emitir documentos fiscais e entregar seus pedidos.</li>
        <li>Enviar e-mails sobre sua conta e seus pedidos (como códigos de verificação e atualizações de entrega) e, no máximo uma vez por semana, um lembrete da sacola que você não finalizou.</li>
        <li>Prevenir fraudes e proteger a segurança da loja.</li>
        <li>Melhorar o site e, quando autorizado, enviar ofertas — você pode cancelar a qualquer momento.</li>
      </ul>
    ),
  },
  {
    title: '4. Com quem compartilhamos',
    body: (
      <>
        <p>Compartilhamos apenas o necessário para prestar o serviço:</p>
        <ul>
          <li><strong>Pagamentos:</strong> Asaas, que processa Pix, boleto e cartão. Não armazenamos os dados completos do seu cartão.</li>
          <li><strong>Entregas:</strong> transportadoras e Correios, com nome, endereço e telefone para a entrega.</li>
          <li><strong>E-mails transacionais:</strong> provedor de envio de e-mails (Resend).</li>
          <li><strong>Login:</strong> Google, quando você escolhe entrar com sua conta Google.</li>
          <li><strong>Medição de audiência e anúncios:</strong> Google Tag Manager e ferramentas como Google Analytics e Meta, quando ativadas, recebem dados de navegação, só se você aceitar no aviso de cookies.</li>
          <li><strong>Autoridades:</strong> quando exigido por lei ou ordem judicial.</li>
        </ul>
        <p>Não vendemos seus dados pessoais.</p>
      </>
    ),
  },
  {
    title: '5. Cookies e armazenamento local',
    body: (
      <p>
        Usamos cookies de sessão para manter você conectado com segurança e o armazenamento do navegador para guardar
        carrinho, lista de desejos e preferências: são essenciais para a loja funcionar. A medição de acessos e de anúncios só acontece
        se você aceitar no aviso de cookies, e a escolha pode ser mudada a qualquer momento em
        &ldquo;Preferências de cookies&rdquo;, no rodapé do site. Você também pode apagar esses dados nas configurações
        do seu navegador, mas algumas funções podem deixar de funcionar.
      </p>
    ),
  },
  {
    title: '6. Por quanto tempo guardamos',
    body: (
      <p>
        Mantemos os dados enquanto sua conta estiver ativa ou pelo tempo necessário para cumprir obrigações legais,
        fiscais e de defesa de direitos. Depois disso, os dados são excluídos ou anonimizados.
      </p>
    ),
  },
  {
    title: '7. Segurança',
    body: (
      <p>
        Adotamos medidas técnicas e administrativas para proteger seus dados, como conexão criptografada (HTTPS),
        senhas armazenadas com criptografia e acesso restrito às informações.
      </p>
    ),
  },
  {
    title: '8. Seus direitos',
    body: (
      <>
        <p>Pela LGPD, você pode a qualquer momento:</p>
        <ul>
          <li>confirmar se tratamos seus dados e acessá-los;</li>
          <li>corrigir dados incompletos ou desatualizados;</li>
          <li>pedir a exclusão, anonimização ou portabilidade dos dados;</li>
          <li>revogar consentimentos, como o recebimento de ofertas;</li>
          <li>saber com quem compartilhamos seus dados.</li>
        </ul>
        <p>
          Para exercer qualquer direito, escreva para{' '}
          <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
        </p>
      </>
    ),
  },
  {
    title: '9. Alterações desta política',
    body: (
      <p>
        Podemos atualizar esta política para refletir mudanças na loja ou na legislação. A data da última atualização
        fica sempre indicada no topo desta página.
      </p>
    ),
  },
];

export const PrivacyPolicyPage: React.FC = () => (
  <div className="max-w-[860px] mx-auto px-4 sm:px-8 pb-20">
    <header className="mb-10">
      <span className="inline-block text-xs font-bold uppercase tracking-widest text-[#061748] bg-[#dbee2c] px-3 py-1 rounded-full">
        Institucional
      </span>
      <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#061748] mt-4">Política de Privacidade</h1>
      <p className="text-sm text-[#45464f] mt-2">Última atualização: {UPDATED_AT}</p>
    </header>

    <div className="space-y-8 rounded-3xl bg-white border border-[#eceef0] p-6 sm:p-10 text-sm leading-relaxed text-[#2a2f3a] [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:space-y-1.5 [&_p+ul]:mt-2 [&_ul+p]:mt-3 [&_a]:text-[#4156b8] [&_a]:font-semibold [&_a:hover]:underline">
      {SECTIONS.map((section) => (
        <section key={section.title}>
          <h2 className="text-lg font-bold text-[#061748] mb-3">{section.title}</h2>
          {section.body}
        </section>
      ))}
    </div>
  </div>
);
