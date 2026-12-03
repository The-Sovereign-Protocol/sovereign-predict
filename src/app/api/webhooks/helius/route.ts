import { NextRequest, NextResponse } from 'next/server';
import { LAMPORTS_PER_SOL } from '@solana/web3.js';
import { SOVEREIGN_PREDICT_URL, TREASURY_WALLET } from '@/lib/constants';

export const dynamic = 'force-dynamic';

interface HeliusNativeTransfer {
  fromUserAccount?: string;
  toUserAccount?: string;
  amount?: number;
}

interface HeliusInstruction {
  programId?: string;
  data?: string;
  parsed?: unknown;
}

interface HeliusWebhookTx {
  signature?: string;
  description?: string;
  type?: string;
  feePayer?: string;
  nativeTransfers?: HeliusNativeTransfer[];
  instructions?: HeliusInstruction[];
}

function classifyTier(sol: number) {
  if (sol >= 25) return { label: 'Sovereign Founding Backer (25+ SOL)', badge: '4x Points + SOL Rev Share' };
  if (sol >= 5) return { label: 'Market Architect (5+ SOL)', badge: '2.5x Points + VIP Screener' };
  if (sol >= 0.5) return { label: 'Early Scout (0.5+ SOL)', badge: '1.5x Points + 0% Fees 3m' };
  return { label: 'Genesis Supporter', badge: 'Community Backer' };
}

function extractRef(text: string): string | null {
  const m = text.match(/sp-crowdfund;ref:([1-9A-HJ-NP-Za-km-z]{20,64})/);
  return m ? m[1] : null;
}

function shortAddr(addr: string): string {
  return addr.length > 10 ? `${addr.slice(0, 4)}...${addr.slice(-4)}` : addr;
}

export async function GET() {
  return NextResponse.json({
    ok: true,
    endpoint: '/api/webhooks/helius',
    treasury: TREASURY_WALLET,
    configured: {
      telegramBot: Boolean(process.env.TELEGRAM_BOT_TOKEN),
      telegramChat: Boolean(process.env.TELEGRAM_CHAT_ID),
      webhookAuth: Boolean(process.env.HELIUS_WEBHOOK_SECRET),
    },
    setup:
      'Set TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID, and optional HELIUS_WEBHOOK_SECRET in Vercel Env Vars, then point a Helius Enhanced Transaction webhook for FiS6qMJDStCdmYFA1cAJLyJzyktkknDNLx62sAfNgLLT here.',
  });
}

export async function POST(req: NextRequest) {
  const secret = process.env.HELIUS_WEBHOOK_SECRET;
  if (secret) {
    const authHeader = req.headers.get('authorization') || '';
    const token = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (token !== secret) {
      return NextResponse.json({ error: 'Unauthorized webhook caller' }, { status: 401 });
    }
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 });
  }

  const events: HeliusWebhookTx[] = Array.isArray(body)
    ? (body as HeliusWebhookTx[])
    : [body as HeliusWebhookTx];

  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  const alerts: string[] = [];

  for (const tx of events) {
    const transfers = tx.nativeTransfers || [];
    const incomingLamports = transfers
      .filter((t) => t.toUserAccount === TREASURY_WALLET && (t.amount ?? 0) > 0)
      .reduce((acc, t) => acc + (t.amount ?? 0), 0);

    if (incomingLamports <= 0) continue;

    const sol = incomingLamports / LAMPORTS_PER_SOL;
    const sender =
      transfers.find((t) => t.toUserAccount === TREASURY_WALLET)?.fromUserAccount ||
      tx.feePayer ||
      'Unknown';
    const ref = extractRef(JSON.stringify(tx));
    const tier = classifyTier(sol);
    const sig = tx.signature || '';

    const lines = [
      `<b>NEW SOVEREIGN PREDICT BACKER</b>`,
      `<b>Amount:</b> <code>${sol.toFixed(4)} SOL</code>`,
      `<b>Tier:</b> ${tier.label} (${tier.badge})`,
      `<b>Wallet:</b> <code>${shortAddr(sender)}</code>`,
      ref ? `<b>Scout Ref:</b> <code>${shortAddr(ref)}</code>` : null,
      sig ? `<a href="https://solscan.io/tx/${sig}">View Tx on Solscan</a>` : null,
      `<a href="${SOVEREIGN_PREDICT_URL}/#crowdfund">Back via Solana Blink</a>`,
    ]
      .filter(Boolean)
      .join('\n');

    alerts.push(lines);

    if (botToken && chatId) {
      try {
        await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: chatId,
            text: lines,
            parse_mode: 'HTML',
            disable_web_page_preview: true,
          }),
        });
      } catch {
        // continue processing remaining events
      }
    }
  }

  return NextResponse.json({
    ok: true,
    processed: events.length,
    matchedTransfers: alerts.length,
    telegramDispatched: Boolean(botToken && chatId && alerts.length > 0),
    previews: alerts,
  });
}
