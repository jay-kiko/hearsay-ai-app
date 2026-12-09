export type Screen = 'home' | 'wizard' | 'running' | 'results' | 'history' | 'settings' | 'activation';
export type RunStatus = 'waiting' | 'running' | 'done' | 'error';
export type Sentiment = 'Positive' | 'Neutral' | 'Negative';

export interface Competitor {
  name: string;
  matchNames: string[];
}

export interface Persona {
  id: string;
  title: string;
  desc: string;
  role: string;
  pains: string;
  criteria: string;
  selected: boolean;
  expanded: boolean;
  initials: string;
}

export interface AIModel {
  id: string;
  name: string;
  vendor: string;
  available: boolean;
  enabled: boolean;
  badge: string;
  mono: string;
}

export interface ResponsePart {
  text: string;
  kind: 'brand' | 'competitor' | 'normal';
  // Canonical brand or competitor name for a marked part.
  name?: string | null;
}

export interface PersonaExchange {
  prompt: string;
  mentioned: boolean;
  sentiment: Sentiment;
  rank: number | null;
  vis: number;
  quote: string;
  parts: ResponsePart[];
  // Every answer to this prompt (it is asked several times; the shown answer
  // is the first). Counts use all of them.
  samples?: { mentioned: boolean; sentiment: Sentiment; rank: number | null; vis: number; names: string[] }[];
}

export type PersonaOpportunity = 'Defend' | 'Grow' | 'High' | 'Critical Gap';

export interface PersonaResult {
  prompt: string;
  mentioned: boolean;
  sentiment: Sentiment;
  vis: number;
  rank: number | null;
  quote: string;
  parts: ResponsePart[];
  exchanges: PersonaExchange[];
  opportunity: PersonaOpportunity;
  // Prompts whose calls failed; left out of every count above.
  failedPrompts?: number;
}

export interface Product {
  name: string;
  count: number;
  share: number;
  isBrand?: boolean;
  // false: a brand the answers named that isn't on the competitor list.
  listed?: boolean;
}

export interface Citation {
  domain: string;
  title: string;
  count: number;
}

export interface Publisher {
  name: string;
  type: string;
  mentions: number;
}

export interface Community {
  name: string;
  platform: string;
  mentions: number;
}

export interface SourceIntel {
  domain: string;
  url: string;
  // The linked page's title.
  title?: string;
  category: string;
  influence: string;
  cited: number;
  keywords: string[];
  personas: string[];
  // The same personas by id.
  personaIds?: string[];
  competitors: string[];
  // "Couldn't verify": the page blocks automated reading, so presence is unknown.
  visibility: 'Visible' | 'Weak visibility' | 'Not visible' | "Couldn't verify";
  // `url` plus a text fragment that scrolls to the first brand mention.
  link?: string;
  // ISO date of a saved copy (more than a week old) the page was read from,
  // because the site blocks automated reading; null/absent for a live read.
  readFromCopy?: string | null;
  // Brand evidence on the linked page (what `visibility` is derived from).
  mentions?: number;
  // The passage naming the brand on that page; empty when mentions is 0.
  evidence?: string;
  // Same measure per competitor named on the page, most first.
  competitorMentions?: Record<string, number>;
  // Per competitor named on the page, the passage naming them.
  competitorEvidence?: Record<string, string>;
  // Only when the brand isn't visible: rivals named there, or still open.
  gap?: 'competitor-owned' | 'open' | null;
  // Model judgement of who wrote the page: 'vendor' = another business in the
  // category (its lists may favour itself), shown with a "Vendor article" tag.
  origin?: 'independent' | 'vendor';
}

// One search the source step ran (searched without the brand).
export interface SourceQuery {
  persona: string | null;
  question: string | null;
  query: string;
  dropped: boolean; // named a brand anyway; its results were discarded
  failed: boolean;
}

export interface AccessCode {
  code: string;
  usesTotal: number;
  usesRemaining: number;
  promptCalls: number;
  revoked: boolean;
  createdAt: string;
}

export type AccessStatus = 'unknown' | 'revoked' | 'exhausted' | 'valid';

export interface SitelistEntry {
  name: string;
  category: string;
  // Reach 0-100; null when fewer than two buyer questions were searched.
  score: number | null;
  inventory: string[];
  availability: string;
  cpm: string;
  buyable: boolean;
  // Buyer questions that surfaced the site, and whose (persona ids).
  questions?: number;
  personaIds?: string[];
  // From the ad inventory, when the site is in it.
  formats?: string[];
  cpmMin?: number | null;
  cpmMax?: number | null;
  bidRequests?: number | null;
  // From the site's ads.txt: 'sells' lists the ad systems allowed to sell it,
  // 'none' has no file, 'unknown' couldn't be read.
  adsTxt?: 'sells' | 'none' | 'unknown' | null;
  sellers?: string[];
}

