import { NextRequest, NextResponse } from 'next/server';
import { Connection, PublicKey } from '@solana/web3.js';
import { fetchSolscanJson } from '@/lib/solscan';

export async function GET(req: NextRequest) {
  const address = req.nextUrl.searchParams.get('address')?.trim();
  if (!address) {
    return NextResponse.json({ ok: false, error: 'Missing address parameter' }, { status: 400 });
  }

  let pubkey: PublicKey;
  try {
    pubkey = new PublicKey(address);
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid Solana address' }, { status: 400 });
  }

  const rpcUrl =
    process.env.SOLANA_RPC_URL ||
    process.env.SOLANA_DEVNET_RPC_URL ||
    'https://api.mainnet-beta.solana.com';
  const addr = pubkey.toBase58();

  const conn = new Connection(rpcUrl, 'confirmed');
  const [rpcResult, solscanDetail, solscanTxs] = await Promise.allSettled([
    Promise.all([
      conn.getSignaturesForAddress(pubkey, { limit: 40 }),
      conn.getBalance(pubkey),
    ]),
    fetchSolscanJson<{ data?: { lamports?: number } }>(`/account/detail?address=${encodeURIComponent(addr)}`),
    fetchSolscanJson<{ data?: Array<{ slot?: number; block_time?: number }> }>(
      `/account/transactions?address=${encodeURIComponent(addr)}&limit=20`
    ),
  ]);

  let solBalance: number | null = null;
  let sampledTxCount = 0;
  let latestSlot: number | null = null;
  let latestBlockTime: number | null = null;
  let oldestSampleTime: number | null = null;
  let source = '';

  if (rpcResult.status === 'fulfilled') {
    const [sigs, lamports] = rpcResult.value;
    solBalance = Number((lamports / 1e9).toFixed(4));
    sampledTxCount = sigs.length;
    latestSlot = sigs[0]?.slot ?? null;
    latestBlockTime = sigs[0]?.blockTime ?? null;
    oldestSampleTime = sigs[sigs.length - 1]?.blockTime ?? null;
    source = 'HELIUS_RPC';
  }

  if (solscanDetail.status === 'fulfilled' && solscanDetail.value?.data) {
    if (solBalance === null && typeof solscanDetail.value.data.lamports === 'number') {
      solBalance = Number((solscanDetail.value.data.lamports / 1e9).toFixed(4));
    }
    source = source ? `${source}+SOLSCAN_PRO` : 'SOLSCAN_PRO';
  }

  if (solscanTxs.status === 'fulfilled' && Array.isArray(solscanTxs.value?.data)) {
    const items = solscanTxs.value.data;
    if (sampledTxCount === 0 && items.length > 0) {
      sampledTxCount = items.length;
      latestSlot = items[0]?.slot ?? null;
      latestBlockTime = items[0]?.block_time ?? null;
      oldestSampleTime = items[items.length - 1]?.block_time ?? null;
    }
    if (items.length > 0 && !source.includes('SOLSCAN')) {
      source = source ? `${source}+SOLSCAN_PRO` : 'SOLSCAN_PRO';
    }
  }

  if (source) {
    return NextResponse.json({
      ok: true,
      address: addr,
      solBalance: solBalance ?? 0,
      sampledTxCount,
      lowSample: sampledTxCount < 20,
      latestSlot,
      latestBlockTime,
      oldestSampleTime,
      source,
    });
  }

  return NextResponse.json({
    ok: false,
    address: addr,
    error: 'RPC and Solscan API unavailable in current network environment',
  });
}
