import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  RotateCcw,
  Shuffle,
  Sparkles,
  X,
} from 'lucide-react';
import { scheduleReview, selectAlgorithmicBatch } from '../lib/srs';
import { ReviewRating, StudySession, VocabCard, VocabDeck } from '../types/vocab';

interface ConnectWorkspaceProps {
  deck: VocabDeck;
  cards: VocabCard[];
  onUpdateCards: (updatedCards: VocabCard[]) => void;
  onRecordSession: (session: Omit<StudySession, 'id' | 'ownerId' | 'createdAtMs'>) => void;
}

type ConnectSubMode = 'auto' | 'test' | 'weakest';

interface SocketPoint {
  x: number;
  y: number;
}

interface DragState {
  fromSide: 'question' | 'answer';
  fromId: string;
  pointerX: number;
  pointerY: number;
  hoverTargetId: string | null;
}

interface TestResultRow {
  card: VocabCard;
  chosenAnswerCard: VocabCard | null;
  isCorrect: boolean;
}

function shuffleArray<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export const ConnectWorkspace: React.FC<ConnectWorkspaceProps> = ({
  deck,
  cards,
  onUpdateCards,
  onRecordSession,
}) => {
  const [subMode, setSubMode] = useState<ConnectSubMode>('auto');
  const [batchSize, setBatchSize] = useState<number>(6);
  const [autoAdvance, setAutoAdvance] = useState<boolean>(true);

  // Active sheet items (left = questions in order, right = shuffled answers)
  const [questionCards, setQuestionCards] = useState<VocabCard[]>([]);
  const [answerCards, setAnswerCards] = useState<VocabCard[]>([]);

  // Connections map: questionCardId -> answerCardId
  const [connections, setConnections] = useState<Record<string, string>>({});
  // Auto-mode per-question state
  const [solvedIds, setSolvedIds] = useState<Set<string>>(new Set());
  const [slipIds, setSlipIds] = useState<Set<string>>(new Set());
  const [flashError, setFlashError] = useState<{ qId: string; aId: string } | null>(null);
  const [autoCountdown, setAutoCountdown] = useState<number | null>(null);

  // Click-to-connect selection fallback
  const [pendingSelection, setPendingSelection] = useState<{
    side: 'question' | 'answer';
    id: string;
  } | null>(null);

  // Live pointer drag wire
  const [dragState, setDragState] = useState<DragState | null>(null);

  // Test submission results
  const [testResults, setTestResults] = useState<{
    score: number;
    total: number;
    accuracy: number;
    durationSec: number;
    rows: TestResultRow[];
  } | null>(null);

  // Timing & batch tracking
  const sessionStartRef = useRef<number>(Date.now());
  const seenInRunRef = useRef<Set<string>>(new Set());
  const autoSessionMissedRef = useRef<Set<string>>(new Set());
  const autoSessionTotalRef = useRef<number>(0);

  // Socket DOM geometry
  const stageRef = useRef<HTMLDivElement | null>(null);
  const questionSocketsRef = useRef<Map<string, HTMLButtonElement>>(new Map());
  const answerSocketsRef = useRef<Map<string, HTMLButtonElement>>(new Map());
  const [socketPositions, setSocketPositions] = useState<{
    questions: Record<string, SocketPoint>;
    answers: Record<string, SocketPoint>;
    width: number;
    height: number;
  }>({ questions: {}, answers: {}, width: 0, height: 0 });

  const buildSheet = useCallback(
    (mode: ConnectSubMode, size: number, resetHistory = false) => {
      if (resetHistory) {
        seenInRunRef.current = new Set();
        autoSessionMissedRef.current = new Set();
        autoSessionTotalRef.current = 0;
      }

      let selected: VocabCard[] = [];
      if (mode === 'test') {
        selected = shuffleArray(cards);
      } else if (mode === 'weakest') {
        const now = Date.now();
        const dueOrWeak = selectAlgorithmicBatch(cards, size, now, seenInRunRef.current);
        if (dueOrWeak.length === 0) {
          seenInRunRef.current = new Set();
          selected = selectAlgorithmicBatch(cards, size, now);
        } else {
          selected = dueOrWeak;
        }
      } else {
        const now = Date.now();
        let batch = selectAlgorithmicBatch(cards, size, now, seenInRunRef.current);
        if (batch.length === 0 && cards.length > 0) {
          seenInRunRef.current = new Set();
          batch = selectAlgorithmicBatch(cards, size, now);
        }
        selected = batch;
      }

      selected.forEach((c) => seenInRunRef.current.add(c.id));

      setQuestionCards(selected);
      // Ensure right column order isn't trivially identical to left column when >= 2 items
      let shuffledAnswers = shuffleArray(selected);
      if (selected.length > 1 && shuffledAnswers.every((c, i) => c.id === selected[i].id)) {
        shuffledAnswers = [...shuffledAnswers.slice(1), shuffledAnswers[0]];
      }
      setAnswerCards(shuffledAnswers);
      setConnections({});
      setSolvedIds(new Set());
      setSlipIds(new Set());
      setFlashError(null);
      setAutoCountdown(null);
      setPendingSelection(null);
      setTestResults(null);
      sessionStartRef.current = Date.now();
    },
    [cards],
  );

  useEffect(() => {
    buildSheet(subMode, batchSize, true);
  }, [deck.id, subMode, batchSize, cards.length]);

  const measureSockets = useCallback(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const stageRect = stage.getBoundingClientRect();
    const qPos: Record<string, SocketPoint> = {};
    const aPos: Record<string, SocketPoint> = {};

    questionSocketsRef.current.forEach((el, id) => {
      if (!el) return;
      const r = el.getBoundingClientRect();
      qPos[id] = {
        x: r.left - stageRect.left + r.width / 2,
        y: r.top - stageRect.top + r.height / 2,
      };
    });

    answerSocketsRef.current.forEach((el, id) => {
      if (!el) return;
      const r = el.getBoundingClientRect();
      aPos[id] = {
        x: r.left - stageRect.left + r.width / 2,
        y: r.top - stageRect.top + r.height / 2,
      };
    });

    setSocketPositions({
      questions: qPos,
      answers: aPos,
      width: stageRect.width,
      height: stageRect.height,
    });
  }, []);

  useLayoutEffect(() => {
    measureSockets();
    const stage = stageRef.current;
    if (!stage) return;
    const observer = new ResizeObserver(() => measureSockets());
    observer.observe(stage);
    window.addEventListener('resize', measureSockets);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measureSockets);
    };
  }, [measureSockets, questionCards, answerCards, testResults]);

  const applyConnection = useCallback(
    (qId: string, aId: string) => {
      if (testResults) return;

      if (subMode === 'test') {
        setConnections((prev) => {
          const next = { ...prev };
          // Remove any existing wire pointing to aId so 1-to-1 mapping stays tidy
          for (const [existingQ, existingA] of Object.entries(next)) {
            if (existingA === aId) {
              delete next[existingQ];
            }
          }
          next[qId] = aId;
          return next;
        });
        return;
      }

      // Automatic / Weakest immediate evaluation mode
      if (solvedIds.has(qId)) return;

      const isMatch = qId === aId;
      const elapsedMs = Date.now() - sessionStartRef.current;
      const targetCard = cards.find((c) => c.id === qId);

      if (isMatch) {
        setConnections((prev) => ({ ...prev, [qId]: aId }));
        setSolvedIds((prev) => new Set(prev).add(qId));
        setFlashError(null);

        if (targetCard) {
          const hadSlip = slipIds.has(qId);
          const rating: ReviewRating = hadSlip ? 2 : elapsedMs < 15000 ? 4 : 3;
          const updated = scheduleReview(targetCard, rating, elapsedMs);
          onUpdateCards([updated]);
        }
      } else {
        setSlipIds((prev) => new Set(prev).add(qId));
        autoSessionMissedRef.current.add(qId);
        setFlashError({ qId, aId });
        if (targetCard) {
          const updated = scheduleReview(targetCard, 1, elapsedMs);
          onUpdateCards([updated]);
        }
        window.setTimeout(() => {
          setFlashError((curr) =>
            curr && curr.qId === qId && curr.aId === aId ? null : curr,
          );
        }, 650);
      }
    },
    [cards, onUpdateCards, slipIds, solvedIds, subMode, testResults],
  );

  // Auto-advance timer when a batch finishes in Auto / Weakest mode
  useEffect(() => {
    if (subMode === 'test' || questionCards.length === 0) return;
    if (solvedIds.size === questionCards.length && autoCountdown === null) {
      const durationSec = Math.max(1, Math.round((Date.now() - sessionStartRef.current) / 1000));
      const missed = Array.from(autoSessionMissedRef.current).filter((id) =>
        questionCards.some((q) => q.id === id),
      );
      const score = Math.max(0, questionCards.length - missed.length);
      onRecordSession({
        deckId: deck.id,
        deckTitle: deck.title,
        mode: 'connect_auto',
        score,
        total: questionCards.length,
        accuracy: Math.round((score / questionCards.length) * 100),
        durationSec,
        missedCardIds: missed,
      });
      autoSessionMissedRef.current = new Set();

      if (autoAdvance) {
        setAutoCountdown(2);
      }
    }
  }, [
    autoAdvance,
    autoCountdown,
    deck.id,
    deck.title,
    onRecordSession,
    questionCards,
    solvedIds.size,
    subMode,
  ]);

  useEffect(() => {
    if (autoCountdown === null) return;
    if (autoCountdown <= 0) {
      buildSheet(subMode, batchSize);
      return;
    }
    const timer = window.setTimeout(() => {
      setAutoCountdown((prev) => (prev !== null ? prev - 1 : null));
    }, 650);
    return () => window.clearTimeout(timer);
  }, [autoCountdown, batchSize, buildSheet, subMode]);

  // Pointer drag lifecycle
  const dragOriginRef = useRef<{ x: number; y: number; side: 'question' | 'answer'; id: string } | null>(
    null,
  );

  const startPointerDrag = (
    e: React.PointerEvent,
    side: 'question' | 'answer',
    id: string,
  ) => {
    if (testResults) return;
    if (subMode !== 'test' && side === 'question' && solvedIds.has(id)) return;
    if (
      subMode !== 'test' &&
      side === 'answer' &&
      Object.values(connections).includes(id)
    ) {
      return;
    }

    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();

    dragOriginRef.current = {
      x: e.clientX,
      y: e.clientY,
      side,
      id,
    };

    setDragState({
      fromSide: side,
      fromId: id,
      pointerX: e.clientX - rect.left,
      pointerY: e.clientY - rect.top,
      hoverTargetId: null,
    });
  };

  useEffect(() => {
    if (!dragState) return;

    const handleMove = (e: PointerEvent) => {
      const stage = stageRef.current;
      if (!stage) return;
      const rect = stage.getBoundingClientRect();
      const targetSide = dragState.fromSide === 'question' ? 'answer' : 'question';
      const el = document.elementFromPoint(e.clientX, e.clientY);
      const targetNode = el?.closest(`[data-connect-side="${targetSide}"]`) as HTMLElement | null;
      const hoverTargetId = targetNode?.dataset.connectId ?? null;

      setDragState((prev) =>
        prev
          ? {
              ...prev,
              pointerX: e.clientX - rect.left,
              pointerY: e.clientY - rect.top,
              hoverTargetId,
            }
          : null,
      );
    };

    const handleUp = (e: PointerEvent) => {
      const origin = dragOriginRef.current;
      const movedDist = origin
        ? Math.hypot(e.clientX - origin.x, e.clientY - origin.y)
        : 0;

      const targetSide = dragState.fromSide === 'question' ? 'answer' : 'question';
      const el = document.elementFromPoint(e.clientX, e.clientY);
      const targetNode = el?.closest(`[data-connect-side="${targetSide}"]`) as HTMLElement | null;
      const targetId = targetNode?.dataset.connectId ?? null;

      if (movedDist > 8 && targetId) {
        if (dragState.fromSide === 'question') {
          applyConnection(dragState.fromId, targetId);
        } else {
          applyConnection(targetId, dragState.fromId);
        }
        setPendingSelection(null);
      } else if (movedDist <= 8) {
        // Treat as click-to-select / click-to-pair
        if (!pendingSelection) {
          setPendingSelection({ side: dragState.fromSide, id: dragState.fromId });
        } else if (pendingSelection.side === dragState.fromSide) {
          if (pendingSelection.id === dragState.fromId) {
            setPendingSelection(null);
          } else {
            setPendingSelection({ side: dragState.fromSide, id: dragState.fromId });
          }
        } else {
          if (pendingSelection.side === 'question') {
            applyConnection(pendingSelection.id, dragState.fromId);
          } else {
            applyConnection(dragState.fromId, pendingSelection.id);
          }
          setPendingSelection(null);
        }
      }

      dragOriginRef.current = null;
      setDragState(null);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };
  }, [applyConnection, dragState, pendingSelection]);

  const disconnectQuestion = (qId: string) => {
    if (testResults) return;
    if (subMode !== 'test' && solvedIds.has(qId)) return;
    setConnections((prev) => {
      const next = { ...prev };
      delete next[qId];
      return next;
    });
  };

  const handleAutoStepSolveOne = () => {
    if (subMode === 'test') return;
    const nextUnsolved = questionCards.find((q) => !solvedIds.has(q.id));
    if (!nextUnsolved) return;
    setConnections((prev) => ({ ...prev, [nextUnsolved.id]: nextUnsolved.id }));
    setSolvedIds((prev) => new Set(prev).add(nextUnsolved.id));
    autoSessionMissedRef.current.add(nextUnsolved.id);
    const updated = scheduleReview(nextUnsolved, 1, 8000);
    onUpdateCards([updated]);
  };

  const handleSubmitTest = () => {
    if (questionCards.length === 0) return;
    const now = Date.now();
    const durationSec = Math.max(1, Math.round((now - sessionStartRef.current) / 1000));
    const cardById = new Map(cards.map((c) => [c.id, c]));
    const rows: TestResultRow[] = [];
    const updatedCards: VocabCard[] = [];
    const missedIds: string[] = [];
    let score = 0;

    const avgMsPerItem = Math.round((durationSec * 1000) / questionCards.length);

    for (const qCard of questionCards) {
      const chosenAId = connections[qCard.id];
      const chosenAnswerCard = chosenAId ? cardById.get(chosenAId) ?? null : null;
      const isCorrect = chosenAId === qCard.id;
      if (isCorrect) {
        score += 1;
        updatedCards.push(scheduleReview(qCard, 3, avgMsPerItem, now));
      } else {
        missedIds.push(qCard.id);
        updatedCards.push(scheduleReview(qCard, 1, avgMsPerItem, now));
      }
      rows.push({ card: qCard, chosenAnswerCard, isCorrect });
    }

    const accuracy = Math.round((score / questionCards.length) * 100);
    onUpdateCards(updatedCards);
    onRecordSession({
      deckId: deck.id,
      deckTitle: deck.title,
      mode: 'connect_test',
      score,
      total: questionCards.length,
      accuracy,
      durationSec,
      missedCardIds: missedIds,
    });

    setTestResults({
      score,
      total: questionCards.length,
      accuracy,
      durationSec,
      rows,
    });
  };

  // Compute SVG paths for established connections
  const wireList = useMemo(() => {
    const list: Array<{
      qId: string;
      aId: string;
      start: SocketPoint;
      end: SocketPoint;
      status: 'pending' | 'correct' | 'incorrect';
      indexLabel: string;
    }> = [];

    questionCards.forEach((q, idx) => {
      const aId = connections[q.id];
      if (!aId) return;
      const start = socketPositions.questions[q.id];
      const end = socketPositions.answers[aId];
      if (!start || !end) return;

      let status: 'pending' | 'correct' | 'incorrect' = 'pending';
      if (testResults) {
        status = q.id === aId ? 'correct' : 'incorrect';
      } else if (subMode !== 'test' && solvedIds.has(q.id)) {
        status = 'correct';
      }

      list.push({
        qId: q.id,
        aId,
        start,
        end,
        status,
        indexLabel: String(idx + 1).padStart(2, '0'),
      });
    });

    if (flashError) {
      const start = socketPositions.questions[flashError.qId];
      const end = socketPositions.answers[flashError.aId];
      if (start && end) {
        list.push({
          qId: flashError.qId,
          aId: flashError.aId,
          start,
          end,
          status: 'incorrect',
          indexLabel: '!',
        });
      }
    }

    return list;
  }, [
    connections,
    flashError,
    questionCards,
    socketPositions,
    solvedIds,
    subMode,
    testResults,
  ]);

  const buildBezierPath = (x1: number, y1: number, x2: number, y2: number): string => {
    const dx = Math.abs(x2 - x1);
    const offset = Math.max(44, dx * 0.45);
    const c1x = x1 + (x2 >= x1 ? offset : -offset);
    const c2x = x2 - (x2 >= x1 ? offset : -offset);
    return `M ${x1} ${y1} C ${c1x} ${y1}, ${c2x} ${y2}, ${x2} ${y2}`;
  };

  // Reverse lookup: which question index is wired to each answer
  const answerConnectedByIndex = useMemo(() => {
    const map = new Map<string, { qId: string; label: string }>();
    questionCards.forEach((q, idx) => {
      const aId = connections[q.id];
      if (aId) {
        map.set(aId, { qId: q.id, label: String(idx + 1).padStart(2, '0') });
      }
    });
    return map;
  }, [connections, questionCards]);

  const connectedCount = Object.keys(connections).length;

  if (cards.length === 0) {
    return (
      <div className="bg-white border border-[#DCE1E8] p-10 text-center">
        <h2 className="font-serif text-xl font-semibold text-[#0F172A] mb-2">
          No items in this deck yet
        </h2>
        <p className="text-sm text-[#475569]">
          Open Full List & Export to add vocabulary words or paste a Q&A list.
        </p>
      </div>
    );
  }

  return (
    <section aria-label="Line Connection Workbench" className="space-y-6">
      {/* Control Strip */}
      <div className="bg-white border border-[#DCE1E8] p-4 md:p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div
            role="tablist"
            aria-label="Connect Mode"
            className="inline-flex items-center bg-[#F1F4F8] p-1 border border-[#E2E8F0]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={subMode === 'auto'}
              onClick={() => setSubMode('auto')}
              className={`px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                subMode === 'auto'
                  ? 'bg-white text-[#0F172A] border border-[#DCE1E8]'
                  : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              Automatic Flow
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subMode === 'test'}
              onClick={() => setSubMode('test')}
              className={`px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                subMode === 'test'
                  ? 'bg-white text-[#0F172A] border border-[#DCE1E8]'
                  : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              Full Blind Test ({cards.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subMode === 'weakest'}
              onClick={() => setSubMode('weakest')}
              className={`px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                subMode === 'weakest'
                  ? 'bg-white text-[#0F172A] border border-[#DCE1E8]'
                  : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              Priority Weakest
            </button>
          </div>

          {subMode !== 'test' && (
            <div className="flex items-center gap-2 text-xs text-[#475569]">
              <label htmlFor="batch-size-select" className="whitespace-nowrap">
                Per sheet:
              </label>
              <select
                id="batch-size-select"
                value={batchSize}
                onChange={(e) => setBatchSize(Number(e.target.value))}
                className="bg-white border border-[#DCE1E8] px-2.5 py-1.5 text-xs font-mono text-[#0F172A]"
              >
                <option value={5}>5 pairs</option>
                <option value={6}>6 pairs</option>
                <option value={8}>8 pairs</option>
                <option value={10}>10 pairs</option>
              </select>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {subMode !== 'test' ? (
            <>
              <label className="inline-flex items-center gap-2 text-xs text-[#334155] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={autoAdvance}
                  onChange={(e) => setAutoAdvance(e.target.checked)}
                  className="accent-[#1D4ED8] w-3.5 h-3.5"
                />
                <span>Auto-advance when solved</span>
              </label>
              <button
                type="button"
                onClick={handleAutoStepSolveOne}
                disabled={solvedIds.size === questionCards.length}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#DCE1E8] text-[#334155] hover:bg-[#F1F4F8] disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Solve Next</span>
              </button>
              <button
                type="button"
                onClick={() => buildSheet(subMode, batchSize)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium bg-[#0F172A] text-white hover:bg-[#1E293B] transition-colors whitespace-nowrap shrink-0"
              >
                <ArrowRight className="w-3.5 h-3.5" />
                <span>
                  {autoCountdown !== null ? `Next in ${autoCountdown}s` : 'Next Batch'}
                </span>
              </button>
            </>
          ) : (
            <>
              <span className="font-mono text-xs text-[#475569] tabular-nums">
                {connectedCount} / {questionCards.length} wired
              </span>
              {!testResults ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setConnections({});
                      setPendingSelection(null);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#DCE1E8] text-[#334155] hover:bg-[#F1F4F8] transition-colors whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Clear Lines</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleSubmitTest}
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold bg-[#1D4ED8] text-white hover:bg-[#1E40AF] transition-colors whitespace-nowrap shrink-0"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Submit Test</span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => buildSheet('test', cards.length, true)}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold bg-[#0F172A] text-white hover:bg-[#1E293B] transition-colors whitespace-nowrap shrink-0"
                >
                  <Shuffle className="w-3.5 h-3.5" />
                  <span>New Shuffled Test</span>
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Mode explanation bar (brief, factual, non-filler) */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-[#475569]">
        <p>
          {subMode === 'test'
            ? 'Blind Test: All questions and shuffled answers are visible. Draw lines from questions to answers—grades and answer key stay hidden until you submit.'
            : subMode === 'weakest'
              ? 'Priority Weakest: Algorithm surfaces lowest-retrievability and lapsed items first. Drag or click from a question node to its matching answer.'
              : 'Automatic Flow: Draw a line between a question and its answer to verify immediately and advance automatically through the spaced-repetition queue.'}
        </p>
        <span className="font-mono text-[#64748B] tabular-nums">
          Drag socket-to-socket or click pair
        </span>
      </div>

      {/* Test Score Summary Banner when Test is submitted */}
      {testResults && (
        <div className="bg-white border border-[#DCE1E8] p-6 flex flex-wrap items-center justify-between gap-6">
          <div>
            <p className="font-mono text-xs text-[#475569] mb-1">
              Test Graded · Recorded to Progress Ledger
            </p>
            <h3 className="font-serif text-2xl font-semibold text-[#0F172A] tabular-nums">
              Score: {testResults.score} / {testResults.total} ({testResults.accuracy}%)
            </h3>
          </div>
          <div className="flex items-center gap-8 font-mono text-xs tabular-nums">
            <div>
              <div className="text-[#64748B]">Correct</div>
              <div className="text-base font-semibold text-[#15803D]">{testResults.score}</div>
            </div>
            <div>
              <div className="text-[#64748B]">Missed</div>
              <div className="text-base font-semibold text-[#B91C1C]">
                {testResults.total - testResults.score}
              </div>
            </div>
            <div>
              <div className="text-[#64748B]">Duration</div>
              <div className="text-base font-semibold text-[#0F172A]">
                {testResults.durationSec}s
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Interactive Line-Drawing Stage */}
      <div
        ref={stageRef}
        className="relative bg-white border border-[#DCE1E8] p-4 md:p-8 select-none overflow-hidden"
      >
        {/* SVG Wire Layer */}
        <svg
          width={socketPositions.width}
          height={socketPositions.height}
          className="absolute inset-0 pointer-events-none z-10"
          aria-hidden="true"
        >
          {wireList.map((wire) => {
            const d = buildBezierPath(wire.start.x, wire.start.y, wire.end.x, wire.end.y);
            const stroke =
              wire.status === 'correct'
                ? '#15803D'
                : wire.status === 'incorrect'
                  ? '#B91C1C'
                  : '#1D4ED8';
            const midX = (wire.start.x + wire.end.x) / 2;
            const midY = (wire.start.y + wire.end.y) / 2;

            return (
              <g key={`${wire.qId}-${wire.aId}-${wire.status}`}>
                <path
                  d={d}
                  fill="none"
                  stroke={stroke}
                  strokeWidth={2.5}
                  strokeLinecap="round"
                  strokeDasharray={wire.status === 'incorrect' ? '6 4' : undefined}
                />
                <circle cx={wire.start.x} cy={wire.start.y} r={4} fill={stroke} />
                <circle cx={wire.end.x} cy={wire.end.y} r={4} fill={stroke} />
                <rect
                  x={midX - 13}
                  y={midY - 10}
                  width={26}
                  height={20}
                  rx={3}
                  fill="#FFFFFF"
                  stroke={stroke}
                  strokeWidth={1.25}
                />
                <text
                  x={midX}
                  y={midY + 4}
                  textAnchor="middle"
                  fontSize="10"
                  fontFamily="IBM Plex Mono, monospace"
                  fontWeight="600"
                  fill={stroke}
                >
                  {wire.indexLabel}
                </text>
              </g>
            );
          })}

          {/* Live Drag Wire */}
          {dragState && (() => {
            const origin =
              dragState.fromSide === 'question'
                ? socketPositions.questions[dragState.fromId]
                : socketPositions.answers[dragState.fromId];
            if (!origin) return null;

            const snappedTarget =
              dragState.hoverTargetId &&
              (dragState.fromSide === 'question'
                ? socketPositions.answers[dragState.hoverTargetId]
                : socketPositions.questions[dragState.hoverTargetId]);

            const targetX = snappedTarget ? snappedTarget.x : dragState.pointerX;
            const targetY = snappedTarget ? snappedTarget.y : dragState.pointerY;

            const d =
              dragState.fromSide === 'question'
                ? buildBezierPath(origin.x, origin.y, targetX, targetY)
                : buildBezierPath(targetX, targetY, origin.x, origin.y);

            return (
              <g>
                <path
                  d={d}
                  fill="none"
                  stroke="#1D4ED8"
                  strokeWidth={2.5}
                  strokeLinecap="round"
                />
                <circle cx={origin.x} cy={origin.y} r={5} fill="#1D4ED8" />
                <circle cx={targetX} cy={targetY} r={5} fill="#1D4ED8" />
              </g>
            );
          })()}
        </svg>

        {/* Two Columns with generous central wiring channel */}
        <div className="relative z-20 grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_120px_minmax(0,1fr)] lg:grid-cols-[minmax(0,1fr)_180px_minmax(0,1fr)] gap-y-6 md:gap-y-0">
          {/* Questions Column */}
          <div className="space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-[#E2E8F0]">
              <h3 className="font-mono text-xs font-semibold text-[#334155]">
                Questions / Prompts
              </h3>
              <span className="font-mono text-xs text-[#64748B] tabular-nums">
                {questionCards.length} items
              </span>
            </div>

            {questionCards.map((card, index) => {
              const wiredAnswerId = connections[card.id];
              const isSolved = subMode !== 'test' && solvedIds.has(card.id);
              const isFlashingError = flashError?.qId === card.id;
              const isSelected =
                pendingSelection?.side === 'question' && pendingSelection.id === card.id;
              const isDragTarget =
                dragState?.fromSide === 'answer' && dragState.hoverTargetId === card.id;
              const isTestCorrect = testResults && wiredAnswerId === card.id;
              const isTestWrong = testResults && wiredAnswerId !== card.id;

              let borderClass = 'border-[#DCE1E8] bg-[#F8FAFC] hover:border-[#94A3B8]';
              if (isSelected || isDragTarget) {
                borderClass = 'border-[#1D4ED8] bg-[#EFF6FF]';
              } else if (isSolved || isTestCorrect) {
                borderClass = 'border-[#15803D] bg-[#F0FDF4]';
              } else if (isFlashingError || isTestWrong) {
                borderClass = 'border-[#B91C1C] bg-[#FEF2F2]';
              } else if (wiredAnswerId) {
                borderClass = 'border-[#1D4ED8] bg-white';
              }

              return (
                <div
                  key={card.id}
                  data-connect-side="question"
                  data-connect-id={card.id}
                  onPointerDown={(e) => startPointerDrag(e, 'question', card.id)}
                  className={`relative flex items-center justify-between gap-3 p-3.5 border transition-colors cursor-grab active:cursor-grabbing touch-none ${borderClass}`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-xs text-[#64748B] mb-1">
                      <span className="font-mono tabular-nums font-semibold text-[#334155]">
                        {String(index + 1).padStart(2, '0')}
                      </span>
                      {card.partOfSpeech && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{card.partOfSpeech}</span>
                        </>
                      )}
                      {isSolved && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#15803D] font-medium inline-flex items-center gap-1">
                            <Check className="w-3 h-3" /> Matched
                          </span>
                        </>
                      )}
                      {isFlashingError && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#B91C1C] font-medium inline-flex items-center gap-1">
                            <X className="w-3 h-3" /> Mismatch
                          </span>
                        </>
                      )}
                    </div>
                    <p className="font-serif text-base font-semibold text-[#0F172A] break-words">
                      {card.question}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {subMode === 'test' && wiredAnswerId && !testResults && (
                      <button
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() => disconnectQuestion(card.id)}
                        title="Disconnect line"
                        aria-label={`Disconnect ${card.question}`}
                        className="p-1 text-[#64748B] hover:text-[#B91C1C] transition-colors"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}

                    <button
                      type="button"
                      ref={(el) => {
                        if (el) questionSocketsRef.current.set(card.id, el);
                        else questionSocketsRef.current.delete(card.id);
                      }}
                      aria-label={`Connect from ${card.question}`}
                      className={`w-5 h-5 rounded-full border-2 flex items-center justify-center transition-colors ${
                        isSolved || isTestCorrect
                          ? 'border-[#15803D] bg-[#15803D]'
                          : isFlashingError || isTestWrong
                            ? 'border-[#B91C1C] bg-[#B91C1C]'
                            : wiredAnswerId || isSelected
                              ? 'border-[#1D4ED8] bg-[#1D4ED8]'
                              : 'border-[#64748B] bg-white'
                      }`}
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-white" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Center Channel Spacer (desktop) */}
          <div className="hidden md:block" aria-hidden="true" />

          {/* Answers Column */}
          <div className="space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-[#E2E8F0]">
              <h3 className="font-mono text-xs font-semibold text-[#334155]">
                Answers / Definitions
              </h3>
              <span className="font-mono text-xs text-[#64748B]">Shuffled</span>
            </div>

            {answerCards.map((card) => {
              const wiredInfo = answerConnectedByIndex.get(card.id);
              const isSolvedAnswer =
                subMode !== 'test' && wiredInfo && solvedIds.has(wiredInfo.qId);
              const isFlashingError = flashError?.aId === card.id;
              const isSelected =
                pendingSelection?.side === 'answer' && pendingSelection.id === card.id;
              const isDragTarget =
                dragState?.fromSide === 'question' && dragState.hoverTargetId === card.id;

              let borderClass = 'border-[#DCE1E8] bg-[#F8FAFC] hover:border-[#94A3B8]';
              if (isSelected || isDragTarget) {
                borderClass = 'border-[#1D4ED8] bg-[#EFF6FF]';
              } else if (isSolvedAnswer) {
                borderClass = 'border-[#15803D] bg-[#F0FDF4]';
              } else if (isFlashingError) {
                borderClass = 'border-[#B91C1C] bg-[#FEF2F2]';
              } else if (wiredInfo) {
                borderClass = 'border-[#1D4ED8] bg-white';
              }

              return (
                <div
                  key={card.id}
                  data-connect-side="answer"
                  data-connect-id={card.id}
                  onPointerDown={(e) => startPointerDrag(e, 'answer', card.id)}
                  className={`relative flex items-center gap-3 p-3.5 border transition-colors cursor-pointer touch-none ${borderClass}`}
                >
                  <button
                    type="button"
                    ref={(el) => {
                      if (el) answerSocketsRef.current.set(card.id, el);
                      else answerSocketsRef.current.delete(card.id);
                    }}
                    aria-label={`Connect to answer: ${card.answer}`}
                    className={`w-5 h-5 rounded-full border-2 shrink-0 flex items-center justify-center transition-colors ${
                      isSolvedAnswer
                        ? 'border-[#15803D] bg-[#15803D]'
                        : isFlashingError
                          ? 'border-[#B91C1C] bg-[#B91C1C]'
                          : wiredInfo || isSelected
                            ? 'border-[#1D4ED8] bg-[#1D4ED8]'
                            : 'border-[#64748B] bg-white'
                    }`}
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-white" />
                  </button>

                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-[#0F172A] leading-snug break-words">
                      {card.answer}
                    </p>
                  </div>

                  {wiredInfo && (
                    <span className="font-mono text-xs font-semibold text-[#1D4ED8] tabular-nums shrink-0">
                      #{wiredInfo.label}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Full Answer Key Review after Test Submission */}
      {testResults && (
        <div className="bg-white border border-[#DCE1E8] overflow-hidden">
          <div className="px-6 py-4 border-b border-[#E2E8F0] flex items-center justify-between">
            <h3 className="font-serif text-lg font-semibold text-[#0F172A]">
              Submitted Answer Key & Comparison
            </h3>
            <span className="font-mono text-xs text-[#475569] tabular-nums">
              {testResults.total} items reviewed
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs font-mono text-[#475569]">
                  <th className="py-3 px-4 w-12">#</th>
                  <th className="py-3 px-4">Question</th>
                  <th className="py-3 px-4">Your Connection</th>
                  <th className="py-3 px-4">Correct Answer</th>
                  <th className="py-3 px-4 w-28">Result</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {testResults.rows.map((row, idx) => (
                  <tr key={row.card.id} className="hover:bg-[#F8FAFC]">
                    <td className="py-3 px-4 font-mono text-xs text-[#64748B] tabular-nums">
                      {String(idx + 1).padStart(2, '0')}
                    </td>
                    <td className="py-3 px-4 font-serif font-semibold text-[#0F172A]">
                      {row.card.question}
                    </td>
                    <td className="py-3 px-4 text-[#334155]">
                      {row.chosenAnswerCard ? (
                        row.chosenAnswerCard.answer
                      ) : (
                        <span className="text-[#94A3B8] italic">Not wired</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-[#0F172A]">{row.card.answer}</td>
                    <td className="py-3 px-4 font-mono text-xs">
                      {row.isCorrect ? (
                        <span className="inline-flex items-center gap-1 text-[#15803D] font-semibold">
                          <Check className="w-3.5 h-3.5" /> Correct
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[#B91C1C] font-semibold">
                          <X className="w-3.5 h-3.5" /> Missed
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
};
