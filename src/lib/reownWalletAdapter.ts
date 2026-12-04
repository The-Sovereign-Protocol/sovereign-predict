'use client';

import {
  BaseWalletAdapter,
  WalletError,
  WalletNotConnectedError,
  WalletReadyState,
  type SendTransactionOptions,
  type SupportedTransactionVersions,
  type WalletName,
} from '@solana/wallet-adapter-base';
import {
  Connection,
  PublicKey,
  type Transaction,
  type TransactionSignature,
  type VersionedTransaction,
} from '@solana/web3.js';
import {
  getReownAppKit,
  getReownSolanaProvider,
  isReownConfigured,
} from './reownAppKit';

export const REOWN_WALLET_NAME = 'WalletConnect' as WalletName<'WalletConnect'>;

type TxOrVersioned = Transaction | VersionedTransaction;

/**
 * WalletConnect (via Reown AppKit) presented as a normal wallet-adapter adapter.
 *
 * Everything else in the app keeps using `useWallet()` — publicKey,
 * signTransaction, signAllTransactions, signMessage — so the pm-AMM burner,
 * the Hackathon wallet and the in-app-browser wallets all keep working exactly
 * as before. This adapter just forwards those calls to AppKit's Solana provider.
 *
 * On a phone this is the path that actually works: the modal shows a QR plus
 * WalletConnect deep links, so tapping Phantom/Solflare opens the app even when
 * the site is running in plain Safari.
 */
export class ReownWalletAdapter extends BaseWalletAdapter<'WalletConnect'> {
  name = REOWN_WALLET_NAME;
  url = 'https://walletconnect.com';
  icon = '/images/logo-square.png';
  readyState = isReownConfigured()
    ? WalletReadyState.Loadable
    : WalletReadyState.Unsupported;
  supportedTransactionVersions: SupportedTransactionVersions = null;

  private _publicKey: PublicKey | null = null;
  private _connecting = false;
  private _unsubscribe: (() => void) | null = null;

  get publicKey(): PublicKey | null {
    return this._publicKey;
  }

  get connecting(): boolean {
    return this._connecting;
  }

  private adopt(address: string) {
    const publicKey = new PublicKey(address);
    this._publicKey = publicKey;
    this.emit('connect', publicKey);
  }

  async connect(): Promise<void> {
    if (this.connected || this._connecting) return;
    this._connecting = true;
    try {
      const kit = await getReownAppKit();

      // Already paired earlier in this browser → reuse the session silently.
      const existing = kit.getAccount('solana');
      if (existing?.isConnected && existing.address) {
        this.adopt(existing.address);
        return;
      }

      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => {
          this._unsubscribe?.();
          this._unsubscribe = null;
          reject(new WalletError('WalletConnect connection timed out.'));
        }, 240_000);

        this._unsubscribe = kit.subscribeAccount((account) => {
          if (account.isConnected && account.address) {
            clearTimeout(timer);
            this._unsubscribe?.();
            this._unsubscribe = null;
            this.adopt(account.address);
            resolve();
          }
        }, 'solana');

        void kit.open().catch((error: unknown) => {
          clearTimeout(timer);
          this._unsubscribe?.();
          this._unsubscribe = null;
          reject(error);
        });
      });
    } catch (error) {
      this.emit('error', new WalletError('Could not connect with WalletConnect', error));
      throw error;
    } finally {
      this._connecting = false;
    }
  }

  /**
   * Only resume an existing WalletConnect session. Opening the QR on page load
   * would be hostile, so a missing session simply fails quietly.
   */
  async autoConnect(): Promise<void> {
    if (!isReownConfigured()) throw new WalletNotConnectedError();
    const kit = await getReownAppKit();
    const existing = kit.getAccount('solana');
    if (existing?.isConnected && existing.address) {
      this.adopt(existing.address);
      return;
    }
    throw new WalletNotConnectedError();
  }

  async disconnect(): Promise<void> {
    this._unsubscribe?.();
    this._unsubscribe = null;
    this._publicKey = null;
    this._connecting = false;
    try {
      const kit = await getReownAppKit();
      await kit.disconnect('solana');
    } catch {
      // Nothing paired yet — disconnect is still a success from the UI's view.
    }
    this.emit('disconnect');
  }

  private async requireProvider() {
    if (!this._publicKey) throw new WalletNotConnectedError();
    const provider = await getReownSolanaProvider();
    if (!provider) throw new WalletNotConnectedError();
    return provider;
  }

  async signTransaction<T extends TxOrVersioned>(transaction: T): Promise<T> {
    const provider = await this.requireProvider();
    if (!provider.signTransaction) throw new WalletError('This wallet cannot sign transactions.');
    return (await provider.signTransaction(transaction)) as T;
  }

  async signAllTransactions<T extends TxOrVersioned>(transactions: T[]): Promise<T[]> {
    const provider = await this.requireProvider();
    if (!provider.signAllTransactions) {
      const signed: T[] = [];
      for (const tx of transactions) signed.push(await this.signTransaction(tx));
      return signed;
    }
    return (await provider.signAllTransactions(transactions)) as T[];
  }

  async signMessage(message: Uint8Array): Promise<Uint8Array> {
    const provider = await this.requireProvider();
    if (!provider.signMessage) throw new WalletError('This wallet cannot sign messages.');
    return provider.signMessage(message);
  }

  async sendTransaction(
    transaction: TxOrVersioned,
    connection: Connection,
    options: SendTransactionOptions = {}
  ): Promise<TransactionSignature> {
    const provider = await this.requireProvider();
    if (provider.sendTransaction) {
      return (await provider.sendTransaction(
        transaction,
        connection,
        options
      )) as TransactionSignature;
    }
    const signed = await this.signTransaction(transaction);
    const raw = signed instanceof Object && 'serialize' in signed ? signed.serialize() : null;
    if (!raw) throw new WalletError('Could not serialise the transaction.');
    return connection.sendRawTransaction(raw, options);
  }
}
