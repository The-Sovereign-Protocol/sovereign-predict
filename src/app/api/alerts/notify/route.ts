import { NextRequest, NextResponse } from 'next/server';

interface AlertNotifyBody {
  title?: string;
  assetLabel?: string;
  kind?: string;
  whyFired?: string[];
  severity?: 'info' | 'alpha' | 'warning';
  testPing?: boolean;
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as AlertNotifyBody;
    const botToken = process.env.TELEGRAM_BOT_TOKEN;
    const chatId = process.env.TELEGRAM_CHAT_ID;

    const title = body.title || 'Sovereign Smart Alert';
    const asset = body.assetLabel || 'GLOBAL';
    const reasons = Array.isArray(body.whyFired) && body.whyFired.length > 0
      ? body.whyFired
      : ['Manual test ping from Sovereign Protocol terminal'];

    const icon = body.severity === 'warning' ? '🚨' : body.severity === 'alpha' ? '⚡' : '🔔';
    const message = [
      `${icon} *SovereignNotifier · ${title}*`,
      `Asset: \`${asset}\``,
      `*Why this fired:*`,
      ...reasons.map((r) => `• ${r}`),
    ].join('\n');

    if (!botToken || !chatId) {
      return NextResponse.json({
        ok: true,
        delivered: false,
        mode: 'local_preview',
        previewText: message,
        note: 'Telegram credentials not configured in this sandbox; rendered locally.',
      });
    }

    const tgRes = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: message,
        parse_mode: 'Markdown',
        disable_web_page_preview: true,
      }),
    });

    const ok = tgRes.ok;
    return NextResponse.json({
      ok: true,
      delivered: ok,
      mode: ok ? 'telegram_live' : 'telegram_error',
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Failed to dispatch alert' },
      { status: 400 }
    );
  }
}
