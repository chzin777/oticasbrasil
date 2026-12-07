import { permanentRedirect } from 'next/navigation';

// O site não vende lentes: links antigos para /lentes-de-grau vão para as armações
export default function Page() {
  permanentRedirect('/armacoes');
}
