import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { createSeedCards, DEFAULT_DECKS } from '../data/defaultVocabulary';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { StudySession, UserProfile, VocabCard, VocabDeck } from '../types/vocab';

const LOCAL_STORAGE_KEY = 'lexicon_ledger_state_v2';
const LEGACY_PLACEHOLDER_DECK_IDS = new Set([
  'deck-academic-lexicon',
  'deck-epistemology-logic',
]);

export interface LocalWorkspaceState {
  decks: VocabDeck[];
  cards: VocabCard[];
  sessions: StudySession[];
  activeDeckId: string;
}

export function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export function loadLocalWorkspace(): LocalWorkspaceState {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LocalWorkspaceState>;
      if (Array.isArray(parsed.decks) && parsed.decks.length > 0 && Array.isArray(parsed.cards)) {
        const normalizedDecks = parsed.decks.map((d) =>
          d.id === 'deck-modern-world-vocab' &&
          d.title === 'Enlightenment, Revolutions & Industrialization'
            ? { ...d, title: 'Unit 5 Vocab' }
            : d,
        );
        return {
          decks: normalizedDecks,
          cards: parsed.cards,
          sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
          activeDeckId: parsed.activeDeckId || normalizedDecks[0].id,
        };
      }
    }
  } catch {
    // Fall back to fresh seed state
  }
  return {
    decks: DEFAULT_DECKS,
    cards: createSeedCards(),
    sessions: [],
    activeDeckId: DEFAULT_DECKS[0].id,
  };
}

export function saveLocalWorkspace(state: LocalWorkspaceState): void {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota warnings
  }
}

function toMillis(value: unknown): number {
  if (value instanceof Timestamp) return value.toMillis();
  if (typeof value === 'number') return value;
  return Date.now();
}

