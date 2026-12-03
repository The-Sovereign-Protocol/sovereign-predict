import { NextRequest, NextResponse } from 'next/server';
import { Connection, LAMPORTS_PER_SOL, PublicKey } from '@solana/web3.js';
import { TREASURY_WALLET } from '@/lib/constants';
import { GENESIS_OG_MIN_SOL, OG_COMPLIANCE_NOTE, OG_UTILITY_FEATURES, OgTier, SCOUT_MIN_SOL } from '@/lib/ogPass';

export async function GET(req: NextRequest) {
  const walletParam = req.nextUrl.searchParams.get('wallet')?.trim();
  const collectionMint = process.env.OG_PASS_COLLECTION_MINT || '';

  if (!walletParam) {
    return NextResponse.json({ ok: false, error: 'Missing wallet query parameter' }, { status: 400 });
  }

  let owner: PublicKey;
  try {
    owner = new PublicKey(walletParam);
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid Solana address' }, { status: 400 });
  }

  const rpcUrl = process.env.SOLANA_RPC_URL || process.env.SOLANA_DEVNET_RPC_URL || 'https://api.devnet.solana.com';
  let cumulativeSol = 0;
  let metaplexCoreAssetId: string | null = null;

  try {
    // 1. Check Metaplex Core collection via Helius DAS getAssetsByOwner if configured
    if (collectionMint && rpcUrl.includes('helius')) {
      const dasRes = await fetch(rpcUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 'og-das-check',
          method: 'getAssetsByOwner',
          params: { ownerAddress: owner.toBase58(), page: 1, limit: 50 },
        }),
        signal: AbortSignal.timeout(4500),
      });
      if (dasRes.ok) {
        const dasJson = (await dasRes.json()) as {
          result?: {
            items?: Array<{
              id: string;
              interface?: string;
              grouping?: Array<{ group_key: string; group_value: string }>;
            }>;
          };
        };
        const match = dasJson.result?.items?.find((item) =>
          item.grouping?.some((g) => g.group_key === 'collection' && g.group_value === collectionMint)
        );
        if (match) metaplexCoreAssetId = match.id;
      }
    }

    // 2. Check cumulative SOL contribution to Crowdfund Treasury
    const conn = new Connection(rpcUrl, 'confirmed');
    const treasury = new PublicKey(TREASURY_WALLET);
    const sigs = await conn.getSignaturesForAddress(treasury, { limit: 40 });
    const parsedTxs = await conn.getParsedTransactions(
      sigs.map((s) => s.signature),
      { maxSupportedTransactionVersion: 0 }
    );

    for (const tx of parsedTxs) {
      if (!tx || tx.meta?.err) continue;
      for (const ix of tx.transaction.message.instructions) {
        if ('parsed' in ix && ix.program === 'system' && ix.parsed?.type === 'transfer') {
          const info = ix.parsed.info as { source?: string; destination?: string; lamports?: number };
          if (info.source === owner.toBase58() && info.destination === treasury.toBase58()) {
            cumulativeSol += (Number(info.lamports) || 0) / LAMPORTS_PER_SOL;
          }
        }
      }
    }
  } catch {
    // Graceful fallback in sandbox / rate-limited RPC
  }

  let tier: OgTier = 'NONE';
  if (metaplexCoreAssetId || cumulativeSol >= GENESIS_OG_MIN_SOL) {
    tier = 'GENESIS_OG';
  } else if (cumulativeSol >= SCOUT_MIN_SOL) {
    tier = 'SCOUT';
  }

  return NextResponse.json({
    ok: true,
    wallet: owner.toBase58(),
    tier,
    cumulativeSol: Number(cumulativeSol.toFixed(4)),
    metaplexCoreAssetId,
    unlockedFeatures: tier === 'GENESIS_OG' ? OG_UTILITY_FEATURES : [],
    complianceCopy: OG_COMPLIANCE_NOTE,
  });
}
