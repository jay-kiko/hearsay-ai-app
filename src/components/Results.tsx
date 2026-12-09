import { useState } from 'react';
import type { ActionsBrief, Competitor, Gap, CompetitorDiagnosis, HeadlineBreakdown, Persona, PersonaExchange, PersonaOpportunity, PersonaResult, ResponsePart, StoredPromptAnswers, Product, Overview, RadarCategory, Receipt, ScoreComponent, ScoreDetail, Sources, SourceIntel, SourceQuery, Sentiment } from '../types';
import { groupUnlisted, topProducts } from '../products';
import { buildReportCsv, downloadCsv } from '../csv';
import { ActionsTab } from './Actions';

interface ResultsProps {
  brand: string;
  industry: string;
  personas: Persona[];
  competitors: Competitor[];
  results: Record<string, PersonaResult>;
  overview: Overview;
  products: Product[];
  sources: Sources;
  scoreBreakdown: ScoreComponent[];
  headline?: HeadlineBreakdown | null;
  competitorDiagnosis: CompetitorDiagnosis;
  radar: RadarCategory[];
  actions?: ActionsBrief | null;
  // Loads a persona's every answer (the result carries the first per prompt):
  // from the live job, or from a saved report. Absent: only the first shows.
  fetchAnswers?: (personaId: string) => Promise<StoredPromptAnswers[]>;
  insightsNote?: string | null;
  onGoHome: () => void;
}

const ACCENT = '#2D6AE0';
const SENTIMENT_COLOR: Record<Sentiment, string> = { Positive: '#1E9E6A', Neutral: '#8A8A8A', Negative: '#D2603F' };

// Explains a persona's score by how often it named the brand rather than by a
// single position: the persona's rank is its best answer's, so a persona named
// once, negatively, in 9 answers still read "#1" next to a visibility of 4.
function visibilityBreakdown(r: PersonaResult): string {
  const answers: { mentioned: boolean }[] = r.exchanges.flatMap(ex => ex.samples ?? [{ mentioned: ex.mentioned }]);
  const named = answers.filter(a => a.mentioned).length;
  if (named === 0) {
    return `Not named in any of its ${answers.length} answers, so the score is 0.`;
  }
  return `Named in ${named} of its ${answers.length} answers. The score averages every answer's visibility (position × sentiment); answers that don't name you count as 0.`;
}

// Same 3-color semantic palette already used for sentiment elsewhere in this
// report (green/blue/red-orange), so a low score reads as "needs work"
// without needing a legend to explain a new color.
function visibilityTierColor(score: number): string {
  if (score >= 70) return '#1E9E6A';
  if (score >= 40) return ACCENT;
  return '#D2603F';
}

function visibilityTierMessage(score: number): string {
  if (score >= 70) return 'Solid presence across most personas';
  if (score >= 40) return 'Mixed presence across personas';
  return 'Limited presence across personas';
}

function VisibilityRing({ score }: { score: number }) {
  const r = 50;
  const circumference = 2 * Math.PI * r;
  const offset = circumference - (score / 100) * circumference;
  const color = visibilityTierColor(score);
  return (
    <svg width="92" height="92" viewBox="0 0 120 120" className="flex-shrink-0">
      <circle cx="60" cy="60" r={r} fill="none" stroke="#EEEEEE" strokeWidth="11" />
      <circle cx="60" cy="60" r={r} fill="none" stroke={color} strokeWidth="11" strokeLinecap="round"
        strokeDasharray={circumference} strokeDashoffset={offset} transform="rotate(-90 60 60)" />
      <text x="60" y="58" textAnchor="middle" fontSize="32" fontWeight="700" fill={color}>{score}</text>
      <text x="60" y="78" textAnchor="middle" fontSize="13" fill="#A0A0A0">/100</text>
    </svg>
  );
}

function countWord(n: number): string {
  return n === 1 ? 'One' : n === 2 ? 'Two' : n === 3 ? 'Three' : String(n);
}

// Every figure here is counted from the persona's stored answers (samples),
// the same answers the headline and Actions count.
interface PersonaStats {
  answers: number;
  // Per question, whether each of its answers named you (each is asked several times).
  byQuestion: boolean[][];
  named: number;
  usualRank: number | null;
  tones: Record<Sentiment, number>;
  // The brand named in the most of this persona's answers other than yours.
  rival: { name: string; answers: number } | null;
}

