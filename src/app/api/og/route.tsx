import { ImageResponse } from 'next/og';
import { NextRequest } from 'next/server';

export const runtime = 'edge';

function shortWallet(w: string) {
  return w.length > 12 ? `${w.slice(0, 4)}...${w.slice(-4)}` : w;
}

export async function GET(req: NextRequest) {
  const sol = req.nextUrl.searchParams.get('sol') || '0.0';
  const ref = req.nextUrl.searchParams.get('ref')?.trim() || '';
  const tierParam = req.nextUrl.searchParams.get('tier')?.trim() || '';

  const tier =
    tierParam === 'founder'
      ? 'FOUNDING BACKER · 25+ SOL'
      : tierParam === 'architect'
        ? 'MARKET ARCHITECT · 5 SOL VIP'
        : tierParam === 'scout'
          ? 'EARLY SCOUT · 0.5 SOL'
          : tierParam || '250 / 500 / 1,000 SOL';

  const subtitle =
    req.nextUrl.searchParams.get('subtitle') ||
    (ref
      ? `Invited by Scout ${shortWallet(ref)} · Dual-Engine LMSR Binary & 0–100 Attention Markets on Solana`
      : 'Dual-Engine LMSR Binary & 0–100 Attention Index Markets on Solana');

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '54px 64px',
          backgroundColor: '#07070D',
          backgroundImage: 'linear-gradient(135deg, #07070D 0%, #0D0B1A 58%, #1B0E2E 100%)',
          color: '#FFFFFF',
          fontFamily: 'sans-serif',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              padding: '10px 20px',
              borderRadius: '999px',
              border: '1px solid rgba(0,240,255,0.45)',
              backgroundColor: 'rgba(0,240,255,0.12)',
              color: '#00F0FF',
              fontSize: '20px',
              fontWeight: 700,
              letterSpacing: '0.08em',
            }}
          >
            {ref ? `SOLANA BLINK · REF ${shortWallet(ref)}` : 'SOLANA BLINK · LIVE CROWDFUND'}
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              padding: '10px 20px',
              borderRadius: '999px',
              border: '1px solid rgba(20,241,149,0.45)',
              backgroundColor: 'rgba(20,241,149,0.14)',
              color: '#14F195',
              fontSize: '20px',
              fontWeight: 700,
            }}
          >
            {tier}
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
          <div
            style={{
              display: 'flex',
              fontSize: '68px',
              fontWeight: 800,
              lineHeight: 1.06,
              color: '#FFFFFF',
            }}
          >
            {'Sovereign Predict'}
          </div>
          <div
            style={{
              display: 'flex',
              fontSize: '28px',
              color: '#CBD5E1',
              lineHeight: 1.35,
              maxWidth: '960px',
            }}
          >
            {subtitle}
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderTop: '1px solid rgba(255,255,255,0.14)',
            paddingTop: '24px',
          }}
        >
          <div style={{ display: 'flex', gap: '28px', fontSize: '22px', color: '#94A3B8' }}>
            <span>{'Early Scout (0.5 SOL)'}</span>
            <span style={{ color: '#E879F9', fontWeight: 700 }}>
              {'Architect (5 SOL · VIP Screener)'}
            </span>
            <span style={{ color: '#14F195', fontWeight: 700 }}>{'Founding (25+ SOL)'}</span>
          </div>
          <div style={{ display: 'flex', fontSize: '22px', color: '#00F0FF', fontWeight: 700 }}>
            {`Raised: ${sol} SOL`}
          </div>
        </div>
      </div>
    ),
    {
      width: 1200,
      height: 630,
    }
  );
}
