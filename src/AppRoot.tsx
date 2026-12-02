'use client';

import type { ReactNode } from 'react';
import './lib/siteStore';
import App from './App';
import { WishlistProvider } from './components/WishlistContext';
import { ToastProvider } from './components/ToastContext';

export default function AppRoot({ children }: { children: ReactNode }) {
  return (
    <ToastProvider>
      <WishlistProvider>
        <App>{children}</App>
      </WishlistProvider>
    </ToastProvider>
  );
}
