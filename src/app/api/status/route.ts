import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

interface FeedProbe {
  id: 'dexscreener' | 'polymarket-gamma' | 'solana-devnet-rpc' | 'solana-mainnet-rpc';
  name: string;
  endpoint: string;
  ok: boolean;
  latencyMs: number;
  httpStatus: number | null;
  error: string | null;
  lastSuccessAt: number | null;
  checkedAt: number;
  note: string;
}

const lastSuccess = new Map<string, number>();

function safeHost(endpoint: string): string {
  try {
    return new URL(endpoint).host;
  } catch {
    return 'configured endpoint';
  }
}

async function probeJson(input: {
  id: FeedProbe['id'];
  name: string;
  endpoint: string;
  init?: RequestInit;
  validate: (payload: unknown) => boolean;
  note: string;
}): Promise<FeedProbe> {
  const started = Date.now();
  const checkedAt = started;
  let httpStatus: number | null = null;
  try {
    const res = await fetch(input.endpoint, {
      ...input.init,
      cache: 'no-store',
      signal: AbortSignal.timeout(4500),
    });
    httpStatus = res.status;
    const text = await res.text();
    let payload: unknown = null;
    try {
      payload = JSON.parse(text);
    } catch {
      throw new Error(`Non-JSON response (HTTP ${res.status})`);
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    if (!input.validate(payload)) throw new Error('Response shape did not contain expected live data');
    const finished = Date.now();
    lastSuccess.set(input.id, finished);
    return {
      id: input.id,
      name: input.name,
      endpoint: safeHost(input.endpoint),
      ok: true,
      latencyMs: finished - started,
      httpStatus,
      error: null,
      lastSuccessAt: finished,
      checkedAt,
      note: input.note,
    };
  } catch (err) {
    return {
      id: input.id,
      name: input.name,
      endpoint: safeHost(input.endpoint),
      ok: false,
      latencyMs: Date.now() - started,
      httpStatus,
      error: err instanceof Error ? err.message : 'Unreachable',
      lastSuccessAt: lastSuccess.get(input.id) ?? null,
      checkedAt,
      note: input.note,
    };
  }
}

export async function GET() {
  const devnetRpc =
    process.env.SOLANA_DEVNET_RPC_URL || 'https://api.devnet.solana.com';
  const mainnetRpc =
    process.env.SOLANA_RPC_URL ||
    process.env.NEXT_PUBLIC_SOLANA_RPC_URL ||
    'https://api.mainnet-beta.solana.com';

  const probes = await Promise.all([
    probeJson({
      id: 'dexscreener',
      name: 'DexScreener token profiles',
      endpoint: 'https://api.dexscreener.com/token-boosts/latest/v1',
      validate: (payload) => Array.isArray(payload),
      note: 'Powers Pump.fun screener; public API, no key. Expect rate limiting on aggressive polling.',
    }),
    probeJson({
      id: 'polymarket-gamma',
      name: 'Polymarket Gamma',
      endpoint:
        'https://gamma-api.polymarket.com/markets?active=true&closed=false&limit=1',
      validate: (payload) => Array.isArray(payload),
      note: 'Powers live YES/NO quotes; public Gamma API. CLOB execution is not claimed.',
    }),
    probeJson({
      id: 'solana-devnet-rpc',
      name: 'Solana Devnet RPC',
      endpoint: devnetRpc,
      init: {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 'status', method: 'getSlot', params: [] }),
      },
      validate: (payload) =>
        typeof (payload as { result?: unknown }).result === 'number' ||
        Boolean((payload as { result?: unknown }).result),
      note: 'Required for pm-AMM accounts, swaps, LP, proofs, and Devnet markets.',
    }),
    probeJson({
      id: 'solana-mainnet-rpc',
      name: 'Solana Mainnet RPC',
      endpoint: mainnetRpc,
      init: {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 'status', method: 'getSlot', params: [] }),
      },
      validate: (payload) =>
        typeof (payload as { result?: unknown }).result === 'number' ||
        Boolean((payload as { result?: unknown }).result),
      note: 'Used only by the wallet connection proxy. This app executes pm-AMM on Devnet.',
    }),
  ]);

  return NextResponse.json({
    ok: probes.some((probe) => probe.ok),
    checkedAt: Date.now(),
    feeds: probes,
    note: 'lastSuccessAt is recorded only for successful probes in this warm server instance; a cold serverless instance starts with no history.',
    environment: {
      heliusMainnetConfigured: Boolean(
        process.env.SOLANA_RPC_URL || process.env.NEXT_PUBLIC_SOLANA_RPC_URL
      ),
      heliusDevnetConfigured: Boolean(process.env.SOLANA_DEVNET_RPC_URL),
    },
  });
}