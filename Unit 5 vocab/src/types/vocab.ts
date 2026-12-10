export type StudyMode =
  | 'connect_auto'
  | 'connect_test'
  | 'active_recall'
  | 'discrimination'
  | 'cloze';

export type ReviewRating = 1 | 2 | 3 | 4;

export type MemoryStage = 'new' | 'fragile' | 'learning' | 'mastered';

export interface VocabDeck {
  id: string;
  ownerId: string;
  title: string;
  description: string;
  cardCount: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface VocabCard {
  id: string;
  ownerId: string;
  deckId: string;
  question: string;
  answer: string;
  partOfSpeech: string;
  hint: string;
  example: string;
  stability: number; // Days until recall probability drops to 90%
  difficulty: number; // 0.10 (easy) to 0.95 (hard)
  repetitions: number;
  lapses: number;
  correctCount: number;
  attemptCount: number;
  avgResponseMs: number;
  lastReviewedAt: number;
  nextReviewAt: number;
}

export interface StudySession {
  id: string;
  ownerId: string;
  deckId: string;
  deckTitle: string;
  mode: StudyMode;
  score: number;
  total: number;
  accuracy: number;
  durationSec: number;
  missedCardIds: string[];
  createdAtMs: number;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  activeDeckId: string;
}
