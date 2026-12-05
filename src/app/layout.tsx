import type { Metadata } from 'next';
import './globals.css';
import { SolanaWalletProvider } from '@/components/WalletProvider';
import { ToastProvider } from '@/components/ToastProvider';

const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL ||
  (process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : 'https://sovereign-predict.vercel.app');

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: 'Sovereign Protocol — Discovery-to-Execution Prediction & Mindshare Terminal',
  description:
    'Institutional-grade Solana trading terminal unifying Pump.fun signal screening, Smart-Money Co-Buy/Cabal detection, $PREDICT pm-AMM binary markets, and 0–100 Mindshare Perpetuals with Shielded execution.',
  icons: {
    icon: '/favicon.png',
  },
  openGraph: {
    title: 'Sovereign Protocol — Prediction & Mindshare Trading Terminal',
    description:
      'Screener → Exit Plan → Shock Test → On-Chain $PREDICT pm-AMM & Shielded Mindshare Perps on Solana.',
    url: SITE_URL,
    siteName: 'Sovereign Protocol',
    images: [
      {
        url: '/api/og',
        width: 1200,
        height: 630,
        alt: 'Sovereign Protocol Solana Trading Terminal',
      },
    ],
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Sovereign Protocol — Solana Prediction & Mindshare Terminal',
    description:
      'Live Screener, Co-Buy/Cabal Detector, Exit Plan + Shock Test, and $PREDICT pm-AMM on Solana.',
    images: ['/api/og'],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark" data-sp-surface="full-clay">
      <body className="sp-hex-bg text-slate-100 antialiased selection:bg-[#00F0FF]/30 selection:text-white">
        <SolanaWalletProvider>
          <ToastProvider>{children}</ToastProvider>
        </SolanaWalletProvider>
      </body>
    </html>
  );
}
