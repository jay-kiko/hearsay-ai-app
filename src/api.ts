import type { AccessCode, AccessStatus, AnalysisResult, CategoryOption, Competitor, DetectResult, GeneratedPersona, Persona, PersonaEvent, ReportSummary, StoredPromptAnswers, StoredReport } from './types';

const BASE = import.meta.env.VITE_API_BASE_URL;

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const FIELD_LABELS: Record<string, string> = {
  brand: 'Brand',
  brandMatchNames: 'Brand names',
  brandSummary: 'Brand summary',
  buyerContext: 'Buyer context',
  categories: 'Categories',
  competitors: 'Competitors',
  description: 'Persona description',
  industry: 'Industry',
  market: 'Market',
  personas: 'Personas',
  prompts: 'Prompts',
  query: 'Search',
  seedPrompt: 'Prompt',
};

type ValidationIssue = { loc?: (string | number)[]; msg?: string };

// A 422 from the backend carries a list of validation issues, not a string;
// rendering it directly showed "[object Object]". Exported for tests.
export function formatErrorDetail(detail: unknown): string | null {
  if (typeof detail === 'string') return detail;
  if (!Array.isArray(detail) || detail.length === 0) return null;
  const lines = (detail as ValidationIssue[]).slice(0, 3).map(issue => {
    const field = (issue.loc ?? []).find(part => typeof part === 'string' && part !== 'body') as string | undefined;
    const label = field ? FIELD_LABELS[field] ?? field : 'Input';
    return `${label}: ${issue.msg ?? 'invalid value'}`;
  });
  return lines.join('; ');
}

async function parseErrorDetail(res: Response): Promise<string> {
  try {
    const body = await res.json();
    return formatErrorDetail(body.detail) || res.statusText;
  } catch {
    return res.statusText;
  }
}

function personaPayload(personas: Persona[]) {
  // desc carries the persona's "what they're deciding" line into prompt generation.
  return personas.map(p => ({ id: p.id, title: p.title, desc: p.desc, role: p.role, pains: p.pains, criteria: p.criteria }));
}

export async function checkAccessStatus(code: string): Promise<AccessStatus> {
  const res = await fetch(`${BASE}/api/access/status?code=${encodeURIComponent(code)}`);
  if (!res.ok) throw new ApiError(res.status, await parseErrorDetail(res));
  const body = await res.json();
  return body.status;
}

