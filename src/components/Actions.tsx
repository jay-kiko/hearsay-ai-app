import { useState } from 'react';
import type { ActionItem, ActionsBrief, Gap, Persona, Publication } from '../types';
import { buildPublicationsCsv, buildSitesCsv, buildTopicsCsv, downloadCsv } from '../csv';

// Every number here comes from the API, which counts or computes it. Generated
// text carries an "AI summary" or "Suggested" tag; credited phrases are quoted
// from real answers.

const ACCENT = '#2D6AE0';
const VIEWS = [
  { id: 'summary', label: 'Summary' },
  { id: 'gaps', label: 'Gaps' },
  { id: 'plan', label: 'Plan' },
  { id: 'where', label: 'Where to show up' },
] as const;
type ViewId = typeof VIEWS[number]['id'];

const CHANNELS: { id: ActionItem['channel']; line: string }[] = [
  { id: 'AEO', line: 'Pages on your own site covering the topics where AI assistants name a competitor instead of you. Open one to see how we chose it.' },
  { id: 'GEO', line: 'Getting named on the third-party pages that name your competitors and not you.' },
  { id: 'Programmatic', line: "Buying ads on the sites buyers' questions found. It builds reach, not answers, so it adds no projected points." },
];

const card = 'bg-white border border-[#ECECEC] rounded-[16px] px-[26px] py-6 mb-4 break-inside-avoid';
const kicker = 'text-[11.5px] text-[#999] font-bold uppercase tracking-[0.05em]';

function Tag({ children }: { children: React.ReactNode }) {
  return <span className="text-[10.5px] font-bold uppercase tracking-[0.05em] text-[#8A8A8A] bg-[#F1F1F1] rounded-full px-2 py-[2px] ml-2 align-middle">{children}</span>;
}

function points(low: number, high: number): string {
  return low === high ? `+${low}` : `+${low} to +${high}`;
}

function answers(n: number, total: number): string {
  return `${n} of ${total} answers`;
}

function millions(n: number): string {
  return n >= 1_000_000 ? `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1)}M` : n >= 1_000 ? `${Math.round(n / 1_000)}K` : String(n);
}

// ── Summary ────────────────────────────────────────────────────────────

// Today, each gap's step (solid: closed in half the answers that miss you,
// light: in all of them), then the projected range. The steps are cumulative
// in gap order, so they add up to the projection exactly.
function WorthChart({ brief }: { brief: ActionsBrief }) {
  const pct = (v: number) => `${Math.max(0, Math.min(100, v))}%`;
  let low = brief.score;
  const rows = brief.gaps.map(g => {
    const start = low;
    low += g.worthLow;
    return { g, start };
  });
  const aria = `Visibility ${brief.score} today; ` + brief.gaps.map(g => `${g.label} ${points(g.worthLow, g.worthHigh)}`).join('; ')
    + `; projected ${brief.projectedLow} to ${brief.projectedHigh}.`;
  const row = (label: string, value: string, bar: React.ReactNode) => (
    <div className="grid grid-cols-[130px_1fr_90px] items-center gap-3 py-1.5">
      <span className="text-[13px] text-[#555] truncate" title={label}>{label}</span>
      <span className="relative h-[14px] bg-[#F4F6FA] rounded-[4px] overflow-hidden">{bar}</span>
      <span className="text-[13px] font-semibold text-[#1b1b1b] text-right tabular-nums">{value}</span>
    </div>
  );
  return (
    <figure className="m-0" role="img" aria-label={aria}>
      {row('Today', String(brief.score), <span className="absolute inset-y-0 left-0 rounded-[4px]" style={{ width: pct(brief.score), background: ACCENT }} />)}
      {rows.map(({ g, start }) => (
        <div key={g.id}>{row(g.label, points(g.worthLow, g.worthHigh), <>
          <span className="absolute inset-y-0 rounded-[2px]" style={{ left: pct(start), width: pct(g.worthLow), background: 'rgba(45,106,224,0.55)' }} />
          <span className="absolute inset-y-0 rounded-[2px]" style={{ left: pct(start + g.worthLow), width: pct(g.worthHigh - g.worthLow), background: 'rgba(45,106,224,0.22)' }} />
        </>)}</div>
      ))}
      {brief.gaps.length > 0 && row('Projected', `${brief.projectedLow}–${brief.projectedHigh}`,
        <span className="absolute inset-y-0 rounded-[4px] border-2" style={{ left: pct(brief.projectedLow), width: pct(brief.projectedHigh - brief.projectedLow), borderColor: ACCENT, background: 'rgba(45,106,224,0.12)' }} />)}
      <figcaption className="text-[12px] text-[#999] mt-3 leading-relaxed">
        Visibility Score if each gap closes, worked out with the same formula as your score. Solid: you're named in half
        of the answers that miss you now; light: in all of them. Assumes you're placed #{brief.assumedRank} with a{' '}
        {brief.assumedSentiment.toLowerCase()} tone, as you are where you're named today.
        {brief.gaps.some(g => g.kind === 'tone') && ' For a tone gap, solid: its negative answers turn neutral; light: positive.'}
      </figcaption>
    </figure>
  );
}

