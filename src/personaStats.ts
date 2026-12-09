import type { PersonaResult, Sentiment } from './types';

// Every figure here is counted from the persona's stored answers (samples),
// the same answers the headline and Actions count.
export interface PersonaStats {
  answers: number;
  // Per question, whether each of its answers named you (each is asked several times).
  byQuestion: boolean[][];
  named: number;
  usualRank: number | null;
  tones: Record<Sentiment, number>;
  // The brand named in the most of this persona's answers other than yours.
  rival: { name: string; answers: number } | null;
}

export function personaStats(r: PersonaResult, brand: string): PersonaStats {
  const samples = r.exchanges.flatMap(ex => ex.samples ?? [{ mentioned: ex.mentioned, sentiment: ex.sentiment, rank: ex.rank, vis: ex.vis, names: [] }]);
  const named = samples.filter(s => s.mentioned);
  const ranks = named.map(s => s.rank).filter((x): x is number => x != null).sort((a, b) => a - b);
  // Median, halves rounded up (as the API rounds): 1.5 reads as #2.
  const mid = ranks.length ? (ranks[(ranks.length - 1) >> 1] + ranks[ranks.length >> 1]) / 2 : null;
  const tones: Record<Sentiment, number> = { Positive: 0, Neutral: 0, Negative: 0 };
  for (const s of named) tones[s.sentiment] += 1;
  const counts = new Map<string, number>();
  for (const s of samples) for (const n of new Set(s.names)) if (n !== brand) counts.set(n, (counts.get(n) ?? 0) + 1);
  const [top] = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const byQuestion = r.exchanges.map(ex => (ex.samples ?? [{ mentioned: ex.mentioned }]).map(a => a.mentioned));
  return { answers: samples.length, byQuestion, named: named.length, usualRank: mid == null ? null : Math.floor(mid + 0.5), tones,
    rival: top ? { name: top[0], answers: top[1] } : null };
}
