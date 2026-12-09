import { describe, it, expect, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { Results } from './Results';
import { reportFileName } from '../reportFileName';
import { NOT_LISTED, groupUnlisted, topProducts } from '../products';
import type { Persona, PersonaResult, Product, Overview, Sources, ScoreComponent, ScoreDetail, CompetitorDiagnosis, RadarCategory, ActionsBrief, Gap } from '../types';

const PERSONA: Persona = {
  id: 'p1',
  title: 'Test Persona',
  desc: 'desc',
  role: 'role',
  pains: 'pains',
  criteria: 'criteria',
  selected: true,
  expanded: false,
  initials: 'TP',
};

const RESULT: PersonaResult = {
  prompt: 'What should I buy?',
  mentioned: true,
  sentiment: 'Positive',
  vis: 85,
  rank: 1,
  quote: 'Acme is great',
  parts: [{ text: 'Acme is great', kind: 'brand' }],
  exchanges: [
    {
      prompt: 'What should I buy?',
      mentioned: true,
      sentiment: 'Positive',
      rank: 1,
      vis: 85,
      quote: 'Acme is great',
      parts: [{ text: 'Acme is great', kind: 'brand' }],
    },
  ],
  opportunity: 'Defend',
};

const OVERVIEW: Overview = {
  visibilityScore: 70,
  mentioned: 1,
  total: 1,
  mentionRate: 1,
  avgSentiment: 'Positive',
  topCompetitor: 'Rival Co',
  failedCount: 0,
};

const PRODUCTS: Product[] = [
  { name: 'Acme', count: 1, share: 100, isBrand: true },
];

const SOURCES: Sources = {
  citations: [],
  publishers: [],
  communities: [],
  sourceIntel: [],
};

const SCORE_BREAKDOWN: ScoreComponent[] = [
  { name: 'Presence', score: 100, note: 'Mentioned in 1 of 1 queries' },
  { name: 'Share of Voice', score: 100, note: '100% of all product mentions' },
  { name: 'Recommendation Strength', score: 85, note: 'Average visibility score of 85' },
  { name: 'Ranking', score: 100, note: 'Average position #1' },
  { name: 'Sentiment', score: 100, note: '1 positive · 0 neutral · 0 negative' },
  { name: 'Source Authority', score: 0, note: 'Named in 0 of 0 researched sources' },
];

const EMPTY_DIAGNOSIS: CompetitorDiagnosis = { rivalWins: [], brandWins: [], gaps: [] };

function baseProps(overrides: Partial<React.ComponentProps<typeof Results>> = {}) {
  return {
    brand: 'Acme',
    industry: 'Widgets',
    personas: [PERSONA],
    competitors: [],
    results: { p1: RESULT },
    overview: OVERVIEW,
    products: PRODUCTS,
    sources: SOURCES,
    scoreBreakdown: SCORE_BREAKDOWN,
    competitorDiagnosis: EMPTY_DIAGNOSIS,
    radar: [] as RadarCategory[],
    onGoHome: () => {},
    ...overrides,
  };
}

// Long radar labels wrap onto several <tspan> lines, so match the whole <text> element.
const radarLabel = (name: string) =>
  screen.getByText((_, el) => el?.tagName.toLowerCase() === 'text' && (el.textContent ?? '').replace(/\s+/g, '') === name.replace(/\s+/g, ''));

describe('Results — when the recommendations are left out', () => {
  it('says why, and shows nothing when everything came back', () => {
    const { unmount } = render(<Results {...baseProps({ insightsNote: 'The recommendations took too long this run.' })} />);
    expect(screen.getByRole('status')).toHaveTextContent('took too long');
    unmount();
    render(<Results {...baseProps()} />);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});

describe('Results — radar chart (dynamic dimensions)', () => {
  it('renders an empty state instead of a chart when radar has no data', () => {
    render(<Results {...baseProps({ radar: [] })} />);
    expect(screen.getByText(/not enough data yet to compute brand strength/i)).toBeInTheDocument();
  });

  it('renders exactly the dimension names/count the backend sent — 3 dimensions, none of them hardcoded SaaS labels', () => {
    const radar: RadarCategory[] = [
      { name: 'Ingredient Transparency', score: 80 },
      { name: 'Packaging Sustainability', score: 40 },
      { name: 'Dermatologist Endorsement', score: 60 },
    ];
    render(<Results {...baseProps({ radar })} />);
    expect(radarLabel('Ingredient Transparency')).toBeInTheDocument();
    expect(radarLabel('Packaging Sustainability')).toBeInTheDocument();
    expect(radarLabel('Dermatologist Endorsement')).toBeInTheDocument();
    // None of the old hardcoded fixed-axis labels should ever appear.
    expect(screen.queryByText('Technical')).not.toBeInTheDocument();
    expect(screen.queryByText('Enterprise')).not.toBeInTheDocument();
  });

  it('renders correctly for a much larger dimension count (8) — no fixed axis-count assumption', () => {
    const radar: RadarCategory[] = Array.from({ length: 8 }, (_, i) => ({ name: `Dimension ${i + 1}`, score: 50 }));
    render(<Results {...baseProps({ radar })} />);
    for (const d of radar) {
      expect(screen.getByText(d.name)).toBeInTheDocument();
    }
  });
});

describe('Results — competitor diagnosis fail-open behavior', () => {
  it('shows a "not enough data" message when all three arrays are empty, not a crash or blank section', () => {
    render(<Results {...baseProps({ competitorDiagnosis: EMPTY_DIAGNOSIS })} />);
    expect(screen.getByText(/not enough data yet for this report/i)).toBeInTheDocument();
  });

  it('renders real rival/brand/gap themes when present', () => {
    const diagnosis: CompetitorDiagnosis = {
      rivalWins: ['Enterprise integrations'],
      brandWins: ['Ease of use'],
      gaps: ['Procurement-framed queries'],
    };
    render(<Results {...baseProps({ competitorDiagnosis: diagnosis })} />);
    expect(screen.getByText('Enterprise integrations')).toBeInTheDocument();
    expect(screen.getByText('Ease of use')).toBeInTheDocument();
    // The top gap also surfaces as the "Biggest Opportunity" summary card,
    // so it legitimately appears twice.
    expect(screen.getAllByText('Procurement-framed queries').length).toBeGreaterThanOrEqual(1);
  });
});

const GAP: Gap = {
  id: 'g1', personaId: 'p1', persona: 'Test Persona', label: 'Evenings out',
  statement: 'Couples are sent to Rival for late evenings.', generated: true, credited: ['rooftop bar'],
  answers: 9, brandAnswers: 1, leader: 'Rival', leaderAnswers: 7,
  competitors: [{ name: 'Rival', answers: 7 }, { name: 'Other', answers: 3 }],
  evidence: { prompt: 'Where can we go at night?', parts: [{ text: 'Rival', kind: 'competitor', name: 'Rival' }, { text: ' has a rooftop bar.', kind: 'normal' }] },
  targets: [{ domain: 'timeout.com', url: 'https://timeout.com/x', link: 'https://timeout.com/x#:~:text=Rival', title: 'Romantic things to do',
    passage: 'Book a table at Rival.', reach: 2, surfacedByPersona: true, origin: 'independent' }],
  questions: [{ prompt: 'Where can we go at night?', answers: 3, leaderAnswers: 3, brandAnswers: 0 },
    { prompt: 'Somewhere quiet after dinner?', answers: 3, leaderAnswers: 2, brandAnswers: 1 }],
  pageTopic: 'Late-night rooftop bars for couples',
  worthLow: 4, worthHigh: 7,
};

const BRIEF: ActionsBrief = {
  score: 40, projectedLow: 44, projectedHigh: 47, assumedRank: 2, assumedSentiment: 'Positive',
  gaps: [GAP], strongest: [],
  actions: [
    { id: 'g1-aeo', channel: 'AEO', title: 'Publish a page on: Late-night rooftop bars for couples', gapId: 'g1' },
    { id: 'g1-geo1', channel: 'GEO', title: 'Get named on timeout.com: Romantic things to do', gapId: 'g1', url: 'https://timeout.com/x#:~:text=Rival' },
  ],
  media: { available: true, sites: [], programmatic: [], notProgrammatic: [], unchecked: [],
    inventoryNote: 'Formats, rates and volume come from our ad inventory, which covers Singapore only for now.' },
  verdict: 'A competitor is named more often than you with Test Persona.', verdictGenerated: false, topics: [],
};

describe('Results — Actions', () => {
  it('says so when a report has no Actions brief', () => {
    render(<Results {...baseProps()} />);
    expect(screen.getByText(/actions aren't available for this report/i)).toBeInTheDocument();
  });

  it('labels only generated text as an AI summary', () => {
    render(<Results {...baseProps({ actions: BRIEF })} />);
    expect(screen.getByText(BRIEF.verdict)).toBeInTheDocument();
    // The verdict is the plain fallback; the gap statement was generated.
    expect(screen.getAllByText('AI summary')).toHaveLength(1);
    expect(screen.getByText(GAP.statement)).toBeInTheDocument();
  });

  it('quotes the evidence answer, credited phrases and the target page', () => {
    render(<Results {...baseProps({ actions: BRIEF })} />);
    expect(screen.getByText('“Where can we go at night?”')).toBeInTheDocument();
    expect(screen.getByText('rooftop bar')).toBeInTheDocument();
    expect(screen.getByText('“Book a table at Rival.”')).toBeInTheDocument();
    const links = screen.getAllByRole('link', { name: /open page/i });
    expect(links.every(a => a.getAttribute('href') === GAP.targets[0].link && a.getAttribute('rel')?.includes('noopener'))).toBe(true);
    expect(screen.getByRole('img', { name: 'Named in answers to Test Persona: Rival 7 of 9 answers, Other 3 of 9 answers, Acme 1 of 9 answers' })).toBeInTheDocument();
  });

  it('explains how an AEO page topic was chosen, from the measured questions', () => {
    render(<Results {...baseProps({ actions: BRIEF })} />);
    const [toggle] = screen.getAllByRole('button', { name: /Publish a page on: Late-night rooftop bars.*How we chose this/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('“Somewhere quiet after dinner?”')).toBeInTheDocument();
    expect(screen.getByText('Rival 2/3 · you 1/3')).toBeInTheDocument();
    expect(screen.getByText(/AI wrote the topic from these questions/)).toBeInTheDocument();
  });

  it('says so when no suggested topic passed, and tags none', () => {
    const plain = { ...GAP, pageTopic: null, generated: false };
    const brief = { ...BRIEF, gaps: [plain], actions: [{ ...BRIEF.actions[0], title: 'Publish a page covering the 2 questions Rival wins' }] };
    render(<Results {...baseProps({ actions: brief })} />);
    expect(screen.queryByText('Suggested')).not.toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: /covering the 2 questions Rival wins/ })[0]);
    expect(screen.getByText(/No suggested topic passed our checks/)).toBeInTheDocument();
  });

  it('shows a tone gap with its negative answers, and no target pages', () => {
    const tone: Gap = { ...GAP, id: 'g2', kind: 'tone', label: 'Student pricing', leader: '', leaderAnswers: 0, competitors: [],
      answers: 6, brandAnswers: 6, negativeAnswers: 2, credited: ['pricey for students'], targets: [], pageTopic: null,
      statement: 'AI calls you pricey for students.',
      questions: [{ prompt: 'Cheapest PDF editor for a student?', answers: 3, leaderAnswers: 0, brandAnswers: 3, negativeAnswers: 2 }] };
    render(<Results {...baseProps({ actions: { ...BRIEF, gaps: [GAP, tone], actions: [] } })} />);
    expect(screen.getByText(/Gap 2 · Test Persona · Negative tone/)).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Answers to Test Persona that name you: 2 negative, 4 positive or neutral' })).toBeInTheDocument();
    expect(screen.getByText(/The answers criticise you for/)).toBeInTheDocument();
    expect(screen.getAllByText(/Pages that name/)).toHaveLength(1); // the named-instead gap only
    // The persona table sums both gaps behind one link.
    expect(screen.getByRole('button', { name: /Gaps \+8–14 pts · negative tone/ })).toBeInTheDocument();
  });

  it('opens the gap an action closes', () => {
    render(<Results {...baseProps({ actions: BRIEF })} />);
    fireEvent.click(screen.getAllByRole('button', { name: /^evenings out/i })[0]);
    expect(screen.getByRole('button', { name: 'Gaps' })).toHaveAttribute('aria-current', 'page');
  });

  it('lists a page several gaps target once, closing each of them', () => {
    const g2 = { ...GAP, id: 'g2', personaId: 'p2', label: 'Quiet dinners' };
    const page = { ...BRIEF.actions[1], gapIds: ['g1', 'g2'] };
    render(<Results {...baseProps({ actions: { ...BRIEF, gaps: [GAP, g2], actions: [page] } })} />);
    expect(screen.getAllByText('Get named on timeout.com: Romantic things to do')).toHaveLength(2); // Summary + Plan
    expect(screen.getAllByRole('button', { name: 'Evenings out' })).toHaveLength(2);
    expect(screen.getAllByRole('button', { name: 'Quiet dinners →' })).toHaveLength(2);
  });

  it('notes limited markets for rates, and lists inventory and ads.txt sites', () => {
    const { unmount } = render(<Results {...baseProps({ actions: BRIEF })} />);
    expect(screen.getByText(/covers Singapore only for now/)).toBeInTheDocument();
    expect(screen.getByText('Limited markets')).toBeInTheDocument();
    unmount();
    const media = { available: true, inventoryAsOf: '2026-10-28', notProgrammatic: ['forum.example'], unchecked: ['blocked.example'],
      programmatic: [{ domain: 'runblog.example', questions: 1, personaIds: ['p1'], sellers: ['Mediavine', 'Google', 'Magnite', 'PubMatic', 'OpenX'] }],
      sites: [{ domain: 'asiaone.com', questions: 2, personaIds: ['p1'], formats: ['Banner'], cpmMin: 0.42, cpmMax: 0.84, bidRequests: 30_500_000 }] };
    render(<Results {...baseProps({ actions: { ...BRIEF, gaps: [{ ...GAP, pageTopic: null }], media, topics: [{ personaId: 'p1', topics: ['date night ideas'] }] } })} />);
    expect(screen.getByRole('cell', { name: 'asiaone.com' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: '0.42–0.84' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: '31M' })).toBeInTheDocument();
    expect(screen.getByText(/as of 2026-10-28/)).toBeInTheDocument();
    // Sold programmatically per ads.txt: sellers, no rates.
    expect(screen.getByRole('cell', { name: 'runblog.example' })).toBeInTheDocument();
    expect(screen.getByText('Mediavine, Google, Magnite')).toBeInTheDocument();
    expect(screen.getByText('+2 more')).toBeInTheDocument();
    expect(screen.getByText("1 more site isn't sold programmatically · 1 couldn't be checked")).toBeInTheDocument();
    expect(screen.getByText(/reach them through the GEO actions: forum.example/)).toBeInTheDocument();
    expect(screen.getByText(/blocked our check: blocked.example/)).toBeInTheDocument();
    expect(screen.getByText('date night ideas')).toBeInTheDocument();
    expect(screen.getByText('Suggested')).toBeInTheDocument();
  });

  it('lists relevant publications, keeping suggested and measured apart', () => {
    const pubs = [
      { name: 'TTG Asia', domain: 'ttgasia.com', kind: 'Trade', language: 'English', market: 'Asia', why: 'Read by venue buyers.',
        personaIds: ['p1'], foundByPersonaIds: [], questions: 0, namedInAnswers: 2, formats: ['Newsletter', 'Events'],
        advertiseUrl: 'https://ttgasia.com/media-kit' },
      { name: 'Quiet Mag', domain: 'quiet.example', kind: 'Consumer', language: 'English', market: 'Singapore', why: '',
        personaIds: [], foundByPersonaIds: ['p1'], questions: 1, namedInAnswers: 0, formats: [] },
    ];
    render(<Results {...baseProps({ actions: { ...BRIEF, media: { ...BRIEF.media, publications: pubs, publicationsNote: null } } })} />);
    expect(screen.getByText('Relevant publications')).toBeInTheDocument();
    expect(screen.getByText('Newsletter, Events')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /From their advertise page/ })).toHaveAttribute('href', 'https://ttgasia.com/media-kit');
    expect(screen.getByText('Ask the publisher')).toBeInTheDocument(); // no page read: never guessed
    expect(screen.getByText('named in 2 answers')).toBeInTheDocument();
    expect(screen.getByText('Found by 1 buyer question')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Reaches: Test Persona (suggested)' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Reaches: Test Persona (found by their questions)' })).toBeInTheDocument();
  });

  it('says why there are no publications, and shows none for older reports', () => {
    const { unmount } = render(<Results {...baseProps({ actions: { ...BRIEF, media: { ...BRIEF.media, publications: [], publicationsNote: "Publications couldn't be researched this run." } } })} />);
    expect(screen.getByText("Publications couldn't be researched this run.")).toBeInTheDocument();
    unmount();
    render(<Results {...baseProps({ actions: BRIEF })} />);
    expect(screen.queryByText('Relevant publications')).not.toBeInTheDocument();
  });

  it('names the PDF brand, country, date', () => {
    const on = new Date(2026, 11, 9);
    expect(reportFileName('Resorts World Sentosa', 'Singapore', on)).toBe('Resorts_World_Sentosa_Singapore_120926_kiko_visibility_report');
    expect(reportFileName('Hermès & Co.', '', on)).toBe('Hermes_Co_120926_kiko_visibility_report');
  });

  it('prints a KIKO report from the same figures the screen shows', () => {
    render(<Results {...baseProps({ market: 'Singapore', actions: BRIEF })} />);
    expect(document.querySelector('.print-report')).toBeNull(); // only while printing
    act(() => { window.dispatchEvent(new Event('beforeprint')); });
    const report = document.querySelector('.print-report') as HTMLElement;
    expect(report).not.toBeNull();
    expect(report.parentElement).toBe(document.body); // outside #root, which print hides
    expect(report.textContent).toContain('Acme · Widgets · Singapore');
    expect(report.textContent).toContain('Competitive leaderboard');
    expect(report.textContent).toContain('100%'); // share arrives as a whole percent, printed as-is
    expect(report.textContent).not.toContain('10000%');
    expect(report.textContent).toContain('Visibility heatmap');
    expect(report.textContent).toContain(`Worth +${GAP.worthLow} to +${GAP.worthHigh} points.`);
    expect(document.title).toMatch(/^Acme_Singapore_\d{6}_kiko_visibility_report$/);
    act(() => { window.dispatchEvent(new Event('afterprint')); });
    expect(document.querySelector('.print-report')).toBeNull();
    expect(document.title).not.toContain('kiko_visibility_report');
  });

  it('feeds the Biggest Opportunity card from the top gap', () => {
    render(<Results {...baseProps({ actions: BRIEF })} />);
    expect(screen.getByText(/Evenings out: Rival leads, worth \+4 to \+7 pts/)).toBeInTheDocument();
  });
});

