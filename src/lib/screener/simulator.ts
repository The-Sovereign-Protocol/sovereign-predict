import { PumpToken } from './types';

export function createInitialTokens(): PumpToken[] {
  const now = Date.now();
  return [
    {
      mint: '7xSovAi9mPq2K8vB3nL4rT6yW9cZ1dF5gH2jK8mN4pump',
      symbol: 'SOVAI',
      name: 'Sovereign AI Oracle',
      marketCapUsd: 48200,
      liquidityUsd: 19800,
      bondingCurvePct: 68,
      graduated: false,
      devHoldingPct: 1.1,
      bundlerPct: 4.8,
      top10ExclCurveLpPct: 16.4,
      uniqueBuyers5m: 44,
      buys5m: 58,
      sells5m: 19,
      buyVolumeSol5m: 41.6,
      sellVolumeSol5m: 14.2,
      volume5mUsd: 11400,
      ageMinutes: 14,
      socials: {
        twitter: 'https://x.com/sovereign_ai_sol',
        telegram: 'https://t.me/sovereignai_sol',
        website: 'https://sovereignprotocol.xyz',
        linksLive: true,
        copiedFromOtherToken: null,
      },
      sparkline: [58, 61, 64, 67, 72, 75, 79, 84],
      organicCobuyConfirmed: true,
      cabalScore: 14,
      source: 'SIM',
      updatedAt: now,
    },
    {
      mint: '9zZkBot3mKp8L2nQ5vX7rT4yW1cB6dF8gH3jM9nP2pump',
      symbol: 'ZKBOT',
      name: 'Shielded Snipe Agent',
      marketCapUsd: 33400,
      liquidityUsd: 15200,
      bondingCurvePct: 54,
      graduated: false,
      devHoldingPct: 1.4,
      bundlerPct: 6.2,
      top10ExclCurveLpPct: 18.9,
      uniqueBuyers5m: 36,
      buys5m: 44,
      sells5m: 17,
      buyVolumeSol5m: 28.4,
      sellVolumeSol5m: 12.6,
      volume5mUsd: 8600,
      ageMinutes: 9,
      socials: {
        twitter: 'https://x.com/zkbot_sol',
        linksLive: true,
        copiedFromOtherToken: null,
      },
      sparkline: [52, 55, 59, 63, 66, 70, 74, 78],
      organicCobuyConfirmed: true,
      cabalScore: 22,
      source: 'SIM',
      updatedAt: now,
    },
    {
      mint: '5pSolCat8vN3mK2xR7qW9tB4yL6cF1dG8hJ5nP3mQ7pump',
      symbol: 'SOLCAT',
      name: 'Solana Macro Cat',
      marketCapUsd: 92400,
      liquidityUsd: 34500,
      bondingCurvePct: 86,
      graduated: false,
      devHoldingPct: 0.9,
      bundlerPct: 5.5,
      top10ExclCurveLpPct: 19.8,
      uniqueBuyers5m: 51,
      buys5m: 67,
      sells5m: 29,
      buyVolumeSol5m: 62.0,
      sellVolumeSol5m: 31.5,
      volume5mUsd: 18900,
      ageMinutes: 28,
      socials: {
        twitter: 'https://x.com/solcat_macro',
        telegram: 'https://t.me/solcat_macro',
        linksLive: true,
        copiedFromOtherToken: null,
      },
      sparkline: [68, 70, 73, 74, 78, 80, 82, 85],
      organicCobuyConfirmed: false,
      cabalScore: 29,
      source: 'SIM',
      updatedAt: now,
    },
    {
      mint: '2kBlinkX4rT9vB6nM1qW8yL3cP5dF7gH2jK4mN9pR6pump',
      symbol: 'BLINKX',
      name: 'Blink Action Router',
      marketCapUsd: 21500,
      liquidityUsd: 11200,
      bondingCurvePct: 37,
      graduated: false,
      devHoldingPct: 1.8,
      bundlerPct: 7.9,
      top10ExclCurveLpPct: 21.1,
      uniqueBuyers5m: 28,
      buys5m: 31,
      sells5m: 15,
      buyVolumeSol5m: 19.2,
      sellVolumeSol5m: 10.1,
      volume5mUsd: 5900,
      ageMinutes: 6,
      socials: {
        linksLive: false, // missing socials -> narrative penalty, NOT a hard gate!
        copiedFromOtherToken: null,
      },
      sparkline: [44, 49, 53, 56, 61, 63, 66, 69],
      organicCobuyConfirmed: false,
      cabalScore: 31,
      source: 'SIM',
      updatedAt: now,
    },
    {
      mint: '8nFresh2pQ5mK9vB4xR1tW7yL3cZ6dF2gH8jK5mN1pump',
      symbol: 'MINDX',
      name: 'Mindshare Index Early',
      marketCapUsd: 9800,
      liquidityUsd: 6400,
      bondingCurvePct: 18,
      graduated: false,
      devHoldingPct: 1.2,
      bundlerPct: 4.1,
      top10ExclCurveLpPct: 15.2,
      uniqueBuyers5m: 25,
      buys5m: 4, // < 8 total trades -> shows "Insufficient data" for B/S ratio (Module 5.3)
      sells5m: 1,
      buyVolumeSol5m: 3.1,
      sellVolumeSol5m: 0.4,
      volume5mUsd: 890,
      ageMinutes: 2,
      socials: {
        twitter: 'https://x.com/mindx_sol',
        linksLive: true,
        copiedFromOtherToken: null,
      },
      sparkline: [32, 36, 40, 44, 47, 51, 55, 58],
      organicCobuyConfirmed: false,
      cabalScore: 18,
      source: 'SIM',
      updatedAt: now,
    },
    {
      mint: '4mRugCat9pL2vQ8xN3wZ7yB5cK1dF6gH9jR2tV4pump',
      symbol: 'RUGCAT',
      name: 'Copycat Cabal Launch',
      marketCapUsd: 19200,
      liquidityUsd: 9800,
      bondingCurvePct: 33,
      graduated: false,
      devHoldingPct: 5.4, // fails Dev <= 2%
      bundlerPct: 26.8, // fails Bundlers <= 10%
      top10ExclCurveLpPct: 34.0, // fails Top-10 <= 22%
      uniqueBuyers5m: 16, // fails Buyers >= 24
      buys5m: 18,
      sells5m: 19,
      buyVolumeSol5m: 9.4,
      sellVolumeSol5m: 11.2, // 0.84x fails >= 1.5x
      volume5mUsd: 4200,
      ageMinutes: 4,
      socials: {
        twitter: 'https://x.com/pepe_clone_99',
        linksLive: true,
        copiedFromOtherToken: '$PEPECLONE (yesterday)',
      },
      sparkline: [62, 58, 52, 47, 41, 35, 29, 24],
      organicCobuyConfirmed: false,
      cabalScore: 86,
      source: 'SIM',
      updatedAt: now,
    },
  ];
}