function personaStats(r: PersonaResult, brand: string): PersonaStats {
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

// Positive / neutral / negative as one thin bar; the count is in its label.
function ToneBar({ tones }: { tones: Record<Sentiment, number> }) {
  const total = tones.Positive + tones.Neutral + tones.Negative;
  const label = `${tones.Positive} positive, ${tones.Neutral} neutral, ${tones.Negative} negative`;
  return (
    <span role="img" aria-label={label} title={label} className="flex h-[6px] w-[64px] rounded-full overflow-hidden bg-[#F2F2F2]">
      {(['Positive', 'Neutral', 'Negative'] as const).map(t => tones[t] > 0 && (
        <span key={t} style={{ width: `${(tones[t] / total) * 100}%`, background: SENTIMENT_COLOR[t] }} />
      ))}
    </span>
  );
}

const PERSONA_COLS = 'grid grid-cols-[minmax(200px,1.6fr)_120px_72px_64px_120px_minmax(150px,1.2fr)_110px] gap-x-5 items-center';

function PersonaVisibilityTable({ personas, results, brand, gaps, onActions }: {
  personas: Persona[]; results: Record<string, PersonaResult>; brand: string; gaps: Gap[]; onActions: () => void;
}) {
  const selected = personas.filter(p => p.selected && results[p.id]);
  const zeroVis = selected.filter(p => results[p.id].vis === 0);
  // A persona can have a named-instead gap and a tone gap: one link, both summed.
  const gapsOf = (id: string) => gaps.filter(g => g.personaId === id);
  const asks = selected.map(p => personaStats(results[p.id], brand)).find(st => st.byQuestion.length);

  return (
    <div className="bg-white border border-[#ECECEC] rounded-[16px] px-[26px] py-6 mb-9 break-inside-avoid">
      <div className="text-[13px] text-[#999] mb-1">How each persona's answers treat you.</div>
      <details className="text-[12.5px] text-[#999] mb-5 leading-relaxed">
        <summary className="cursor-pointer text-[#2D6AE0] font-semibold w-fit">How it's scored</summary>
        <p className="mt-2 mb-0 max-w-[720px]">
          Each question is asked {asks ? Math.round(asks.answers / asks.byQuestion.length) : 'several'} times, since AI answers
          vary, and every answer counts. The score averages them: your position (#1 = 100, each place back −20) times the
          tone (positive ×1, neutral ×0.7, negative ×0.35). Answers that don't name you count as 0.
        </p>
      </details>

      <div className="overflow-x-auto">
        <div className="min-w-[900px]">
          <div className={`${PERSONA_COLS} pb-2.5 border-b border-[#F0F0F0] text-[11px] text-[#9A9A9A] font-bold tracking-[0.05em] uppercase`}>
            <span>Persona</span><span>Score</span><span>Named</span><span>Usually</span><span>Tone</span><span>Most named</span><span>Standing</span>
          </div>
          {selected.map(p => {
            const r = results[p.id];
            const st = personaStats(r, brand);
            const color = visibilityTierColor(r.vis);
            const mine = gapsOf(p.id);
            const tied = !!st.rival && st.named > 0 && st.rival.answers === st.named;
            const youLead = !st.rival || st.rival.answers < st.named;
            return (
              <div key={p.id} className={`${PERSONA_COLS} py-4 border-b border-[#F6F6F6] last:border-b-0 text-[13px] text-[#555]`}>
                <div className="min-w-0">
                  <div className="text-[14px] font-semibold text-[#1b1b1b] truncate" title={p.title}>{p.title}</div>
                  {p.desc && <div className="text-[12.5px] text-[#A0A0A0] truncate mt-0.5" title={p.desc}>{p.desc}</div>}
                </div>
                <div className="flex items-center gap-2.5">
                  <span className="text-[15px] font-bold w-7 tabular-nums" style={{ color }}>{r.vis}</span>
                  <span className="flex-1 h-[6px] bg-[#F2F2F2] rounded-full overflow-hidden">
                    <span className="block h-full rounded-full" style={{ width: `${r.vis}%`, background: color }} />
                  </span>
                </div>
                <span className="tabular-nums" title={`Named in ${st.named} of ${st.answers} answers`}>
                  <span className="text-[#1b1b1b] font-semibold">{st.named}</span><span className="text-[#B0B0B0]"> / {st.answers}</span>
                </span>
                <span className="text-[#1b1b1b] font-semibold">{st.usualRank != null ? `#${st.usualRank}` : '—'}</span>
                <span className="flex items-center gap-2">
                  {st.named > 0 ? <>
                    <ToneBar tones={st.tones} />
                    {st.tones.Negative > 0 && <span className="text-[12px]" style={{ color: SENTIMENT_COLOR.Negative }}>{st.tones.Negative} neg</span>}
                  </> : <span className="text-[#B0B0B0]">—</span>}
                </span>
                <span className="min-w-0 truncate" title={st.rival ? `${st.rival.name}: ${st.rival.answers} of ${st.answers} answers` : undefined}>
                  {!st.rival ? <span className="text-[#B0B0B0]">—</span>
                    : tied ? <>Tied: {st.rival.name}</>
                    : youLead ? <span className="text-[#1E9E6A] font-semibold">You</span>
                    : <>{st.rival.name} <span className="text-[#B0B0B0] tabular-nums">{st.rival.answers}/{st.answers}</span></>}
                </span>
                <span className="flex flex-col items-start gap-1">
                  <PersonaOpportunityBadge opportunity={r.opportunity} />
                  {mine.length > 0 && (
                    <button type="button" onClick={onActions} title="Open in Actions"
                      className="text-[12px] text-[#2D6AE0] font-semibold bg-transparent border-0 p-0 cursor-pointer hover:underline print:hidden">
                      {mine.length > 1 ? 'Gaps' : 'Gap'} +{mine.reduce((n, g) => n + g.worthLow, 0)}–{mine.reduce((n, g) => n + g.worthHigh, 0)} pts
                      {mine.some(g => g.kind === 'tone') && ' · negative tone'} →
                    </button>
                  )}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {zeroVis.length > 0 && (
        <div className="bg-[#FBEDE8] border border-[#F0D2C4] rounded-[12px] px-[18px] py-3 text-[13.5px] text-[#8a4530] mt-5 leading-relaxed">
          {countWord(zeroVis.length)} {zeroVis.length === 1 ? 'persona returns' : 'personas return'} <strong>zero</strong> visibility — {zeroVis.map(p => p.title).join(' and ')}. AI models never surface you for {zeroVis.length === 1 ? 'that buying context' : 'those buying contexts'}, which makes {zeroVis.length === 1 ? 'it the highest-leverage gap' : 'them the highest-leverage gaps'} in this report.
        </div>
      )}
    </div>
  );
}

type StoredAnswers = 'loading' | 'unavailable' | StoredPromptAnswers[];

function ResponseText({ parts }: { parts: ResponsePart[] }) {
  return (
    <div className="text-[15px] leading-[1.65] text-[#2b2b2b]">
      {parts.map((pt, j) => {
        if (pt.kind === 'brand') return <span key={j} className="text-[#2D6AE0] font-semibold">{pt.text}</span>;
        if (pt.kind === 'competitor') return <span key={j} className="bg-[#FBEDE8] text-[#C2543A] rounded px-[3px] font-medium">{pt.text}</span>;
        return <span key={j}>{pt.text}</span>;
      })}
    </div>
  );
}

// One question and its answers. Each question is asked several times and every
// answer counts; the result carries the first one's text, the rest load from
// the API when picked (it keeps them while the job is in memory).
function ExchangeView({ ex, index, total, stored, onLoad }: {
  ex: PersonaExchange; index: number; total: number; stored?: StoredAnswers; onLoad: () => void;
}) {
  const [pick, setPick] = useState(0);
  const samples = ex.samples?.length ? ex.samples : [{ mentioned: ex.mentioned, sentiment: ex.sentiment, rank: ex.rank, vis: ex.vis, names: [] }];
  const shown = samples[pick] ?? samples[0];
  const loaded = stored && stored !== 'loading' && stored !== 'unavailable' ? stored[index]?.answers[pick] : undefined;
  const choose = (k: number) => {
    setPick(k);
    if (k > 0 && !stored) onLoad();
  };
  return (
    <div className={index === 0 ? 'mt-4' : 'mt-6 pt-6 border-t border-[#F2F2F2]'}>
      <div className="text-[12px] text-[#999] font-semibold uppercase tracking-[0.04em]">
        {total > 1 ? `Prompt ${index + 1} of ${total}` : 'Prompt sent'}
      </div>
      <div className="text-sm text-[#555] italic leading-[1.55] bg-[#FAFAFA] rounded-[10px] px-[15px] py-[13px] mt-2">"{ex.prompt}"</div>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 mt-[18px] mb-2">
        {samples.length > 1 ? (
          <div role="group" aria-label="Answers to this prompt" className="flex items-center gap-1.5 print:hidden">
            <span className="text-[12px] text-[#999] mr-1" title="Asked several times, since answers vary; every answer counts.">
              <span className="font-semibold uppercase tracking-[0.04em]">Asked {samples.length}×</span>
              {` · named in ${samples.filter(a => a.mentioned).length} of ${samples.length} answers`}
            </span>
            {samples.map((a, k) => (
              <button key={k} type="button" onClick={() => choose(k)} aria-pressed={pick === k}
                title={a.mentioned ? 'Names you' : "Doesn't name you"}
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-[3px] text-[12px] font-semibold border cursor-pointer ${pick === k ? 'bg-[#1b1b1b] text-white border-[#1b1b1b]' : 'bg-white text-[#555] border-[#DADADA] hover:bg-[#F8F8F8]'}`}>
                <span className="w-[6px] h-[6px] rounded-full" style={{ background: a.mentioned ? ACCENT : '#D0D0D0' }} />
                Answer {k + 1}
              </button>
            ))}
          </div>
        ) : <div className="text-[12px] text-[#999] font-semibold uppercase tracking-[0.04em]">Claude's response</div>}
        <div className="text-[11.5px] text-[#999]">
          {shown.mentioned ? <><span className="text-[#2D6AE0] font-semibold">Mentioned</span> · {shown.sentiment}{shown.rank ? ` · #${shown.rank}` : ''}</> : 'Not mentioned'} · Visibility {shown.vis}/100
        </div>
      </div>
      {pick === 0 ? <ResponseText parts={ex.parts} />
        : loaded ? <ResponseText parts={loaded.parts} />
        : stored === 'unavailable' ? (
          <div className="text-[13.5px] text-[#999] bg-[#FAFAFA] rounded-[10px] px-4 py-3">
            This answer's text couldn't be loaded. It's still counted in every number above.
          </div>
        ) : <div className="text-[13.5px] text-[#999] py-3" role="status">Loading answer…</div>}
    </div>
  );
}

// Splits a label into at most `maxLines` lines of roughly `maxChars`, breaking
// on spaces and ellipsising what doesn't fit, so SVG text never runs past its slot.
function wrapLabel(text: string, maxChars: number, maxLines = 2): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    if (cur && (cur + ' ' + w).length > maxChars) { lines.push(cur); cur = w; } else { cur = cur ? cur + ' ' + w : w; }
  }
  if (cur) lines.push(cur);
  const clip = (l: string) => (l.length > maxChars ? l.slice(0, Math.max(1, maxChars - 1)) + '…' : l);
  if (lines.length <= maxLines) return lines.map(clip);
  const kept = lines.slice(0, maxLines);
  kept[maxLines - 1] = clip(kept[maxLines - 1] + ' …');
  return kept.map(clip);
}

function CompetitorBarChart({ products }: { products: Product[] }) {
  const data = topProducts(groupUnlisted(products), 6, false);
  const W = 560, H = 270, padT = 26, padB = 62, x0 = 30, x1 = W - 10;
  const max = Math.max(1, ...data.map(d => d.count));
  // Each bar owns an equal slot; labels wrap inside the slot so neighbours never overlap
  // and the first/last labels stay inside the viewBox.
  const slot = (x1 - x0) / Math.max(1, data.length), bw = Math.min(60, slot * 0.7), chartH = H - padT - padB;
  const maxChars = Math.max(6, Math.floor(slot / 6.4));
  const ticks = [0, 0.25, 0.5, 0.75, 1].map(f => Math.round(f * max));

  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ maxWidth: W, display: 'block' }}>
      {ticks.map((g, i) => {
        const y = padT + chartH - (g / max) * chartH;
        return (
          <g key={i}>
            <line x1={x0} y1={y} x2={x1} y2={y} stroke="#EDEDED" />
            <text x={x0 - 6} y={y + 3} fontSize="10" fill="#BBB" textAnchor="end">{g}</text>
          </g>
        );
      })}
      {data.map((d, i) => {
        const cx = x0 + slot * i + slot / 2, bh = (d.count / max) * chartH, y = padT + chartH - bh;
        const lines = wrapLabel(d.name, maxChars);
        return (
          <g key={d.name}>
            <title>{d.name}</title>
            <rect x={cx - bw / 2} y={y} width={bw} height={bh} rx={8} fill={d.isBrand ? ACCENT : '#D7DEE9'} />
            <text x={cx} y={y - 9} fontSize="13" fontWeight="700" fill={d.isBrand ? ACCENT : '#9A9A9A'} textAnchor="middle">{d.count}</text>
            <text x={cx} y={padT + chartH + 18} fontSize="11.5" fill={d.isBrand ? '#1b1b1b' : '#888'} fontWeight={d.isBrand ? 700 : 500} textAnchor="middle">
              {lines.map((l, li) => <tspan key={li} x={cx} dy={li === 0 ? 0 : 14}>{l}</tspan>)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function ShareOfVoiceChart({ products }: { products: Product[] }) {
  const grays = ['#D7DEE9', '#C7D0DE', '#B7C2D3', '#A7B4C8', '#97A6BD'];
  let gi = 0;
  const colored = groupUnlisted(products).map(d => ({ ...d, color: d.isBrand ? ACCENT : grays[gi++ % grays.length] }));
  const S = 200, c = S / 2, r = 78, rw = 26;
  let acc = -90;
  const brandShare = colored.find(d => d.isBrand)?.share ?? 0;

  const arcs = colored.filter(d => d.share > 0).map(d => {
    const a0 = acc, a1 = acc + (d.share / 100) * 360;
    acc = a1;
    const large = a1 - a0 > 180 ? 1 : 0;
    const p0 = [c + r * Math.cos(a0 * Math.PI / 180), c + r * Math.sin(a0 * Math.PI / 180)];
    const p1 = [c + r * Math.cos(a1 * Math.PI / 180), c + r * Math.sin(a1 * Math.PI / 180)];
    const path = `M${p0[0]} ${p0[1]} A${r} ${r} 0 ${large} 1 ${p1[0]} ${p1[1]}`;
    return <path key={d.name} d={path} fill="none" stroke={d.color} strokeWidth={rw} />;
  });

  return (
    <div className="flex gap-7 items-center flex-wrap">
      <svg viewBox={`0 0 ${S} ${S}`} width={S} height={S} className="flex-shrink-0">
        {arcs}
        <text x={c} y={c - 4} textAnchor="middle" fontSize="26" fontWeight="700" fill="#1b1b1b">{brandShare}%</text>
        <text x={c} y={c + 17} textAnchor="middle" fontSize="11" fill="#999">your share</text>
      </svg>
      <div className="flex flex-col gap-2.5 flex-1 min-w-[160px]">
        {colored.map(d => (
          <div key={d.name} className="flex items-center gap-2.5">
            <div className="w-[11px] h-[11px] rounded-[3px] flex-shrink-0" style={{ background: d.color }} />
            <div className="text-[13.5px] flex-1" style={{ color: d.isBrand ? '#1b1b1b' : '#555', fontWeight: d.isBrand ? 700 : 500 }}>{d.name}</div>
            <div className="text-[13.5px] font-bold" style={{ color: d.isBrand ? ACCENT : '#999' }}>{d.share}%</div>
          </div>
        ))}
      </div>
    </div>
  );
}

function ProductRow({ p, max }: { p: Product; max: number }) {
  return (
    <div className="flex items-center gap-3">
      <div className="w-[44%] max-w-[230px] text-[13.5px] text-[#333] truncate flex-shrink-0" style={{ fontWeight: p.isBrand ? 700 : 500 }} title={p.name}>
        {p.name}
      </div>
      <div className="flex-1 h-[9px] bg-[#F2F2F2] rounded-full overflow-hidden">
        <div className="h-full rounded-full" style={{ width: `${max ? (100 * p.count) / max : 0}%`, background: p.listed === false ? '#B7C2D3' : ACCENT }} />
      </div>
      <div className="w-[26px] text-right text-[13px] font-bold text-[#555] tabular-nums">{p.count}</div>
    </div>
  );
}

// Your brand and listed competitors, then the other brands the answers named
// tucked under a toggle. All bars share one scale: the most-named brand.
function ProductsMentioned({ products }: { products: Product[] }) {
  const listed = products.filter(p => p.listed !== false);
  const others = products.filter(p => p.listed === false && p.count > 0);
  const max = Math.max(0, ...products.map(p => p.count));
  return (
    <div className="flex flex-col gap-2.5">
      {listed.map(p => <ProductRow key={p.name} p={p} max={max} />)}
      {others.length > 0 && (
        <details className="mt-1 group">
          <summary className="cursor-pointer text-[13px] font-semibold text-[#888] hover:text-[#555] list-none">
            <span className="group-open:hidden">▸</span><span className="hidden group-open:inline">▾</span> Other brands the answers named ({others.length})
          </summary>
          <div className="flex flex-col gap-2.5 mt-2.5">
            {others.map(p => <ProductRow key={p.name} p={p} max={max} />)}
          </div>
        </details>
      )}
    </div>
  );
}

// Dimensions are picked per-brand by the backend (e.g. "Ingredient
// Transparency" for skincare, "Room Comfort" for a hotel) — never assume a
// fixed axis count or fixed labels here, just render whatever comes back.
function RadarChart({ data }: { data: RadarCategory[] }) {
  if (data.length === 0) {
    return <div className="text-[13px] text-[#999] text-center py-10">Not enough data yet to compute brand strength dimensions.</div>;
  }

  const n = data.length;
  const W = 380, H = 250, cx = W / 2, cy = H / 2, r = 78;

  const toXY = (angle: number, radius: number) => ({
    x: cx + radius * Math.sin(angle),
    y: cy - radius * Math.cos(angle),
  });

  const rings = [0.25, 0.5, 0.75, 1];
  const angles = data.map((_, i) => (i * 2 * Math.PI) / n);

  const dataPoints = data.map((d, i) => toXY(angles[i], (Math.max(0, Math.min(100, d.score)) / 100) * r));
  const polyPoints = dataPoints.map(p => `${p.x},${p.y}`).join(' ');

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full max-w-[380px] mx-auto block">
      {rings.map(ring => (
        <polygon
          key={ring}
          points={angles.map(a => toXY(a, r * ring)).map(p => `${p.x},${p.y}`).join(' ')}
          fill="none" stroke="#ECECEC" strokeWidth="1"
        />
      ))}
      {angles.map((a, i) => {
        const end = toXY(a, r);
        return <line key={i} x1={cx} y1={cy} x2={end.x} y2={end.y} stroke="#ECECEC" strokeWidth="1" />;
      })}
      <polygon points={polyPoints} fill="rgba(45,106,224,0.12)" stroke="#2D6AE0" strokeWidth="2" />
      {dataPoints.map((p, i) => (
        <circle key={i} cx={p.x} cy={p.y} r="4" fill="#2D6AE0" />
      ))}
      {data.map((d, i) => {
        // Labels sit outside the ring, anchored away from the centre so they grow
        // outward (never across the chart) and wrap to two lines instead of clipping.
        const pos = toXY(angles[i], r + 12), sx = Math.sin(angles[i]), cyc = Math.cos(angles[i]);
        const anchor = Math.abs(sx) < 0.2 ? 'middle' : sx > 0 ? 'start' : 'end';
        const lines = wrapLabel(d.name, 18);
        const top = cyc > 0.5 ? -(lines.length - 1) * 11 : cyc < -0.5 ? 8 : -(lines.length - 1) * 5.5 + 3;
        return (
          <text key={d.name} x={pos.x} y={pos.y + top} textAnchor={anchor} fontSize="10.5" fill="#777" fontFamily="sans-serif">
            {lines.join(' ') !== d.name && <title>{d.name}</title>}
            {lines.map((l, li) => <tspan key={li} x={pos.x} dy={li === 0 ? 0 : 11}>{l}</tspan>)}
          </text>
        );
      })}
    </svg>
  );
}

// Deterministic read on competitive position from vis/mentioned alone (see
// pipeline._classify_opportunity) — "High" here means "high-opportunity",
// mentioned but weak, not "high-performing". Not mentioned at all is always
// Critical Gap regardless of how other personas are doing.
// Shown as a standing, not a grade: "High" (high opportunity) read as a good
// score beside a red 16.
const PERSONA_OPPORTUNITY_STYLE: Record<PersonaOpportunity, { label: string; color: string; bg: string }> = {
  Defend: { label: 'Leading', color: '#1E9E6A', bg: '#E8F6EF' },
  Grow: { label: 'Competitive', color: ACCENT, bg: '#EEF3FE' },
  High: { label: 'Room to grow', color: '#B8862F', bg: '#FBF2E2' },
  'Critical Gap': { label: 'Not named', color: '#C2543A', bg: '#FBEDE8' },
};

function PersonaOpportunityBadge({ opportunity }: { opportunity: PersonaOpportunity }) {
  const style = PERSONA_OPPORTUNITY_STYLE[opportunity];
  return <span className="text-[11.5px] font-semibold rounded-full px-[11px] py-1 whitespace-nowrap" style={{ color: style.color, background: style.bg }}>{style.label}</span>;
}

const pct = (x: number) => `${Math.round(x * 100)}%`;

// Itemised like a bill: each line shows count × points = subtotal, then the
// total and the division, so the sum can be followed top to bottom.
function ReceiptTable({ title, receipt }: { title: string; receipt: Receipt }) {
  const n = (count: number) => `${count} ${receipt.unit}${count === 1 ? '' : 's'}`;
  const fmt = (x: number) => x.toLocaleString('en-US');
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse tabular-nums text-[13px]">
        <thead>
          <tr className="text-[11.5px] uppercase tracking-[0.04em] text-[#999]">
            <th className="text-left font-semibold pb-1.5">{title}</th>
            <th className="text-right font-semibold pb-1.5 pl-3">Points each</th>
            <th className="text-right font-semibold pb-1.5 pl-3">Subtotal</th>
          </tr>
        </thead>
        <tbody>
          {receipt.lines.map(l => (
            <tr key={l.label} className="border-t border-[#E6E9EE]">
              <td className="py-1.5 text-[#1b1b1b]">{l.label} <span className="text-[#777]">· {n(l.count)}</span></td>
              <td className="py-1.5 pl-3 text-right">× {fmt(l.points)}</td>
              <td className="py-1.5 pl-3 text-right text-[#1b1b1b]">{fmt(l.subtotal)}</td>
            </tr>
          ))}
          <tr className="border-t border-[#C9CFD8]">
            <td className="pt-2 text-[#1b1b1b]">Total <span className="text-[#777]">· {n(receipt.divisor)}</span></td>
            <td />
            <td className="pt-2 pl-3 text-right text-[#1b1b1b]">{fmt(receipt.total)}</td>
          </tr>
          <tr className="font-semibold text-[#1b1b1b]">
            <td className="pt-1" colSpan={2}>Score · {fmt(receipt.total)} ÷ {fmt(receipt.divisor)}</td>
            <td className="pt-1 pl-3 text-right">{receipt.result}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

// Shared look for "How it's calculated" panels.
function Working({ details, contribution }: { details: ScoreDetail; contribution: React.ReactNode }) {
  return (
    <div className="mt-3 rounded-[12px] bg-[#F7F8FA] px-4 py-3.5 flex flex-col gap-3 text-[13px] text-[#555] leading-relaxed">
      <p className="m-0">{details.measures}</p>
      {details.receipt && <ReceiptTable title={details.rowsTitle} receipt={details.receipt} />}
      {!details.receipt && details.calculation.length > 0 && (
        <div className="flex flex-col gap-0.5 font-medium text-[#1b1b1b] tabular-nums">
          {details.calculation.map((line, i) => <div key={i}>{line}</div>)}
        </div>
      )}
      {!details.receipt && details.rows.length > 0 && (
        <div>
          <div className="text-[11.5px] font-semibold uppercase tracking-[0.04em] text-[#999] mb-1.5">{details.rowsTitle}</div>
          <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 m-0 tabular-nums">
            {details.rows.map((r, i) => (
              <div key={i} className="contents">
                <dt className="truncate" title={r.label}>{r.label}</dt>
                <dd className="m-0 text-right text-[#1b1b1b]">{r.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
      <p className="m-0 text-[12.5px] text-[#777]">{contribution}</p>
    </div>
  );
}

function contributionLine(item: ScoreComponent, headline?: HeadlineBreakdown | null): React.ReactNode {
  const row = headline?.rows.find(r => r.name === item.name);
  if (row) {
    return (
      <>In your Visibility Score: {row.score} × {pct(row.weight)}{row.factor !== 1 && <> × Presence {pct(row.factor)}</>} = <strong className="text-[#1b1b1b]">{row.points.toFixed(1)} points</strong></>
    );
  }
  if (item.name === 'Recommendation Strength') {
    return 'Not added to your Visibility Score: it combines position and tone, which Ranking and Sentiment already count.';
  }
  if (headline) return 'Left out of your Visibility Score this run: no source could be measured.';
  return null;
}

// A score that opens to show its working: the whole card is the control and a
// chevron says there's more, the same pattern as the persona cards below.
function ExpandableCard({ id, summary, children }: { id: string; summary: React.ReactNode; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={`border rounded-[12px] transition-colors ${open ? 'border-[#DCE3F0] bg-[#FCFDFF]' : 'border-[#F0F0F0] hover:border-[#DCE3F0] hover:bg-[#FCFDFF]'}`}>
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        aria-expanded={open}
        aria-controls={id}
        className="w-full flex items-start gap-3 text-left bg-transparent border-none px-4 py-3.5 cursor-pointer rounded-[12px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2D6AE0]"
      >
        <div className="flex-1 min-w-0">{summary}</div>
        <span aria-hidden="true" className={`text-[#999] text-[11px] mt-[3px] transition-transform print:hidden ${open ? 'rotate-180' : ''}`}>▼</span>
      </button>
      {open && <div id={id} className="px-4 pb-4">{children}</div>}
    </div>
  );
}

function ScoreSummary({ name, score, note }: { name: string; score: number; note: React.ReactNode }) {
  const color = visibilityTierColor(score);
  return (
    <>
      <div className="flex items-center justify-between mb-1.5">
        <span className="text-[13.5px] font-semibold text-[#1b1b1b]">{name}</span>
        <span className="text-[13.5px] font-bold" style={{ color }}>{score}/100</span>
      </div>
      <div className="h-2 bg-[#F2F2F2] rounded-full overflow-hidden mb-1.5">
        <div className="h-full rounded-full" style={{ width: `${Math.max(0, Math.min(100, score))}%`, background: color }} />
      </div>
      <div className="text-[12.5px] text-[#888] leading-relaxed">{note}</div>
    </>
  );
}

function ScoreRow({ item, headline }: { item: ScoreComponent; headline?: HeadlineBreakdown | null }) {
  const summary = <ScoreSummary name={item.name} score={item.score} note={item.note} />;
  if (!item.details) return <div className="px-4 py-3.5">{summary}</div>;
  return (
    <ExpandableCard id={`score-${item.name.toLowerCase().replace(/[^a-z]+/g, '-')}`} summary={summary}>
      <Working details={item.details} contribution={contributionLine(item, headline)} />
    </ExpandableCard>
  );
}

function HeadlineWorking({ headline }: { headline: HeadlineBreakdown }) {
  return (
    <ExpandableCard
      id="score-headline"
      summary={<ScoreSummary name="Visibility Score" score={headline.score} note="The scores below, weighted and added up" />}
    >
      <div className="mt-3 rounded-[12px] bg-[#F7F8FA] px-4 py-3.5 text-[13px] text-[#555]">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse tabular-nums">
            <thead>
              <tr className="text-[11.5px] uppercase tracking-[0.04em] text-[#999]">
                <th className="text-left font-semibold pb-1.5">Score</th>
                <th className="text-left font-semibold pb-1.5">Calculation</th>
                <th className="text-right font-semibold pb-1.5">Points</th>
              </tr>
            </thead>
            <tbody>
              {headline.rows.map(r => (
                <tr key={r.name} className="border-t border-[#E6E9EE]">
                  <td className="py-1.5 pr-3 text-[#1b1b1b]">{r.name}</td>
                  <td className="py-1.5 pr-3">{r.score} × {pct(r.weight)}{r.factor !== 1 && <> × Presence {pct(r.factor)}</>}</td>
                  <td className="py-1.5 text-right text-[#1b1b1b]">{r.points.toFixed(1)}</td>
                </tr>
              ))}
              <tr className="border-t border-[#C9CFD8] font-semibold text-[#1b1b1b]">
                <td className="pt-2" colSpan={2}>Visibility Score</td>
                <td className="pt-2 text-right">{headline.score}</td>
              </tr>
            </tbody>
          </table>
        </div>
        {headline.notes.length > 0 && (
          <ul className="mt-3 mb-0 pl-4 flex flex-col gap-1 text-[12.5px] text-[#777]">
            {headline.notes.map((n, i) => <li key={i}>{n}</li>)}
          </ul>
        )}
      </div>
    </ExpandableCard>
  );
}

function ScoreBreakdownSection({ items, headline }: { items: ScoreComponent[]; headline?: HeadlineBreakdown | null }) {
  return (
    <div className="bg-white border border-[#ECECEC] rounded-[16px] px-[26px] py-6 mb-4 break-inside-avoid">
      <div className="text-[15px] font-semibold mb-1">Score breakdown</div>
      <div className="text-[13px] text-[#999] mb-[14px]">What's driving your overall Visibility Score. Open any score to see how it's worked out from this report.</div>
      <div className="flex flex-col gap-2.5">
        {headline && <HeadlineWorking headline={headline} />}
        {items.map(item => <ScoreRow key={item.name} item={item} headline={headline} />)}
      </div>
    </div>
  );
}

// These bullets can come back as full paragraph-length sentences rather than
// short phrases — truncate at a word boundary rather than a clause
// separator, since long ones often don't have one early enough to help.
function truncateToLength(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const lastSpace = cut.lastIndexOf(' ');
  return (lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).trim() + '…';
}

const DIAGNOSIS_BULLET_MAX = 90;

function DiagnosisBullet({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false);
  const truncated = truncateToLength(text, DIAGNOSIS_BULLET_MAX);
  const isLong = truncated !== text;
  return (
    <div className={`flex gap-2 ${isLong ? 'cursor-pointer' : ''}`} onClick={isLong ? () => setExpanded(e => !e) : undefined}>
      <span className="text-[#999] flex-shrink-0 mt-[1px]">•</span>
      <div className="text-[13.5px] text-[#555] leading-relaxed">
        {expanded ? text : truncated}
        {isLong && <span className="text-[12px] text-[#888] font-semibold ml-1">{expanded ? 'less' : 'more'}</span>}
      </div>
    </div>
  );
}

function DiagnosisColumn({ title, items, color, bg }: { title: string; items: string[]; color: string; bg: string }) {
  return (
    <div className="rounded-[13px] px-5 py-4" style={{ background: bg }}>
      <div className="text-[13.5px] font-bold mb-2.5" style={{ color }}>{title}</div>
      {items.length > 0 ? (
        <div className="flex flex-col gap-2">
          {items.map(w => <DiagnosisBullet key={w} text={w} />)}
        </div>
      ) : (
        <div className="text-[13px] text-[#999]">No signal yet</div>
      )}
    </div>
  );
}

// The source rivals are named on but the brand isn't (the backend's measured
// gap), weighted by how many pages turned up there — the highest-leverage
// source gap to close.
function mostInfluentialSourceGap(sourceIntel: SourceIntel[]): SourceIntel | null {
  const gaps = sourceIntel.filter(s =>
    s.gap !== undefined ? s.gap === 'competitor-owned' : s.visibility !== 'Visible' && s.competitors.length > 0
  );
  if (gaps.length === 0) return null;
  return gaps.reduce((best, s) => (s.cited > best.cited ? s : best));
}

// The inverse read — where the brand is already well-represented, weighted
// by how many pages turned up there.
function mostCitedVisibleSource(sourceIntel: SourceIntel[]): SourceIntel | null {
  const visible = sourceIntel.filter(s => s.visibility === 'Visible');
  if (visible.length === 0) return null;
  return visible.reduce((best, s) => (s.cited > best.cited ? s : best));
}

function SummaryStatCard({ label, value, fullValue }: { label: string; value: string; fullValue?: string }) {
  const [expanded, setExpanded] = useState(false);
  const expandable = !!fullValue && fullValue !== value;
  return (
    <div
      className={`bg-[#FAFAFA] rounded-[12px] px-5 py-4 ${expandable ? 'cursor-pointer' : ''}`}
      onClick={expandable ? () => setExpanded(e => !e) : undefined}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="text-[11px] text-[#999] font-bold uppercase tracking-[0.05em] mb-1.5">{label}</div>
        {expandable && <span className="text-[#999] text-[10px] flex-shrink-0">{expanded ? '▲' : '▼'}</span>}
      </div>
      <div className="text-[15.5px] font-bold text-[#1b1b1b] leading-snug">{expanded ? fullValue : value}</div>
    </div>
  );
}

// Competitor names can run long ("BSH Hausgeräte (Bosch & Siemens Home
// Appliances)") — without a cap, a single card wrapping to several lines
// stretches the whole Overview row to match it. Truncate to one line,
// click to see the rest.
function TopCompetitorCard({ topCompetitor, count }: { topCompetitor: string | null; count: number }) {
  const [expanded, setExpanded] = useState(false);
  const truncated = topCompetitor ? truncateToLength(topCompetitor, 30) : null;
  const isLong = !!truncated && truncated !== topCompetitor;
  return (
    <div
      className={`bg-white border border-[#ECECEC] rounded-[16px] p-[22px] break-inside-avoid ${isLong ? 'cursor-pointer' : ''}`}
      onClick={isLong ? () => setExpanded(e => !e) : undefined}
    >
      <div className="text-[12.5px] text-[#999] font-semibold uppercase tracking-[0.03em]">Top Competitor</div>
      <div className="text-[21px] font-bold mt-3 leading-snug">
        {topCompetitor ? (expanded ? topCompetitor : truncated) : '—'}
        {isLong && <span className="text-[11px] text-[#999] font-semibold ml-1.5 align-middle">{expanded ? '▲' : '▼'}</span>}
      </div>
      <div className="text-[13px] text-[#888] mt-1.5">{topCompetitor ? `mentioned in ${count} queries` : 'no competitor surfaced'}</div>
    </div>
  );
}

// competitorDiagnosis can come back with all-empty arrays if the underlying
// AI call failed for this job — that's "not enough data yet," not an error,
// so it gets a plain empty state rather than being hidden or crashing.
function CompetitorDiagnosisCard({ diagnosis }: { diagnosis: CompetitorDiagnosis }) {
  const empty = diagnosis.rivalWins.length === 0 && diagnosis.brandWins.length === 0 && diagnosis.gaps.length === 0;
  return (
    <div className="bg-white border border-[#ECECEC] rounded-[16px] px-[26px] py-6 mb-4 break-inside-avoid">
      <div className="text-[15px] font-semibold mb-1">Why competitors outperform you</div>
      <div className="text-[13px] text-[#999] mb-[18px]">Attributes AI models attach to each brand when recommending options.</div>
      {empty ? (
        <div className="text-[13.5px] text-[#999] py-4">Not enough data yet for this report.</div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {/* rivalWins covers every rival, not just the top one; the Biggest Threat
              card already names that one. */}
          <DiagnosisColumn title="Where rivals beat you" items={diagnosis.rivalWins} color="#C2543A" bg="#FBEDE8" />
          <DiagnosisColumn title="Your brand wins on" items={diagnosis.brandWins} color="#1E9E6A" bg="#E8F6EF" />
          <DiagnosisColumn title="Your biggest visibility gaps" items={diagnosis.gaps} color="#666" bg="#F4F4F4" />
        </div>
      )}
    </div>
  );
}

const SOURCE_VISIBILITY_STYLE: Record<SourceIntel['visibility'], { color: string; bg: string }> = {
  Visible: { color: '#1E9E6A', bg: '#E8F6EF' },
  'Weak visibility': { color: '#B8862F', bg: '#FBF2E2' },
  'Not visible': { color: '#C2543A', bg: '#FBEDE8' },
  "Couldn't verify": { color: '#777', bg: '#F1F1F1' },
};
// A visibility value this build doesn't know yet still renders, neutrally.
const SOURCE_VISIBILITY_FALLBACK = { color: '#777', bg: '#F1F1F1' };

function SourceDetailColumn({ label, items }: { label: string; items: string[] }) {
  return (
    <div>
      <div className="text-[11px] text-[#999] font-semibold uppercase tracking-[0.04em] mb-1.5">{label}</div>
      {items.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {items.map(it => <span key={it} className="text-[12.5px] text-[#555] bg-[#F4F6F9] rounded-full px-2.5 py-1">{it}</span>)}
        </div>
      ) : (
        <div className="text-[12.5px] text-[#AAA]">No signal</div>
      )}
    </div>
  );
}

const GAP_LABEL: Record<'competitor-owned' | 'open', { text: string; color: string; bg: string }> = {
  'competitor-owned': { text: 'Rivals named here', color: '#C2543A', bg: '#FBEDE8' },
  open: { text: 'Open', color: '#2D6AE0', bg: '#EEF3FE' },
};

function formatCopyDate(iso: string): string {
  const date = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

// One expandable card per source page. Sources come from a search of each
// persona's buyer question (never the brand's name), and the brand and rivals
// are then counted on the linked page itself — so "Visible" means the page
// names the brand, and the link goes to that page. Keywords, type and the
// "Vendor article" tag are the only model estimates here.
function SourceIntelList({ sourceIntel, coverageNote, queries }: { sourceIntel: SourceIntel[]; coverageNote?: string | null; queries?: SourceQuery[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const [showQueries, setShowQueries] = useState(false);

  return (
    <div className="flex flex-col gap-2.5">
      {coverageNote && (
        <div className="bg-[#FBF2E2] border border-[#F0E0C0] rounded-[12px] px-[18px] py-3 text-[13px] text-[#7a5a20]">{coverageNote}</div>
      )}
      {sourceIntel.length === 0 && !coverageNote && (
        <div className="bg-white border border-[#ECECEC] rounded-[16px] px-6 py-[22px] text-[13.5px] text-[#999]">No sources came back for these buyer questions.</div>
      )}
      {sourceIntel.map(s => {
        const isOpen = open === s.domain;
        const vis = SOURCE_VISIBILITY_STYLE[s.visibility] ?? SOURCE_VISIBILITY_FALLBACK;
        const unverified = s.visibility === "Couldn't verify";
        // Deep link: scrolls the page to where it names the brand.
        const href = s.link || s.url;
        const gap = s.gap ? GAP_LABEL[s.gap] : null;
        const rivals = s.competitorMentions && Object.keys(s.competitorMentions).length
          ? Object.entries(s.competitorMentions).map(([name, n]) => `${name} (${n})`)
          : s.competitors;
        return (
          <div key={s.domain} className="bg-white border border-[#ECECEC] rounded-[14px] overflow-hidden break-inside-avoid">
            <div onClick={() => setOpen(isOpen ? null : s.domain)} className="px-5 py-4 flex flex-wrap items-center gap-x-3 gap-y-2 cursor-pointer hover:bg-[#FAFBFD]">
              <div className="flex-1 min-w-[160px]">
                <a href={href} target="_blank" rel="noreferrer" onClick={e => e.stopPropagation()} className="text-[14.5px] font-semibold text-[#1b1b1b] hover:text-[#2D6AE0]">{s.domain}</a>
                <div className="text-[12px] text-[#999] mt-0.5">{s.category} · {s.influence}</div>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                {s.origin === 'vendor' && (
                  <span title="Written by a business near this category, such as an agency or service firm, so its picks may favour its own services (our estimate)" className="text-[11.5px] font-semibold rounded-full px-[10px] py-[3px] whitespace-nowrap text-[#6B5B95] bg-[#F1EEF8]">Vendor article</span>
                )}
                <span className="text-[11.5px] font-semibold rounded-full px-[10px] py-[3px] whitespace-nowrap" style={{ color: vis.color, background: vis.bg }}>{s.visibility}</span>
                {gap && <span className="text-[11.5px] font-semibold rounded-full px-[10px] py-[3px] whitespace-nowrap" style={{ color: gap.color, background: gap.bg }}>{gap.text}</span>}
                <span className="text-xs text-[#999] bg-[#F4F4F4] rounded-full px-2.5 py-[3px]">{plural(s.cited, 'page')}</span>
                <span className="text-[#999] text-sm print:hidden">{isOpen ? '▲' : '▼'}</span>
              </div>
            </div>
            <div className={`px-5 pb-5 border-t border-[#F2F2F2] ${isOpen ? '' : 'hidden'} print:block`}>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 mt-4 pb-4 mb-1 border-b border-[#F2F2F2] text-[13px]">
                {unverified ? (
                  <span className="text-[#666]">This site blocks automated reading, so we <strong>couldn't check</strong> whether it names you. Open it to see.</span>
                ) : (
                  <span className="text-[#666]">Your brand <strong style={{ color: vis.color }}>{s.visibility}</strong> on the linked page</span>
                )}
                <span className="text-[#666]"><strong className="text-[#1b1b1b]">{plural(s.cited, 'page')}</strong> found by buyers' searches</span>
                <a href={href} target="_blank" rel="noreferrer" className="text-[#2D6AE0] font-semibold hover:opacity-80">{s.link && s.link !== s.url ? 'Open page at the mention →' : 'Open page →'}</a>
              </div>
              {s.readFromCopy && (
                <div className="text-[12px] text-[#999] mt-3">
                  Read from a saved copy of this page ({formatCopyDate(s.readFromCopy)}), because the site blocks automated reading. The live page may have changed since.
                </div>
              )}
              {s.evidence && (
                <blockquote className="text-[13px] text-[#555] italic border-l-2 border-[#E2E6EC] pl-3 my-3 leading-relaxed">"{s.evidence}"</blockquote>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-3">
                <SourceDetailColumn label="Keywords (estimated)" items={s.keywords} />
                <SourceDetailColumn label="Surfaced by" items={s.personas} />
                <SourceDetailColumn label="Rivals named here" items={rivals} />
              </div>
            </div>
          </div>
        );
      })}
      {queries && queries.length > 0 && (
        <div className="mt-2 text-[12.5px] text-[#888] print:hidden">
          <span onClick={() => setShowQueries(v => !v)} className="cursor-pointer font-semibold hover:text-[#555]">
            {showQueries ? '▲' : '▼'} Searches we ran ({queries.length})
          </span>
          {showQueries && (
            <ul className="mt-2 flex flex-col gap-1">
              {queries.map((q, i) => (
                <li key={i}>
                  {q.persona ? <strong className="text-[#666]">{q.persona}: </strong> : null}"{q.query}"
                  {q.dropped && <span className="text-[#C2543A]"> · named a brand, results discarded</span>}
                  {q.failed && <span className="text-[#C2543A]"> · search failed</span>}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

// ── Tabs ─────────────────────────────────────────────────────────────────

const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'persona', label: 'Persona' },
  { id: 'competitors', label: 'Competitors' },
  { id: 'prompts', label: 'Prompts' },
  { id: 'sources', label: 'Sources' },
  { id: 'actions', label: 'Actions' },
] as const;
type TabId = typeof TABS[number]['id'];

function TabBar({ tab, onTab }: { tab: TabId; onTab: (t: TabId) => void }) {
  return (
    <div className="flex items-center gap-1 border-b border-[#ECECEC] mb-7 overflow-x-auto overflow-y-hidden print:hidden">
      {TABS.map(t => (
        <button
          key={t.id}
          onClick={() => onTab(t.id)}
          aria-current={tab === t.id ? 'page' : undefined}
          className={`px-4 py-3 text-[13.5px] font-semibold whitespace-nowrap border-b-2 -mb-px bg-transparent border-x-0 border-t-0 cursor-pointer transition-colors ${tab === t.id ? 'border-[#2D6AE0] text-[#2D6AE0]' : 'border-transparent text-[#888] hover:text-[#444]'}`}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

// Tab sections stay mounted (`hidden` rather than unmounted) and each
// unhides for print, so "Export PDF" still captures the full report in one
// pass regardless of which tab was open on screen — same technique already
// used for the per-persona accordion below.
function TabPanel({ active, children }: { active: boolean; children: React.ReactNode }) {
  return <div className={active ? '' : 'hidden print:block'}>{children}</div>;
}

export function Results({ brand, industry, personas, results, overview, products, sources, scoreBreakdown, headline, competitorDiagnosis, radar, actions, fetchAnswers, insightsNote, onGoHome }: ResultsProps) {
  const [answers, setAnswers] = useState<Record<string, StoredAnswers>>({});
  const loadAnswers = (personaId: string) => {
    if (!fetchAnswers) {
      setAnswers(a => ({ ...a, [personaId]: 'unavailable' }));
      return;
    }
    setAnswers(a => ({ ...a, [personaId]: 'loading' }));
    fetchAnswers(personaId)
      .then(prompts => setAnswers(a => ({ ...a, [personaId]: prompts })))
      .catch(() => setAnswers(a => ({ ...a, [personaId]: 'unavailable' })));
  };
  const selected = personas.filter(p => p.selected);
  const [openResult, setOpenResult] = useState<string | null>(selected[0]?.id ?? null);
  const [tab, setTab] = useState<TabId>('overview');
  // Answers naming the brand, the same count as the breakdown's Sentiment.
  // Older reports lack it; they fall back to each persona's first answer.
  const byPersona = (s: string) => selected.filter(p => results[p.id]?.sentiment === s).length;
  const positiveCount = overview.positive ?? byPersona('Positive');
  const neutralCount = overview.neutral ?? byPersona('Neutral');
  const negativeCount = overview.negative ?? byPersona('Negative');
  const topCompetitorCount = overview.topCompetitor ? products.find(p => p.name === overview.topCompetitor)?.count ?? 0 : 0;
  const today = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  const totalPromptsRun = Object.values(results).reduce((sum, r) => sum + r.exchanges.length, 0);
  const pagesFound = sources.sourceIntel.reduce((sum, s) => sum + s.cited, 0);
  const sourceGap = mostInfluentialSourceGap(sources.sourceIntel);
  const topSource = mostCitedVisibleSource(sources.sourceIntel);
  // The top Actions gap (biggest competitor lead), with what closing it is
  // worth; reports from before Actions fall back to the diagnosis's first gap.
  const topGap = actions?.gaps[0];
  const biggestOpportunity = topGap
    ? topGap.kind === 'tone'
      ? `${topGap.label}: ${topGap.negativeAnswers} of ${topGap.answers} answers naming you are negative`
      : `${topGap.label}: ${topGap.leader} leads, worth +${topGap.worthLow} to +${topGap.worthHigh} pts`
    : competitorDiagnosis.gaps[0] ?? null;

  return (
    <div className="max-w-[1080px] mx-auto px-4 sm:px-7 py-10 pb-[110px] animate-fadeUp">
      {/* Header */}
      <div className="flex items-start justify-between flex-wrap gap-4 mb-7">
        <div>
          <div className="text-[13px] text-[#999] font-semibold tracking-[0.03em]">RESULTS · {today}</div>
          <h2 className="text-[32px] tracking-[-0.02em] font-bold mt-1.5 mb-0">{brand}</h2>
          <div className="text-[14.5px] text-[#888] mt-[3px]">{industry} · {selected.length} personas · Claude</div>
        </div>
        <div className="flex gap-2.5 flex-wrap print:hidden">
          <button onClick={() => window.print()} className="bg-white border border-[#DADADA] text-[#444] rounded-[10px] px-4 py-2.5 text-[13.5px] font-semibold cursor-pointer hover:bg-[#F8F8F8]">Export PDF</button>
          <button
            onClick={() => downloadCsv(`${brand.toLowerCase().replace(/\s+/g, '-')}-hearsay-report.csv`, buildReportCsv({ brand, industry, overview, products, personas, results }))}
            className="bg-white border border-[#DADADA] text-[#444] rounded-[10px] px-4 py-2.5 text-[13.5px] font-semibold cursor-pointer hover:bg-[#F8F8F8]"
          >
            Export CSV
          </button>
          <div className="relative group">
            <button disabled className="bg-white border border-[#DADADA] text-[#444] rounded-[10px] px-4 py-2.5 text-[13.5px] font-semibold opacity-50 cursor-not-allowed">Share</button>
            <div className="pointer-events-none absolute right-0 top-full mt-2 whitespace-nowrap rounded-[8px] bg-[#1b1b1b] px-3 py-1.5 text-[12px] font-semibold text-white opacity-0 transition-opacity group-hover:opacity-100 z-10">
              Coming soon
            </div>
          </div>
          <button onClick={onGoHome} className="bg-white border border-[#DADADA] text-[#444] rounded-[10px] px-[18px] py-2.5 text-[13.5px] font-semibold cursor-pointer hover:bg-[#F8F8F8]">Re-run</button>
          <div className="relative group">
            <button disabled className="bg-[#2D6AE0] text-white border-none rounded-[10px] px-[18px] py-2.5 text-[13.5px] font-semibold opacity-50 cursor-not-allowed">Build AI Influence Sitelist →</button>
            <div className="pointer-events-none absolute right-0 top-full mt-2 whitespace-nowrap rounded-[8px] bg-[#1b1b1b] px-3 py-1.5 text-[12px] font-semibold text-white opacity-0 transition-opacity group-hover:opacity-100 z-10">
              Coming soon
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6 print:hidden">
        <div className="bg-white border border-[#ECECEC] rounded-[12px] px-4 py-3">
          <span className="text-[20px] font-bold text-[#1b1b1b]">{Object.keys(results).length}</span>
          <span className="text-[13px] text-[#888] ml-1.5">personas analyzed</span>
        </div>
        <div className="bg-white border border-[#ECECEC] rounded-[12px] px-4 py-3">
          <span className="text-[20px] font-bold text-[#1b1b1b]">{totalPromptsRun}</span>
          <span className="text-[13px] text-[#888] ml-1.5">prompts run</span>
        </div>
        <div className="bg-white border border-[#ECECEC] rounded-[12px] px-4 py-3">
          <span className="text-[20px] font-bold text-[#1b1b1b]">{sources.sourceIntel.length}</span>
          <span className="text-[13px] text-[#888] ml-1.5">sources</span>
        </div>
        <div className="bg-white border border-[#ECECEC] rounded-[12px] px-4 py-3">
          <span className="text-[20px] font-bold text-[#1b1b1b]">{pagesFound}</span>
          <span className="text-[13px] text-[#888] ml-1.5">pages behind them</span>
        </div>
      </div>
      {insightsNote && (
        <div role="status" className="mb-6 rounded-[12px] border border-[#F0DDB8] bg-[#FBF2E2] px-4 py-3 text-[13.5px] text-[#7A5A1C] leading-relaxed">
          {insightsNote}
        </div>
      )}

      {(overview.failedCount > 0 || (overview.failedPrompts ?? 0) > 0) && (
        <div className="bg-[#FBEDE8] border border-[#F0D2C4] rounded-[12px] px-[18px] py-3 text-[13.5px] text-[#8a4530] mb-7">
          {[
            overview.failedCount > 0 && `${plural(overview.failedCount, 'persona')} failed to run`,
            (overview.failedPrompts ?? 0) > 0 && `${plural(overview.failedPrompts ?? 0, 'question')} couldn't be answered`,
          ].filter(Boolean).join(' and ')}
          {' '}this run, so {overview.failedCount + (overview.failedPrompts ?? 0) === 1 ? "it isn't" : "they aren't"} counted below.
        </div>
      )}

      <TabBar tab={tab} onTab={setTab} />

      {/* Overview */}
      <TabPanel active={tab === 'overview'}>
        <h3 className="hidden print:block text-[19px] font-bold tracking-[-0.01em] mb-[14px] break-after-avoid">Overview</h3>
        <div className="bg-white border border-[#ECECEC] rounded-[16px] p-[26px] mb-4 flex items-center gap-6 break-inside-avoid">
          <VisibilityRing score={overview.visibilityScore} />
          <div>
            <div className="text-[12.5px] text-[#999] font-semibold uppercase tracking-[0.03em]">Your AI Visibility</div>
            <div className="text-[15px] text-[#555] mt-1.5 leading-snug">{visibilityTierMessage(overview.visibilityScore)}</div>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-9">
          <div className="bg-white border border-[#ECECEC] rounded-[16px] p-[22px] break-inside-avoid">
            <div className="text-[12.5px] text-[#999] font-semibold uppercase tracking-[0.03em]">Mention Rate</div>
            <div className="text-[38px] font-bold tracking-[-0.02em] mt-2.5">{overview.mentioned}<span className="text-[#C8C8C8] text-[26px]"> / {overview.total}</span></div>
            <div className="text-[13px] text-[#888] mt-1">answers mentioned you</div>
          </div>
          <div className="bg-white border border-[#ECECEC] rounded-[16px] p-[22px] break-inside-avoid">
            <div className="text-[12.5px] text-[#999] font-semibold uppercase tracking-[0.03em]">Avg. Sentiment</div>
            <div className="flex items-center gap-[9px] mt-[14px]">
              <div className="w-3 h-3 rounded-full" style={{ background: SENTIMENT_COLOR[overview.avgSentiment] }} />
              <span className="text-2xl font-bold">{overview.avgSentiment}</span>
            </div>
            <div className="text-[13px] text-[#888] mt-2">{positiveCount} positive · {neutralCount} neutral · {negativeCount} negative</div>
          </div>
          <TopCompetitorCard topCompetitor={overview.topCompetitor} count={topCompetitorCount} />
          <div className="bg-white border border-[#ECECEC] rounded-[16px] p-[22px] break-inside-avoid">
            <div className="text-[12.5px] text-[#999] font-semibold uppercase tracking-[0.03em]">Top Source Naming You</div>
            <div className="text-[20px] font-bold mt-3 truncate">{topSource?.domain ?? '—'}</div>
            <div className="text-[13px] text-[#888] mt-1.5">{topSource ? topSource.influence : 'no source yet names you'}</div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-[1fr_1.1fr] gap-4 mb-4">
          <div className="bg-white border border-[#ECECEC] rounded-[16px] px-[26px] py-6 break-inside-avoid">
            <div className="text-[15px] font-semibold mb-1">Share of Voice</div>
            <div className="text-[13px] text-[#999] mb-[18px]">Your brand's share of all product mentions across responses</div>
            <ShareOfVoiceChart products={products} />
          </div>
          <div className="bg-white border border-[#ECECEC] rounded-[16px] px-[26px] py-6 break-inside-avoid">
            <div className="text-[15px] font-semibold mb-1">Products mentioned</div>
            <div className="text-[13px] text-[#999] mb-4">Every brand AI responses surfaced, ranked by mention count</div>
            <ProductsMentioned products={products} />
          </div>
        </div>

        <ScoreBreakdownSection items={scoreBreakdown} headline={headline} />
      </TabPanel>

      {/* Persona */}
      <TabPanel active={tab === 'persona'}>
        <h3 className="text-[19px] font-bold tracking-[-0.01em] mb-[14px] break-after-avoid">Persona visibility scoring</h3>
        <PersonaVisibilityTable personas={personas} results={results} brand={brand} gaps={actions?.gaps ?? []} onActions={() => setTab('actions')} />
      </TabPanel>

      {/* Competitors */}
      <TabPanel active={tab === 'competitors'}>
        <h3 className="text-[19px] font-bold tracking-[-0.01em] mb-[14px] break-after-avoid">Competitors</h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">
          <SummaryStatCard
            label="Biggest Opportunity"
            value={biggestOpportunity ? truncateToLength(biggestOpportunity, 60) : 'Not enough data yet'}
            fullValue={biggestOpportunity ?? undefined}
          />
          <SummaryStatCard label="Biggest Threat" value={overview.topCompetitor ?? 'None surfaced'} />
          <SummaryStatCard label="Most Influential Source Gap" value={sourceGap?.domain ?? 'Not enough data yet'} />
        </div>
        <CompetitorDiagnosisCard diagnosis={competitorDiagnosis} />
        <div className="grid grid-cols-1 sm:grid-cols-[1.15fr_1fr] gap-4">
          <div className="bg-white border border-[#ECECEC] rounded-[16px] px-[26px] py-6 break-inside-avoid">
            <div className="text-[15px] font-semibold mb-1">Competitor comparison</div>
            <div className="text-[13px] text-[#999] mb-[18px]">Mention frequency vs. competitors across all persona queries</div>
            <CompetitorBarChart products={products} />
          </div>
          <div className="bg-white border border-[#ECECEC] rounded-[16px] px-[26px] py-6 break-inside-avoid">
            <div className="text-[15px] font-semibold mb-1">Brand strength by category</div>
            <div className="text-[13px] text-[#999] mb-2">Dimensions picked for this brand's category</div>
            <RadarChart data={radar} />
          </div>
        </div>
      </TabPanel>

      {/* Prompts */}
      <TabPanel active={tab === 'prompts'}>
        <h3 className="text-[19px] font-bold tracking-[-0.01em] mb-[14px] break-after-avoid">Personas analysed · prompts &amp; AI responses</h3>
        <div className="flex flex-col gap-2.5">
          {selected.map(p => {
            const r = results[p.id];
            if (!r) return null;
            const isOpen = openResult === p.id;

            return (
              <div key={p.id} className="bg-white border border-[#ECECEC] rounded-[15px] overflow-hidden break-inside-avoid">
                <div onClick={() => setOpenResult(isOpen ? null : p.id)} className="px-5 py-4 flex flex-wrap items-center gap-x-3 gap-y-2 cursor-pointer hover:bg-[#FAFBFD]">
                  <div className="w-[38px] h-[38px] rounded-[10px] bg-[#EEF3FE] text-[#2D6AE0] flex items-center justify-center text-[13px] font-bold flex-shrink-0">{p.initials}</div>
                  <div className="flex-1 min-w-[150px]">
                    <div className="text-[15px] font-semibold text-[#1b1b1b]">{p.title}</div>
                    <div className="text-[12.5px] text-[#999] mt-[1px] truncate">"{r.quote}"</div>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    {r.mentioned
                      ? <span className="text-[11.5px] font-semibold text-[#2D6AE0] bg-[#EEF3FE] rounded-full px-[11px] py-1 whitespace-nowrap">Mentioned</span>
                      : <span className="text-[11.5px] font-semibold text-[#A0A0A0] bg-[#F0F0F0] rounded-full px-[11px] py-1 whitespace-nowrap">Not mentioned</span>
                    }
                    {r.mentioned && r.sentiment === 'Positive' && <span className="text-[11.5px] font-semibold text-[#1E9E6A] bg-[#E8F6EF] rounded-full px-[11px] py-1">Positive</span>}
                    {r.mentioned && r.sentiment === 'Neutral' && <span className="text-[11.5px] font-semibold text-[#8A8A8A] bg-[#F0F0F0] rounded-full px-[11px] py-1">Neutral</span>}
                    {r.mentioned && r.sentiment === 'Negative' && <span className="text-[11.5px] font-semibold text-[#D2603F] bg-[#FBEDE8] rounded-full px-[11px] py-1">Negative</span>}
                    <PersonaOpportunityBadge opportunity={r.opportunity} />
                    <span className="text-[#999] text-sm print:hidden">{isOpen ? '▲' : '▼'}</span>
                  </div>
                </div>
                {/* Always in the DOM so printing captures every persona's full Q&A, not just the one expanded on screen. */}
                <div className={`px-5 pb-5 border-t border-[#F2F2F2] ${isOpen ? '' : 'hidden'} print:block`}>
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 mt-4 text-[13px]">
                    <span className="font-semibold text-[#1b1b1b] flex-shrink-0">Visibility {r.vis}/100</span>
                    <span className="text-[#888] leading-relaxed">{visibilityBreakdown(r)}</span>
                  </div>
                  {r.exchanges.map((ex, i) => (
                    <ExchangeView key={i} ex={ex} index={i} total={r.exchanges.length}
                      stored={answers[p.id]} onLoad={() => loadAnswers(p.id)} />
                  ))}
                  <div className="flex items-center gap-[18px] mt-5 text-[12.5px] text-[#999]">
                    <span><span className="inline-block w-2.5 h-2.5 rounded-[3px] bg-[#2D6AE0] align-[-1px] mr-1.5" />{brand}</span>
                    <span><span className="inline-block w-2.5 h-2.5 rounded-[3px] bg-[#E7A491] align-[-1px] mr-1.5" />Competitors</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </TabPanel>

      {/* Sources */}
      <TabPanel active={tab === 'sources'}>
        <h3 className="text-[19px] font-bold tracking-[-0.01em] mb-1 break-after-avoid">Source Intelligence</h3>
        <div className="text-[13px] text-[#999] mb-[18px]">Third-party pages your buyers' own questions turn up (searched without your brand name), and whether you and your rivals are named on each. Pages written by a business near your category, such as an agency or service firm, are tagged "Vendor article"; competitors' own articles aren't shown. Expand a row for detail.</div>
        <SourceIntelList sourceIntel={sources.sourceIntel} coverageNote={sources.coverageNote} queries={sources.queries} />
      </TabPanel>

      {/* Actions */}
      <TabPanel active={tab === 'actions'}>
        <h3 className="text-[19px] font-bold tracking-[-0.01em] mb-1 break-after-avoid">Actions</h3>
        <div className="text-[13px] text-[#999] mb-[18px]">Where competitors are named instead of you, what closing each gap is worth, and what to do about it.</div>
        <ActionsTab brief={actions} brand={brand} personas={selected} />
      </TabPanel>
    </div>
  );
}
