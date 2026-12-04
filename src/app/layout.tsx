import type { Metadata } from 'next';
import './globals.css';
import { SolanaWalletProvider } from '@/components/WalletProvider';

const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL ||
  (process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : 'https://sovereign-predict.vercel.app');

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: 'Sovereign Protocol — Discovery-to-Execution Prediction & Mindshare Terminal',
  description:
    'Live-data Solana terminal: DexScreener Pump.fun screening, Polymarket Gamma quotes, and on-chain Devnet $PREDICT pm-AMM markets with optional isolated paper trading.',
  icons: {
    icon: '/favicon.png',
  },
  openGraph: {
    title: 'Sovereign Protocol — Prediction & Mindshare Trading Terminal',
    description:
      'Live DexScreener + Polymarket data → on-chain Devnet pm-AMM. No fallback prices.',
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
      'Live-data Solana screener and on-chain Devnet prediction markets.',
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
        <SolanaWalletProvider>{children}</SolanaWalletProvider>
      </body>
    </html>
  );
}
