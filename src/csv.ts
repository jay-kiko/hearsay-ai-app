import type { MediaPlan, Overview, Persona, PersonaResult, Product, Publication } from './types';

function csvValue(value: string | number): string {
  const str = String(value);
  return /[",\r\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
}

function csvRow(values: (string | number)[]): string {
  return values.map(csvValue).join(',') + '\r\n';
}

export function buildReportCsv(args: {
  brand: string;
  industry: string;
  overview: Overview;
  products: Product[];
  personas: Persona[];
  results: Record<string, PersonaResult>;
}): string {
  const { brand, industry, overview, products, personas, results } = args;
  let csv = '';

  csv += csvRow(['Brand', 'Industry', 'Visibility Score', 'Mention Rate', 'Avg Sentiment', 'Top Competitor']);
  csv += csvRow([
    brand,
    industry,
    overview.visibilityScore,
    `${overview.mentioned}/${overview.total}`,
    overview.avgSentiment,
    overview.topCompetitor ?? '',
  ]);
  csv += '\r\n';

  csv += csvRow(['Product', 'Mentions', 'Share %']);
  for (const p of products) csv += csvRow([p.name, p.count, p.share]);
  csv += '\r\n';

  csv += csvRow(['Persona', 'Mentioned', 'Sentiment', 'Visibility', 'Prompt', 'Quote']);
  for (const p of personas.filter(p => p.selected)) {
    const r = results[p.id];
    if (!r) continue;
    csv += csvRow([p.title, r.mentioned ? 'Yes' : 'No', r.sentiment, r.vis, r.prompt, r.quote]);
  }

  return csv;
}

// The media plan's sites, ready for a DSP: one row per site.
export function buildSitesCsv(media: MediaPlan, personaTitle: (id: string) => string): string {
  let csv = csvRow(['Site', 'Status', 'Found by questions from', 'Questions', 'Sold through', 'Formats',
    'CPM low (USD)', 'CPM high (USD)', 'Bid requests']);
  for (const s of media.sites) {
    csv += csvRow([s.domain, 'In our ad inventory', s.personaIds.map(personaTitle).join(' | '), s.questions, '',
      s.formats.join(' | '), s.cpmMin.toFixed(2), s.cpmMax.toFixed(2), s.bidRequests]);
  }
  for (const s of media.programmatic) {
    csv += csvRow([s.domain, 'Sold programmatically', s.personaIds.map(personaTitle).join(' | '), s.questions,
      s.sellers.join(' | '), '', '', '', '']);
  }
  for (const d of media.notProgrammatic ?? []) csv += csvRow([d, 'Not sold programmatically (no ads.txt)', '', '', '', '', '', '', '']);
  for (const d of media.unchecked ?? []) csv += csvRow([d, "Couldn't check (site blocked us)", '', '', '', '', '', '', '']);
  return csv;
}

// Relevant publications for direct buys; which columns are AI research and
// which are measured is in the header.
export function buildPublicationsCsv(pubs: Publication[], personaTitle: (id: string) => string): string {
  let csv = csvRow(['Publication', 'Domain', 'Kind (suggested)', 'Language (suggested)', 'Market (suggested)',
    'Read by (suggested)', 'Why it fits (suggested)', 'Found by questions from (measured)', 'Buyer questions (measured)',
    'Answers naming it (measured)', 'Formats (from its advertise page)', 'Advertise page']);
  for (const p of pubs) {
    csv += csvRow([p.name, p.domain, p.kind, p.language, p.market, p.personaIds.map(personaTitle).join(' | '), p.why,
      p.foundByPersonaIds.map(personaTitle).join(' | '), p.questions, p.namedInAnswers, p.formats.join(' | '),
      p.advertiseUrl ?? '']);
  }
  return csv;
}

export function buildTopicsCsv(topics: { personaId: string; topics: string[] }[], personaTitle: (id: string) => string): string {
  let csv = csvRow(['Persona', 'Topic']);
  for (const t of topics) for (const topic of t.topics) csv += csvRow([personaTitle(t.personaId), topic]);
  return csv;
}

export function downloadCsv(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
