import { NextRequest, NextResponse } from 'next/server';
import {
  Connection,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
} from '@solana/web3.js';
import {
  RPC_ENDPOINTS,
  SOLANA_MEMO_PROGRAM_ID,
  SOVEREIGN_PREDICT_URL,
  TREASURY_WALLET,
} from '@/lib/constants';

export const dynamic = 'force-dynamic';

const ACTION_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
  'Access-Control-Allow-Headers':
    'Content-Type, Authorization, Content-Encoding, Accept-Encoding, X-Accept-Action-Version, X-Accept-Blockchain-Ids',
  'Access-Control-Expose-Headers': 'X-Action-Version, X-Blockchain-Ids',
  'X-Action-Version': '2.2.1',
  'X-Blockchain-Ids': 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: ACTION_HEADERS });
}

export async function GET(req: NextRequest) {
  const ref = req.nextUrl.searchParams.get('ref')?.trim() || '';
  const refQuery = ref ? `&ref=${encodeURIComponent(ref)}` : '';

  const payload = {
    type: 'action',
    icon: `${SOVEREIGN_PREDICT_URL}/images/logo-square.png`,
    title: 'Back Sovereign Predict · Dual-Engine Solana Terminal',
    description:
      'Support LMSR Binary & 0–100 Attention Markets on Solana. Tiers: 0.5+ SOL Early Scout (0% fees 3m + 1.5x pts), 5+ SOL Market Architect (0% fees 12m + 2.5x + VIP Sovereign Screener), 25+ SOL Founding Backer (0% lifetime + 4x + SOL Rev Share).',
    label: 'Back Crowdfund',
    links: {
      actions: [
        {
          type: 'transaction',
          label: '0.5 SOL · Early Scout',
          href: `/api/actions/crowdfund?amount=0.5${refQuery}`,
        },
        {
          type: 'transaction',
          label: '5 SOL · Architect (VIP)',
          href: `/api/actions/crowdfund?amount=5${refQuery}`,
        },
        {
          type: 'transaction',
          label: '25 SOL · Founding Backer',
          href: `/api/actions/crowdfund?amount=25${refQuery}`,
        },
        {
          type: 'transaction',
          label: 'Custom SOL',
          href: `/api/actions/crowdfund?amount={amount}${refQuery}`,
          parameters: [
            {
              name: 'amount',
              label: 'Enter SOL amount (e.g. 1.5)',
              required: true,
              type: 'number',
            },
          ],
        },
      ],
    },
  };

  return NextResponse.json(payload, { headers: ACTION_HEADERS });
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { account?: string };
    if (!body?.account) {
      return NextResponse.json(
        { error: 'Missing sender account public key.' },
        { status: 400, headers: ACTION_HEADERS }
      );
    }

    let senderPubkey: PublicKey;
    try {
      senderPubkey = new PublicKey(body.account);
    } catch {
      return NextResponse.json(
        { error: 'Invalid Solana sender public key.' },
        { status: 400, headers: ACTION_HEADERS }
      );
    }

    const amountParam = req.nextUrl.searchParams.get('amount') || '0.5';
    const solAmount = parseFloat(amountParam);
    if (!Number.isFinite(solAmount) || solAmount <= 0 || solAmount > 5000) {
      return NextResponse.json(
        { error: 'Invalid SOL amount. Provide a value between 0.001 and 5000 SOL.' },
        { status: 400, headers: ACTION_HEADERS }
      );
    }

    const ref = req.nextUrl.searchParams.get('ref')?.trim();
    const treasury = new PublicKey(TREASURY_WALLET);
    const lamports = Math.round(solAmount * LAMPORTS_PER_SOL);

    let blockhash = '11111111111111111111111111111111';
    for (const rpc of RPC_ENDPOINTS['mainnet-beta']) {
      try {
        const connection = new Connection(rpc, 'confirmed');
        const latest = await connection.getLatestBlockhash('confirmed');
        blockhash = latest.blockhash;
        break;
      } catch {
        // try next RPC
      }
    }

    const tx = new Transaction({
      feePayer: senderPubkey,
      recentBlockhash: blockhash,
    }).add(
      SystemProgram.transfer({
        fromPubkey: senderPubkey,
        toPubkey: treasury,
        lamports,
      })
    );

    if (ref) {
      tx.add(
        new TransactionInstruction({
          keys: [{ pubkey: senderPubkey, isSigner: true, isWritable: false }],
          programId: new PublicKey(SOLANA_MEMO_PROGRAM_ID),
          data: Buffer.from(`sp-crowdfund;ref:${ref.slice(0, 64)}`, 'utf8'),
        })
      );
    }

    const serialized = tx
      .serialize({ requireAllSignatures: false, verifySignatures: false })
      .toString('base64');

    const tierName =
      solAmount >= 25
        ? 'Sovereign Founding Backer'
        : solAmount >= 5
          ? 'Market Architect'
          : solAmount >= 0.5
            ? 'Early Scout'
            : 'Supporter';

    return NextResponse.json(
      {
        type: 'transaction',
        transaction: serialized,
        message: `Sending ${solAmount} SOL (${tierName}) to Sovereign Predict Treasury!`,
      },
      { headers: ACTION_HEADERS }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to construct Blink transaction.';
    return NextResponse.json({ error: message }, { status: 400, headers: ACTION_HEADERS });
  }
}