// How an AEO page was chosen: the measured questions and counts behind it,
// and whether its topic is AI-written (labelled) or the plain fallback.
function AeoReasoning({ gap }: { gap: Gap }) {
  const questions = gap.questions ?? [];
  if (gap.kind === 'tone') {
    return (
      <div className="mt-2.5 rounded-[12px] bg-[#FAFAFA] border border-[#EFEFEF] px-4 py-3.5 text-[13px] text-[#555] leading-relaxed space-y-3">
        <div>
          <div className={kicker}>Why this page</div>
          <p className="m-0 mt-1">
            For {gap.persona}, {gap.negativeAnswers} of the {gap.answers} answers that name you describe you negatively.
            {' '}{questions.length === 1 ? 'They came from this question:' : `They came from these ${questions.length} questions:`}
          </p>
          <ul className="m-0 mt-2 pl-0 list-none space-y-1.5">
            {questions.map(q => (
              <li key={q.prompt} className="flex flex-wrap gap-x-3 items-baseline">
                <span className="text-[#1b1b1b]">“{q.prompt}”</span>
                <span className="text-[12px] text-[#999] tabular-nums">{q.negativeAnswers ?? 0} negative of {q.brandAnswers} naming you</span>
              </li>
            ))}
          </ul>
        </div>
        {gap.credited.length > 0 && (
          <div>
            <div className={kicker}>What the answers criticise</div>
            <p className="m-0 mt-1">{gap.credited.map(c => `“${c}”`).join(', ')}. Quoted from the answers; the page should answer it directly.</p>
          </div>
        )}
        <div>
          <div className={kicker}>How we chose the topic{gap.pageTopic && <Tag>Suggested</Tag>}</div>
          <p className="m-0 mt-1">
            {gap.pageTopic
              ? 'AI wrote the topic from these answers. We keep it only if it uses words from the questions or the criticism, names no brand or number, and isn’t a question itself. The counts above are measured.'
              : 'No suggested topic passed our checks, so this names the criticism itself. The counts above are measured.'}
            {' '}AI assistants repeat what pages say about you, so a clear page on the point they criticise gives them something else to draw on.
          </p>
        </div>
      </div>
    );
  }
  return (
    <div className="mt-2.5 rounded-[12px] bg-[#FAFAFA] border border-[#EFEFEF] px-4 py-3.5 text-[13px] text-[#555] leading-relaxed space-y-3">
      <div>
        <div className={kicker}>Why this page</div>
        <p className="m-0 mt-1">
          {gap.kind ? (
            <>
              {gap.persona} loses {questions.length === 1 ? 'this question' : `these ${questions.length} questions`}: another
              brand is named in more of the answers than you (in at least 2 of them, so one odd answer doesn't count), or
              you're in none. Across them, AI named {gap.leader} in {answers(gap.leaderAnswers, gap.answers)} and you in {gap.brandAnswers}:
            </>
          ) : (
            <>
              For {gap.persona}, AI answers named {gap.leader} in {answers(gap.leaderAnswers, gap.answers)} and you
              in {gap.brandAnswers}. {questions.length === 1 ? 'This is the question' : `These are the ${questions.length} questions`} where
              at least one answer named {gap.leader} and not you:
            </>
          )}
        </p>
        <ul className="m-0 mt-2 pl-0 list-none space-y-1.5">
          {questions.map(q => (
            <li key={q.prompt} className="flex flex-wrap gap-x-3 items-baseline">
              <span className="text-[#1b1b1b]">“{q.prompt}”</span>
              <span className="text-[12px] text-[#999] tabular-nums">{gap.leader} {q.leaderAnswers}/{q.answers} · you {q.brandAnswers}/{q.answers}</span>
            </li>
          ))}
        </ul>
      </div>
      {gap.credited.length > 0 && (
        <div>
          <div className={kicker}>What the answers credit {gap.leader} for</div>
          <p className="m-0 mt-1">{gap.credited.map(c => `“${c}”`).join(', ')}. Quoted from the answers; worth covering on the page.</p>
        </div>
      )}
      <div>
        <div className={kicker}>How we chose the topic{gap.pageTopic && <Tag>Suggested</Tag>}</div>
        <p className="m-0 mt-1">
          {gap.pageTopic
            ? 'AI wrote the topic from these questions. We keep it only if it uses words from the questions or the answers, names no brand or number, and isn’t a question itself. The questions and counts above are measured.'
            : 'No suggested topic passed our checks, so this lists the questions themselves. The questions and counts above are measured.'}
          {' '}One page on the topic, not a page per question: AI assistants draw on pages that cover a subject well, so one page can win several of these.
        </p>
      </div>
    </div>
  );
}

// The gaps an action closes; older reports carry only gapId.
function closes(item: ActionItem, gapsById: Record<string, Gap>): Gap[] {
  const ids = item.gapIds?.length ? item.gapIds : item.gapId ? [item.gapId] : [];
  return ids.map(id => gapsById[id]).filter(Boolean);
}

function ActionRow({ item, gaps, onGap }: { item: ActionItem; gaps: Gap[]; onGap?: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const gap = gaps[0];
  const explains = item.channel === 'AEO' && gap && (gap.questions?.length ?? 0) > 0;
  return (
    <div className="flex items-start gap-3 py-3 border-t border-[#F2F2F2] first:border-t-0">
      <span className="text-[10.5px] font-bold tracking-[0.04em] text-[#2D6AE0] bg-[#EEF3FE] rounded-full px-2 py-[3px] mt-[1px] flex-shrink-0">{item.channel}</span>
      <div className="flex-1 min-w-0">
        {explains ? (
          <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open}
            className="text-left text-[14px] text-[#1b1b1b] font-semibold leading-snug break-words bg-transparent border-0 p-0 cursor-pointer hover:text-[#2D6AE0]">
            {item.title}{gap.pageTopic && <Tag>Suggested</Tag>}
            <span className="ml-2 text-[12px] font-semibold text-[#2D6AE0] whitespace-nowrap">{open ? 'Hide reasoning ▴' : 'How we chose this ▾'}</span>
          </button>
        ) : (
          <div className="text-[14px] text-[#1b1b1b] font-semibold leading-snug break-words">{item.title}</div>
        )}
        {explains && open && <AeoReasoning gap={gap} />}
        <div className="flex flex-wrap gap-x-4 gap-y-1 mt-1 text-[12.5px]">
          {gaps.length > 0 && onGap && (
            <span className="text-[#999]">
              Closes:{' '}
              {gaps.map((g, i) => (
                <span key={g.id}>
                  {i > 0 && ', '}
                  <button type="button" onClick={() => onGap(g.id)} className="text-[#2D6AE0] font-semibold bg-transparent border-0 p-0 cursor-pointer hover:underline">
                    {g.label}{i === gaps.length - 1 && ' →'}
                  </button>
                </span>
              ))}
            </span>
          )}
          {item.url && <a href={item.url} target="_blank" rel="noopener noreferrer" className="text-[#2D6AE0] font-semibold hover:underline">Open page ↗</a>}
        </div>
      </div>
    </div>
  );
}

function SummaryView({ brief, onGap, onView }: { brief: ActionsBrief; onGap: (id: string) => void; onView: (v: ViewId) => void }) {
  const gapsById = Object.fromEntries(brief.gaps.map(g => [g.id, g]));
  const top = brief.actions.filter(a => a.channel !== 'Programmatic').slice(0, 3);
  return (
    <>
      <div className={card}>
        <div className={kicker}>What closing the gaps is worth{brief.verdictGenerated && <Tag>AI summary</Tag>}</div>
        <p className="text-[17px] leading-snug text-[#1b1b1b] font-semibold mt-2 mb-5">{brief.verdict}</p>
        <WorthChart brief={brief} />
      </div>
      {top.length > 0 && (
        <div className={card}>
          <div className="text-[15px] font-semibold mb-1">Where to start</div>
          <div className="text-[13px] text-[#999] mb-2">The first actions for the biggest gaps.</div>
          {top.map(a => <ActionRow key={a.id} item={a} gaps={closes(a, gapsById)} onGap={onGap} />)}
          <button type="button" onClick={() => onView('plan')} className="mt-2 text-[13px] text-[#2D6AE0] font-semibold bg-transparent border-0 p-0 cursor-pointer hover:underline print:hidden">See the full plan →</button>
        </div>
      )}
    </>
  );
}

// ── Gaps ───────────────────────────────────────────────────────────────

function Bars({ gap, brand }: { gap: Gap; brand: string }) {
  const rows = [...gap.competitors.map(c => ({ name: c.name, n: c.answers, you: false })), { name: brand, n: gap.brandAnswers, you: true }];
  const label = `Named in answers to ${gap.persona}${gap.kind ? "'s questions you lose" : ''}: ` + rows.map(r => `${r.name} ${answers(r.n, gap.answers)}`).join(', ');
  return (
    <div role="img" aria-label={label} className="flex flex-col gap-2">
      {rows.map(r => (
        <div key={r.name} className="grid grid-cols-[minmax(90px,140px)_1fr_auto] items-center gap-3 text-[13px]">
          <span className={`truncate ${r.you ? 'font-bold text-[#1b1b1b]' : 'text-[#555]'}`} title={r.name}>{r.name}</span>
          <span className="h-[10px] bg-[#F4F6FA] rounded-full overflow-hidden">
            <span className="block h-full rounded-full" style={{ width: `${gap.answers ? (r.n / gap.answers) * 100 : 0}%`, background: r.you ? ACCENT : '#B5AFA7' }} />
          </span>
          <span className="text-[#555] tabular-nums">{r.n}/{gap.answers}</span>
        </div>
      ))}
    </div>
  );
}

function ToneBars({ gap }: { gap: Gap }) {
  const neg = gap.negativeAnswers ?? 0;
  const rows = [{ name: 'Negative', n: neg, color: '#D2603F' }, { name: 'Positive or neutral', n: gap.answers - neg, color: '#1E9E6A' }];
  return (
    <div role="img" aria-label={`Answers to ${gap.persona} that name you: ${neg} negative, ${gap.answers - neg} positive or neutral`} className="flex flex-col gap-2">
      {rows.map(r => (
        <div key={r.name} className="grid grid-cols-[minmax(90px,140px)_1fr_auto] items-center gap-3 text-[13px]">
          <span className="text-[#555]">{r.name}</span>
          <span className="h-[10px] bg-[#F4F6FA] rounded-full overflow-hidden">
            <span className="block h-full rounded-full" style={{ width: `${gap.answers ? (r.n / gap.answers) * 100 : 0}%`, background: r.color }} />
          </span>
          <span className="text-[#555] tabular-nums">{r.n}/{gap.answers}</span>
        </div>
      ))}
    </div>
  );
}

function GapCard({ gap, n, brand }: { gap: Gap; n: number; brand: string }) {
  const tone = gap.kind === 'tone';
  const lost = gap.questions?.length ?? 0;
  return (
    <article id={`gap-${gap.id}`} tabIndex={-1} aria-labelledby={`gap-h-${gap.id}`} className={`${card} scroll-mt-6 focus:outline-none`}>
      <div className={kicker}>Gap {n} · {gap.persona}{tone && ' · Negative tone'}</div>
      <p id={`gap-h-${gap.id}`} className="text-[16px] leading-snug text-[#1b1b1b] font-semibold mt-2 mb-0">
        {gap.statement}{gap.generated && <Tag>AI summary</Tag>}
      </p>

      <div className="grid grid-cols-1 md:grid-cols-[1.3fr_1fr] gap-6 mt-5">
        <div>
          <div className={kicker}>Evidence</div>
          {gap.evidence ? (
            <>
              <div className="text-[13px] text-[#555] italic bg-[#FAFAFA] rounded-[10px] px-[14px] py-[10px] mt-2">“{gap.evidence.prompt}”</div>
              <blockquote className="text-[14px] leading-[1.6] text-[#2b2b2b] border-l-2 border-[#E5E5E5] pl-3 ml-0 mt-3 mb-0">
                {gap.evidence.parts.map((pt, j) => {
                  if (pt.kind === 'brand') return <span key={j} className="text-[#2D6AE0] font-semibold">{pt.text}</span>;
                  if (pt.kind === 'competitor') return <span key={j} className="bg-[#FBEDE8] text-[#C2543A] rounded px-[3px] font-medium">{pt.text}</span>;
                  return <span key={j}>{pt.text}</span>;
                })}
              </blockquote>
              <div className="text-[12px] text-[#999] mt-2">
                {tone ? 'One of the answers to this persona that describes you negatively.'
                  : `One of the answers to ${gap.kind ? 'these questions' : 'this persona'} that names ${gap.leader} and not you.`}
              </div>
            </>
          ) : (
            <div className="text-[13px] text-[#999] mt-2">No stored answer to quote for this gap.</div>
          )}
        </div>
        <div>
          <div className={kicker}>
            {tone ? 'Tone of the answers naming you'
              : gap.kind ? `Named in answers to the ${lost === 1 ? 'question' : `${lost} questions`} you lose`
              : 'Named in answers to this persona'}
          </div>
          <div className="mt-3">{tone ? <ToneBars gap={gap} /> : <Bars gap={gap} brand={brand} />}</div>
          {gap.credited.length > 0 && (
            <div className="mt-4 text-[13px] text-[#555] leading-relaxed">
              {tone ? 'The answers criticise you for ' : <><span className="font-semibold text-[#1b1b1b]">{gap.leader}</span> is credited with{' '}</>}
              {gap.credited.map((c, i) => <span key={c}>{i > 0 && ', '}<q className="text-[#1b1b1b]">{c}</q></span>)}.
            </div>
          )}
          <div className="mt-4 rounded-[10px] bg-[#F4F6FA] px-4 py-3">
            <div className={kicker}>Worth if closed</div>
            <div className="text-[18px] font-bold text-[#1b1b1b] mt-1">{points(gap.worthLow, gap.worthHigh)} points</div>
            <div className="text-[12px] text-[#888] mt-0.5">
              {tone ? 'Projected Visibility, if these answers turned neutral (low) or positive (high). Sentiment is 10% of the score, so this is small; the tone itself is the problem.'
                : "Projected Visibility, if you're named in these answers."}
            </div>
          </div>
        </div>
      </div>

      {!tone && <div className="mt-5 pt-4 border-t border-[#F2F2F2]">
        <div className={kicker}>Pages that name {gap.leader} and not you</div>
        {gap.targets.length === 0 ? (
          <div className="text-[13px] text-[#999] mt-2">No page buyers' questions found names {gap.leader} without you. Their lead comes from the answers themselves.</div>
        ) : (
          <ul className="list-none p-0 m-0 mt-2 flex flex-col gap-3">
            {gap.targets.map(t => (
              <li key={t.domain} className="text-[13px]">
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <span className="font-semibold text-[#1b1b1b]">{t.domain}</span>
                  {t.title && <span className="text-[#555]">· {t.title}</span>}
                  {t.origin === 'vendor' && <Tag>Vendor article</Tag>}
                  <a href={t.link} target="_blank" rel="noopener noreferrer" className="text-[#2D6AE0] font-semibold hover:underline ml-auto print:hidden">Open page ↗</a>
                </div>
                {t.passage && <blockquote className="text-[13px] text-[#555] border-l-2 border-[#E5E5E5] pl-3 ml-0 my-1.5">“{t.passage}”</blockquote>}
                <div className="text-[12px] text-[#999]">
                  Found by {t.reach} buyer {t.reach === 1 ? 'question' : 'questions'}{t.surfacedByPersona ? ', including this persona’s' : ', not this persona’s'}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>}
    </article>
  );
}

// ── Plan ───────────────────────────────────────────────────────────────

function PlanView({ brief, onGap }: { brief: ActionsBrief; onGap: (id: string) => void }) {
  const gapsById = Object.fromEntries(brief.gaps.map(g => [g.id, g]));
  return (
    <>
      {CHANNELS.map(ch => {
        const items = brief.actions.filter(a => a.channel === ch.id);
        if (items.length === 0) return null;
        return (
          <div key={ch.id} className={card}>
            <div className="text-[15px] font-semibold">{ch.id} <span className="text-[13px] text-[#999] font-normal ml-1">{items.length} {items.length === 1 ? 'action' : 'actions'}</span></div>
            <div className="text-[13px] text-[#999] mb-2 mt-0.5">{ch.line}</div>
            {items.map(a => <ActionRow key={a.id} item={a} gaps={closes(a, gapsById)} onGap={onGap} />)}
          </div>
        );
      })}
      <p className="text-[13px] text-[#999]">Re-run after publishing and compare the questions you targeted with ones you haven't touched.</p>
    </>
  );
}

// ── Where to show up ───────────────────────────────────────────────────

const th = 'px-3 py-3 font-bold first:pl-[22px] last:pr-[22px]';
const td = 'px-3 py-3 first:pl-[22px] last:pr-[22px]';

function SiteTable({ title, sub, head, rows }: { title: string; sub: React.ReactNode; head: string[]; rows: React.ReactNode[][] }) {
  return (
    <div className={`${card} !px-0 !pb-0 overflow-hidden`}>
      <div className="px-[22px]">
        <div className="text-[15px] font-semibold">{title} <span className="text-[13px] text-[#999] font-normal ml-1">{rows.length} {rows.length === 1 ? 'site' : 'sites'}</span></div>
        <div className="text-[13px] text-[#999] mt-0.5 mb-3">{sub}</div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[680px] border-collapse text-[13px] text-[#444]">
          <thead>
            <tr className="text-left text-[11px] text-[#9A9A9A] tracking-[0.05em] uppercase border-y border-[#F0F0F0]">
              {head.map(h => <th key={h} className={th}>{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((cells, i) => (
              <tr key={i} className="border-b border-[#F4F4F4] last:border-b-0 align-top">
                {cells.map((c, k) => <td key={k} className={`${td} ${k === 0 ? 'font-semibold text-[#1b1b1b]' : ''}`}>{c}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function sellerList(sellers: string[]): React.ReactNode {
  const shown = sellers.slice(0, 3).join(', ');
  const more = sellers.length - 3;
  return more > 0 ? <span title={sellers.join(', ')}>{shown} <span className="text-[#999]">+{more} more</span></span> : shown;
}

// One dot per persona: filled when that persona's own buyer questions found
// the site (measured), ringed when the research says they read it (suggested).
function PersonaDots({ pub, personas }: { pub: Publication; personas: Persona[] }) {
  const state = (id: string) => pub.foundByPersonaIds.includes(id) ? 'found' : pub.personaIds.includes(id) ? 'suggested' : 'none';
  const sr = personas.filter(p => state(p.id) !== 'none')
    .map(p => `${p.title}${state(p.id) === 'found' ? ' (found by their questions)' : ' (suggested)'}`).join(', ');
  return (
    <span className="flex gap-1 items-center" role="img" aria-label={sr ? `Reaches: ${sr}` : 'Reaches no persona'}>
      {personas.map(p => {
        const st = state(p.id);
        return <span key={p.id} title={`${p.title}: ${st === 'found' ? 'found by their questions' : st === 'suggested' ? 'suggested' : 'not suggested'}`}
          className={`w-[9px] h-[9px] rounded-full ${st === 'found' ? 'bg-[#2D6AE0]' : st === 'suggested' ? 'border-2 border-[#2D6AE0]' : 'bg-[#E6E6E6]'}`} />;
      })}
    </span>
  );
}

function PublicationsCard({ media, personas, slug, personaTitle }: {
  media: ActionsBrief['media']; personas: Persona[]; slug: string; personaTitle: (id: string) => string;
}) {
  const pubs = media.publications ?? [];
  const reached = new Set(pubs.flatMap(p => [...p.personaIds, ...p.foundByPersonaIds])).size;
  const found = pubs.filter(p => p.questions > 0).length;
  return (
    <div className={card}>
      <div className="text-[15px] font-semibold">Relevant publications<Tag>Suggested</Tag></div>
      <p className="text-[13px] text-[#999] mt-0.5 mb-3 leading-relaxed">
        Titles your buyers read, researched for your category, market and personas. Bought direct with each publisher:
        sponsored features, newsletters and events. Like ads, direct buys add no projected points.
      </p>
      {media.publicationsNote && <p className="text-[13px] text-[#8a6a2a] bg-[#FBF5E8] rounded-[10px] px-3.5 py-2.5 mt-0 mb-3">{media.publicationsNote}</p>}
      {pubs.length === 0 ? (
        !media.publicationsNote && <p className="text-[13px] text-[#999] m-0">No title passed our checks this run.</p>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-3 mb-4">
            {[['Titles', String(pubs.length)], ['Personas reached', `${reached} of ${personas.length}`], ["Found by buyers' questions", `${found} of ${pubs.length}`]].map(([k, v]) => (
              <div key={k} className="rounded-[10px] bg-[#F7F8FA] px-3.5 py-2.5">
                <div className="text-[11.5px] text-[#999] font-bold uppercase tracking-[0.05em]">{k}</div>
                <div className="text-[17px] font-bold text-[#1b1b1b] mt-0.5 tabular-nums">{v}</div>
              </div>
            ))}
          </div>
          <div className="overflow-x-auto -mx-[26px]">
            <table className="w-full min-w-[760px] border-collapse text-[13px] text-[#444]">
              <thead>
                <tr className="text-left text-[11px] text-[#9A9A9A] tracking-[0.05em] uppercase border-y border-[#F0F0F0]">
                  {['Publication', 'Reaches', 'Why it fits', 'Formats', 'In this run'].map(h => <th key={h} className={th}>{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {pubs.map(p => (
                  <tr key={p.domain} className="border-b border-[#F4F4F4] last:border-b-0 align-top">
                    <td className={td}>
                      <div className="font-semibold text-[#1b1b1b]">{p.name}</div>
                      <div className="text-[12px] text-[#999]">{[p.kind, p.language, p.market].filter(Boolean).join(' · ')}</div>
                      <a href={`https://${p.domain}/`} target="_blank" rel="noopener noreferrer" className="text-[12px] text-[#2D6AE0] hover:underline">{p.domain} ↗</a>
                    </td>
                    <td className={td}><PersonaDots pub={p} personas={personas} /></td>
                    <td className={td}>{p.why || '—'}</td>
                    <td className={td}>
                      {p.formats.length > 0 ? (
                        <>{p.formats.join(', ')}{p.advertiseUrl && <div><a href={p.advertiseUrl} target="_blank" rel="noopener noreferrer" className="text-[12px] text-[#2D6AE0] hover:underline">From their advertise page ↗</a></div>}</>
                      ) : <span className="text-[#999]">Ask the publisher</span>}
                    </td>
                    <td className={td}>
                      {p.questions > 0 || p.namedInAnswers > 0 ? (
                        <span>
                          {p.questions > 0 && <>Found by {p.questions} buyer {p.questions === 1 ? 'question' : 'questions'}</>}
                          {p.questions > 0 && p.namedInAnswers > 0 && ' · '}
                          {p.namedInAnswers > 0 && <>named in {p.namedInAnswers} {p.namedInAnswers === 1 ? 'answer' : 'answers'}</>}
                        </span>
                      ) : <span className="text-[#999]">Not found or named</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-[#999] mt-3">
            <span>Dots: {personas.map(p => p.title).join(' · ')}</span>
            <span className="flex items-center gap-1.5"><span className="w-[9px] h-[9px] rounded-full bg-[#2D6AE0]" aria-hidden="true" />found by their questions</span>
            <span className="flex items-center gap-1.5"><span className="w-[9px] h-[9px] rounded-full border-2 border-[#2D6AE0]" aria-hidden="true" />suggested</span>
          </div>
          <button type="button" onClick={() => downloadCsv(`${slug}-publications.csv`, buildPublicationsCsv(pubs, personaTitle))}
            className="mt-3 bg-white border border-[#DADADA] text-[#444] rounded-[10px] px-4 py-2.5 text-[13.5px] font-semibold cursor-pointer hover:bg-[#F8F8F8] print:hidden">Export publications</button>
        </>
      )}
    </div>
  );
}

function WhereView({ brief, brand, personas, personaTitle }: { brief: ActionsBrief; brand: string; personas: Persona[]; personaTitle: (id: string) => string }) {
  const media = brief.media;
  if (!media.available) {
    // Reports from before ads.txt, outside Singapore.
    return <div className={`${card} text-[13.5px] text-[#999]`}>{media.note ?? "There's no media plan for this report."}</div>;
  }
  const slug = brand.toLowerCase().replace(/\s+/g, '-');
  const programmatic = media.programmatic ?? [];
  const direct = media.notProgrammatic ?? [];
  const unchecked = media.unchecked ?? [];
  const foundBy = (ids: string[]) => ids.map(personaTitle).join(', ') || '—';
  return (
    <>
      <p className="text-[13.5px] text-[#666] leading-relaxed mt-0 mb-4">
        Sites buyers' own questions found that sell ad space programmatically: a starting list for contextual and PMP
        buys. Ads don't change what AI assistants say, so they add no projected points.
      </p>
      {media.inventoryNote && (
        <div className="rounded-[12px] border border-[#ECECEC] bg-[#FAFAFA] px-4 py-3 mb-4 text-[13px] text-[#666] leading-relaxed">
          <Tag>Limited markets</Tag> <span className="ml-1">{media.inventoryNote}</span>
        </div>
      )}
      {media.sites.length > 0 && (
        <SiteTable
          title="In our ad inventory"
          sub={<>Formats, rates and volume from our DSP inventory{media.inventoryAsOf && <>, as of {media.inventoryAsOf}</>}.</>}
          head={['Site', 'Found by questions from', 'Questions', 'Formats', 'CPM (USD)', 'Bid requests']}
          rows={media.sites.map(s => [s.domain, foundBy(s.personaIds), s.questions, s.formats.join(', '),
            `${s.cpmMin.toFixed(2)}–${s.cpmMax.toFixed(2)}`, millions(s.bidRequests)])}
        />
      )}
      {programmatic.length > 0 && (
        <SiteTable
          title="Sold programmatically"
          sub="Each site's ads.txt, the public list of ad exchanges allowed to sell its space, names these sellers. Rates aren't in our inventory for these sites."
          head={['Site', 'Found by questions from', 'Questions', 'Sold through']}
          rows={programmatic.map(s => [s.domain, foundBy(s.personaIds), s.questions, sellerList(s.sellers)])}
        />
      )}
      {media.sites.length === 0 && programmatic.length === 0 && (
        <div className={`${card} text-[13.5px] text-[#999]`}>{media.note ?? "None of the sites buyers' questions found sell ads programmatically."}</div>
      )}
      {direct.length + unchecked.length > 0 && (
        // One line by default: these sites have nothing to buy programmatically.
        // The full list is here and in Export sites.
        <details className="text-[13px] text-[#999] mt-0 mb-4">
          <summary className="cursor-pointer hover:text-[#666]">
            {[direct.length > 0 && `${direct.length} more ${direct.length === 1 ? "site isn't" : "sites aren't"} sold programmatically`,
              unchecked.length > 0 && `${unchecked.length} couldn't be checked`].filter(Boolean).join(' · ')}
          </summary>
          {direct.length > 0 && <p className="mt-2 mb-1">No ads.txt, so buy direct or reach them through the GEO actions: {direct.join(', ')}.</p>}
          {unchecked.length > 0 && <p className="mt-1 mb-0">The site blocked our check: {unchecked.join(', ')}.</p>}
        </details>
      )}
      {brief.topics.length > 0 && (
        <div className={card}>
          <div className="text-[15px] font-semibold mb-3">Contextual topics<Tag>Suggested</Tag></div>
          <div className="flex flex-col gap-2.5">
            {brief.topics.map(t => (
              <div key={t.personaId} className="grid grid-cols-1 sm:grid-cols-[180px_1fr] gap-2 text-[13px]">
                <span className="text-[#555] font-semibold">{personaTitle(t.personaId)}</span>
                <span className="flex flex-wrap gap-1.5">{t.topics.map(w => <span key={w} className="bg-[#F4F6FA] text-[#444] rounded-full px-2.5 py-[3px]">{w}</span>)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      {media.publications !== undefined && <PublicationsCard media={media} personas={personas} slug={slug} personaTitle={personaTitle} />}
      <div className="flex gap-2.5 flex-wrap print:hidden">
        {media.sites.length + programmatic.length + direct.length + unchecked.length > 0 && (
          <button type="button" onClick={() => downloadCsv(`${slug}-media-sites.csv`, buildSitesCsv(media, personaTitle))}
            className="bg-white border border-[#DADADA] text-[#444] rounded-[10px] px-4 py-2.5 text-[13.5px] font-semibold cursor-pointer hover:bg-[#F8F8F8]">Export sites</button>
        )}
        {brief.topics.length > 0 && (
          <button type="button" onClick={() => downloadCsv(`${slug}-contextual-topics.csv`, buildTopicsCsv(brief.topics, personaTitle))}
            className="bg-white border border-[#DADADA] text-[#444] rounded-[10px] px-4 py-2.5 text-[13.5px] font-semibold cursor-pointer hover:bg-[#F8F8F8]">Export topics</button>
        )}
      </div>
    </>
  );
}

// ── Tab ────────────────────────────────────────────────────────────────

export function ActionsTab({ brief, brand, personas }: { brief?: ActionsBrief | null; brand: string; personas: Persona[] }) {
  const [view, setView] = useState<ViewId>('summary');
  if (!brief) {
    return <div className={`${card} text-[13.5px] text-[#999]`}>Actions aren't available for this report.</div>;
  }
  const titles = Object.fromEntries(personas.map(p => [p.id, p.title]));
  const personaTitle = (id: string) => titles[id] ?? id;
  const openGap = (id: string) => {
    setView('gaps');
    // After the Gaps view renders.
    setTimeout(() => {
      const el = document.getElementById(`gap-${id}`);
      el?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
      el?.focus({ preventScroll: true });
    }, 50);
  };
  // Every view stays mounted and prints, like the report's tabs.
  const panel = (id: ViewId, title: string, children: React.ReactNode) => (
    <section aria-label={title} className={view === id ? '' : 'hidden print:block'}>
      <h4 className="hidden print:block text-[16px] font-bold mb-3">{title}</h4>
      {children}
    </section>
  );
  return (
    <div>
      <nav aria-label="Actions sections" className="flex gap-1.5 flex-wrap mb-5 print:hidden">
        {VIEWS.map(v => (
          <button key={v.id} type="button" onClick={() => setView(v.id)} aria-current={view === v.id ? 'page' : undefined}
            className={`rounded-full px-3.5 py-1.5 text-[13px] font-semibold border cursor-pointer ${view === v.id ? 'bg-[#2D6AE0] text-white border-[#2D6AE0]' : 'bg-white text-[#555] border-[#DADADA] hover:bg-[#F8F8F8]'}`}>
            {v.label}
          </button>
        ))}
      </nav>
      {panel('summary', 'Summary', <SummaryView brief={brief} onGap={openGap} onView={setView} />)}
      {panel('gaps', 'Gaps', brief.gaps.length === 0
        ? <div className={`${card} text-[13.5px] text-[#999]`}>No brand beats you on any question, and no persona hears you described negatively, so there's no gap to close.</div>
        : brief.gaps.map((g, i) => <GapCard key={g.id} gap={g} n={i + 1} brand={brand} />))}
      {panel('plan', 'Plan', <PlanView brief={brief} onGap={openGap} />)}
      {panel('where', 'Where to show up', <WhereView brief={brief} brand={brand} personas={personas} personaTitle={personaTitle} />)}
    </div>
  );
}
