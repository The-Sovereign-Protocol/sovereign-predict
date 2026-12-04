import { NextRequest, NextResponse } from 'next/server';
import { ClusterMode, RPC_ENDPOINTS } from '@/lib/constants';

export const dynamic = 'force-dynamic';

const ALLOWED_METHODS = new Set([
  'getAccountInfo',
  'getMultipleAccounts',
  'getProgramAccounts',
  'getBalance',
  'getTokenAccountBalance',
  'getTokenAccountsByOwner',
  'getTokenLargestAccounts',
  'getTokenSupply',
  'getLatestBlockhash',
  'getSlot',
  'getBlockHeight',
  'getEpochInfo',
  'getMinimumBalanceForRentExemption',
  'getRecentPrioritizationFees',
  'getFeeForMessage',
  'isBlockhashValid',
  'simulateTransaction',
  'sendTransaction',
  'requestAirdrop',
  'getSignatureStatuses',
  'getTransaction',
  'getSignaturesForAddress',
  'getHealth',
]);

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

function getRpcCandidates(cluster: ClusterMode): string[] {
  const envRpc =
    cluster === 'devnet'
      ? process.env.SOLANA_DEVNET_RPC_URL
      : process.env.SOLANA_RPC_URL || process.env.NEXT_PUBLIC_SOLANA_RPC_URL;
  const list = envRpc ? [envRpc, ...RPC_ENDPOINTS[cluster]] : [...RPC_ENDPOINTS[cluster]];
  return Array.from(new Set(list.filter(Boolean)));
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET() {
  return NextResponse.json(
    {
      ok: true,
      endpoint: '/api/rpc',
      configured: {
        mainnet: Boolean(process.env.SOLANA_RPC_URL || process.env.NEXT_PUBLIC_SOLANA_RPC_URL),
        devnet: Boolean(process.env.SOLANA_DEVNET_RPC_URL),
      },
    },
    { headers: CORS_HEADERS }
  );
}

export async function POST(req: NextRequest) {
  const clusterParam = req.nextUrl.searchParams.get('cluster');
  const cluster: ClusterMode = clusterParam === 'devnet' ? 'devnet' : 'mainnet-beta';

  let payload: unknown;
  try {
    payload = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON-RPC payload' }, { status: 400, headers: CORS_HEADERS });
  }

  const calls = Array.isArray(payload) ? payload : [payload];
  if (calls.length === 0 || calls.length > 25) {
    return NextResponse.json({ error: 'Batch size must be 1..25' }, { status: 400, headers: CORS_HEADERS });
  }

  for (const item of calls) {
    const method = (item as { method?: unknown })?.method;
    if (typeof method !== 'string' || !ALLOWED_METHODS.has(method)) {
      return NextResponse.json(
        { error: `RPC method not permitted: ${String(method)}` },
        { status: 403, headers: CORS_HEADERS }
      );
    }
    // Airdrops only ever exist on Devnet — never proxy them to mainnet-beta.
    if (method === 'requestAirdrop' && cluster !== 'devnet') {
      return NextResponse.json(
        { error: 'requestAirdrop is only available on the devnet cluster' },
        { status: 403, headers: CORS_HEADERS }
      );
    }
  }

  const candidates = getRpcCandidates(cluster);
  const bodyStr = JSON.stringify(payload);

  // Race / cap total wait <= 3.2s so edge proxies never replace JSON with 502/504 HTML
  const tryEndpoint = async (endpoint: string): Promise<string> => {
    const upstream = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: bodyStr,
      cache: 'no-store',
      signal: AbortSignal.timeout(2800),
    });
    if (!upstream.ok && upstream.status >= 429) {
      throw new Error(`HTTP ${upstream.status}`);
    }
    const contentType = upstream.headers.get('content-type') || '';
    const text = await upstream.text();
    if (!contentType.includes('application/json') && text.trim().startsWith('<')) {
      throw new Error('HTML upstream');
    }
    JSON.parse(text);
    return text;
  };

  try {
    const data = await Promise.any(candidates.map((ep) => tryEndpoint(ep)));
    return new NextResponse(data, {
      status: 200,
      headers: {
        ...CORS_HEADERS,
        'Content-Type': 'application/json',
      },
    });
  } catch {
    // all RPC candidates timed out or blocked
  }

  return NextResponse.json(
    {
      jsonrpc: '2.0',
      error: {
        code: -32000,
        message: `Solana ${cluster} RPC is unreachable from this network environment (live on Vercel with Helius/OrbitFlare).`,
      },
      id: (calls[0] as { id?: unknown })?.id ?? null,
    },
    { status: 200, headers: CORS_HEADERS }
  );
}
