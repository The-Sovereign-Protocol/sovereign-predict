'use client';

import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { ConnectionProvider, WalletProvider } from '@solana/wallet-adapter-react';
import { WalletModalProvider } from '@solana/wallet-adapter-react-ui';
import { PhantomWalletAdapter, SolflareWalletAdapter } from '@solana/wallet-adapter-wallets';
import { HackathonWalletAdapter } from '@/lib/hackathonWalletAdapter';
import { ReownWalletAdapter } from '@/lib/reownWalletAdapter';
import { ClusterMode, RPC_ENDPOINTS } from '@/lib/constants';
import '@solana/wallet-adapter-react-ui/styles.css';

interface ClusterContextValue {
  cluster: ClusterMode;
  setCluster: (mode: ClusterMode) => void;
  endpoint: string;
}

const ClusterContext = createContext<ClusterContextValue>({
  cluster: 'mainnet-beta',
  setCluster: () => {},
  endpoint: RPC_ENDPOINTS['mainnet-beta'][0],
});

export function useCluster() {
  return useContext(ClusterContext);
}

export function SolanaWalletProvider({ children }: { children: React.ReactNode }) {
  const [cluster, setCluster] = useState<ClusterMode>('mainnet-beta');
  const [origin, setOrigin] = useState<string>('');

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const endpoint = useMemo(() => {
    if (origin) {
      return `${origin}/api/rpc?cluster=${cluster}`;
    }
    return RPC_ENDPOINTS[cluster][0];
  }, [cluster, origin]);

  const wallets = useMemo(
    () => [
      // Zero-install demo signer first so judges never hit a wallet wall.
      new HackathonWalletAdapter(),
      // WalletConnect via Reown AppKit: the only path that reaches a wallet app
      // from plain iOS Safari without the wallet being installed/injected.
      new ReownWalletAdapter(),
      // Injected-provider wallets: these only ever appear in the chooser when
      // the browser actually injects them (i.e. inside the wallet's own
      // in-app browser). Plain Safari/Mobile Safari reaches every wallet
      // through WalletConnect above.
      new PhantomWalletAdapter(),
      new SolflareWalletAdapter(),
    ],
    []
  );

  const clusterCtx = useMemo(
    () => ({ cluster, setCluster, endpoint }),
    [cluster, endpoint]
  );

  return (
    <ClusterContext.Provider value={clusterCtx}>
      <ConnectionProvider endpoint={endpoint}>
        {/* autoConnect is what actually connects a wallet after `select()`:
            wallet-adapter only fires its connect effect when this is truthy.
            It also reconnects the last used wallet (incl. Hackathon) on reload. */}
        <WalletProvider wallets={wallets} autoConnect>
          <WalletModalProvider>{children}</WalletModalProvider>
        </WalletProvider>
      </ConnectionProvider>
    </ClusterContext.Provider>
  );
}
