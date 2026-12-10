import { MemoryStage, ReviewRating, VocabCard } from '../types/vocab';

const DAY_MS = 86_400_000;

/**
 * Ebbinghaus exponential forgetting curve:
 * R(t, S) = exp(ln(0.9) * t / S)
 * Returns recall probability in [0, 1].
 */
export function computeRetrievability(card: VocabCard, now = Date.now()): number {
  if (card.repetitions === 0 || card.lastReviewedAt === 0 || card.stability <= 0) {
    return 0;
  }
  const elapsedDays = Math.max(0, (now - card.lastReviewedAt) / DAY_MS);
  const r = Math.exp((Math.log(0.9) * elapsedDays) / card.stability);
  return Math.max(0, Math.min(1, r));
}

export function getMemoryStage(card: VocabCard, now = Date.now()): MemoryStage {
  if (card.attemptCount === 0) return 'new';
  const r = computeRetrievability(card, now);
  if (card.lapses > card.correctCount || card.stability < 1.2 || r < 0.72) {
    return 'fragile';
  }
  if (card.stability >= 7 && card.repetitions >= 3 && r >= 0.85) {
    return 'mastered';
  }
  return 'learning';
}

export function isCardDue(card: VocabCard, now = Date.now()): boolean {
  if (card.attemptCount === 0) return true;
  return card.nextReviewAt <= now;
}

/**
 * FSRS / SM-2 hybrid scheduler with response-latency calibration.
 * Rating: 1 = Forgot, 2 = Hard, 3 = Good, 4 = Easy.
 */
export function scheduleReview(
  card: VocabCard,
  rating: ReviewRating,
  responseMs: number,
  now = Date.now(),
): VocabCard {
  const clampedMs = Math.max(400, Math.min(120_000, responseMs));
  const prevAttempts = card.attemptCount;
  const newAttemptCount = prevAttempts + 1;
  const newAvgMs =
    prevAttempts === 0
      ? clampedMs
      : Math.round((card.avgResponseMs * prevAttempts + clampedMs) / newAttemptCount);

  // Latency penalty: sluggish retrieval (> 9s) nudges difficulty slightly up
  const latencyPenalty = clampedMs > 9000 ? 0.04 : clampedMs < 2500 ? -0.02 : 0;

  let newDifficulty = card.difficulty;
  if (rating === 1) newDifficulty += 0.14;
  else if (rating === 2) newDifficulty += 0.05;
  else if (rating === 3) newDifficulty -= 0.03;
  else if (rating === 4) newDifficulty -= 0.08;
  newDifficulty = Math.max(0.1, Math.min(0.95, Number((newDifficulty + latencyPenalty).toFixed(3))));

  const retrievability = computeRetrievability(card, now);
  let newStability = card.stability;
  let newRepetitions = card.repetitions;
  let newLapses = card.lapses;
  let newCorrectCount = card.correctCount;

  if (rating === 1) {
    // Lapse: rapid re-learning interval (12 minutes -> ~0.25 day stability)
    newStability = Math.max(0.25, card.stability * 0.3);
    newRepetitions = 0;
    newLapses += 1;
  } else {
    newCorrectCount += 1;
    newRepetitions += 1;

    if (card.repetitions === 0 || card.stability <= 0) {
      // Initial encoding stability in days
      newStability = rating === 2 ? 0.5 : rating === 3 ? 1.2 : 3.0;
    } else {
      // Spacing bonus: successful recall at lower retrievability strengthens memory more
      const spacingBonus = 1 + (1 - retrievability) * 1.4;
      const ratingFactor = rating === 2 ? 1.15 : rating === 3 ? 1.85 : 2.55;
      const difficultyFactor = 1.15 - newDifficulty * 0.55;
      newStability = Math.min(
        365,
        Math.max(0.4, card.stability * ratingFactor * difficultyFactor * spacingBonus),
      );
    }
  }

  newStability = Number(newStability.toFixed(2));
  const nextIntervalMs =
    rating === 1 ? 10 * 60 * 1000 : Math.round(newStability * DAY_MS);

  return {
    ...card,
    stability: newStability,
    difficulty: newDifficulty,
    repetitions: newRepetitions,
    lapses: newLapses,
    correctCount: newCorrectCount,
    attemptCount: newAttemptCount,
    avgResponseMs: newAvgMs,
    lastReviewedAt: now,
    nextReviewAt: now + nextIntervalMs,
  };
}

