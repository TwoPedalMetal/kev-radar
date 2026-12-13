// Worked example: monthly cost of running KEV Radar, so trade-offs are argued with numbers.
// Prices from docs/platform-constraints.md (2026-12-13). Estimates, not bills.

// $ per MTok. Cache-read prices for Opus/Sonnet 5.5 from Anthropic's claude-api skill (2026-11-03);
// Haiku's assumes the usual 10% of input [UNVERIFIED].
export const CLAUDE = {
  opus: { in: 4, out: 20, cacheRead: 0.2 },
  sonnet: { in: 2, out: 10, cacheRead: 0.1 },
  haiku: { in: 0.1, out: 0.5, cacheRead: 0.01 },
};
export const NETLIFY = { freeCredits: 300, perDeploy: 15, perGbHour: 10, memoryGb: 1 };

export function claudeTurnUsd(model, inputTokens, outputTokens, cachedInputTokens = 0) {
  const p = CLAUDE[model];
  if (!p) throw new Error(`unknown model ${model}`);
  const fresh = inputTokens - cachedInputTokens;
  return (fresh * p.in + cachedInputTokens * p.cacheRead + outputTokens * p.out) / 1e6;
}

export function netlifyCredits({ deploys, functionSeconds }) {
  return deploys * NETLIFY.perDeploy + (functionSeconds / 3600) * NETLIFY.memoryGb * NETLIFY.perGbHour;
}

export function monthly({ visitors, adminTurns, model, deploys, secondsPerTurn = 20 }) {
  // Visitors are free by design (D15): static files + browser fetch of the feed.
  const visitorCredits = visitors * 0;
  const usd = adminTurns * claudeTurnUsd(model, 20_000, 3_000);
  const credits = visitorCredits + netlifyCredits({ deploys, functionSeconds: adminTurns * secondsPerTurn });
  return { usd: Math.round(usd * 100) / 100, credits: Math.round(credits * 10) / 10, withinFree: credits <= NETLIFY.freeCredits };
}