export async function ensureUserWorkspaceInFirestore(
  uid: string,
  displayName: string,
  fallbackLocal: LocalWorkspaceState,
): Promise<{
  profile: UserProfile;
  decks: VocabDeck[];
  cards: VocabCard[];
  sessions: StudySession[];
}> {
  const userPath = `users/${uid}`;
  const decksPath = `users/${uid}/decks`;
  const cardsPath = `users/${uid}/cards`;
  const sessionsPath = `users/${uid}/sessions`;

  // 1. Check or create user profile
  let profile: UserProfile | null = null;
  try {
    const profileSnap = await getDoc(doc(db, 'users', uid));
    if (profileSnap.exists()) {
      const data = profileSnap.data();
      profile = {
        uid: String(data.uid || uid),
        displayName: String(data.displayName || displayName || 'Learner').slice(0, 120),
        activeDeckId: String(data.activeDeckId || fallbackLocal.activeDeckId),
      };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  // 2. Load existing decks
  let decks: VocabDeck[] = [];
  try {
    const q = query(
      collection(db, 'users', uid, 'decks'),
      where('ownerId', '==', uid),
      limit(100),
    );
    const snap = await getDocs(q);
    decks = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id),
        ownerId: String(data.ownerId),
        title: String(data.title),
        description: String(data.description ?? ''),
        cardCount: Number(data.cardCount ?? 0),
        createdAtMs: toMillis(data.createdAt),
        updatedAtMs: toMillis(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, decksPath);
  }

  // Clean out old placeholder decks if the user only had those seeded earlier
  const onlyLegacyDecks =
    decks.length > 0 && decks.every((d) => LEGACY_PLACEHOLDER_DECK_IDS.has(d.id));
  if (onlyLegacyDecks) {
    try {
      const oldCardsSnap = await getDocs(
        query(collection(db, 'users', uid, 'cards'), where('ownerId', '==', uid), limit(500)),
      );
      const cleanupBatch = writeBatch(db);
      for (const d of decks) {
        cleanupBatch.delete(doc(db, 'users', uid, 'decks', d.id));
      }
      for (const c of oldCardsSnap.docs) {
        cleanupBatch.delete(c.ref);
      }
      await cleanupBatch.commit();
      decks = [];
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, decksPath);
    }
  }

  for (let i = 0; i < decks.length; i++) {
    const d = decks[i];
    if (
      d.id === 'deck-modern-world-vocab' &&
      d.title === 'Enlightenment, Revolutions & Industrialization'
    ) {
      decks[i] = { ...d, title: 'Unit 5 Vocab' };
      try {
        await updateDoc(doc(db, 'users', uid, 'decks', d.id), {
          title: 'Unit 5 Vocab',
          description: d.description,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `users/${uid}/decks/${d.id}`);
      }
    }
  }

  // 3. Seed starter workspace into Firestore once if user has no decks yet
  if (decks.length === 0) {
    const initialDecks = fallbackLocal.decks.length > 0 ? fallbackLocal.decks : DEFAULT_DECKS;
    const initialCards = fallbackLocal.cards.length > 0 ? fallbackLocal.cards : createSeedCards();
    const firstDeckId = initialDecks[0].id;

    if (!profile) {
      try {
        await setDoc(doc(db, 'users', uid), {
          uid,
          displayName: (displayName || 'Learner').slice(0, 120),
          activeDeckId: firstDeckId,
          updatedAt: serverTimestamp(),
        });
        profile = {
          uid,
          displayName: (displayName || 'Learner').slice(0, 120),
          activeDeckId: firstDeckId,
        };
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, userPath);
      }
    }

    try {
      const batch = writeBatch(db);
      for (const deck of initialDecks) {
        const deckRef = doc(db, 'users', uid, 'decks', deck.id);
        batch.set(deckRef, {
          id: deck.id,
          ownerId: uid,
          title: deck.title.slice(0, 120),
          description: deck.description.slice(0, 320),
          cardCount: initialCards.filter((c) => c.deckId === deck.id).length,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      for (const card of initialCards.slice(0, 200)) {
        const cardRef = doc(db, 'users', uid, 'cards', card.id);
        batch.set(cardRef, {
          id: card.id,
          ownerId: uid,
          deckId: card.deckId,
          question: card.question.slice(0, 400),
          answer: card.answer.slice(0, 600),
          partOfSpeech: card.partOfSpeech.slice(0, 40),
          hint: card.hint.slice(0, 240),
          example: card.example.slice(0, 400),
          stability: card.stability,
          difficulty: card.difficulty,
          repetitions: card.repetitions,
          lapses: card.lapses,
          correctCount: card.correctCount,
          attemptCount: card.attemptCount,
          avgResponseMs: card.avgResponseMs,
          lastReviewedAt: card.lastReviewedAt,
          nextReviewAt: card.nextReviewAt,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, cardsPath);
    }

    const now = Date.now();
    return {
      profile,
      decks: initialDecks.map((d) => ({
        ...d,
        ownerId: uid,
        cardCount: initialCards.filter((c) => c.deckId === d.id).length,
        createdAtMs: now,
        updatedAtMs: now,
      })),
      cards: initialCards.map((c) => ({ ...c, ownerId: uid })),
      sessions: [],
    };
  }

  if (!profile) {
    const safeDeckId = decks[0].id;
    try {
      await setDoc(doc(db, 'users', uid), {
        uid,
        displayName: (displayName || 'Learner').slice(0, 120),
        activeDeckId: safeDeckId,
        updatedAt: serverTimestamp(),
      });
      profile = {
        uid,
        displayName: (displayName || 'Learner').slice(0, 120),
        activeDeckId: safeDeckId,
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, userPath);
    }
  }

  // 4. Load cards (bounded)
  let cards: VocabCard[] = [];
  try {
    const q = query(
      collection(db, 'users', uid, 'cards'),
      where('ownerId', '==', uid),
      limit(1000),
    );
    const snap = await getDocs(q);
    cards = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id),
        ownerId: String(data.ownerId),
        deckId: String(data.deckId),
        question: String(data.question),
        answer: String(data.answer),
        partOfSpeech: String(data.partOfSpeech ?? ''),
        hint: String(data.hint ?? ''),
        example: String(data.example ?? ''),
        stability: Number(data.stability ?? 0),
        difficulty: Number(data.difficulty ?? 0.35),
        repetitions: Number(data.repetitions ?? 0),
        lapses: Number(data.lapses ?? 0),
        correctCount: Number(data.correctCount ?? 0),
        attemptCount: Number(data.attemptCount ?? 0),
        avgResponseMs: Number(data.avgResponseMs ?? 0),
        lastReviewedAt: Number(data.lastReviewedAt ?? 0),
        nextReviewAt: Number(data.nextReviewAt ?? 0),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, cardsPath);
  }

  // 5. Load sessions (bounded, newest first)
  let sessions: StudySession[] = [];
  try {
    const q = query(
      collection(db, 'users', uid, 'sessions'),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(200),
    );
    const snap = await getDocs(q);
    sessions = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id),
        ownerId: String(data.ownerId),
        deckId: String(data.deckId),
        deckTitle: String(data.deckTitle),
        mode: data.mode as StudySession['mode'],
        score: Number(data.score),
        total: Number(data.total),
        accuracy: Number(data.accuracy),
        durationSec: Number(data.durationSec),
        missedCardIds: Array.isArray(data.missedCardIds) ? data.missedCardIds.map(String) : [],
        createdAtMs: toMillis(data.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, sessionsPath);
  }

  return { profile, decks, cards, sessions };
}

export async function updateActiveDeckRemote(uid: string, activeDeckId: string): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      activeDeckId,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createDeckRemote(uid: string, deck: VocabDeck): Promise<void> {
  const path = `users/${uid}/decks/${deck.id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'decks', deck.id), {
      id: deck.id,
      ownerId: uid,
      title: deck.title.slice(0, 120),
      description: deck.description.slice(0, 320),
      cardCount: deck.cardCount,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateDeckCardCountRemote(
  uid: string,
  deckId: string,
  cardCount: number,
): Promise<void> {
  const path = `users/${uid}/decks/${deckId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'decks', deckId), {
      cardCount,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function upsertCardsBatchRemote(uid: string, cards: VocabCard[]): Promise<void> {
  const path = `users/${uid}/cards`;
  try {
    const chunkSize = 200;
    for (let i = 0; i < cards.length; i += chunkSize) {
      const batch = writeBatch(db);
      for (const card of cards.slice(i, i + chunkSize)) {
        batch.set(doc(db, 'users', uid, 'cards', card.id), {
          id: card.id,
          ownerId: uid,
          deckId: card.deckId,
          question: card.question.slice(0, 400),
          answer: card.answer.slice(0, 600),
          partOfSpeech: card.partOfSpeech.slice(0, 40),
          hint: card.hint.slice(0, 240),
          example: card.example.slice(0, 400),
          stability: card.stability,
          difficulty: card.difficulty,
          repetitions: card.repetitions,
          lapses: card.lapses,
          correctCount: card.correctCount,
          attemptCount: card.attemptCount,
          avgResponseMs: card.avgResponseMs,
          lastReviewedAt: card.lastReviewedAt,
          nextReviewAt: card.nextReviewAt,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateCardContentRemote(uid: string, card: VocabCard): Promise<void> {
  const path = `users/${uid}/cards/${card.id}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'cards', card.id), {
      question: card.question.slice(0, 400),
      answer: card.answer.slice(0, 600),
      partOfSpeech: card.partOfSpeech.slice(0, 40),
      hint: card.hint.slice(0, 240),
      example: card.example.slice(0, 400),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateCardsSrsBatchRemote(uid: string, cards: VocabCard[]): Promise<void> {
  const path = `users/${uid}/cards`;
  try {
    const chunkSize = 200;
    for (let i = 0; i < cards.length; i += chunkSize) {
      const batch = writeBatch(db);
      for (const card of cards.slice(i, i + chunkSize)) {
        batch.update(doc(db, 'users', uid, 'cards', card.id), {
          stability: card.stability,
          difficulty: card.difficulty,
          repetitions: card.repetitions,
          lapses: card.lapses,
          correctCount: card.correctCount,
          attemptCount: card.attemptCount,
          avgResponseMs: card.avgResponseMs,
          lastReviewedAt: card.lastReviewedAt,
          nextReviewAt: card.nextReviewAt,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCardRemote(uid: string, cardId: string): Promise<void> {
  const path = `users/${uid}/cards/${cardId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'cards', cardId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createSessionRemote(uid: string, session: StudySession): Promise<void> {
  const path = `users/${uid}/sessions/${session.id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'sessions', session.id), {
      id: session.id,
      ownerId: uid,
      deckId: session.deckId,
      deckTitle: session.deckTitle.slice(0, 120),
      mode: session.mode,
      score: session.score,
      total: session.total,
      accuracy: session.accuracy,
      durationSec: session.durationSec,
      missedCardIds: session.missedCardIds.slice(0, 50),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}
