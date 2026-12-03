import { NextRequest, NextResponse } from 'next/server';

interface AlphaWebhookEvent {
  id: string;
  signature: string;
  type: string;
  source: string;
  feePayer: string;
  slot: number;
  timestamp: number;
  description: string;
  tokenMint?: string;
  solAmount?: number;
}

// Rolling in-memory ring buffer for live Helius Enhanced Transaction webhook events
const RECENT_ALPHA_EVENTS: AlphaWebhookEvent[] = [];
const MAX_EVENTS = 40;

export async function GET() {
  return NextResponse.json({
    ok: true,
    count: RECENT_ALPHA_EVENTS.length,
    events: RECENT_ALPHA_EVENTS,
    webhookEndpoint: '/api/webhooks/alpha',
  });
}

export async function POST(req: NextRequest) {
  try {
    const authHeader = req.headers.get('authorization');
    const expectedSecret = process.env.HELIUS_WEBHOOK_SECRET;
    if (expectedSecret && authHeader !== `Bearer ${expectedSecret}` && authHeader !== expectedSecret) {
      return NextResponse.json({ ok: false, error: 'Unauthorized webhook' }, { status: 401 });
    }

    const payload = await req.json();
    const txs = Array.isArray(payload) ? payload : [payload];

    const ingested: AlphaWebhookEvent[] = [];
    for (const tx of txs) {
      if (!tx || typeof tx !== 'object') continue;
      const nativeTransfers = Array.isArray(tx.nativeTransfers) ? tx.nativeTransfers : [];
      const tokenTransfers = Array.isArray(tx.tokenTransfers) ? tx.tokenTransfers : [];
      const totalLamports = nativeTransfers.reduce(
        (sum: number, t: { amount?: number }) => sum + (Number(t.amount) || 0),
        0
      );
      const evt: AlphaWebhookEvent = {
        id: String(tx.signature || `evt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`),
        signature: String(tx.signature || 'unknown'),
        type: String(tx.type || 'SWAP'),
        source: String(tx.source || 'HELIUS_ENHANCED'),
        feePayer: String(tx.feePayer || ''),
        slot: Number(tx.slot || 0),
        timestamp: Number(tx.timestamp || Math.floor(Date.now() / 1000)),
        description: String(tx.description || `${tx.type || 'TX'} observed via Helius webhook`),
        tokenMint: tokenTransfers[0]?.mint ? String(tokenTransfers[0].mint) : undefined,
        solAmount: Number((totalLamports / 1e9).toFixed(4)),
      };
      ingested.push(evt);
      RECENT_ALPHA_EVENTS.unshift(evt);
    }

    if (RECENT_ALPHA_EVENTS.length > MAX_EVENTS) {
      RECENT_ALPHA_EVENTS.length = MAX_EVENTS;
    }

    // Optional Telegram forward when configured
    const botToken = process.env.TELEGRAM_BOT_TOKEN;
    const chatId = process.env.TELEGRAM_CHAT_ID;
    if (botToken && chatId && ingested.length > 0) {
      const top = ingested[0];
      await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: `📡 *Helius Alpha Webhook*\nType: \`${top.type}\` · Source: \`${top.source}\`\nWallet: \`${top.feePayer.slice(0, 6)}…${top.feePayer.slice(-4)}\`\n${top.description}`,
          parse_mode: 'Markdown',
        }),
      }).catch(() => {});
    }

    return NextResponse.json({ ok: true, ingested: ingested.length });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Invalid webhook payload' },
      { status: 400 }
    );
  }
}
