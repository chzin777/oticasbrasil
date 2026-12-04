import React from 'react';

interface SpecialistChatProps {
  isOpen: boolean;
  onClose: () => void;
  /** Número do WhatsApp só com dígitos, já com DDI (ex: 5562993747027). */
  whatsappNumber: string;
}

const TOPICS = [
  { id: 'lentes', label: 'Dúvidas sobre Lentes', icon: 'visibility', message: 'Olá! Tenho dúvidas sobre lentes e tratamentos.' },
  { id: 'armacoes', label: 'Escolher Armação', icon: 'eyeglasses', message: 'Olá! Preciso de ajuda para escolher uma armação.' },
  { id: 'medidas', label: 'Guia de Medidas', icon: 'straighten', message: 'Olá! Gostaria de ajuda com o guia de medidas.' },
  { id: 'pagamento', label: 'Pagamento e Prazos', icon: 'credit_card', message: 'Olá! Tenho dúvidas sobre pagamento e prazos.' },
  { id: 'receita', label: 'Enviar Receita', icon: 'description', message: 'Olá! Gostaria de enviar minha receita.' },
  { id: 'outros', label: 'Outro Assunto', icon: 'chat', message: 'Olá! Gostaria de falar com um especialista.' },
];

export const SpecialistChat: React.FC<SpecialistChatProps> = ({ isOpen, onClose, whatsappNumber }) => {
  const handleTopicSelect = (topicId: string) => {
    const topic = TOPICS.find(t => t.id === topicId);
    if (!topic) return;
    window.open(`https://wa.me/${whatsappNumber}?text=${encodeURIComponent(topic.message)}`, '_blank', 'noopener,noreferrer');
    onClose();
  };

  if (!isOpen) return null;

  return (
    <>
      {/* Backdrop para fechar ao clicar fora */}
      <div
        className="fixed inset-0 z-40 bg-black/20 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="fixed bottom-[max(6rem,calc(env(safe-area-inset-bottom)+5rem))] right-2 sm:right-6 z-50 w-[min(320px,calc(100vw-1rem))] max-h-[min(70dvh,36rem)] bg-white rounded-2xl shadow-[0_8px_32px_rgba(6,23,72,0.18)] border border-[#eceef0] overflow-hidden flex flex-col animate-in fade-in slide-in-from-bottom-4 duration-300">
        {/* Header */}
        <div className="bg-[#061748] px-5 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-[#dbee2c] flex items-center justify-center">
              <span className="material-symbols-outlined text-[#061748] text-[20px]">support_agent</span>
            </div>
            <div>
              <h3 className="text-white text-sm font-bold leading-tight">Falar com Especialista</h3>
              <p className="text-white/60 text-[10px] font-medium tracking-wide">Resposta em até 2 min</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition-colors cursor-pointer"
            aria-label="Fechar chat"
          >
            <span className="material-symbols-outlined text-[16px]">close</span>
          </button>
        </div>

        {/* Body */}
        <div className="p-3 sm:p-5 overflow-y-auto">
          <p className="text-[#45464f] text-xs font-semibold mb-4 uppercase tracking-wider">
                Como posso ajudar?
              </p>

              <div className="flex flex-col gap-2">
                {TOPICS.map((topic) => (
                  <button
                    key={topic.id}
                    onClick={() => handleTopicSelect(topic.id)}
                    className="flex items-center gap-3 px-4 py-3 rounded-xl bg-[#f7f9fb] hover:bg-[#061748] hover:text-white group transition-all duration-200 text-left cursor-pointer border border-transparent hover:border-[#061748]"
                  >
                    <span className="material-symbols-outlined text-[18px] text-[#061748] group-hover:text-[#dbee2c] transition-colors">
                      {topic.icon}
                    </span>
                    <span className="text-sm font-medium text-[#191c1e] group-hover:text-white transition-colors">
                      {topic.label}
                    </span>
                    <span className="ml-auto material-symbols-outlined text-[14px] text-[#c6c5d0] group-hover:text-white/60 transition-colors">
                      chevron_right
                    </span>
                  </button>
                ))}
              </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-[#f7f9fb] border-t border-[#eceef0] text-center">
          <p className="text-[10px] text-[#8b9dc3]">
            Atendimento via WhatsApp • Seg-Sex 9h-18h
          </p>
        </div>
      </div>
    </>
  );
};