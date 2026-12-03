export async function fetchSolscanJson<T>(pathAndQuery: string, timeoutMs = 3000): Promise<T | null> {
  const apiKey = process.env.SOLSCAN_API_KEY?.trim();
  if (!apiKey) return null;

  const customBase = process.env.SOLSCAN_API_BASE?.trim().replace(/\/+$/, '');
  const bases = customBase
    ? [customBase]
    : ['https://pro-api.solscan.io/v2.0', 'https://pro-api.solscan.io/playground'];

  const cleanPath = pathAndQuery.startsWith('/') ? pathAndQuery : `/${pathAndQuery}`;

  for (const base of bases) {
    try {
      const res = await fetch(`${base}${cleanPath}`, {
        method: 'GET',
        headers: { token: apiKey },
        cache: 'no-store',
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) continue;
      const json = (await res.json()) as { success?: boolean } & T;
      if (json && json.success !== false) {
        return json;
      }
    } catch {
      // try next base or fail cleanly
    }
  }

  return null;
}
