import { NextRequest, NextResponse } from 'next/server';
import { ComputeBudgetProgram, Connection, PublicKey, Transaction } from '@solana/web3.js';
import {
  createAssociatedTokenAccountIdempotentInstruction,
  getAssociatedTokenAddressSync,
} from '@solana/spl-token';
import { CU, PmAmmClient } from '@pm-amm/sdk';
import { RPC_ENDPOINTS, SOVEREIGN_PREDICT_URL } from '@/lib/constants';
import { PM_AMM_DEVNET_MUSDC_MINT, PM_AMM_PROGRAM_ID } from '@/lib/pmAmmHelpers';
import { decodeBetVaultAccount } from '@/lib/pmAmmEdges';

export const dynamic = 'force-dynamic';

function buildHeaders(): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
    'Access-Control-Allow-Headers':
      'Content-Type, Authorization, Content-Encoding, Accept-Encoding, X-Accept-Action-Version, X-Accept-Blockchain-Ids',
    'Access-Control-Expose-Headers': 'X-Action-Version, X-Blockchain-Ids',
    'X-Action-Version': '2.2.1',
    'X-Blockchain-Ids': 'solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1',
  };
}

function getDevnetConn(): Connection {
  const rpc = process.env.SOLANA_DEVNET_RPC_URL || RPC_ENDPOINTS.devnet[0];
  return new Connection(rpc, 'confirmed');
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: buildHeaders() });
}

export async function GET(req: NextRequest) {
  const headers = buildHeaders();
  const requestedVault = req.nextUrl.searchParams.get('vault')?.trim() || null;

  try {
    const conn = getDevnetConn();
    const client = PmAmmClient.readOnly(conn, PM_AMM_PROGRAM_ID, PM_AMM_DEVNET_MUSDC_MINT);
    const nowSecs = Math.floor(Date.now() / 1000);

    let target: ReturnType<typeof decodeBetVaultAccount> | null = null;
    if (requestedVault) {
      try {
        const pk = new PublicKey(requestedVault);
        const acct = await client.fetchBetVault(pk);
        if (acct) target = decodeBetVaultAccount(pk, acct, nowSecs);
      } catch {
        // fallback to active vaults
      }
    }

    if (!target) {
      const all = await client.fetchAllBetVaults();
      const decoded = all
        .map((v) => decodeBetVaultAccount(v.publicKey, v.account, nowSecs))
        .sort((a, b) => b.totalPotUsdc - a.totalPotUsdc);
      target = decoded.find((d) => d.phase === 'COMMIT_OPEN') ?? decoded[0] ?? null;
    }

    if (!target) {
      return NextResponse.json(
        {
          type: 'action',
          icon: `${SOVEREIGN_PREDICT_URL}/images/logo-square.png`,
          title: 'Sovereign Conviction Duels · $PREDICT BetVault v2',
          description: 'No open Conviction Duels on Devnet yet. Launch a 1-tap Bull vs Cabal Duel on Sovereign Predict!',
          label: 'Open Sovereign Terminal',
          disabled: true,
        },
        { headers }
      );
    }

    const vaultParam = encodeURIComponent(target.publicKey);
    return NextResponse.json(
      {
        type: 'action',
        icon: `${SOVEREIGN_PREDICT_URL}/api/og?tier=architect`,
        title: `Conviction Duel: ${target.name}`,
        description: `Pot: $${target.totalPotUsdc.toFixed(2)} mUSDC (${target.impliedYesPct}% YES) · Guaranteed Winner Floor: $${target.keptPrincipalFloorUsdc.toFixed(2)} mUSDC · 50% of creator swap fees flow back into the winning pot!`,
        label: 'Stake mUSDC in Duel',
        disabled: target.phase !== 'COMMIT_OPEN',
        links: {
          actions: [
            {
              type: 'transaction',
              label: 'Stake 10 mUSDC · YES (Bull)',
              href: `/api/actions/bet-vault?vault=${vaultParam}&side=yes&amount=10`,
            },
            {
              type: 'transaction',
              label: 'Stake 10 mUSDC · NO (Fade)',
              href: `/api/actions/bet-vault?vault=${vaultParam}&side=no&amount=10`,
            },
            {
              type: 'transaction',
              label: 'Stake Custom mUSDC',
              href: `/api/actions/bet-vault?vault=${vaultParam}&side={side}&amount={amount}`,
              parameters: [
                {
                  name: 'side',
                  label: 'Pick Side',
                  type: 'radio',
                  required: true,
                  options: [
                    { label: 'YES (Organic Breakout)', value: 'yes', selected: true },
                    { label: 'NO (Cabal Fade)', value: 'no' },
                  ],
                },
                {
                  name: 'amount',
                  label: 'Stake Amount (mUSDC)',
                  type: 'number',
                  required: true,
                  min: 1,
                },
              ],
            },
          ],
        },
      },
      { headers }
    );
  } catch (err) {
    // Graceful fallback: keep the Blink schema valid even when this network
    // cannot reach Solana Devnet RPC (e.g. local preview sandbox).
    return NextResponse.json(
      {
        type: 'action',
        icon: `${SOVEREIGN_PREDICT_URL}/images/logo-square.png`,
        title: 'Sovereign Conviction Duels · $PREDICT BetVault v2',
        description: `Live Devnet RPC is unreachable from this environment (${
          err instanceof Error ? err.message.slice(0, 90) : 'network blocked'
        }). Open the Sovereign terminal on the public deployment to stake a duel.`,
        label: 'Open Sovereign Terminal',
        disabled: true,
        links: {
          actions: [
            {
              type: 'external-link',
              label: 'Open Terminal',
              href: `${SOVEREIGN_PREDICT_URL}/?tab=pm_amm_arena`,
            },
          ],
        },
      },
      { status: 200, headers }
    );
  }
}

