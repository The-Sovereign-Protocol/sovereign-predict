import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

const PM_AMM_FAUCET = 'https://pm-amm-devnet.vercel.app/api/faucet';

export async function POST(req: NextRequest) {
  let body: { wallet?: string; role?: 'player' | 'builder' };
  try {
    body = (await req.json()) as { wallet?: string; role?: 'player' | 'builder' };
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid JSON' }, { status: 400 });
  }

  const wallet = body.wallet?.trim();
  if (!wallet || wallet.length < 32) {
    return NextResponse.json({ ok: false, error: 'Valid base58 wallet required' }, { status: 400 });
  }

  const role = body.role === 'builder' ? 'builder' : 'player';

  try {
    const upstream = await fetch(PM_AMM_FAUCET, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ wallet, role }),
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