describe('Results — score breakdown', () => {
  it('renders every score component with its name, score, and note', () => {
    render(<Results {...baseProps()} />);
    expect(screen.getByText('Source Authority')).toBeInTheDocument();
    expect(screen.getByText('Named in 0 of 0 researched sources')).toBeInTheDocument();
  });
});

describe('Results — Share of Voice (post-fix values)', () => {
  it('renders the share value the backend sent as-is, without re-normalizing it client-side', () => {
    const products: Product[] = [
      { name: 'Acme', count: 4, share: 50, isBrand: true },
      { name: 'Rival', count: 4, share: 50, isBrand: false },
    ];
    render(<Results {...baseProps({ products })} />);
    // Two 50% shares appear (Share of Voice legend + Products mentioned bar) —
    // the point is 50 shows up verbatim, not some client-recomputed value.
    expect(screen.getAllByText('50%').length).toBeGreaterThan(0);
  });
});

describe('Results — per-persona standing', () => {
  it.each([['Defend', 'Leading'], ['Grow', 'Competitive'], ['High', 'Room to grow'], ['Critical Gap', 'Not named']] as const)(
    'shows "%s" as "%s", never as a bare grade', (opportunity, label) => {
      const result: PersonaResult = { ...RESULT, opportunity };
      render(<Results {...baseProps({ results: { p1: result } })} />);
      // Once in the Persona table, once on the Prompts accordion (both mounted for print).
      expect(screen.getAllByText(label).length).toBeGreaterThanOrEqual(2);
    });

  it('counts each persona row from its answers: named, usual place, tone, who is named most', () => {
    const sample = (mentioned: boolean, rank: number | null, sentiment: 'Positive' | 'Neutral' | 'Negative', names: string[]) =>
      ({ mentioned, rank, sentiment, vis: 0, names });
    const result: PersonaResult = {
      ...RESULT, vis: 16, opportunity: 'High',
      exchanges: [{ ...RESULT.exchanges[0], samples: [
        sample(true, 2, 'Negative', ['Rival', 'Acme']), sample(true, 3, 'Neutral', ['Rival', 'Other', 'Acme']),
        sample(false, null, 'Neutral', ['Rival']), sample(false, null, 'Neutral', ['Other']),
      ] }],
    };
    render(<Results {...baseProps({ results: { p1: result }, actions: { ...BRIEF, gaps: [{ ...GAP, personaId: 'p1' }] } })} />);
    expect(screen.getByTitle('Named in 2 of 4 answers')).toHaveTextContent('2 / 4');
    expect(screen.getByText('#3')).toBeInTheDocument(); // median of #2 and #3, rounded up
    expect(screen.getByRole('img', { name: '0 positive, 1 neutral, 1 negative' })).toBeInTheDocument();
    expect(screen.getByTitle('Rival: 3 of 4 answers')).toHaveTextContent('Rival 3/4');
    fireEvent.click(screen.getByRole('button', { name: /gap \+4–7 pts/i }));
    expect(screen.getByRole('button', { name: 'Actions' })).toHaveAttribute('aria-current', 'page');
  });

  it('says tied when a rival is named as often as you', () => {
    const sample = (names: string[]) => ({ mentioned: names.includes('Acme'), rank: 1, sentiment: 'Positive' as const, vis: 100, names });
    const result: PersonaResult = { ...RESULT, exchanges: [{ ...RESULT.exchanges[0], samples: [sample(['Acme', 'Rival']), sample(['Rival']), sample(['Acme'])] }] };
    render(<Results {...baseProps({ results: { p1: result } })} />);
    expect(screen.getByTitle('Rival: 2 of 3 answers')).toHaveTextContent('Tied: Rival');
  });
});

