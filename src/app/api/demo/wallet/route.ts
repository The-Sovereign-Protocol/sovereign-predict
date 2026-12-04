import { NextResponse } from 'next/server';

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
export async function GET() {
  const secret = (process.env.DEMO_WALLET_SECRET_KEY || '').trim();
  const publicKey = (process.env.DEMO_WALLET_PUBLIC_KEY || '').trim() || null;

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