export async function detectBrand(args: { query: string; accessCode: string; market?: string }): Promise<DetectResult> {
  // A real web-search pass plus a structuring call, server-side — routinely
  // 15-30s, longer for ambiguous names. Without a client-side ceiling a truly
  // hung request would just leave the caller waiting forever.
  let res: Response;
  try {
    res = await fetch(`${BASE}/api/detect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: args.query, accessCode: args.accessCode, market: args.market || undefined }),
      signal: AbortSignal.timeout(60_000),
    });
  } catch (e) {
    if (e instanceof DOMException && (e.name === 'TimeoutError' || e.name === 'AbortError')) {
      throw new ApiError(0, "That took too long to respond. Please try again — it's usually faster.");
    }
    throw e;
  }
  if (!res.ok) throw new ApiError(res.status, await parseErrorDetail(res));
  return res.json();
}

export async function getCategories(args: {
  brand: string;
  industry: string;
  competitors: Competitor[];
  buyerContext?: string;
  brandSummary?: string;
  // The brand's other names: categories naming any of them are dropped.
  brandMatchNames?: string[];
  brandContextNames?: string[];
  accessCode: string;
}): Promise<CategoryOption[]> {
  const res = await fetch(`${BASE}/api/categories`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      brand: args.brand,
      industry: args.industry,
      competitors: args.competitors,
      buyerContext: args.buyerContext,
      brandSummary: args.brandSummary,
      brandMatchNames: args.brandMatchNames,
      brandContextNames: args.brandContextNames,
      accessCode: args.accessCode,
    }),
  });
  if (!res.ok) throw new ApiError(res.status, await parseErrorDetail(res));
  const body = await res.json();
  return body.categories;
}

export async function generatePersonas(args: {
  brand: string;
  industry: string;
  competitors: Competitor[];
  buyerContext?: string;
  brandSummary?: string;
  market?: string;
  // The brand's other names: taken out of persona text.
  brandMatchNames?: string[];
  brandContextNames?: string[];
  accessCode: string;
}): Promise<GeneratedPersona[]> {
  const res = await fetch(`${BASE}/api/generate-personas`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      brand: args.brand,
      industry: args.industry,
      competitors: args.competitors,
      buyerContext: args.buyerContext,
      brandSummary: args.brandSummary,
      market: args.market,
      brandMatchNames: args.brandMatchNames,
      brandContextNames: args.brandContextNames,
      accessCode: args.accessCode,
    }),
  });
  if (!res.ok) throw new ApiError(res.status, await parseErrorDetail(res));
  const body = await res.json();
  return body.personas;
}

export async function expandPersona(args: {
  description: string;
  industry: string;
  competitors: Competitor[];
  buyerContext?: string;
  brandSummary?: string;
  market?: string;
  accessCode: string;
}): Promise<GeneratedPersona> {
  const res = await fetch(`${BASE}/api/personas/expand`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      description: args.description,
      industry: args.industry,
      competitors: args.competitors,
      buyerContext: args.buyerContext,
      brandSummary: args.brandSummary,
      market: args.market,
      accessCode: args.accessCode,
    }),
  });
  if (!res.ok) throw new ApiError(res.status, await parseErrorDetail(res));
  const body = await res.json();
  return body.persona;
}

export async function generatePrompts(args: {
  brand: string;
  // Sent so the backend can drop any generated prompt that names the brand
  // (under any alias) or a competitor.
  brandMatchNames?: string[];
  brandContextNames?: string[];
  categoryTerms?: string[];
  competitors?: Competitor[];
  industry: string;
  personas: Persona[];
  buyerContext?: string;
  brandSummary?: string;
  market?: string;
  // When multiple category facets are selected, send them all here instead
  // of relying on the single top-level industry/buyerContext override — the
  // backend generates prompts per category and concatenates them per
  // persona. Omit or leave empty for the old single-category behavior.
  categories?: CategoryOption[];
  accessCode: string;
}): Promise<Record<string, string[]>> {
  const res = await fetch(`${BASE}/api/prompts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      brand: args.brand,
      brandMatchNames: args.brandMatchNames,
      brandContextNames: args.brandContextNames,
      categoryTerms: args.categoryTerms,
      competitors: args.competitors,
      industry: args.industry,
      personas: personaPayload(args.personas),
      buyerContext: args.buyerContext,
      brandSummary: args.brandSummary,
      market: args.market,
      categories: args.categories,
      accessCode: args.accessCode,
    }),
  });
  if (!res.ok) throw new ApiError(res.status, await parseErrorDetail(res));
  const body = await res.json();
  return body.prompts;
}

export async function suggestSeedPrompt(args: {
  brand: string;
  brandMatchNames?: string[];
  brandContextNames?: string[];
  categoryTerms?: string[];
  competitors?: Competitor[];
  industry: string;
  personas: Persona[];
  seedPrompt: string;
  buyerContext?: string;
  brandSummary?: string;
  market?: string;
  accessCode: string;
}): Promise<Record<string, string>> {
  const res = await fetch(`${BASE}/api/prompts/seed`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      brand: args.brand,
      brandMatchNames: args.brandMatchNames,
      brandContextNames: args.brandContextNames,
      categoryTerms: args.categoryTerms,
      competitors: args.competitors,
      industry: args.industry,
      personas: personaPayload(args.personas),
      seedPrompt: args.seedPrompt,
      buyerContext: args.buyerContext,
      brandSummary: args.brandSummary,
      market: args.market,
      accessCode: args.accessCode,
    }),
  });
  if (!res.ok) throw new ApiError(res.status, await parseErrorDetail(res));
  const body = await res.json();
  return body.prompts;
}

export async function startAnalysis(args: {
  brand: string;
  // Without these the backend only recognises the bare brand name in answers
  // and on source pages, missing product-line and short-form mentions.
  brandMatchNames?: string[];
  brandContextNames?: string[];
  categoryTerms?: string[];
  industry: string;
  competitors: Competitor[];
  personas: Persona[];
  prompts: Record<string, string[]>;
  buyerContext?: string;
  brandSummary?: string;
  market?: string;
  accessCode: string;
}): Promise<string> {
  const res = await fetch(`${BASE}/api/analysis`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      brand: args.brand,
      brandMatchNames: args.brandMatchNames,
      brandContextNames: args.brandContextNames,
      categoryTerms: args.categoryTerms,
      industry: args.industry,
      competitors: args.competitors,
      personas: personaPayload(args.personas),
      prompts: args.prompts,
      buyerContext: args.buyerContext,
      brandSummary: args.brandSummary,
      market: args.market,
      accessCode: args.accessCode,
    }),
  });
  if (!res.ok) throw new ApiError(res.status, await parseErrorDetail(res));
  const body = await res.json();
  return body.jobId;
}