export interface Overview {
  visibilityScore: number;
  mentioned: number;
  total: number;
  mentionRate: number;
  avgSentiment: Sentiment;
  // Answers naming the brand, by tone (absent in reports before 2026-12-09).
  positive?: number;
  neutral?: number;
  negative?: number;
  topCompetitor: string | null;
  failedCount: number; // personas that failed entirely
  failedPrompts?: number; // prompts that failed inside otherwise successful personas
}

export interface Sources {
  citations: Citation[];
  publishers: Publisher[];
  communities: Community[];
  sourceIntel: SourceIntel[];
  queries?: SourceQuery[];
  // Set when coverage is thin or a search failed; show it with the list.
  coverageNote?: string | null;
}

// A weighted average as a receipt: sum(count × points) ÷ divisor = result.
// `unit` is the singular noun being counted ("answer").
export interface Receipt {
  unit: string;
  lines: { label: string; count: number; points: number; subtotal: number }[];
  total: number;
  divisor: number;
  result: number;
}

// How a score was worked out, from the same numbers the API scored with.
export interface ScoreDetail {
  measures: string;
  calculation: string[];
  rowsTitle: string;
  rows: { label: string; value: string }[];
  // Present for scores that are a weighted average of counts; absent in older reports.
  receipt?: Receipt | null;
}

export interface ScoreComponent {
  name: string;
  score: number;
  note: string;
  // Absent in reports saved before the working was sent.
  details?: ScoreDetail | null;
}

// The Visibility Score as the sum of its parts.
export interface HeadlineBreakdown {
  score: number;
  rows: { name: string; score: number; weight: number; factor: number; points: number }[];
  notes: string[];
}

export interface CompetitorDiagnosis {
  rivalWins: string[];
  brandWins: string[];
  gaps: string[];
}

// ── Actions ─────────────────────────────────────────────────────────────
// Every number is measured or computed by the API. Generated text: a gap's
// `statement` / `label` when `generated`, the verdict when `verdictGenerated`,
// and `topics` (suggestions). `credited` phrases are quoted from real answers.

export interface NamedCount {
  name: string;
  answers: number;
}

export interface GapTarget {
  domain: string;
  url: string;
  link: string;
  title: string;
  passage: string; // the page's passage naming the leader
  reach: number; // buyer questions that found the page
  surfacedByPersona: boolean; // found by this persona's own question
  origin: 'independent' | 'vendor';
}

export interface Gap {
  id: string;
  // named_instead: questions another brand wins; tone: answers run you down.
  // Absent in reports before 2026-12-09 (all named_instead, summed per persona).
  kind?: 'named_instead' | 'tone';
  // Tone gaps: answers naming you that are negative.
  negativeAnswers?: number;
  personaId: string;
  persona: string;
  label: string;
  statement: string;
  generated: boolean;
  credited: string[];
  answers: number;
  brandAnswers: number;
  leader: string;
  leaderAnswers: number;
  competitors: NamedCount[];
  evidence: { prompt: string; parts: ResponsePart[] } | null;
  // The persona's questions the leader wins, which the AEO page should cover.
  questions?: GapQuestion[];
  // AI-written page subject, checked server-side; absent means a plain title.
  pageTopic?: string | null;
  targets: GapTarget[];
  worthLow: number;
  worthHigh: number;
}

export interface GapQuestion {
  prompt: string;
  answers: number;
  leaderAnswers: number;
  brandAnswers: number;
  negativeAnswers?: number;
}

export interface ActionItem {
  id: string;
  channel: 'AEO' | 'GEO' | 'Programmatic';
  title: string;
  gapId?: string | null;
  // Every gap it closes; a GEO page several gaps target is one action.
  gapIds?: string[];
  url?: string | null;
}

export interface MediaSite {
  domain: string;
  questions: number;
  personaIds: string[];
  formats: string[];
  cpmMin: number;
  cpmMax: number;
  bidRequests: number;
}

// Not in the ad inventory, but its ads.txt lists sellers: buyable, no rates.
export interface ProgrammaticSite {
  domain: string;
  questions: number;
  personaIds: string[];
  sellers: string[];
}