export function formatIntervalLabel(msDelta: number): string {
  const mins = Math.round(msDelta / 60_000);
  if (mins < 60) return `${Math.max(1, mins)}m`;
  const hours = Math.round(msDelta / 3_600_000);
  if (hours < 24) return `${hours}h`;
  const days = Math.round(msDelta / DAY_MS);
  if (days < 30) return `${days}d`;
  const months = Math.round(days / 30);
  return `${months}mo`;
}

export function previewNextIntervals(
  card: VocabCard,
  now = Date.now(),
): Record<ReviewRating, string> {
  return {
    1: formatIntervalLabel(scheduleReview(card, 1, 4000, now).nextReviewAt - now),
    2: formatIntervalLabel(scheduleReview(card, 2, 4000, now).nextReviewAt - now),
    3: formatIntervalLabel(scheduleReview(card, 3, 4000, now).nextReviewAt - now),
    4: formatIntervalLabel(scheduleReview(card, 4, 4000, now).nextReviewAt - now),
  };
}

/**
 * Selects the optimal next study batch ordered by urgency:
 * 1. Fragile / overdue items (lowest retrievability first)
 * 2. Unseen new items (interleaved gently)
 * 3. Lowest stability items for reinforcement
 */
export function selectAlgorithmicBatch(
  cards: VocabCard[],
  count: number,
  now = Date.now(),
  excludeIds: Set<string> = new Set(),
): VocabCard[] {
  const pool = cards.filter((c) => !excludeIds.has(c.id));
  const scored = pool.map((card) => {
    const stage = getMemoryStage(card, now);
    const r = computeRetrievability(card, now);
    const overdueDays = card.nextReviewAt > 0 ? (now - card.nextReviewAt) / DAY_MS : 0;

    let priority = 0;
    if (stage === 'fragile') priority = 1000 + (1 - r) * 200 + card.lapses * 25;
    else if (card.attemptCount > 0 && overdueDays >= 0) priority = 700 + overdueDays * 40 + (1 - r) * 150;
    else if (stage === 'new') priority = 500;
    else priority = 100 + (1 - r) * 200 - card.stability;

    return { card, priority };
  });

  scored.sort((a, b) => b.priority - a.priority);
  return scored.slice(0, count).map((entry) => entry.card);
}

/**
 * Picks challenging distractors sharing part-of-speech and answer length
 * to force fine-grained semantic discrimination.
 */
export function findConfusableDistractors(
  target: VocabCard,
  pool: VocabCard[],
  count: number,
): VocabCard[] {
  const candidates = pool.filter((c) => c.id !== target.id);
  const scored = candidates.map((c) => {
    let similarity = 0;
    if (
      target.partOfSpeech &&
      c.partOfSpeech &&
      target.partOfSpeech.toLowerCase() === c.partOfSpeech.toLowerCase()
    ) {
      similarity += 50;
    }
    const lenDiff = Math.abs(c.answer.length - target.answer.length);
    similarity += Math.max(0, 30 - lenDiff * 0.5);
    if (c.question[0]?.toLowerCase() === target.question[0]?.toLowerCase()) {
      similarity += 12;
    }
    // Slight tie-breaker jitter so repeated drills vary
    similarity += Math.random() * 14;
    return { card: c, similarity };
  });

  scored.sort((a, b) => b.similarity - a.similarity);
  return scored.slice(0, count).map((s) => s.card);
}

export interface DeckMetrics {
  total: number;
  newCount: number;
  fragileCount: number;
  learningCount: number;
  masteredCount: number;
  dueCount: number;
  meanRetrievability: number;
}

export function computeDeckMetrics(cards: VocabCard[], now = Date.now()): DeckMetrics {
  let newCount = 0;
  let fragileCount = 0;
  let learningCount = 0;
  let masteredCount = 0;
  let dueCount = 0;
  let rSum = 0;
  let reviewedCount = 0;

  for (const card of cards) {
    const stage = getMemoryStage(card, now);
    if (stage === 'new') newCount++;
    else if (stage === 'fragile') fragileCount++;
    else if (stage === 'learning') learningCount++;
    else masteredCount++;

    if (isCardDue(card, now)) dueCount++;
    if (card.attemptCount > 0) {
      rSum += computeRetrievability(card, now);
      reviewedCount++;
    }
  }

  return {
    total: cards.length,
    newCount,
    fragileCount,
    learningCount,
    masteredCount,
    dueCount,
    meanRetrievability: reviewedCount > 0 ? Math.round((rSum / reviewedCount) * 100) : 0,
  };
}
