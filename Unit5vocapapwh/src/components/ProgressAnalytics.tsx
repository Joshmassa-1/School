import React, { useMemo, useState } from 'react';
import { computeDeckMetrics, computeRetrievability, getMemoryStage } from '../lib/srs';
import { StudyMode, StudySession, VocabCard, VocabDeck } from '../types/vocab';

interface ProgressAnalyticsProps {
  deck: VocabDeck;
  cards: VocabCard[];
  sessions: StudySession[];
}

const MODE_LABELS: Record<StudyMode, string> = {
  connect_auto: 'Connect Flow',
  connect_test: 'Full Blind Test',
  active_recall: 'Active Recall',
  discrimination: 'Discrimination',
  cloze: 'Reverse Production',
};

function formatDateShort(ms: number): string {
  return new Date(ms).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
}

function formatDateTime(ms: number): string {
  return new Date(ms).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const ProgressAnalytics: React.FC<ProgressAnalyticsProps> = ({
  deck,
  cards,
  sessions,
}) => {
  const [scopeFilter, setScopeFilter] = useState<'deck' | 'all'>('deck');
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const now = Date.now();
  const metrics = useMemo(() => computeDeckMetrics(cards, now), [cards, now]);

  const filteredSessions = useMemo(() => {
    const base =
      scopeFilter === 'deck'
        ? sessions.filter((s) => s.deckId === deck.id)
        : sessions;
    return [...base].sort((a, b) => a.createdAtMs - b.createdAtMs);
  }, [deck.id, scopeFilter, sessions]);

  const testSessionsOnly = useMemo(
    () => filteredSessions.filter((s) => s.mode === 'connect_test'),
    [filteredSessions],
  );

  const averageAccuracy = useMemo(() => {
    if (filteredSessions.length === 0) return null;
    const sum = filteredSessions.reduce((acc, s) => acc + s.accuracy, 0);
    return Math.round(sum / filteredSessions.length);
  }, [filteredSessions]);

  const vulnerableCards = useMemo(() => {
    return [...cards]
      .filter((c) => c.attemptCount > 0)
      .sort((a, b) => {
        const ra = computeRetrievability(a, now);
        const rb = computeRetrievability(b, now);
        if (Math.abs(ra - rb) > 0.05) return ra - rb;
        return b.lapses - a.lapses;
      })
      .slice(0, 12);
  }, [cards, now]);

  // SVG chart coordinates (760 x 240 coordinate space)
  const chartW = 760;
  const chartH = 240;
  const padL = 44;
  const padR = 20;
  const padT = 20;
  const padB = 34;
  const plotW = chartW - padL - padR;
  const plotH = chartH - padT - padB;

  const chartPoints = useMemo(() => {
    const recent = filteredSessions.slice(-24);
    if (recent.length === 0) return [];
    return recent.map((s, i) => {
      const x =
        recent.length === 1
          ? padL + plotW / 2
          : padL + (i / (recent.length - 1)) * plotW;
      const y = padT + ((100 - s.accuracy) / 100) * plotH;
      return { x, y, session: s };
    });
  }, [filteredSessions, plotH, plotW]);

  const linePath = useMemo(() => {
    if (chartPoints.length < 2) return '';
    return chartPoints
      .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
      .join(' ');
  }, [chartPoints]);

  const totalForBar = Math.max(1, metrics.total);

  return (
    <section aria-label="Progress and Memory Analytics" className="space-y-8">
      {/* Unified Ledger Summary Strip (single bordered broadsheet row, zero icon cards) */}
      <div className="bg-white border border-[#DCE1E8]">
        <div className="px-6 py-4 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-serif text-xl font-semibold text-[#0F172A]">
              Longitudinal Score & Retention Ledger
            </h2>
            <p className="text-xs text-[#475569] mt-0.5">
              Active deck: {deck.title} · Ebbinghaus retrievability and historical test accuracy
            </p>
          </div>
          <div className="inline-flex bg-[#F1F4F8] p-1 border border-[#E2E8F0]">
            <button
              type="button"
              onClick={() => setScopeFilter('deck')}
              className={`px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                scopeFilter === 'deck'
                  ? 'bg-white text-[#0F172A] border border-[#DCE1E8]'
                  : 'text-[#475569]'
              }`}
            >
              Active Deck
            </button>
            <button
              type="button"
              onClick={() => setScopeFilter('all')}
              className={`px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                scopeFilter === 'all'
                  ? 'bg-white text-[#0F172A] border border-[#DCE1E8]'
                  : 'text-[#475569]'
              }`}
            >
              All Decks
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-5 divide-y md:divide-y-0 md:divide-x divide-[#E2E8F0]">
          <div className="p-5">
            <div className="text-xs text-[#475569]">Mean Retrievability</div>
            <div className="font-mono text-2xl font-semibold text-[#0F172A] tabular-nums mt-1">
              {metrics.meanRetrievability}%
            </div>
          </div>
          <div className="p-5">
            <div className="text-xs text-[#475569]">Due for Review</div>
            <div className="font-mono text-2xl font-semibold text-[#B45309] tabular-nums mt-1">
              {metrics.dueCount} / {metrics.total}
            </div>
          </div>
          <div className="p-5">
            <div className="text-xs text-[#475569]">Mastered Words</div>
            <div className="font-mono text-2xl font-semibold text-[#15803D] tabular-nums mt-1">
              {metrics.masteredCount}
            </div>
          </div>
          <div className="p-5">
            <div className="text-xs text-[#475569]">Blind Tests Logged</div>
            <div className="font-mono text-2xl font-semibold text-[#0F172A] tabular-nums mt-1">
              {testSessionsOnly.length}
            </div>
          </div>
          <div className="p-5 col-span-2 md:col-span-1">
            <div className="text-xs text-[#475569]">Avg Session Score</div>
            <div className="font-mono text-2xl font-semibold text-[#1D4ED8] tabular-nums mt-1">
              {averageAccuracy !== null ? `${averageAccuracy}%` : '—'}
            </div>
          </div>
        </div>

        {/* Memory Distribution Stacked Ledger Bar */}
        <div className="px-6 py-4 border-t border-[#E2E8F0] bg-[#FAFBFD] space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-medium text-[#334155]">Deck Memory Distribution</span>
            <div className="flex flex-wrap items-center gap-4 font-mono text-xs text-[#475569] tabular-nums">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 bg-[#15803D] inline-block" /> Mastered:{' '}
                {metrics.masteredCount}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 bg-[#1D4ED8] inline-block" /> Learning:{' '}
                {metrics.learningCount}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 bg-[#B91C1C] inline-block" /> Fragile:{' '}
                {metrics.fragileCount}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 bg-[#CBD5E1] inline-block" /> Unseen:{' '}
                {metrics.newCount}
              </span>
            </div>
          </div>
          <div className="h-2.5 w-full bg-[#E2E8F0] flex overflow-hidden">
            <div
              style={{ width: `${(metrics.masteredCount / totalForBar) * 100}%` }}
              className="bg-[#15803D]"
            />
            <div
              style={{ width: `${(metrics.learningCount / totalForBar) * 100}%` }}
              className="bg-[#1D4ED8]"
            />
            <div
              style={{ width: `${(metrics.fragileCount / totalForBar) * 100}%` }}
              className="bg-[#B91C1C]"
            />
          </div>
        </div>
      </div>

      {/* Score Trajectory Chart */}
      <div className="bg-white border border-[#DCE1E8] p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
          <div>
            <h3 className="font-serif text-lg font-semibold text-[#0F172A]">
              Score Trajectory Over Time
            </h3>
            <p className="text-xs text-[#475569]">
              Squares indicate Full Blind Tests; circles indicate practice drills.
            </p>
          </div>
          {hoveredIdx !== null && chartPoints[hoveredIdx] && (
            <div className="font-mono text-xs bg-[#F8FAFC] border border-[#DCE1E8] px-3 py-1.5 text-[#0F172A] tabular-nums">
              {MODE_LABELS[chartPoints[hoveredIdx].session.mode]} ·{' '}
              {chartPoints[hoveredIdx].session.score}/
              {chartPoints[hoveredIdx].session.total} (
              {chartPoints[hoveredIdx].session.accuracy}%) ·{' '}
              {formatDateTime(chartPoints[hoveredIdx].session.createdAtMs)}
            </div>
          )}
        </div>

        {chartPoints.length === 0 ? (
          <div className="border border-dashed border-[#DCE1E8] py-12 text-center text-sm text-[#64748B]">
            Complete a Blind Test or study batch to plot your score progression here.
          </div>
        ) : (
          <div className="w-full overflow-x-auto">
            <svg
              viewBox={`0 0 ${chartW} ${chartH}`}
              className="w-full min-w-[540px] h-60"
              role="img"
              aria-label="Accuracy score chart over recent sessions"
            >
              {[0, 25, 50, 75, 100].map((tick) => {
                const y = padT + ((100 - tick) / 100) * plotH;
                return (
                  <g key={tick}>
                    <line
                      x1={padL}
                      y1={y}
                      x2={chartW - padR}
                      y2={y}
                      stroke="#E2E8F0"
                      strokeDasharray={tick === 0 ? undefined : '3 3'}
                    />
                    <text
                      x={padL - 8}
                      y={y + 4}
                      textAnchor="end"
                      fontSize="10"
                      fontFamily="IBM Plex Mono, monospace"
                      fill="#64748B"
                    >
                      {tick}%
                    </text>
                  </g>
                );
              })}

              {linePath && (
                <path
                  d={linePath}
                  fill="none"
                  stroke="#0F172A"
                  strokeWidth={2}
                />
              )}

              {chartPoints.map((pt, idx) => {
                const isTest = pt.session.mode === 'connect_test';
                const isHovered = hoveredIdx === idx;
                const fill = isTest ? '#1D4ED8' : '#0F172A';
                return (
                  <g
                    key={pt.session.id}
                    onMouseEnter={() => setHoveredIdx(idx)}
                    onMouseLeave={() => setHoveredIdx(null)}
                    className="cursor-pointer"
                  >
                    {isTest ? (
                      <rect
                        x={pt.x - (isHovered ? 6 : 4.5)}
                        y={pt.y - (isHovered ? 6 : 4.5)}
                        width={isHovered ? 12 : 9}
                        height={isHovered ? 12 : 9}
                        fill={fill}
                        stroke="#FFFFFF"
                        strokeWidth={1.5}
                      />
                    ) : (
                      <circle
                        cx={pt.x}
                        cy={pt.y}
                        r={isHovered ? 5.5 : 4}
                        fill={fill}
                        stroke="#FFFFFF"
                        strokeWidth={1.5}
                      />
                    )}
                    {(chartPoints.length <= 10 || idx === 0 || idx === chartPoints.length - 1 || idx % 3 === 0) && (
                      <text
                        x={pt.x}
                        y={chartH - 10}
                        textAnchor="middle"
                        fontSize="10"
                        fontFamily="IBM Plex Mono, monospace"
                        fill="#64748B"
                      >
                        {formatDateShort(pt.session.createdAtMs)}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>
        )}
      </div>

      {/* Two-Column Detail Tables: Fragile Items & Session Log */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <div className="bg-white border border-[#DCE1E8]">
          <div className="px-5 py-4 border-b border-[#E2E8F0] flex items-center justify-between">
            <h3 className="font-serif text-base font-semibold text-[#0F172A]">
              Lowest Retrievability Items
            </h3>
            <span className="font-mono text-xs text-[#64748B]">Algorithmic Priority</span>
          </div>
          {vulnerableCards.length === 0 ? (
            <p className="p-6 text-sm text-[#64748B]">
              Review items in Connect or Active Recall to compute retention stability.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] font-mono text-[#475569]">
                    <th className="py-2.5 px-4">Term</th>
                    <th className="py-2.5 px-3">Recall</th>
                    <th className="py-2.5 px-3">Stability</th>
                    <th className="py-2.5 px-3">Lapses</th>
                    <th className="py-2.5 px-4">Stage</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {vulnerableCards.map((card) => {
                    const r = Math.round(computeRetrievability(card, now) * 100);
                    const stage = getMemoryStage(card, now);
                    return (
                      <tr key={card.id} className="hover:bg-[#F8FAFC]">
                        <td className="py-2.5 px-4 font-medium text-[#0F172A]">
                          {card.question}
                        </td>
                        <td className="py-2.5 px-3 font-mono tabular-nums">{r}%</td>
                        <td className="py-2.5 px-3 font-mono tabular-nums">
                          {card.stability.toFixed(1)}d
                        </td>
                        <td className="py-2.5 px-3 font-mono tabular-nums">{card.lapses}</td>
                        <td className="py-2.5 px-4 font-mono">
                          <span
                            className={
                              stage === 'fragile'
                                ? 'text-[#B91C1C]'
                                : stage === 'mastered'
                                  ? 'text-[#15803D]'
                                  : 'text-[#1D4ED8]'
                            }
                          >
                            {stage}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="bg-white border border-[#DCE1E8]">
          <div className="px-5 py-4 border-b border-[#E2E8F0] flex items-center justify-between">
            <h3 className="font-serif text-base font-semibold text-[#0F172A]">
              Submitted Sessions Log
            </h3>
            <span className="font-mono text-xs text-[#64748B] tabular-nums">
              {filteredSessions.length} entries
            </span>
          </div>
          {filteredSessions.length === 0 ? (
            <p className="p-6 text-sm text-[#64748B]">
              No completed sessions recorded yet.
            </p>
          ) : (
            <div className="overflow-x-auto max-h-96">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] font-mono text-[#475569]">
                    <th className="py-2.5 px-4">Date</th>
                    <th className="py-2.5 px-3">Mode</th>
                    <th className="py-2.5 px-3">Score</th>
                    <th className="py-2.5 px-4">Duration</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {[...filteredSessions].reverse().map((s) => (
                    <tr key={s.id} className="hover:bg-[#F8FAFC]">
                      <td className="py-2.5 px-4 font-mono text-[#475569] tabular-nums">
                        {formatDateTime(s.createdAtMs)}
                      </td>
                      <td className="py-2.5 px-3 text-[#0F172A]">
                        {MODE_LABELS[s.mode]}
                      </td>
                      <td className="py-2.5 px-3 font-mono font-semibold tabular-nums">
                        {s.score}/{s.total} ({s.accuracy}%)
                      </td>
                      <td className="py-2.5 px-4 font-mono text-[#64748B] tabular-nums">
                        {s.durationSec}s
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
