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
  Keypair,
  PublicKey,
  Transaction,
  VersionedTransaction,
  type TransactionSignature,
} from '@solana/web3.js';
import { ed25519 } from '@noble/curves/ed25519.js';
import { loadDemoKeypair } from './demoWallet';

export const HACKATHON_WALLET_NAME = 'Hackathon Wallet' as WalletName<'Hackathon Wallet'>;

type TxOrVersioned = Transaction | VersionedTransaction;

/**
 * Zero-install signer for judges and phone users.
 *
 * The keypair is a Devnet burner (prefilled from the server when
 * `DEMO_WALLET_SECRET_KEY` is set, otherwise generated and remembered locally).
 * It implements the full wallet-adapter surface, so every existing code path —
 * partialSign, AnchorProvider, signMessage — works unchanged.
 */
export class HackathonWalletAdapter extends BaseWalletAdapter<'Hackathon Wallet'> {
  name = HACKATHON_WALLET_NAME;
  url = 'https://sovereign-predict-iota.vercel.app';
  icon = '/images/logo-square.png';
  readyState = WalletReadyState.Loadable;
  supportedTransactionVersions: SupportedTransactionVersions = null;

  private _publicKey: PublicKey | null = null;
  private _connecting = false;
  private _keypair: Keypair | null = null;

  get publicKey(): PublicKey | null {
    return this._publicKey;
  }

  get connecting(): boolean {
    return this._connecting;
  }

  async connect(): Promise<void> {
    if (this.connected || this._connecting) return;
    this._connecting = true;
    try {
      const { keypair } = await loadDemoKeypair();
      this._keypair = keypair;
      this._publicKey = keypair.publicKey;
      this.emit('connect', keypair.publicKey);
    } catch (error) {
      this.emit('error', new WalletError('Could not open the Hackathon Wallet', error));
      throw error;
    } finally {
      this._connecting = false;
    }
  }

  async disconnect(): Promise<void> {
    this._keypair = null;
    this._publicKey = null;
    this._connecting = false;
    this.emit('disconnect');
  }

  private sign<T extends TxOrVersioned>(tx: T): T {
    if (!this._keypair) throw new WalletNotConnectedError();
    if (tx instanceof VersionedTransaction) {
      tx.sign([this._keypair]);
    } else {
      tx.partialSign(this._keypair);
    }
    return tx;
  }

  async signTransaction<T extends TxOrVersioned>(transaction: T): Promise<T> {
    return this.sign(transaction);
  }

  async signAllTransactions<T extends TxOrVersioned>(transactions: T[]): Promise<T[]> {
    return transactions.map((tx) => this.sign(tx));
  }

  async signMessage(message: Uint8Array): Promise<Uint8Array> {
    if (!this._keypair) throw new WalletNotConnectedError();
    // web3.js Keypair exposes no signer, so sign the ed25519 seed directly.
    return ed25519.sign(message, this._keypair.secretKey.slice(0, 32));
  }

  async sendTransaction(
    transaction: TxOrVersioned,
    connection: Connection,
    options: SendTransactionOptions = {}
  ): Promise<TransactionSignature> {
    if (!this._keypair) throw new WalletNotConnectedError();
    if (transaction instanceof VersionedTransaction) {
      transaction.sign([this._keypair]);
      return connection.sendRawTransaction(transaction.serialize(), options);
    }
    const tx = transaction as Transaction;
    tx.feePayer = tx.feePayer ?? this._keypair.publicKey;
    tx.recentBlockhash = tx.recentBlockhash ?? (await connection.getLatestBlockhash()).blockhash;
    tx.partialSign(this._keypair);
    return connection.sendRawTransaction(tx.serialize(), options);
  }
}
