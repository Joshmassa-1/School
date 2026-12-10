import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Check, Eye, HelpCircle, RotateCcw, X } from 'lucide-react';
import {
  computeRetrievability,
  findConfusableDistractors,
  previewNextIntervals,
  scheduleReview,
  selectAlgorithmicBatch,
} from '../lib/srs';
import { ReviewRating, StudySession, VocabCard, VocabDeck } from '../types/vocab';

interface ScientificStudyModesProps {
  deck: VocabDeck;
  cards: VocabCard[];
  onUpdateCards: (updatedCards: VocabCard[]) => void;
  onRecordSession: (session: Omit<StudySession, 'id' | 'ownerId' | 'createdAtMs'>) => void;
}

type DrillKind = 'active_recall' | 'discrimination' | 'cloze';

function isCloseMatch(input: string, target: string): boolean {
  const cleanA = input.trim().toLowerCase().replace(/[^a-z0-9\s]/g, '');
  const cleanB = target.trim().toLowerCase().replace(/[^a-z0-9\s]/g, '');
  if (!cleanA) return false;
  if (cleanA === cleanB) return true;
  // Allow single-character typo (Levenshtein distance <= 1) on words >= 5 chars
  if (cleanB.length >= 5 && Math.abs(cleanA.length - cleanB.length) <= 1) {
    let diffs = 0;
    let i = 0;
    let j = 0;
    while (i < cleanA.length && j < cleanB.length) {
      if (cleanA[i] !== cleanB[j]) {
        diffs++;
        if (diffs > 1) return false;
        if (cleanA.length > cleanB.length) i++;
        else if (cleanB.length > cleanA.length) j++;
        else {
          i++;
          j++;
        }
      } else {
        i++;
        j++;
      }
    }
    diffs += cleanA.length - i + (cleanB.length - j);
    return diffs <= 1;
  }
  return false;
}