export function stepTokenTape(tokens: PumpToken[]): PumpToken[] {
  const now = Date.now();
  return tokens.map((t, idx) => {
    const jitter = ((Math.sin(now / 2600 + idx * 1.7) + 0.12) * 1.6);
    const nextCurve = Math.max(4, Math.min(100, Number((t.bondingCurvePct + jitter * 0.35).toFixed(1))));
    const nextMc = Math.max(4500, Math.round(t.marketCapUsd * (1 + jitter * 0.008)));
    const buyBoost = t.cabalScore && t.cabalScore > 65 ? 0 : Math.max(0, Math.round(jitter > 0.3 ? 1 : 0));
    const sellBoost = t.cabalScore && t.cabalScore > 65 ? 1 : 0;
    const lastSpark = t.sparkline[t.sparkline.length - 1] ?? 50;
    const nextSparkVal = Math.max(5, Math.min(99, Math.round(lastSpark + jitter * 1.2)));
    return {
      ...t,
      bondingCurvePct: nextCurve,
      graduated: nextCurve >= 100 || t.graduated,
      marketCapUsd: nextMc,
      buys5m: t.buys5m + buyBoost,
      sells5m: t.sells5m + sellBoost,
      buyVolumeSol5m: Number((t.buyVolumeSol5m + buyBoost * 0.65).toFixed(2)),
      sellVolumeSol5m: Number((t.sellVolumeSol5m + sellBoost * 0.72).toFixed(2)),
      uniqueBuyers5m: Math.max(4, t.uniqueBuyers5m + buyBoost),
      sparkline: [...t.sparkline.slice(-7), nextSparkVal],
      updatedAt: now,
    };
  });
}
