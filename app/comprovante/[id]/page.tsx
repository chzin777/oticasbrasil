import type { Metadata } from 'next';
import ReceiptPage from '../../../src/views/ReceiptPage';

export const metadata: Metadata = { title: 'Comprovante do pedido | Óticas Brasil', robots: { index: false } };

export default function Page() {
  return <ReceiptPage />;
}