// A title the market's buyers read, for direct buys. Which titles, kind,
// language, market, why and personaIds are AI research (Suggested); the
// rest is measured. Absent in reports before 2026-12-09.
export interface Publication {
  name: string;
  domain: string;
  kind: string;
  language: string;
  market: string;
  why: string;
  personaIds: string[];
  foundByPersonaIds: string[]; // measured: their own buyer questions found the site
  questions: number; // measured: buyer questions that found it
  namedInAnswers: number; // measured: answers naming it
  formats: string[]; // measured: from its own advertise page
  advertiseUrl?: string | null;
}

export interface MediaPlan {
  available: boolean;
  publications?: Publication[];
  publicationsNote?: string | null;
  sites: MediaSite[]; // in the ad inventory, with rates
  programmatic: ProgrammaticSite[];
  notProgrammatic: string[]; // no ads.txt
  unchecked: string[]; // ads.txt couldn't be read
  // Set outside the markets the ad inventory covers (Singapore today).
  inventoryNote?: string | null;
  inventoryAsOf?: string | null;
  note?: string | null;
}

export interface ActionsBrief {
  score: number;
  projectedLow: number;
  projectedHigh: number;
  assumedRank: number;
  assumedSentiment: Sentiment;
  gaps: Gap[];
  strongest: string[];
  actions: ActionItem[];
  media: MediaPlan;
  verdict: string;
  verdictGenerated: boolean;
  topics: { personaId: string; topics: string[] }[];
}

export interface RadarCategory {
  name: string;
  score: number;
}

export interface AnalysisResult {
  overview: Overview;
  products: Product[];
  sources: Sources;
  sitelist: SitelistEntry[];
  scoreBreakdown: ScoreComponent[];
  competitorDiagnosis: CompetitorDiagnosis;
  radar: RadarCategory[];
  headline?: HeadlineBreakdown | null;
  // Absent in reports from before Actions, null if it couldn't be built.
  actions?: ActionsBrief | null;
  // Set when the recommendations are empty because that step failed or ran out of time.
  insightsNote?: string | null;
}

// Every answer to one prompt (the result carries only the first one's text).
export interface StoredPromptAnswers {
  prompt: string;
  answers: { mentioned: boolean; parts: ResponsePart[] }[];
}

// A finished run, saved under the access code that paid for it.
export interface ReportSummary {
  jobId: string;
  createdAt: string;
  brand: string;
  industry: string;
  market?: string | null;
  personas: number;
  visibilityScore: number;
}

export interface StoredReport {
  jobId: string;
  createdAt: string;
  brand: string;
  industry: string;
  market?: string | null;
  competitors: Competitor[];
  personas: { id: string; title: string; desc?: string; role: string; pains: string; criteria: string }[];
  personaResults: Record<string, PersonaResult>;
  result: AnalysisResult;
  answers: Record<string, { personaId: string; prompts: StoredPromptAnswers[] }>;
}

export interface DetectResult {
  brand: string;
  // Every name variant that counts as the brand (product lines, short forms).
  brandMatchNames: string[];
  // Ambiguous names that count only alongside one of categoryTerms.
  brandContextNames?: string[];
  categoryTerms?: string[];
  industry: string;
  competitors: Competitor[];
  buyerContext: string;
  brandSummary: string;
}

export interface CategoryOption {
  name: string;
  buyerContext: string;
}

export interface GeneratedPersona {
  id: string;
  title: string;
  initials: string;
  desc: string;
  role: string;
  pains: string;
  criteria: string;
}

export interface PersonaEvent {
  personaId: string;
  status: RunStatus;
  result?: PersonaResult;
  error?: string;
}

export interface AppState {
  screen: Screen;
  step: number;
  query: string;
  brand: string;
  // Names detect found for `detectedBrand`; see brandNames.ts.
  brandMatchNames: string[];
  brandContextNames: string[];
  categoryTerms: string[];
  detectedBrand: string;
  industry: string;
  detectedIndustry: string;
  competitors: Competitor[];
  buyerContext: string;
  brandSummary: string;
  // What's sent to the backend: composeMarket(marketCountry, marketArea).
  market: string;
  marketCountry: string;
  marketArea: string;
  customCategory: string;
  selectedCategories: CategoryOption[];
  newCompetitor: string;
  addingPersona: boolean;
  personas: Persona[];
  models: AIModel[];
  runProgress: number;
  runStatuses: Record<string, RunStatus>;
  openResult: string | null;
  personaPrompts: Record<string, string[]>;
  promptsExpanded: Record<string, boolean>;
}
