import { NextRequest, NextResponse } from 'next/server';
import { fetchSolscanJson } from '@/lib/solscan';

export async function GET(req: NextRequest) {
  const mint = (req.nextUrl.searchParams.get('mint') || '').trim();
  if (!mint || mint.length < 32 || mint.length > 48) {
    return NextResponse.json({ ok: false, error: 'Invalid Solana mint' }, { status: 400 });
  }

  try {
    const rpcUrl = process.env.SOLANA_RPC_URL || process.env.SOLANA_DEVNET_RPC_URL;

    const [rugRes, largestRes, supplyRes, solscanMeta, solscanHolders, solscanActivities] =
      await Promise.allSettled([
        fetch(`https://api.rugcheck.xyz/v1/tokens/${encodeURIComponent(mint)}/report/summary`, {
          signal: AbortSignal.timeout(3000),
        }),
        rpcUrl
          ? fetch(rpcUrl, {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({
                jsonrpc: '2.0',
                id: 1,
                method: 'getTokenLargestAccounts',
                params: [mint],
              }),
              signal: AbortSignal.timeout(2500),
            })
          : Promise.reject(new Error('No RPC')),
        rpcUrl
          ? fetch(rpcUrl, {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({
                jsonrpc: '2.0',
                id: 2,
                method: 'getTokenSupply',
                params: [mint],
              }),
              signal: AbortSignal.timeout(2500),
            })
          : Promise.reject(new Error('No RPC')),
        fetchSolscanJson<{
          data?: { holder?: number; creator?: string; supply?: string; decimals?: number };
        }>(`/token/meta?address=${encodeURIComponent(mint)}`),
        fetchSolscanJson<{
          data?: { items?: Array<{ amount?: number; decimals?: number }> };
        }>(`/token/holders?address=${encodeURIComponent(mint)}&page=1&page_size=11`),
        fetchSolscanJson<{
          data?: Array<{
            trans_id?: string;
            block_time?: number;
            activity_type?: string;
            from_address?: string;
            value?: number;
          }>;
        }>(
          `/token/defi/activities?address=${encodeURIComponent(mint)}&page=1&page_size=10&sort_by=block_time&sort_order=desc`
        ),
      ]);

    const rugSummary =
      rugRes.status === 'fulfilled' && rugRes.value.ok
        ? ((await rugRes.value.json()) as { score?: number; risks?: Array<{ name?: string; level?: string }> })
        : null;

    let top10HoldersPct: number | null = null;
    if (
      largestRes.status === 'fulfilled' &&
      largestRes.value.ok &&
      supplyRes.status === 'fulfilled' &&
      supplyRes.value.ok
    ) {
      const largestJson = (await largestRes.value.json()) as {
        result?: { value?: Array<{ uiAmount?: number }> };
      };
      const supplyJson = (await supplyRes.value.json()) as {
        result?: { value?: { uiAmount?: number } };
      };
      const total = supplyJson?.result?.value?.uiAmount || 0;
      const accounts = largestJson?.result?.value || [];
      if (total > 0 && accounts.length > 1) {
        const sum = accounts.slice(1, 11).reduce((a, b) => a + (b.uiAmount || 0), 0);
        top10HoldersPct = Math.min(100, Number(((sum / total) * 100).toFixed(1)));
      }
    }

    let holderCount: number | null = null;
    let creator: string | null = null;
    let solscanEnriched = false;
    let recentDefiSwaps = 0;

    if (solscanMeta.status === 'fulfilled' && solscanMeta.value?.data) {
      const meta = solscanMeta.value.data;
      if (typeof meta.holder === 'number') {
        holderCount = meta.holder;
        solscanEnriched = true;
      }
      if (meta.creator) {
        creator = meta.creator;
        solscanEnriched = true;
      }

      if (top10HoldersPct === null && solscanHolders.status === 'fulfilled' && solscanHolders.value?.data?.items) {
        const items = solscanHolders.value.data.items;
        const rawSupply = Number(meta.supply || 0);
        const decimals = Number(meta.decimals ?? 6);
        const uiSupply = rawSupply > 0 ? rawSupply / Math.pow(10, decimals) : 0;
        if (uiSupply > 0 && items.length > 1) {
          const sum = items.slice(1, 11).reduce((acc, it) => {
            const d = Number(it.decimals ?? decimals);
            return acc + Number(it.amount || 0) / Math.pow(10, d);
          }, 0);
          top10HoldersPct = Math.min(100, Number(((sum / uiSupply) * 100).toFixed(1)));
          solscanEnriched = true;
        }
      }
    }

    if (solscanActivities.status === 'fulfilled' && Array.isArray(solscanActivities.value?.data)) {
      recentDefiSwaps = solscanActivities.value.data.length;
      if (recentDefiSwaps > 0) solscanEnriched = true;
    }

    return NextResponse.json({
      ok: Boolean(rugSummary || top10HoldersPct !== null || solscanEnriched),
      mint,
      top10HoldersPct,
      holderCount,
      creator,
      recentDefiSwaps,
      solscanEnriched,
      rugScore: rugSummary?.score ?? null,
      rugRisks: rugSummary?.risks?.slice(0, 4) ?? [],
    });
  } catch (err) {
    return NextResponse.json({
      ok: false,
      mint,
      error: err instanceof Error ? err.message : 'Enrichment unavailable',
    });
  }
}