describe('Results — sources (measured, buyer-found)', () => {
  const source = {
    domain: 'forum.example',
    url: 'https://forum.example/t/family-cruise',
    category: 'COMMUNITY',
    influence: 'High reach · 2 of 3 buyer questions',
    cited: 2,
    keywords: ['family cruise'],
    personas: ['Test Persona'],
    competitors: ['Rival Co'],
    visibility: 'Not visible' as const,
    mentions: 0,
    evidence: '',
    competitorMentions: { 'Rival Co': 3 },
    gap: 'competitor-owned' as const,
  };

  it('shows the gap, rival counts, page count and coverage note, not "cited across AI responses"', () => {
    const sources: Sources = { ...SOURCES, sourceIntel: [source], coverageNote: 'Only 1 independent sources came back.', queries: [] };
    render(<Results {...baseProps({ sources })} />);
    expect(screen.getAllByText('Rivals named here').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Rival Co (3)')).toBeInTheDocument();
    expect(screen.getByText('Only 1 independent sources came back.')).toBeInTheDocument();
    expect(screen.queryByText(/across AI responses/)).not.toBeInTheDocument();
  });

  it('tags vendor-written pages, and only those', () => {
    const vendor = { ...source, domain: 'vendor.example', origin: 'vendor' as const };
    const sources: Sources = { ...SOURCES, sourceIntel: [source, vendor], queries: [] };
    render(<Results {...baseProps({ sources })} />);
    expect(screen.getAllByText('Vendor article')).toHaveLength(1);
  });

  it('quotes the evidence passage when the brand is named on the page', () => {
    const visible = { ...source, visibility: 'Visible' as const, mentions: 3, gap: null, evidence: 'We loved Acme for the kids.' };
    render(<Results {...baseProps({ sources: { ...SOURCES, sourceIntel: [visible] } })} />);
    expect(screen.getByText('"We loved Acme for the kids."')).toBeInTheDocument();
  });
});

describe('Results — failures are counted in their own units', () => {
  it('reports failed personas and failed questions separately', () => {
    render(<Results {...baseProps({ overview: { ...OVERVIEW, failedCount: 1, failedPrompts: 2 } })} />);
    expect(screen.getByText(/1 persona failed to run and 2 questions couldn't be answered/)).toBeInTheDocument();
  });
});

describe('Results — source links and unreadable pages', () => {
  const base = {
    domain: 'blog.example',
    url: 'https://blog.example/post',
    category: 'PUBLISHER',
    influence: 'High reach · 2 of 3 buyer questions',
    cited: 1,
    keywords: [],
    personas: [],
    competitors: [],
  };

  it('links to the mention when the backend sends a deep link', () => {
    const s = { ...base, visibility: 'Visible' as const, mentions: 2, link: 'https://blog.example/post#:~:text=Acme' };
    render(<Results {...baseProps({ sources: { ...SOURCES, sourceIntel: [s] } })} />);
    const domainLinks = screen.getAllByText('blog.example').map(el => el.closest('a')).filter(Boolean);
    expect(domainLinks[0]).toHaveAttribute('href', s.link);
    expect(screen.getByText('Open page at the mention →')).toHaveAttribute('href', s.link);
  });

  it('says a blocked page couldn\'t be checked instead of calling it a gap', () => {
    const s = { ...base, visibility: "Couldn't verify" as const, gap: null };
    render(<Results {...baseProps({ sources: { ...SOURCES, sourceIntel: [s] } })} />);
    expect(screen.getAllByText("Couldn't verify").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/blocks automated reading/)).toBeInTheDocument();
    // Only the column label, never the gap badge.
    expect(screen.getAllByText('Rivals named here')).toHaveLength(1);
  });

  it('still renders a visibility value it does not know', () => {
    const s = { ...base, visibility: 'Something new' as unknown as 'Visible' };
    render(<Results {...baseProps({ sources: { ...SOURCES, sourceIntel: [s] } })} />);
    expect(screen.getAllByText('Something new').length).toBeGreaterThanOrEqual(1);
  });
});

describe('Results — sources read from a saved copy', () => {
  it('shows the copy date so a stale read is never presented as live', () => {
    const s = {
      domain: 'blocked.example', url: 'https://blocked.example/p', category: 'REVIEW', influence: '', cited: 1,
      keywords: [], personas: [], competitors: [], visibility: 'Visible' as const, mentions: 4, readFromCopy: '2026-06-20',
    };
    render(<Results {...baseProps({ sources: { ...SOURCES, sourceIntel: [s] } })} />);
    expect(screen.getByText(/Read from a saved copy of this page \(20 Jun 2026\)/)).toBeInTheDocument();
  });
});

describe('Results — rival wins column', () => {
  it('is titled for all rivals, not just the top competitor', () => {
    const diagnosis = { rivalWins: ['Carnival matches you on free water slides'], brandWins: [], gaps: [] };
    render(<Results {...baseProps({ competitorDiagnosis: diagnosis })} />);
    expect(screen.getByText('Where rivals beat you')).toBeInTheDocument();
    expect(screen.queryByText(/Rival Co wins on/)).not.toBeInTheDocument();
  });
});


describe('answers per prompt and brands outside the list', () => {
  it('keeps the brand in the chart and groups the rest', () => {
    const products: Product[] = [
      { name: 'Saucony', count: 9, share: 30, listed: false },
      { name: 'Brooks', count: 8, share: 27, listed: false },
      { name: 'Hoka', count: 6, share: 20 },
      { name: 'Puma', count: 4, share: 13, listed: false },
      { name: 'Acme', count: 3, share: 10, isBrand: true },
    ];
    const top = topProducts(products, 3);
    expect(top.map(p => p.name)).toEqual(['Saucony', 'Brooks', 'Acme', 'Other brands']);
    expect(top[3].count).toBe(10);
    expect(topProducts(products, 3, false).map(p => p.name)).not.toContain('Other brands');
  });

  it('says how many answers to a prompt named the brand', () => {
    const sample = (mentioned: boolean) => ({ mentioned, sentiment: 'Positive' as const, rank: mentioned ? 1 : null, vis: 0, names: [] });
    const result = { ...RESULT, exchanges: [{ ...RESULT.exchanges[0], samples: [sample(true), sample(false), sample(true)] }] };
    render(<Results {...baseProps({ results: { p1: result } })} />);
    expect(screen.getByText(/named in 2 of 3 answers/)).toBeInTheDocument();
  });
});

describe('Results — every answer to a prompt can be read', () => {
  const sample = (mentioned: boolean) => ({ mentioned, sentiment: 'Positive' as const, rank: mentioned ? 1 : null, vis: mentioned ? 100 : 0, names: [] });
  const result = { ...RESULT, exchanges: [{ ...RESULT.exchanges[0], samples: [sample(true), sample(false), sample(true)] }] };

  it('shows the first answer, and loads another when picked', async () => {
    const spy = vi.fn().mockResolvedValue([
      { prompt: 'What should I buy?', answers: [
        { mentioned: true, parts: [{ text: 'Acme is great', kind: 'brand' }] },
        { mentioned: false, parts: [{ text: 'Try Rival instead.', kind: 'normal' }] },
        { mentioned: true, parts: [{ text: 'Acme again', kind: 'brand' }] },
      ] },
    ]);
    render(<Results {...baseProps({ results: { p1: result }, fetchAnswers: spy })} />);
    expect(screen.getAllByText('Acme is great').length).toBeGreaterThanOrEqual(1);
    fireEvent.click(screen.getByRole('button', { name: /Answer 2/ }));
    expect(spy).toHaveBeenCalledWith('p1');
    expect(await screen.findByText('Try Rival instead.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Answer 2/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText(/Not mentioned · Visibility 0\/100/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Answer 3/ }));
    expect(spy).toHaveBeenCalledTimes(1); // loaded once per persona
    expect(await screen.findByText('Acme again')).toBeInTheDocument();
  });

  it("says so when an answer can't be loaded", async () => {
    render(<Results {...baseProps({ results: { p1: result }, fetchAnswers: vi.fn().mockRejectedValue(new Error('404')) })} />);
    fireEvent.click(screen.getByRole('button', { name: /Answer 2/ }));
    expect(await screen.findByText(/couldn't be loaded/)).toBeInTheDocument();
  });
});


it('counts personas as personas, not prompts', () => {
  const twoPrompts = { ...RESULT, exchanges: [RESULT.exchanges[0], RESULT.exchanges[0]] };
  render(<Results {...baseProps({ results: { p1: twoPrompts }, overview: { ...OVERVIEW, total: 6 } })} />);
  expect(screen.getByText('personas analyzed').previousSibling?.textContent).toBe('1');
});


describe('brands not on the competitor list', () => {
  const products: Product[] = [
    { name: 'Acme', count: 18, share: 22, isBrand: true },
    { name: 'Rival Co', count: 18, share: 22 },
    { name: 'CapCut', count: 10, share: 12, listed: false },
    { name: 'Canva', count: 7, share: 9, listed: false },
    { name: 'Unmentioned Rival', count: 0, share: 0 },
  ];

  it('groups them into one entry for the share charts', () => {
    const grouped = groupUnlisted(products);
    expect(grouped.map(p => p.name)).toEqual(['Acme', 'Rival Co', NOT_LISTED, 'Unmentioned Rival']);
    expect(grouped.find(p => p.name === NOT_LISTED)?.count).toBe(17);
    expect(groupUnlisted(products.filter(p => p.listed !== false)).map(p => p.name)).not.toContain(NOT_LISTED);
  });

  it('lists them under a collapsed section, after your brand and competitors', () => {
    const { container } = render(<Results {...baseProps({ products })} />);
    const details = container.querySelector('details');
    expect(details).not.toBeNull();
    expect(details?.open).toBe(false);
    expect(details?.textContent).toContain('Other brands the answers named (2)');
    expect(details?.textContent).toContain('CapCut');
    expect(details?.textContent).not.toContain('Rival Co');
  });
});


describe('how each score is calculated', () => {
  const sentiment: ScoreComponent = {
    name: 'Sentiment', score: 67, note: '26 positive · 6 neutral · 11 negative',
    details: {
      measures: 'How positively the answers that name you talk about you.',
      calculation: ['(26 × 100 + 6 × 50 + 11 × 0) ÷ 43 = 67'],
      rowsTitle: 'Answers naming you',
      rows: [{ label: 'Positive', value: '26 answers' }, { label: 'Negative', value: '11 answers' }],
    },
  };
  const headline = {
    score: 74,
    rows: [{ name: 'Sentiment', score: 67, weight: 0.1, factor: 0.8, points: 5.36 }],
    notes: ['Ranking and Sentiment count in proportion to Presence.'],
  };

  it('shows a score\'s receipt, itemised, in place of the text working', () => {
    const withReceipt = {
      ...sentiment,
      details: {
        ...(sentiment.details as ScoreDetail),
        receipt: {
          unit: 'answer',
          lines: [
            { label: 'Positive', count: 19, points: 100, subtotal: 1900 },
            { label: 'Neutral', count: 3, points: 50, subtotal: 150 },
            { label: 'Negative', count: 12, points: 0, subtotal: 0 },
          ],
          total: 2050, divisor: 34, result: 60,
        },
      },
    };
    render(<Results {...baseProps({ scoreBreakdown: [withReceipt], headline })} />);
    fireEvent.click(screen.getByRole('button', { name: /Sentiment/ }));
    expect(screen.getByText('2,050 ÷ 34', { exact: false })).toBeInTheDocument();
    expect(screen.getByText('1,900')).toBeInTheDocument();
    expect(screen.getByText('× 50')).toBeInTheDocument();
    expect(screen.queryByText('(26 × 100 + 6 × 50 + 11 × 0) ÷ 43 = 67')).not.toBeInTheDocument();
  });

  it('opens a score to show its working and what it adds to the Visibility Score', () => {
    render(<Results {...baseProps({ scoreBreakdown: [sentiment], headline })} />);
    expect(screen.queryByText('(26 × 100 + 6 × 50 + 11 × 0) ÷ 43 = 67')).not.toBeInTheDocument();
    const toggle = screen.getByRole('button', { name: /Sentiment/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('(26 × 100 + 6 × 50 + 11 × 0) ÷ 43 = 67')).toBeInTheDocument();
    expect(screen.getByText('11 answers')).toBeInTheDocument();
    expect(screen.getByText('5.4 points')).toBeInTheDocument();
  });

  it('shows how the Visibility Score adds up', () => {
    render(<Results {...baseProps({ scoreBreakdown: [sentiment], headline })} />);
    const toggle = screen.getByRole('button', { name: /Visibility Score.*74\/100/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    expect(screen.getByText('Ranking and Sentiment count in proportion to Presence.')).toBeInTheDocument();
    expect(screen.getByText('5.4')).toBeInTheDocument();
  });

  it('renders older reports without the working as before', () => {
    render(<Results {...baseProps({ scoreBreakdown: SCORE_BREAKDOWN })} />);
    expect(screen.queryByRole('button', { name: /Presence/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/weighted and added up/)).not.toBeInTheDocument();
    expect(screen.getByText('Mentioned in 1 of 1 queries')).toBeInTheDocument();
  });
});