// Every answer to one persona's questions, in the order of each exchange's
// samples. Only the first per question is in the result; the API keeps the
// rest while the job is in memory (gone after a server restart: 404).
export async function getAnswers(jobId: string, personaId: string): Promise<StoredPromptAnswers[]> {
  const res = await fetch(`${BASE}/api/analysis/${encodeURIComponent(jobId)}/answers?persona=${encodeURIComponent(personaId)}`);
  if (!res.ok) throw new ApiError(res.status, await parseErrorDetail(res));
  const body = await res.json();
  return body.prompts;
}

// Saved reports for a code, newest first. Works for a code with no runs left.
export async function listReports(accessCode: string): Promise<ReportSummary[]> {
  const res = await fetch(`${BASE}/api/reports`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ accessCode }),
  });
  if (!res.ok) throw new ApiError(res.status, await parseErrorDetail(res));
  return res.json();
}

export async function openReport(accessCode: string, jobId: string): Promise<StoredReport> {
  const res = await fetch(`${BASE}/api/reports/open`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ accessCode, jobId }),
  });
  if (!res.ok) throw new ApiError(res.status, await parseErrorDetail(res));
  return res.json();
}

export function streamAnalysis(
  jobId: string,
  handlers: {
    onPersona: (event: PersonaEvent) => void;
    onComplete: (result: AnalysisResult) => void;
    onError: (message: string) => void;
  }
): () => void {
  const source = new EventSource(`${BASE}/api/analysis/${jobId}/stream`);

  // Network payloads aren't guaranteed well-formed — a parse failure here
  // must still close the connection and surface *something*, or a single
  // bad event leaves EventSource silently retrying the same broken message
  // forever (no onError call ever fires, so nothing closes it).
  function safeParse<T>(raw: string): T | null {
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  source.addEventListener('persona', e => {
    const parsed = safeParse<PersonaEvent>((e as MessageEvent).data);
    if (parsed) handlers.onPersona(parsed);
  });
  source.addEventListener('complete', e => {
    const parsed = safeParse<AnalysisResult>((e as MessageEvent).data);
    source.close();
    if (parsed) handlers.onComplete(parsed);
    else handlers.onError('Received a malformed completion payload from the server.');
  });
  source.addEventListener('error', e => {
    // A named "event: error" from the backend arrives as a MessageEvent with
    // .data; a dropped connection fires the same listener but as a plain
    // Event with no .data — only the former is a real job failure to report.
    const data = (e as MessageEvent).data;
    if (data) {
      const parsed = safeParse<{ message?: string }>(data);
      source.close();
      handlers.onError(parsed?.message || 'Analysis failed');
    }
  });

  return () => source.close();
}

export async function mintCodes(args: { count: number; uses: number; adminSecret: string }): Promise<string[]> {
  const res = await fetch(`${BASE}/admin/codes?count=${args.count}&uses=${args.uses}`, {
    method: 'POST',
    headers: { 'X-Admin-Secret': args.adminSecret },
  });
  if (!res.ok) throw new ApiError(res.status, await parseErrorDetail(res));
  const body = await res.json();
  return body.codes;
}

export async function listCodes(adminSecret: string): Promise<AccessCode[]> {
  const res = await fetch(`${BASE}/admin/codes`, {
    headers: { 'X-Admin-Secret': adminSecret },
  });
  if (!res.ok) throw new ApiError(res.status, await parseErrorDetail(res));
  const body = await res.json();
  return body.codes;
}

export async function revokeCode(args: { code: string; adminSecret: string }): Promise<void> {
  const res = await fetch(`${BASE}/admin/codes/${encodeURIComponent(args.code)}`, {
    method: 'DELETE',
    headers: { 'X-Admin-Secret': args.adminSecret },
  });
  if (!res.ok) throw new ApiError(res.status, await parseErrorDetail(res));
}