export const ScientificStudyModes: React.FC<ScientificStudyModesProps> = ({
  deck,
  cards,
  onUpdateCards,
  onRecordSession,
}) => {
  const [drillKind, setDrillKind] = useState<DrillKind>('active_recall');
  const [queue, setQueue] = useState<VocabCard[]>([]);
  const [index, setIndex] = useState<number>(0);
  const [sessionScore, setSessionScore] = useState<number>(0);
  const [missedIds, setMissedIds] = useState<string[]>([]);
  const [completed, setCompleted] = useState<boolean>(false);

  // Active Recall state
  const [recallInput, setRecallInput] = useState<string>('');
  const [isRevealed, setIsRevealed] = useState<boolean>(false);
  const [showHint, setShowHint] = useState<boolean>(false);

  // Discrimination state
  const [options, setOptions] = useState<VocabCard[]>([]);
  const [pickedOptionId, setPickedOptionId] = useState<string | null>(null);

  // Cloze state
  const [clozeInput, setClozeInput] = useState<string>('');
  const [clozeResult, setClozeResult] = useState<'correct' | 'incorrect' | null>(null);
  const [clozeLetterReveal, setClozeLetterReveal] = useState<number>(0);

  const itemStartRef = useRef<number>(Date.now());
  const drillStartRef = useRef<number>(Date.now());

  const startSession = useCallback(
    (kind: DrillKind) => {
      const batchSize = Math.min(10, cards.length);
      const selected = selectAlgorithmicBatch(cards, batchSize, Date.now());
      setQueue(selected);
      setIndex(0);
      setSessionScore(0);
      setMissedIds([]);
      setCompleted(false);
      setRecallInput('');
      setIsRevealed(false);
      setShowHint(false);
      setPickedOptionId(null);
      setClozeInput('');
      setClozeResult(null);
      setClozeLetterReveal(0);
      itemStartRef.current = Date.now();
      drillStartRef.current = Date.now();

      if (kind === 'discrimination' && selected[0]) {
        const distractors = findConfusableDistractors(selected[0], cards, 3);
        const mixed = [selected[0], ...distractors].sort(() => Math.random() - 0.5);
        setOptions(mixed);
      }
    },
    [cards],
  );

  useEffect(() => {
    startSession(drillKind);
  }, [deck.id, drillKind, cards.length]);

  const currentCard = queue[index] ?? null;

  const advanceToNext = useCallback(
    (wasCorrect: boolean, cardId: string) => {
      const nextScore = wasCorrect ? sessionScore + 1 : sessionScore;
      const nextMissed = wasCorrect ? missedIds : [...missedIds, cardId];

      if (index + 1 >= queue.length) {
        setSessionScore(nextScore);
        setMissedIds(nextMissed);
        setCompleted(true);
        const durationSec = Math.max(1, Math.round((Date.now() - drillStartRef.current) / 1000));
        onRecordSession({
          deckId: deck.id,
          deckTitle: deck.title,
          mode: drillKind,
          score: nextScore,
          total: queue.length,
          accuracy: Math.round((nextScore / Math.max(1, queue.length)) * 100),
          durationSec,
          missedCardIds: nextMissed,
        });
        return;
      }

      const nextIdx = index + 1;
      const nextCard = queue[nextIdx];
      setSessionScore(nextScore);
      setMissedIds(nextMissed);
      setIndex(nextIdx);
      setRecallInput('');
      setIsRevealed(false);
      setShowHint(false);
      setPickedOptionId(null);
      setClozeInput('');
      setClozeResult(null);
      setClozeLetterReveal(0);
      itemStartRef.current = Date.now();

      if (drillKind === 'discrimination' && nextCard) {
        const distractors = findConfusableDistractors(nextCard, cards, 3);
        setOptions([nextCard, ...distractors].sort(() => Math.random() - 0.5));
      }
    },
    [cards, deck.id, deck.title, drillKind, index, missedIds, onRecordSession, queue, sessionScore],
  );

  const handleRateActiveRecall = (rating: ReviewRating) => {
    if (!currentCard) return;
    const elapsedMs = Date.now() - itemStartRef.current;
    const updated = scheduleReview(currentCard, rating, elapsedMs);
    onUpdateCards([updated]);
    advanceToNext(rating >= 2, currentCard.id);
  };

  const handlePickDiscrimination = (optionId: string) => {
    if (!currentCard || pickedOptionId) return;
    const elapsedMs = Date.now() - itemStartRef.current;
    const isCorrect = optionId === currentCard.id;
    setPickedOptionId(optionId);
    const rating: ReviewRating = isCorrect ? (elapsedMs < 6000 ? 4 : 3) : 1;
    const updated = scheduleReview(currentCard, rating, elapsedMs);
    onUpdateCards([updated]);
  };

  const handleSubmitCloze = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentCard || clozeResult) return;
    const elapsedMs = Date.now() - itemStartRef.current;
    const matched = isCloseMatch(clozeInput, currentCard.question);
    setClozeResult(matched ? 'correct' : 'incorrect');
    const rating: ReviewRating = matched
      ? clozeLetterReveal === 0
        ? 4
        : 3
      : 1;
    const updated = scheduleReview(currentCard, rating, elapsedMs);
    onUpdateCards([updated]);
  };

  const intervalPreviews = useMemo(() => {
    if (!currentCard) return null;
    return previewNextIntervals(currentCard);
  }, [currentCard]);

  if (cards.length < 2) {
    return (
      <div className="bg-white border border-[#DCE1E8] p-10 text-center">
        <h2 className="font-serif text-xl font-semibold text-[#0F172A] mb-2">
          Add at least 2 items to run cognitive drills
        </h2>
        <p className="text-sm text-[#475569]">
          Discriminative comparison and spaced-repetition queuing require 2 or more items.
        </p>
      </div>
    );
  }

  return (
    <section aria-label="Scientific Study Modes" className="space-y-6">
      {/* Mode Selector Bar */}
      <div className="bg-white border border-[#DCE1E8] p-4 md:p-5 flex flex-wrap items-center justify-between gap-4">
        <div
          role="tablist"
          aria-label="Cognitive Drill Method"
          className="inline-flex flex-wrap items-center bg-[#F1F4F8] p-1 border border-[#E2E8F0]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={drillKind === 'active_recall'}
            onClick={() => setDrillKind('active_recall')}
            className={`px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              drillKind === 'active_recall'
                ? 'bg-white text-[#0F172A] border border-[#DCE1E8]'
                : 'text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            Active Recall (FSRS)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={drillKind === 'discrimination'}
            onClick={() => setDrillKind('discrimination')}
            className={`px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              drillKind === 'discrimination'
                ? 'bg-white text-[#0F172A] border border-[#DCE1E8]'
                : 'text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            Confusable Discrimination
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={drillKind === 'cloze'}
            onClick={() => setDrillKind('cloze')}
            className={`px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              drillKind === 'cloze'
                ? 'bg-white text-[#0F172A] border border-[#DCE1E8]'
                : 'text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            Reverse Production
          </button>
        </div>

        <div className="flex items-center gap-4 font-mono text-xs text-[#475569] tabular-nums">
          <span>
            Item {Math.min(index + 1, queue.length)} / {queue.length}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Score {sessionScore} / {queue.length}
          </span>
          <button
            type="button"
            onClick={() => startSession(drillKind)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 font-sans font-medium border border-[#DCE1E8] text-[#334155] hover:bg-[#F1F4F8] transition-colors whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>New Queue</span>
          </button>
        </div>
      </div>

      {/* Method Rationale Line */}
      <p className="text-xs text-[#475569] px-1">
        {drillKind === 'active_recall' &&
          'Retrieval Practice + Confidence Calibration: Retrieve the meaning before checking, then rate memory effort to compute your next Ebbinghaus spacing interval.'}
        {drillKind === 'discrimination' &&
          'Desirable Difficulty: Lures are dynamically selected by shared part-of-speech and length so you must discriminate fine semantic boundaries.'}
        {drillKind === 'cloze' &&
          'Bidirectional Production: Given the definition and masked context, produce the exact term from memory to strengthen active-use pathways.'}
      </p>

      {/* Main Drill Stage */}
      {completed ? (
        <div className="bg-white border border-[#DCE1E8] p-8 md:p-12 max-w-3xl mx-auto">
          <p className="font-mono text-xs text-[#15803D] mb-2">
            Session Logged · Memory Intervals Updated
          </p>
          <h2 className="font-serif text-3xl font-semibold text-[#0F172A] mb-3 tabular-nums">
            {sessionScore} / {queue.length} ({Math.round((sessionScore / queue.length) * 100)}%)
          </h2>
          <p className="text-sm text-[#475569] mb-6 leading-relaxed">
            Your stability and difficulty parameters have been updated for all {queue.length} items.
            Missed items are scheduled for rapid re-exposure in the next queue.
          </p>
          <button
            type="button"
            onClick={() => startSession(drillKind)}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold bg-[#0F172A] text-white hover:bg-[#1E293B] transition-colors"
          >
            <ArrowRight className="w-4 h-4" />
            <span>Start Next Algorithmic Batch</span>
          </button>
        </div>
      ) : currentCard ? (
        <div className="bg-white border border-[#DCE1E8] p-6 md:p-10 max-w-3xl mx-auto space-y-6">
          {/* Card Telemetry Header */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[#E2E8F0] text-xs text-[#64748B]">
            <div className="flex items-center gap-2">
              <span className="font-mono text-[#334155] font-medium">
                {currentCard.partOfSpeech || 'term'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                Stability {currentCard.stability.toFixed(1)}d
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                Recall {Math.round(computeRetrievability(currentCard) * 100)}%
              </span>
            </div>
            {currentCard.hint && drillKind !== 'cloze' && (
              <button
                type="button"
                onClick={() => setShowHint((v) => !v)}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#1D4ED8] hover:underline"
              >
                <HelpCircle className="w-3.5 h-3.5" />
                <span>{showHint ? 'Hide Root Hint' : 'Show Root Hint'}</span>
              </button>
            )}
          </div>

          {showHint && currentCard.hint && drillKind !== 'cloze' && (
            <div className="bg-[#F8FAFC] border border-[#E2E8F0] px-4 py-2.5 text-xs text-[#334155]">
              Root / Note: {currentCard.hint}
            </div>
          )}

          {/* DRILL 1: ACTIVE RECALL */}
          {drillKind === 'active_recall' && (
            <div className="space-y-6">
              <div>
                <p className="font-mono text-xs text-[#64748B] mb-2">Prompt</p>
                <h2 className="font-serif text-3xl md:text-4xl font-semibold text-[#0F172A]">
                  {currentCard.question}
                </h2>
              </div>

              {!isRevealed ? (
                <div className="space-y-4">
                  <div>
                    <label
                      htmlFor="recall-scratchpad"
                      className="block text-xs font-medium text-[#475569] mb-1.5"
                    >
                      Optional retrieval scratchpad (forces explicit recall before checking)
                    </label>
                    <input
                      id="recall-scratchpad"
                      type="text"
                      value={recallInput}
                      onChange={(e) => setRecallInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') setIsRevealed(true);
                      }}
                      placeholder="Type your remembered meaning or press Reveal Answer..."
                      className="w-full border border-[#DCE1E8] px-3.5 py-2.5 text-sm text-[#0F172A] focus:outline-none focus:border-[#1D4ED8]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsRevealed(true)}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold bg-[#1D4ED8] text-white hover:bg-[#1E40AF] transition-colors"
                  >
                    <Eye className="w-4 h-4" />
                    <span>Reveal Answer</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-6 pt-2">
                  <div className="bg-[#F8FAFC] border border-[#DCE1E8] p-5 space-y-2">
                    <p className="font-mono text-xs text-[#475569]">Answer</p>
                    <p className="text-lg font-medium text-[#0F172A]">{currentCard.answer}</p>
                    {currentCard.example && (
                      <p className="text-sm text-[#475569] pt-1 italic">
                        “{currentCard.example}”
                      </p>
                    )}
                    {recallInput.trim() && (
                      <p className="text-xs text-[#64748B] pt-2 border-t border-[#E2E8F0]">
                        Your attempt: {recallInput}
                      </p>
                    )}
                  </div>

                  {intervalPreviews && (
                    <div>
                      <p className="text-xs font-medium text-[#475569] mb-2.5">
                        Calibrate recall quality to schedule next review:
                      </p>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                        <button
                          type="button"
                          onClick={() => handleRateActiveRecall(1)}
                          className="p-3 border border-[#FECACA] bg-[#FEF2F2] text-left hover:border-[#B91C1C] transition-colors"
                        >
                          <div className="text-xs font-semibold text-[#B91C1C]">1 · Forgot</div>
                          <div className="font-mono text-xs text-[#7F1D1D] tabular-nums mt-0.5">
                            {intervalPreviews[1]}
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRateActiveRecall(2)}
                          className="p-3 border border-[#FDE68A] bg-[#FFFBEB] text-left hover:border-[#B45309] transition-colors"
                        >
                          <div className="text-xs font-semibold text-[#B45309]">2 · Hard</div>
                          <div className="font-mono text-xs text-[#78350F] tabular-nums mt-0.5">
                            {intervalPreviews[2]}
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRateActiveRecall(3)}
                          className="p-3 border border-[#BFDBFE] bg-[#EFF6FF] text-left hover:border-[#1D4ED8] transition-colors"
                        >
                          <div className="text-xs font-semibold text-[#1D4ED8]">3 · Good</div>
                          <div className="font-mono text-xs text-[#1E3A8A] tabular-nums mt-0.5">
                            {intervalPreviews[3]}
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRateActiveRecall(4)}
                          className="p-3 border border-[#BBF7D0] bg-[#F0FDF4] text-left hover:border-[#15803D] transition-colors"
                        >
                          <div className="text-xs font-semibold text-[#15803D]">4 · Easy</div>
                          <div className="font-mono text-xs text-[#14532D] tabular-nums mt-0.5">
                            {intervalPreviews[4]}
                          </div>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* DRILL 2: CONFUSABLE DISCRIMINATION */}
          {drillKind === 'discrimination' && (
            <div className="space-y-6">
              <div>
                <p className="font-mono text-xs text-[#64748B] mb-2">
                  Select the exact definition for:
                </p>
                <h2 className="font-serif text-3xl font-semibold text-[#0F172A]">
                  {currentCard.question}
                </h2>
              </div>

              <div className="space-y-2.5">
                {options.map((opt, idx) => {
                  const isPicked = pickedOptionId === opt.id;
                  const isTarget = opt.id === currentCard.id;
                  let rowStyle = 'border-[#DCE1E8] bg-[#F8FAFC] hover:border-[#1D4ED8]';
                  if (pickedOptionId) {
                    if (isTarget) {
                      rowStyle = 'border-[#15803D] bg-[#F0FDF4]';
                    } else if (isPicked && !isTarget) {
                      rowStyle = 'border-[#B91C1C] bg-[#FEF2F2]';
                    } else {
                      rowStyle = 'border-[#E2E8F0] bg-white opacity-60';
                    }
                  }

                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={Boolean(pickedOptionId)}
                      onClick={() => handlePickDiscrimination(opt.id)}
                      className={`w-full text-left p-4 border transition-colors flex items-start justify-between gap-4 ${rowStyle}`}
                    >
                      <div className="flex items-start gap-3">
                        <span className="font-mono text-xs font-semibold text-[#64748B] mt-0.5">
                          {String.fromCharCode(65 + idx)}
                        </span>
                        <div>
                          <p className="text-sm text-[#0F172A] leading-snug">{opt.answer}</p>
                          {pickedOptionId && (
                            <p className="font-mono text-xs text-[#475569] mt-1">
                              Term: {opt.question}
                            </p>
                          )}
                        </div>
                      </div>
                      {pickedOptionId && isTarget && (
                        <span className="inline-flex items-center gap-1 font-mono text-xs text-[#15803D] font-semibold shrink-0">
                          <Check className="w-3.5 h-3.5" /> Match
                        </span>
                      )}
                      {pickedOptionId && isPicked && !isTarget && (
                        <span className="inline-flex items-center gap-1 font-mono text-xs text-[#B91C1C] font-semibold shrink-0">
                          <X className="w-3.5 h-3.5" /> Lure
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {pickedOptionId && (
                <div className="flex items-center justify-between pt-2">
                  <span className="text-xs text-[#475569]">
                    {currentCard.example ? `Example: ${currentCard.example}` : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      advanceToNext(pickedOptionId === currentCard.id, currentCard.id)
                    }
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#0F172A] text-white hover:bg-[#1E293B] transition-colors shrink-0"
                  >
                    <span>Continue</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          )}

          {/* DRILL 3: REVERSE PRODUCTION (CLOZE) */}
          {drillKind === 'cloze' && (
            <div className="space-y-6">
              <div>
                <p className="font-mono text-xs text-[#64748B] mb-2">
                  Definition to Produce
                </p>
                <h2 className="font-serif text-2xl font-semibold text-[#0F172A] leading-snug">
                  {currentCard.answer}
                </h2>
              </div>

              {currentCard.example && (
                <div className="bg-[#F8FAFC] border border-[#E2E8F0] p-4 text-sm text-[#334155]">
                  Context:{' '}
                  {currentCard.example.replace(
                    new RegExp(currentCard.question.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'),
                    '________',
                  )}
                </div>
              )}

              <form onSubmit={handleSubmitCloze} className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="cloze-word-input" className="text-xs font-medium text-[#475569]">
                    Type the matching term or phrase
                    {clozeLetterReveal > 0 && (
                      <span className="font-mono text-[#1D4ED8] ml-2">
                        Prefix: {currentCard.question.slice(0, clozeLetterReveal)}...
                      </span>
                    )}
                  </label>
                  {!clozeResult && (
                    <button
                      type="button"
                      onClick={() =>
                        setClozeLetterReveal((n) =>
                          Math.min(currentCard.question.length - 1, n + 2),
                        )
                      }
                      className="text-xs font-medium text-[#1D4ED8] hover:underline"
                    >
                      Reveal Next 2 Letters
                    </button>
                  )}
                </div>

                <div className="flex flex-col sm:flex-row gap-3">
                  <input
                    id="cloze-word-input"
                    type="text"
                    value={clozeInput}
                    disabled={Boolean(clozeResult)}
                    onChange={(e) => setClozeInput(e.target.value)}
                    placeholder="Enter exact vocabulary word..."
                    className="flex-1 border border-[#DCE1E8] px-3.5 py-2.5 text-sm text-[#0F172A] focus:outline-none focus:border-[#1D4ED8]"
                  />
                  {!clozeResult && (
                    <button
                      type="submit"
                      className="px-5 py-2.5 text-sm font-semibold bg-[#1D4ED8] text-white hover:bg-[#1E40AF] transition-colors shrink-0"
                    >
                      Check Answer
                    </button>
                  )}
                </div>
              </form>

              {clozeResult && (
                <div
                  className={`p-4 border flex flex-wrap items-center justify-between gap-4 ${
                    clozeResult === 'correct'
                      ? 'border-[#15803D] bg-[#F0FDF4]'
                      : 'border-[#B91C1C] bg-[#FEF2F2]'
                  }`}
                >
                  <div>
                    <div
                      className={`inline-flex items-center gap-1.5 text-xs font-semibold mb-1 ${
                        clozeResult === 'correct' ? 'text-[#15803D]' : 'text-[#B91C1C]'
                      }`}
                    >
                      {clozeResult === 'correct' ? (
                        <>
                          <Check className="w-3.5 h-3.5" /> Correct Production
                        </>
                      ) : (
                        <>
                          <X className="w-3.5 h-3.5" /> Answer: {currentCard.question}
                        </>
                      )}
                    </div>
                    {currentCard.hint && (
                      <p className="text-xs text-[#475569]">{currentCard.hint}</p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => advanceToNext(clozeResult === 'correct', currentCard.id)}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#0F172A] text-white hover:bg-[#1E293B] transition-colors"
                  >
                    <span>Next Item</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      ) : null}
    </section>
  );
};
