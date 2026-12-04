'use client';

import type { AppKit } from '@reown/appkit/react';
import type { AppKitNetwork } from '@reown/appkit/networks';
import type { PublicKey } from '@solana/web3.js';

/**
 * Reown AppKit (the WalletConnect team's successor to the WC modal).
 *
 * Why it lives behind a lazy singleton instead of a React provider: the modal is
 * only needed once the user picks "WalletConnect", so the ~300 kB of AppKit +
 * viem + WalletConnect universal-provider is code-split out of the first load.
 * `createAppKit` is framework-agnostic and returns an instance we can drive
 * imperatively (`open`, `getAccount`, `subscribeAccount`, `disconnect`).
 */

export const REOWN_PROJECT_ID = process.env.NEXT_PUBLIC_REOWN_PROJECT_ID ?? '';

export function isReownConfigured(): boolean {
  return REOWN_PROJECT_ID.length > 0;
}

/** Minimal shape of the Solana provider AppKit hands back after a connect. */
export interface ReownSolanaProvider {
  publicKey?: PublicKey;
  signTransaction?: (transaction: unknown) => Promise<unknown>;
  signAllTransactions?: (transactions: unknown[]) => Promise<unknown>;
  signMessage?: (message: Uint8Array) => Promise<Uint8Array>;
  sendTransaction?: (
    transaction: unknown,
    connection: unknown,
    options?: unknown
  ) => Promise<string>;
}

let kitPromise: Promise<AppKit> | null = null;

export function getReownAppKit(): Promise<AppKit> {
  if (kitPromise) return kitPromise;

  kitPromise = (async () => {
    if (!REOWN_PROJECT_ID) {
      throw new Error(
        'NEXT_PUBLIC_REOWN_PROJECT_ID is not set — add it in Vercel and redeploy.'
      );
    }

    const [{ createAppKit }, { SolanaAdapter }, networks] = await Promise.all([
      import('@reown/appkit/react'),
      import('@reown/appkit-adapter-solana/react'),
      import('@reown/appkit/networks'),
    ]);

    const origin = window.location.origin;

    return createAppKit({
      projectId: REOWN_PROJECT_ID,
      adapters: [new SolanaAdapter({ registerWalletStandard: true })],
      // The bundled constants are typed against viem's `Chain`, which clashes
      // with AppKit's own CaipNetwork type under `strict`. The values are
      // correct; only the cast is needed.
      networks: [networks.solana, networks.solanaDevnet] as unknown as [
        AppKitNetwork,
        ...AppKitNetwork[],
      ],
      defaultNetwork: networks.solanaDevnet as unknown as AppKitNetwork,
      metadata: {
        name: 'Sovereign Predict',
        description: 'Discovery-to-execution prediction & attention terminal',
        // Must match the domain the modal is opened from, otherwise wallets
        // show an origin mismatch warning.
        url: origin,
        icons: [`${origin}/images/logo-square.png`],
      },
      themeMode: 'dark',
      // Wallet-only: no email/social login, no swaps or on-ramp screens.
      features: {
        email: false,
        socials: false,
        swaps: false,
        onramp: false,
        receive: false,
        send: false,
        history: false,
      },
    });
  })();

  return kitPromise;
}

export async function getReownSolanaProvider(): Promise<ReownSolanaProvider | null> {
  const kit = await getReownAppKit();
  const provider = kit.getWalletProvider();
  return (provider as ReownSolanaProvider | null) ?? null;
}