export async function POST(req: NextRequest) {
  const headers = buildHeaders();
  const vaultStr = req.nextUrl.searchParams.get('vault')?.trim();
  const sideParam = req.nextUrl.searchParams.get('side') === 'no' ? 'no' : 'yes';
  const amountNum = Math.max(1, Number(req.nextUrl.searchParams.get('amount') || '10'));

  let body: { account?: string };
  try {
    body = (await req.json()) as { account?: string };
  } catch {
    return NextResponse.json({ message: 'Invalid JSON body' }, { status: 400, headers });
  }

  if (!body.account || !vaultStr) {
    return NextResponse.json({ message: 'Missing signer account or vault PDA' }, { status: 400, headers });
  }

  try {
    const signer = new PublicKey(body.account);
    const betVault = new PublicKey(vaultStr);
    const conn = getDevnetConn();
    const client = PmAmmClient.readOnly(conn, PM_AMM_PROGRAM_ID, PM_AMM_DEVNET_MUSDC_MINT);

    const userAta = getAssociatedTokenAddressSync(PM_AMM_DEVNET_MUSDC_MINT, signer);
    const commitIx = await client.ix.betCommit({
      signer,
      betVault,
      side: sideParam,
      amount: Math.floor(amountNum * 1e6),
      collateralMint: PM_AMM_DEVNET_MUSDC_MINT,
    });

    const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash('confirmed');
    const tx = new Transaction({
      feePayer: signer,
      blockhash,
      lastValidBlockHeight,
    });

    tx.add(
      ComputeBudgetProgram.setComputeUnitLimit({ units: CU.DEFAULT }),
      createAssociatedTokenAccountIdempotentInstruction(
        signer,
        userAta,
        signer,
        PM_AMM_DEVNET_MUSDC_MINT
      ),
      commitIx
    );

    const serialized = tx.serialize({ requireAllSignatures: false, verifySignatures: false });
    return NextResponse.json(
      {
        type: 'transaction',
        transaction: serialized.toString('base64'),
        message: `Staking ${amountNum} mUSDC on ${sideParam.toUpperCase()} in BetVault Duel (${betVault.toBase58().slice(0, 6)}…)`,
      },
      { headers }
    );
  } catch (err) {
    return NextResponse.json(
      { message: err instanceof Error ? err.message : 'Failed to build BetVault Blink transaction' },
      { status: 500, headers }
    );
  }
}
