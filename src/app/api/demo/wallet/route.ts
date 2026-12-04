import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

/**
 * Hands the prefilled Devnet "Hackathon Wallet" to the browser so the app can
 * sign locally (wallet-adapter has no custodian, so signing must be client-side).
 *
 * ⚠️  Devnet only. Set `DEMO_WALLET_SECRET_KEY` in Vercel → Environment
 * Variables (type: Sensitive). Never fund this key with mainnet SOL — anyone
 * can read it, which is exactly the point: judges get a ready wallet with zero
 * installs. If the variable is absent the app generates a local burner instead.
 */
export async function GET(req: NextRequest) {
  const secret = (process.env.DEMO_WALLET_SECRET_KEY || '').trim();
  const publicKey = (process.env.DEMO_WALLET_PUBLIC_KEY || '').trim() || null;

  // Optional sabotage guard. Set DEMO_WALLET_ACCESS_TOKEN in Vercel and the
  // secret is only served to links carrying that token (?judge=<token>), so a
  // random visitor cannot spend the funded demo wallet. Unset = current
  // behaviour, so nothing breaks if the demo is handed out as a plain URL.
  const requiredToken = (process.env.DEMO_WALLET_ACCESS_TOKEN || '').trim();
  if (requiredToken) {
    const provided =
      req.nextUrl.searchParams.get('t') ?? req.headers.get('x-demo-token') ?? '';
    if (provided !== requiredToken) {
      return NextResponse.json(
        { enabled: false, locked: true, publicKey, cluster: 'devnet' },
        { status: 403, headers: { 'Cache-Control': 'no-store' } }
      );
    }
  }

  if (!secret) {
    return NextResponse.json(
      { enabled: false, publicKey, cluster: 'devnet' },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  }

  return NextResponse.json(
    { enabled: true, secretKey: secret, publicKey, cluster: 'devnet' },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
