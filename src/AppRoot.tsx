'use client';

import type { ReactNode } from 'react';
import './lib/siteStore';
import App from './App';
import { WishlistProvider } from './components/WishlistContext';
import { ToastProvider } from './components/ToastContext';
import { CompareProvider } from './components/CompareContext';

export default function AppRoot({ children }: { children: ReactNode }) {
  return (
    <ToastProvider>
      <WishlistProvider>
        <CompareProvider>
          <App>{children}</App>
        </CompareProvider>
      </WishlistProvider>
    </ToastProvider>
  );
}
