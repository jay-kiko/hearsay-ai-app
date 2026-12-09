import { useEffect, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import kikologo from '../assets/kiko-logo.png';
import { personaStats } from '../personaStats';
import { reportFileName } from '../reportFileName';
import type { ActionsBrief, CompetitorDiagnosis, HeadlineBreakdown, Overview, Persona, PersonaResult, Product, Sources } from '../types';

// The "Export PDF" document: a letter-size report in the KIKO layout, printed
// in place of the app (index.css hides #root in print). Every figure comes
// from the same result the screen shows, counted the same way (personaStats,
// overview, products, headline), so the PDF can't disagree with the app.
// Model judgements (the radar, gap wording) are either left out or worded as
// what they are.

export interface PrintReportProps {
  brand: string;
  industry: string;
  market?: string | null;
  personas: Persona[];
  results: Record<string, PersonaResult>;
  overview: Overview;
  products: Product[];
  sources: Sources;
  headline?: HeadlineBreakdown | null;
  competitorDiagnosis: CompetitorDiagnosis;
  actions?: ActionsBrief | null;
  // When the run was made (a saved report's own date); defaults to today.
  preparedOn?: Date;
}

const BLUE = '#0040FF';
const MINT = '#A8E6CF';
const GREEN = '#3DDC97';
const INK = '#0A0A0A';
const DISPLAY = "'Anton', 'Bebas Neue', 'Oswald', Impact, 'Arial Narrow', sans-serif";
const BODY = "'Kumbh Sans', 'Helvetica Neue', Helvetica, Arial, sans-serif";
const SITE = 'www.kiko.ad';
const MAX_ROWS = 10;
const HEAT_BRANDS = 6;

const pct = (x: number) => `${Math.round(x * 100)}%`;
const ordinal = (n: number) => `${n}${['th', 'st', 'nd', 'rd'][(n % 100 > 10 && n % 100 < 14) || n % 10 > 3 ? 0 : n % 10]}`;

function listNames(names: string[]): string {
  return names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

// ── Building blocks ─────────────────────────────────────────────────────

function Page({ n, label, children }: { n: number; label: string; children: React.ReactNode }) {
  return (
    <section className="report-page" style={{ padding: '0.55in 0.7in 0.8in' }}>
      <header style={{ borderBottom: '1px solid #ECECEC', paddingBottom: 10, marginBottom: 26 }}>
        <img src={kikologo} alt="kiko" style={{ height: 30 }} />
      </header>
      {children}
      <footer style={{ position: 'absolute', left: '0.7in', right: '0.7in', bottom: '0.4in', display: 'flex',
        justifyContent: 'space-between', fontSize: 9, color: '#8A8F98' }}>
        <span style={{ borderTop: `2px solid ${BLUE}`, paddingTop: 6 }}>{label}</span>
        <span style={{ paddingTop: 8 }}>{SITE} · p. {n}</span>
      </footer>
    </section>
  );
}

function H1({ children }: { children: React.ReactNode }) {
  return <h1 style={{ fontFamily: DISPLAY, fontSize: 40, lineHeight: 1.05, textTransform: 'uppercase', color: INK, margin: '0 0 12px', fontWeight: 400 }}>{children}</h1>;
}

function H2({ children }: { children: React.ReactNode }) {
  return <h2 style={{ fontFamily: DISPLAY, fontSize: 24, textTransform: 'uppercase', color: BLUE, margin: '26px 0 8px', fontWeight: 400 }}>{children}</h2>;
}

function H3({ children }: { children: React.ReactNode }) {
  return <h3 style={{ fontSize: 13.5, fontWeight: 700, textTransform: 'uppercase', margin: '20px 0 6px', color: INK }}>{children}</h3>;
}

function P({ children }: { children: React.ReactNode }) {
  return <p style={{ fontSize: 11.5, lineHeight: 1.55, color: '#1F1F1F', margin: '0 0 10px' }}>{children}</p>;
}

function Bullets({ items }: { items: string[] }) {
  return (
    <ul style={{ listStyle: 'none', padding: 0, margin: '0 0 6px' }}>
      {items.map(t => (
        <li key={t} style={{ fontSize: 11.5, lineHeight: 1.5, margin: '0 0 3px', paddingLeft: 12, position: 'relative' }}>
          <span style={{ position: 'absolute', left: 0, color: BLUE }}>•</span>{t}
        </li>
      ))}
    </ul>
  );
}

type Cell = string | number;

function Table({ head, rows, align, highlight, dark }: {
  head: string[]; rows: Cell[][]; align?: ('left' | 'right')[]; highlight?: number; dark?: boolean;
}) {
  return (
    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 10.5, border: '1px solid #E6E8EC', margin: '6px 0 4px' }}>
      <thead>
        <tr style={{ background: dark ? INK : BLUE, color: 'white' }}>
          {head.map((h, i) => <th key={h} style={{ textAlign: align?.[i] ?? 'left', padding: '8px 10px', fontWeight: 700 }}>{h}</th>)}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, ri) => (
          <tr key={ri} style={{ background: ri === highlight ? '#E6ECFF' : ri % 2 ? '#F4F5F7' : 'white', fontWeight: ri === highlight ? 700 : 400 }}>
            {r.map((c, ci) => (
              <td key={ci} style={{ textAlign: align?.[ci] ?? 'left', padding: '7px 10px', color: ri === highlight && ci === r.length - 1 ? BLUE : '#1F1F1F' }}>{c}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Stat({ value, label, color }: { value: string; label: string; color: string }) {
  return (
    <div style={{ flex: 1, background: '#F4F5F7', border: '1px solid #E6E8EC', padding: '14px 14px 12px' }}>
      <div style={{ fontFamily: DISPLAY, fontSize: 40, lineHeight: 1, color }}>{value}</div>
      <div style={{ fontSize: 10.5, fontWeight: 700, marginTop: 6 }}>{label}</div>
    </div>
  );
}

// Same five buckets as the KIKO heatmap.
function heat(x: number): { bg: string; fg: string; bold: boolean } {
  if (x >= 0.6) return { bg: BLUE, fg: 'white', bold: true };
  if (x >= 0.35) return { bg: '#7FA0FF', fg: 'white', bold: false };
  if (x >= 0.15) return { bg: '#D6E1FF', fg: '#1F1F1F', bold: false };
  if (x > 0) return { bg: '#F4F5F7', fg: '#1F1F1F', bold: false };
  return { bg: 'white', fg: '#9AA0A8', bold: false };
}

// ── Report ──────────────────────────────────────────────────────────────

// Mounted only while printing (the browser's own print fires beforeprint
// too), so the screen DOM never carries a second copy of the report.
export function PrintReport(props: PrintReportProps) {
  const [printing, setPrinting] = useState(false);
  const { brand, market, preparedOn } = props;
  useEffect(() => {
    let title = document.title;
    const before = () => {
      title = document.title;
      document.title = reportFileName(brand, market, preparedOn ?? new Date());
      flushSync(() => setPrinting(true));
    };
    const after = () => {
      document.title = title;
      setPrinting(false);
    };
    window.addEventListener('beforeprint', before);
    window.addEventListener('afterprint', after);
    return () => {
      window.removeEventListener('beforeprint', before);
      window.removeEventListener('afterprint', after);
    };
  }, [brand, market, preparedOn]);
  return printing ? createPortal(<ReportPages {...props} />, document.body) : null;
}

export function ReportPages({ brand, industry, market, personas, results, overview, products, sources, headline, competitorDiagnosis, actions, preparedOn }: PrintReportProps) {
  const selected = personas.filter(p => p.selected && results[p.id]);
  const where = market || 'Global';
  const date = preparedOn ?? new Date();
  const longDate = date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  const shortDate = date.toLocaleDateString('en-GB');
  const label = `${brand} ${market ? `${market} ` : ''}· AI Brand Visibility Report · ${shortDate}`;

  const presence = overview.mentionRate;
  const questions = Object.values(results).reduce((n, r) => n + r.exchanges.length, 0);
  const named = products.filter(p => p.count > 0);
  const brandProduct = products.find(p => p.isBrand);
  const brandCount = brandProduct?.count ?? 0;
  const ahead = named.filter(p => !p.isBrand && p.count > brandCount);
  const rank = ahead.length + 1;
  const rankLine = brandCount === 0
    ? `${brand} wasn't named; ${listNames(named.slice(0, 3).map(p => p.name))} led`
    : rank === 1 ? `${brand} is the most-named brand` : `${brand} ranks #${rank} behind ${listNames(ahead.slice(0, 3).map(p => p.name))}`;

  // Leaderboard: the top ten, plus the brand's own row wherever it falls.
  const top = named.slice(0, MAX_ROWS);
  const board = brandProduct && brandCount > 0 && !top.includes(brandProduct) ? [...top, brandProduct] : top;
  const rankOf = (p: Product) => 1 + named.filter(o => o.count > p.count).length;

  const stats = selected.map(p => ({ persona: p, s: personaStats(results[p.id], brand) }))
    .sort((a, b) => b.s.named / (b.s.answers || 1) - a.s.named / (a.s.answers || 1));

  const heatBrands = [brand, ...named.filter(p => !p.isBrand).slice(0, HEAT_BRANDS - 1).map(p => p.name)];
  const share = (r: PersonaResult, name: string) => {
    const samples = r.exchanges.flatMap(ex => ex.samples ?? []);
    if (!samples.length) return 0;
    return samples.filter(s => (name === brand ? s.mentioned : s.names.includes(name))).length / samples.length;
  };

  const pages = [...sources.sourceIntel].sort((a, b) => b.cited - a.cited).slice(0, 12);
  const gaps = actions?.gaps ?? [];
  const strengths = [...competitorDiagnosis.brandWins, ...(actions?.strongest ?? [])].slice(0, 4);
  const gapLines = gaps.length
    ? gaps.map(g => g.kind === 'tone'
      ? `${g.persona}: ${g.negativeAnswers} of ${g.answers} answers naming you are negative.`
      : `${g.statement} Worth +${g.worthLow} to +${g.worthHigh} points.`)
    : competitorDiagnosis.gaps.slice(0, 4);
  const steps = [
    ...(actions?.actions ?? []).slice(0, 4).map(a => `${a.channel}: ${a.title}`),
    'Run this report again monthly to see whether the changes move what AI assistants say.',
  ];

  return (
    <div className="print-report" style={{ fontFamily: BODY, color: INK }}>
      {/* Cover */}
      <section className="report-page" style={{ background: 'white' }}>
        <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: '0.42in', background: BLUE }} />
        <div style={{ position: 'absolute', right: 0, top: 0, width: '3.1in', height: '3.05in', background: MINT }} />
        <div style={{ position: 'absolute', left: '1.05in', right: '1.05in', top: '0.6in', bottom: '0.6in' }}>
          <img src={kikologo} alt="kiko" style={{ height: 62 }} />
          <div style={{ fontFamily: DISPLAY, fontSize: 84, lineHeight: 0.92, marginTop: '1.55in', textTransform: 'uppercase' }}>
            AI Brand<br />Visibility<br /><span style={{ color: BLUE }}>Report</span>
          </div>
          <div style={{ fontSize: 19, marginTop: 30 }}>{brand} · {industry} · {where}</div>
          <div style={{ fontSize: 13, color: '#7A808A', marginTop: 8 }}>Prepared {longDate} · Point-in-time analysis</div>
          <div style={{ position: 'absolute', left: 0, right: 0, bottom: '1.05in', background: INK, borderRadius: 10, padding: '28px 34px', display: 'flex', gap: 22, alignItems: 'center' }}>
            <div style={{ fontFamily: DISPLAY, fontSize: 74, lineHeight: 1, color: GREEN }}>{pct(presence)}</div>
            <div style={{ color: 'white' }}>
              <div style={{ fontSize: 14, fontWeight: 700 }}>of AI answers name {brand}</div>
              <div style={{ fontSize: 12, color: '#C9CDD3', marginTop: 6, lineHeight: 1.5 }}>
                {questions} questions · {overview.total} answers · {named.length} brands named<br />
                {rankLine} · Visibility Score {overview.visibilityScore}/100
              </div>
            </div>
          </div>
          <div style={{ position: 'absolute', left: 0, bottom: 0, fontSize: 10.5, color: '#7A808A' }}>
            Prepared by KIKO · AI Visibility Intelligence · {SITE}
          </div>
        </div>
      </section>

      {/* Executive summary */}
      <Page n={2} label={label}>
        <H1>Executive summary</H1>
        <P>
          This report shows how {brand} comes up when buyers ask an AI assistant about {industry.toLowerCase()}
          {market ? ` in ${market}` : ''}. We measure whether the assistant names you, where it ranks you, how it describes
          you, and which brands it names instead, across the buyer types and questions that drive the decision.
        </P>
        <H3>What KIKO AI Brand Visibility does</H3>
        <P>Buyers now ask AI for recommendations instead of searching. Either your brand is in the answer, or it isn't. KIKO runs those conversations at scale:</P>
        <Bullets items={[
          'Builds buyer personas for your category and writes the questions each would really ask, without naming your brand.',
          'Asks every question several times, since answers vary, and records every brand each answer names.',
          'Scores your presence, ranking, tone and share of voice against every brand named.',
          'Reads the web pages buyers\' questions surface and checks which ones mention you or your rivals.',
          'Turns the gaps into a plan: pages to publish, sites to get named on, and where to buy media.',
        ]} />
        <div style={{ display: 'flex', gap: 10, margin: '22px 0 8px' }}>
          <Stat value={String(overview.visibilityScore)} label="Visibility Score (of 100)" color={BLUE} />
          <Stat value={pct(presence)} label={`Answers naming ${brand}`} color={BLUE} />
          <Stat value={brandCount ? `#${rank}` : 'n/a'} label="Rank by answers naming" color={INK} />
          <Stat value={String(overview.total)} label="Answers analyzed" color={GREEN} />
        </div>
        <H3>How to read this report</H3>
        <P>
          We built {selected.length} personas around the {industry.toLowerCase()} buyer and asked {questions} of their questions, each
          answered several times: {overview.total} answers in all, collected as a point-in-time snapshot. Each section breaks down
          one dimension: the competitive leaderboard, the Visibility Score, each persona, the brands each persona hears, the
          pages buyers' questions surface, and the gaps worth closing first.
        </P>
      </Page>

      {/* Leaderboard */}
      <Page n={3} label={label}>
        <H1>Brand visibility</H1>
        <P>
          Across {questions} questions and {overview.total} answers, {named.length} brands were named. {brand} was named in {pct(presence)} of
          the answers.
        </P>
        <H2>Competitive leaderboard</H2>
        <Table
          head={['Rank', 'Brand', 'Answers naming it', 'Share of voice']}
          align={['left', 'left', 'right', 'right']}
          highlight={board.findIndex(p => p.isBrand)}
          // share is a whole-number percent by now (App's normalizeResult).
          rows={board.map(p => [rankOf(p), p.listed === false ? `${p.name} (not on your list)` : p.name, p.count, `${p.share}%`])}
        />
        <P><span style={{ fontSize: 10, color: '#7A808A' }}>Share of voice: each brand's share of all brand mentions in the answers.</span></P>
        {headline && (
          <>
            <H2>Visibility Score: {headline.score}</H2>
            <Table
              head={['Component', 'Score', 'Weight', 'Points']}
              align={['left', 'right', 'right', 'right']}
              rows={headline.rows.map(r => [r.name, r.score, `${Math.round(r.weight * r.factor * 100)}%`, r.points.toFixed(1)])}
            />
            {headline.notes.slice(0, 2).map(n => <P key={n}><span style={{ fontSize: 10, color: '#7A808A' }}>{n}</span></P>)}
          </>
        )}
      </Page>

      {/* Personas */}
      <Page n={4} label={label}>
        <H1>Brand reach</H1>
        <P>Which buyer types hear about {brand}, and who they hear about instead.</P>
        <H2>Persona visibility</H2>
        <P>Each persona's questions were asked as that buyer would ask them. Visibility is the share of their answers naming {brand}.</P>
        <Table
          head={['Persona', 'Answers', 'Visibility', 'Usual rank', 'Most-named rival']}
          align={['left', 'right', 'right', 'right', 'left']}
          rows={stats.map(({ persona, s }) => [
            persona.title, s.answers, s.answers ? pct(s.named / s.answers) : '0%',
            s.usualRank ? ordinal(s.usualRank) : '—',
            s.rival ? `${s.rival.name} (${s.rival.answers})` : '—',
          ])}
        />
      </Page>

      {/* Heatmap */}
      <Page n={5} label={label}>
        <H1>Visibility heatmap</H1>
        <P>How often each brand is named in each persona's answers: who owns which buyer.</P>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 10.5, border: '1px solid #E6E8EC', marginTop: 8 }}>
          <thead>
            <tr style={{ background: INK, color: 'white' }}>
              <th style={{ textAlign: 'left', padding: '8px 10px' }}>Persona</th>
              {heatBrands.map(b => <th key={b} style={{ padding: '8px 6px', textAlign: 'center', width: 70 }}>{b}</th>)}
            </tr>
          </thead>
          <tbody>
            {stats.map(({ persona }) => (
              <tr key={persona.id}>
                <td style={{ padding: '8px 10px', borderTop: '1px solid #EEF0F3' }}>{persona.title}</td>
                {heatBrands.map(b => {
                  const x = share(results[persona.id], b);
                  const h = heat(x);
                  return <td key={b} style={{ background: h.bg, color: h.fg, fontWeight: h.bold ? 700 : 400, textAlign: 'center', padding: '8px 6px', border: '1px solid #EEF0F3' }}>{pct(x)}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
        <div style={{ display: 'flex', gap: 14, justifyContent: 'center', alignItems: 'center', fontSize: 9.5, color: '#7A808A', marginTop: 12 }}>
          Scale:
          {[['0%', 0], ['1–14%', 0.05], ['15–34%', 0.2], ['35–59%', 0.4], ['60%+', 0.7]].map(([t, x]) => {
            const h = heat(x as number);
            return <span key={t as string} style={{ background: h.bg, color: h.fg, padding: '2px 8px' }}>{t}</span>;
          })}
        </div>
      </Page>

      {/* Sources */}
      <Page n={6} label={label}>
        <H1>Where buyers look</H1>
        <P>
          Independent pages that buyers' own questions turn up in web search, read to see who they mention. These are pages
          buyers find, not pages that shaped a specific answer. Retailers, brands' own sites and vendors are left out.
        </P>
        {pages.length > 0 ? (
          <Table
            head={['Page', `${brand} on the page`, 'Mentions', 'Rivals named']}
            align={['left', 'left', 'right', 'left']}
            rows={pages.map(s => [s.domain, s.visibility, s.mentions ?? '—', s.competitors.slice(0, 3).join(', ') || '—'])}
          />
        ) : <P>No independent pages were found for these questions this run.</P>}
        {sources.coverageNote && <P><span style={{ fontSize: 10, color: '#7A808A' }}>{sources.coverageNote}</span></P>}
        {actions && (actions.media.publications ?? []).length > 0 && (
          <>
            <H2>Relevant publications</H2>
            <P><span style={{ fontSize: 10, color: '#7A808A' }}>Suggested by AI research for direct buys; each site was checked to load, and formats come from its own advertise page.</span></P>
            <Table
              head={['Publication', 'Kind', 'Formats']}
              rows={(actions.media.publications ?? []).map(p => [`${p.name} (${p.domain})`, p.kind, p.formats.join(', ') || 'Ask the publisher'])}
            />
          </>
        )}
      </Page>

      {/* What it means */}
      <Page n={7} label={label}>
        <H1>What this means for {brand}</H1>
        {actions?.verdict && <P>{actions.verdict}</P>}
        {strengths.length > 0 && <><H3>Strengths</H3><Bullets items={strengths} /></>}
        {gapLines.length > 0 && <><H3>Gaps to close</H3><Bullets items={gapLines} /></>}
        {actions && gaps.length > 0 && (
          <P>
            Closing these gaps projects a Visibility Score of {actions.projectedLow} to {actions.projectedHigh}, up
            from {actions.score}.
          </P>
        )}
        <H3>Recommended next steps with KIKO</H3>
        <Bullets items={steps} />
        <div style={{ background: INK, color: 'white', padding: '26px 30px', marginTop: 26 }}>
          <div style={{ fontFamily: DISPLAY, fontSize: 26, textTransform: 'uppercase' }}>KIKO turns AI visibility into market share.</div>
          <div style={{ fontSize: 11.5, color: '#C9CDD3', marginTop: 10, lineHeight: 1.5 }}>
            Want a deeper dive, scheduled tracking, or a comparison across other markets? Visit <span style={{ color: GREEN }}>{SITE}</span>.
          </div>
        </div>
      </Page>
    </div>
  );
}
