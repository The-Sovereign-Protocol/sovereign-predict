import { NextRequest, NextResponse } from 'next/server';
import { createHash } from 'crypto';
import { Connection, PublicKey } from '@solana/web3.js';
import { PmAmmClient } from '@pm-amm/sdk';
import { RPC_ENDPOINTS } from '@/lib/constants';
import {
  PM_AMM_DEVNET_MUSDC_MINT,
  PM_AMM_PROGRAM_ID,
  decodeMarketAccount,
} from '@/lib/pmAmmHelpers';

export const dynamic = 'force-dynamic';

export interface ResolutionEvidencePacket {
  proofId: string;
  generatedAtIso: string;
  marketPda: string;
  marketId: string;
  marketQuestion: string;
  authority: string;
  endTs: number;
  isExpiredOnChain: boolean;
  alreadyResolved: boolean;
  poolImpliedYesPct: number;
  poolTvlUsdc: number;
  solanaSlot: number;
  evidenceRule: string;
  observedMetricLabel: string;
  observedMetricValue: string;
  recommendedOutcome: 'yes' | 'no';
  confidenceNote: string;
  sha256EvidenceDigest: string;
}

const recentProofs: ResolutionEvidencePacket[] = [];

export async function GET() {
  return NextResponse.json({
    ok: true,
    count: recentProofs.length,
    proofs: recentProofs.slice(0, 20),
  });
}

export async function POST(req: NextRequest) {
  let body: {
    marketPda?: string;
    referenceScore?: number;
    targetThreshold?: number;
    evidenceSource?: string;
  };

  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid JSON body' }, { status: 400 });
  }

  const marketPdaStr = body.marketPda?.trim();
  if (!marketPdaStr) {
    return NextResponse.json({ ok: false, error: 'marketPda required' }, { status: 400 });
  }

  try {
    const rpc = process.env.SOLANA_DEVNET_RPC_URL || RPC_ENDPOINTS.devnet[0];
    const conn = new Connection(rpc, 'confirmed');
    const client = PmAmmClient.readOnly(conn, PM_AMM_PROGRAM_ID, PM_AMM_DEVNET_MUSDC_MINT);

    const pk = new PublicKey(marketPdaStr);
    const [acct, slot] = await Promise.all([
      client.fetchMarket(pk),
      conn.getSlot('confirmed'),
    ]);

    if (!acct) {
      return NextResponse.json({ ok: false, error: 'Market PDA not found on Devnet' }, { status: 404 });
    }

    const nowSecs = Math.floor(Date.now() / 1000);
    const decoded = decodeMarketAccount(pk, acct, nowSecs);

    if (
      typeof body.referenceScore !== 'number' ||
      !Number.isFinite(body.referenceScore) ||
      body.referenceScore < 0 ||
      body.referenceScore > 100
    ) {
      return NextResponse.json(
        { ok: false, error: 'An observed metric between 0 and 100 is required; pool price is not substituted.' },
        { status: 400 }
      );
    }
    if (
      typeof body.targetThreshold !== 'number' ||
      !Number.isFinite(body.targetThreshold) ||
      body.targetThreshold < 0 ||
      body.targetThreshold > 100
    ) {
      return NextResponse.json(
        { ok: false, error: 'A target threshold between 0 and 100 is required.' },
        { status: 400 }
      );
    }
    const refScore = body.referenceScore;
    const threshold = body.targetThreshold;
    const recommendedOutcome: 'yes' | 'no' = refScore >= threshold ? 'yes' : 'no';
    const evidenceSource =
      body.evidenceSource?.trim() || 'User-supplied observed metric + on-chain market state';

    const canonicalPayload = JSON.stringify({
      programId: PM_AMM_PROGRAM_ID.toBase58(),
      marketPda: decoded.publicKey,
      marketId: decoded.marketId,
      slot,
      endTs: decoded.endTs,
      poolYesPct: Number((decoded.yesPrice * 100).toFixed(2)),
      refScore: Number(refScore.toFixed(2)),
      threshold: Number(threshold.toFixed(2)),
      recommendedOutcome,
    });

    const digest = createHash('sha256').update(canonicalPayload).digest('hex');

    const packet: ResolutionEvidencePacket = {
      proofId: `prf-${digest.slice(0, 12)}`,
      generatedAtIso: new Date().toISOString(),
      marketPda: decoded.publicKey,
      marketId: decoded.marketId,
      marketQuestion: decoded.name,
      authority: decoded.authority,
      endTs: decoded.endTs,
      isExpiredOnChain: decoded.isExpired,
      alreadyResolved: decoded.resolved,
      poolImpliedYesPct: Number((decoded.yesPrice * 100).toFixed(2)),
      poolTvlUsdc: Number(decoded.poolValueUsdc.toFixed(2)),
      solanaSlot: slot,
      evidenceRule: `Resolve YES iff observed metric >= ${threshold.toFixed(1)} at or after endTs (${decoded.endTs})`,
      observedMetricLabel: evidenceSource,
      observedMetricValue: `${refScore.toFixed(2)} vs threshold ${threshold.toFixed(1)}`,
      recommendedOutcome,
      confidenceNote: decoded.isExpired
        ? 'Market reached endTs on Devnet. The digest commits to the user-supplied observation; it does not independently verify that observation.'
        : `Preflight snapshot ${Math.max(0, decoded.endTs - nowSecs)}s before endTs. The digest does not independently verify the observation.`,
      sha256EvidenceDigest: digest,
    };

    recentProofs.unshift(packet);
    if (recentProofs.length > 40) recentProofs.pop();

    return NextResponse.json({ ok: true, packet });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Failed to build evidence packet' },
      { status: 500 }
    );
  }
}
