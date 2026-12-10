import { useEffect, useState } from 'react';
import type { ReportSummary } from '../types';
import { listReports } from '../api';

interface HistoryProps {
  accessCode: string;
  // The code has no runs left: reports open, new analyses don't start.
  viewOnly: boolean;
  onOpen: (jobId: string) => Promise<void>;
  onGoHome: () => void;
  onChangeCode?: () => void;
}

function scoreColor(score: number): string {
  if (score >= 70) return '#1E9E6A';
  if (score >= 40) return '#2D6AE0';
  return '#D2603F';
}

const dateFormat = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });

export function History({ accessCode, viewOnly, onOpen, onGoHome, onChangeCode }: HistoryProps) {
  const [reports, setReports] = useState<ReportSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [opening, setOpening] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    listReports(accessCode)
      .then(r => { if (live) setReports(r); })
      .catch(e => { if (live) setError(e instanceof Error ? e.message : 'Could not load your reports.'); });
    return () => { live = false; };
  }, [accessCode]);

  const open = async (jobId: string) => {
    setOpening(jobId);
    setError(null);
    try {
      await onOpen(jobId);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not open that report.');
    } finally {
      setOpening(null);
    }
  };

  return (
    <div className="max-w-[1000px] mx-auto px-4 sm:px-7 py-12 pb-[110px] animate-fadeUp">
      <div className="flex items-center justify-between flex-wrap gap-3 mb-7">
        <div>
          <h2 className="text-[30px] tracking-[-0.02em] font-bold m-0">Your reports</h2>
          <p className="text-[15px] text-[#888] mt-1.5 mb-0">Analyses run with this access code, kept for 30 days.</p>
        </div>
        {!viewOnly && (
          <button onClick={onGoHome} className="bg-[#2D6AE0] text-white border-none rounded-[11px] px-[22px] py-3 text-sm font-semibold cursor-pointer hover:bg-[#2560d0]">+ New Analysis</button>
        )}
      </div>

      {viewOnly && (
        <div role="status" className="mb-5 rounded-[12px] border border-[#F0DDB8] bg-[#FBF2E2] px-4 py-3 text-[13.5px] text-[#7A5A1C] leading-relaxed">
          This access code has no runs left. You can still open the reports it ran; ask for a new code to run another analysis.
          {onChangeCode && (
            <button type="button" onClick={onChangeCode}
              className="ml-1.5 bg-transparent border-0 p-0 text-[13.5px] font-semibold text-[#7A5A1C] underline cursor-pointer hover:text-[#5a4214]">
              Enter a new code
            </button>
          )}
        </div>
      )}
      {error && <div role="alert" className="mb-5 rounded-[12px] border border-[#F0D2C4] bg-[#FBEDE8] px-4 py-3 text-[13.5px] text-[#8a4530]">{error}</div>}

      <div className="bg-white border border-[#ECECEC] rounded-[16px] overflow-hidden">
        {reports === null && !error && <div className="px-[22px] py-10 text-center text-[13.5px] text-[#999]" role="status">Loading your reports…</div>}
        {reports?.length === 0 && (
          <div className="px-[22px] py-10 text-center text-[13.5px] text-[#999]">No reports yet. Finished analyses appear here.</div>
        )}
        {reports && reports.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-sm text-[#444]">
              <thead>
                <tr className="text-left text-[11.5px] text-[#9A9A9A] tracking-[0.05em] uppercase border-b border-[#F0F0F0]">
                  <th className="px-[22px] py-[14px] font-bold">Date</th>
                  <th className="px-3 py-[14px] font-bold">Brand</th>
                  <th className="px-3 py-[14px] font-bold">Market</th>
                  <th className="px-3 py-[14px] font-bold">Personas</th>
                  <th className="px-3 py-[14px] font-bold">Visibility</th>
                  <th className="px-[22px] py-[14px] font-bold"><span className="sr-only">Open</span></th>
                </tr>
              </thead>
              <tbody>
                {reports.map(r => (
                  <tr key={r.jobId} className="border-b border-[#F4F4F4] last:border-b-0 hover:bg-[#FAFBFD]">
                    <td className="px-[22px] py-4 text-[#888] whitespace-nowrap">{dateFormat.format(new Date(r.createdAt))}</td>
                    <td className="px-3 py-4">
                      <div className="font-semibold text-[#1b1b1b]">{r.brand}</div>
                      <div className="text-[12.5px] text-[#999] truncate max-w-[280px]" title={r.industry}>{r.industry}</div>
                    </td>
                    <td className="px-3 py-4">{r.market || '—'}</td>
                    <td className="px-3 py-4 tabular-nums">{r.personas}</td>
                    <td className="px-3 py-4 font-bold tabular-nums" style={{ color: scoreColor(r.visibilityScore) }}>{r.visibilityScore}</td>
                    <td className="px-[22px] py-4 text-right">
                      <button type="button" onClick={() => open(r.jobId)} disabled={opening !== null}
                        aria-label={`Open the ${r.brand} report`}
                        className="bg-white border border-[#DADADA] text-[#444] rounded-[10px] px-3.5 py-2 text-[13px] font-semibold cursor-pointer hover:bg-[#F8F8F8] disabled:opacity-60 disabled:cursor-wait">
                        {opening === r.jobId ? 'Opening…' : 'Open'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
