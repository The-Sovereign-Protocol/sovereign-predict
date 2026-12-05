import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

const PM_AMM_FAUCET = 'https://pm-amm-devnet.vercel.app/api/faucet';

/**
 * Reachability probe. GET on the upstream is not the faucet contract, so a 405
 * still counts as "reachable" — what we care about is whether Vercel can talk
 * to it at all, which is the difference between "faucet is down" and "the
 * browser gave up".
 */
export async function GET() {
  const started = Date.now();
  try {
    const res = await fetch(PM_AMM_FAUCET, { method: 'GET', cache: 'no-store' });
    const text = (await res.text()).slice(0, 300);
    return NextResponse.json({
      upstream: PM_AMM_FAUCET,
      reachable: true,
      status: res.status,
      ok: res.ok,
      ms: Date.now() - started,
      body: text,
    });
  } catch (err) {
    return NextResponse.json(
      {
        upstream: PM_AMM_FAUCET,
        reachable: false,
        error: err instanceof Error ? err.message : 'Faucet unreachable',
        ms: Date.now() - started,
      },
      { status: 502 }
    );
  }
}

export async function POST(req: NextRequest) {
  let body: { wallet?: string };
  try {
    body = (await req.json()) as { wallet?: string };
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid JSON' }, { status: 400 });
  }

  const wallet = body.wallet?.trim();
  if (!wallet || wallet.length < 32) {
    return NextResponse.json({ ok: false, error: 'Valid base58 wallet required' }, { status: 400 });
  }

  try {
    const upstream = await fetch(PM_AMM_FAUCET, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ wallet }),
      cache: 'no-store',
    });
    const text = await upstream.text();
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = { ok: upstream.ok, raw: text };
    }
    return NextResponse.json(parsed, { status: upstream.status });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Faucet unreachable' },
      { status: 502 }
    );
  }
}
