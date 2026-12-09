// The PDF's file name: browsers offer the page title in the save dialog.
// <brand>_<country, if one was chosen>_mmddyy_kiko_visibility_report.
export function reportFileName(brand: string, market: string | null | undefined, on: Date): string {
  const part = (s: string) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '');
  const two = (n: number) => String(n).padStart(2, '0');
  const date = `${two(on.getMonth() + 1)}${two(on.getDate())}${two(on.getFullYear() % 100)}`;
  return [part(brand), market ? part(market) : '', date, 'kiko_visibility_report'].filter(Boolean).join('_');
}
