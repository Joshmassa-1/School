import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import { Download } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ConnectWorkspace } from './components/ConnectWorkspace';
import { MasterListAndExport } from './components/MasterListAndExport';
import { ProgressAnalytics } from './components/ProgressAnalytics';
import { ScientificStudyModes } from './components/ScientificStudyModes';
import { exportAsCSV, triggerDownload } from './lib/exportUtils';
import { auth, googleProvider } from './lib/firebase';
import { computeDeckMetrics } from './lib/srs';
import {
  createDeckRemote,
  createSessionRemote,
  deleteCardRemote,
  ensureUserWorkspaceInFirestore,
  loadLocalWorkspace,
  makeSafeId,
  saveLocalWorkspace,
  updateActiveDeckRemote,
  updateCardContentRemote,
  updateCardsSrsBatchRemote,
  updateDeckCardCountRemote,
  upsertCardsBatchRemote,
} from './services/vocabStore';
import { StudySession, VocabCard, VocabDeck } from './types/vocab';

type ActiveTab = 'connect' | 'drills' | 'progress' | 'master';

export default function App() {
  const initialLocal = useMemo(() => loadLocalWorkspace(), []);

  const [decks, setDecks] = useState<VocabDeck[]>(initialLocal.decks);
  const [cards, setCards] = useState<VocabCard[]>(initialLocal.cards);
  const [sessions, setSessions] = useState<StudySession[]>(initialLocal.sessions);
  const [activeDeckId, setActiveDeckId] = useState<string>(initialLocal.activeDeckId);
  const [activeTab, setActiveTab] = useState<ActiveTab>('connect');

  const [user, setUser] = useState<User | null>(null);
  const [syncing, setSyncing] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Persist local cache continuously so work is never lost
  useEffect(() => {
    saveLocalWorkspace({ decks, cards, sessions, activeDeckId });
  }, [decks, cards, sessions, activeDeckId]);

  // Subscribe to Firebase Auth & hydrate Firestore workspace when signed in
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (!firebaseUser) return;

      setSyncing(true);
      setAuthError(null);
      try {
        const snapshot = loadLocalWorkspace();
        const remote = await ensureUserWorkspaceInFirestore(
          firebaseUser.uid,
          firebaseUser.displayName || firebaseUser.email || 'Learner',
          snapshot,
        );
        setDecks(remote.decks);
        setCards(remote.cards);
        setSessions(remote.sessions);
        if (remote.decks.some((d) => d.id === remote.profile.activeDeckId)) {
          setActiveDeckId(remote.profile.activeDeckId);
        } else if (remote.decks[0]) {
          setActiveDeckId(remote.decks[0].id);
        }
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Unable to sync with cloud database.');
      } finally {
        setSyncing(false);
      }
    });
    return unsubscribe;
  }, []);

  const handleAuthAction = async () => {
    setAuthError(null);
    if (user) {
      await signOut(auth);
      return;
    }
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/unauthorized-domain') {
        const host = window.location.hostname;
        setAuthError(
          `Google Sign-In is not yet authorized for "${host}". Add "${host}" under Authentication → Settings → Authorized domains in Firebase Console to enable cloud sync; your local progress continues saving in this browser.`,
        );
      } else {
        setAuthError(err instanceof Error ? err.message : 'Sign-in was cancelled or blocked.');
      }
    }
  };

  const activeDeck = useMemo(() => {
    return decks.find((d) => d.id === activeDeckId) || decks[0];
  }, [activeDeckId, decks]);

  const activeDeckCards = useMemo(() => {
    if (!activeDeck) return [];
    return cards.filter((c) => c.deckId === activeDeck.id);
  }, [activeDeck, cards]);

  const deckMetrics = useMemo(
    () => computeDeckMetrics(activeDeckCards),
    [activeDeckCards],
  );

  const handleSelectDeck = useCallback(
    (deckId: string) => {
      setActiveDeckId(deckId);
      if (user) {
        void updateActiveDeckRemote(user.uid, deckId);
      }
    },
    [user],
  );

  const handleUpdateCards = useCallback(
    (updatedCards: VocabCard[]) => {
      const updatedMap = new Map(updatedCards.map((c) => [c.id, c]));
      setCards((prev) => prev.map((c) => updatedMap.get(c.id) ?? c));
      if (user) {
        void updateCardsSrsBatchRemote(user.uid, updatedCards);
      }
    },
    [user],
  );

  const handleRecordSession = useCallback(
    (input: Omit<StudySession, 'id' | 'ownerId' | 'createdAtMs'>) => {
      const session: StudySession = {
        ...input,
        id: makeSafeId('sess'),
        ownerId: user?.uid || 'local',
        createdAtMs: Date.now(),
      };
      setSessions((prev) => [session, ...prev]);
      if (user) {
        void createSessionRemote(user.uid, session);
      }
    },
    [user],
  );

  const handleCreateDeck = useCallback(
    (title: string, description: string): VocabDeck => {
      const now = Date.now();
      const newDeck: VocabDeck = {
        id: makeSafeId('deck'),
        ownerId: user?.uid || 'local',
        title,
        description,
        cardCount: 0,
        createdAtMs: now,
        updatedAtMs: now,
      };
      setDecks((prev) => [...prev, newDeck]);
      if (user) {
        void createDeckRemote(user.uid, newDeck);
      }
      return newDeck;
    },
    [user],
  );

  const handleAddCards = useCallback(
    (
      deckId: string,
      items: Array<{
        question: string;
        answer: string;
        partOfSpeech: string;
        hint: string;
        example: string;
      }>,
    ) => {
      const created: VocabCard[] = items.map((item) => ({
        id: makeSafeId('card'),
        ownerId: user?.uid || 'local',
        deckId,
        question: item.question,
        answer: item.answer,
        partOfSpeech: item.partOfSpeech,
        hint: item.hint,
        example: item.example,
        stability: 0,
        difficulty: 0.35,
        repetitions: 0,
        lapses: 0,
        correctCount: 0,
        attemptCount: 0,
        avgResponseMs: 0,
        lastReviewedAt: 0,
        nextReviewAt: 0,
      }));

      setCards((prev) => [...prev, ...created]);
      setDecks((prev) =>
        prev.map((d) =>
          d.id === deckId ? { ...d, cardCount: d.cardCount + created.length } : d,
        ),
      );

      if (user) {
        const currentDeckCount =
          cards.filter((c) => c.deckId === deckId).length + created.length;
        void upsertCardsBatchRemote(user.uid, created).then(() =>
          updateDeckCardCountRemote(user.uid, deckId, currentDeckCount),
        );
      }
    },
    [cards, user],
  );

  const handleEditCard = useCallback(
    (edited: VocabCard) => {
      setCards((prev) => prev.map((c) => (c.id === edited.id ? edited : c)));
      if (user) {
        void updateCardContentRemote(user.uid, edited);
      }
    },
    [user],
  );

  const handleDeleteCard = useCallback(
    (cardId: string) => {
      const target = cards.find((c) => c.id === cardId);
      setCards((prev) => prev.filter((c) => c.id !== cardId));
      if (target) {
        setDecks((prev) =>
          prev.map((d) =>
            d.id === target.deckId
              ? { ...d, cardCount: Math.max(0, d.cardCount - 1) }
              : d,
          ),
        );
      }
      if (user) {
        void deleteCardRemote(user.uid, cardId);
        if (target) {
          const nextCount = Math.max(
            0,
            cards.filter((c) => c.deckId === target.deckId).length - 1,
          );
          void updateDeckCardCountRemote(user.uid, target.deckId, nextCount);
        }
      }
    },
    [cards, user],
  );

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F7F9] text-[#0F172A]">
      {/* Strictly 3-Zone Top Navigation Contract */}
      <header className="bg-white border-b border-[#DCE1E8]">
        <div className="max-w-6xl mx-auto px-4 md:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-element Brand Wordmark */}
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('connect');
            }}
            className="font-serif text-xl font-bold tracking-tight text-[#0F172A] whitespace-nowrap shrink-0"
          >
            Lexicon Ledger
          </a>

          {/* Zone 2: 4 Clean Single-Line Nav Links */}
          <nav
            aria-label="Primary sections"
            className="hidden md:flex items-center gap-7 text-sm font-medium"
          >
            <button
              type="button"
              onClick={() => setActiveTab('connect')}
              className={`py-5 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'connect'
                  ? 'border-[#1D4ED8] text-[#0F172A]'
                  : 'border-transparent text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              Connect Lines
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('drills')}
              className={`py-5 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'drills'
                  ? 'border-[#1D4ED8] text-[#0F172A]'
                  : 'border-transparent text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              Cognitive Drills
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('progress')}
              className={`py-5 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'progress'
                  ? 'border-[#1D4ED8] text-[#0F172A]'
                  : 'border-transparent text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              Progress
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('master')}
              className={`py-5 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'master'
                  ? 'border-[#1D4ED8] text-[#0F172A]'
                  : 'border-transparent text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              Full List & Export
            </button>
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={handleAuthAction}
              disabled={syncing}
              className="px-4 py-2 text-xs font-semibold bg-[#0F172A] text-white hover:bg-[#1E293B] transition-colors whitespace-nowrap shrink-0"
            >
              {syncing
                ? 'Syncing...'
                : user
                  ? 'Sign Out'
                  : 'Sign In to Sync'}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 md:px-8 py-6 md:py-8 space-y-6">
        {/* Mobile Section Switcher */}
        <div className="md:hidden flex items-center gap-2 overflow-x-auto pb-1 border-b border-[#DCE1E8]">
          {(
            [
              ['connect', 'Connect Lines'],
              ['drills', 'Cognitive Drills'],
              ['progress', 'Progress'],
              ['master', 'Full List & Export'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`px-3 py-2 text-xs font-medium whitespace-nowrap shrink-0 border-b-2 ${
                activeTab === id
                  ? 'border-[#1D4ED8] text-[#0F172A]'
                  : 'border-transparent text-[#475569]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Workspace Context & Deck Selector Bar */}
        {activeDeck && (
          <div className="flex flex-wrap items-end justify-between gap-4 pb-4 border-b border-[#DCE1E8]">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#475569]">
                <span>{user ? `Synced (${user.displayName || user.email})` : 'Local Workbook'}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{activeDeckCards.length} items</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{deckMetrics.dueCount} due</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {deckMetrics.masteredCount} mastered
                </span>
              </div>
              <h1 className="font-serif text-2xl md:text-3xl font-semibold text-[#0F172A] text-balance">
                {activeDeck.title}
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2">
                <label htmlFor="deck-selector" className="text-xs text-[#475569]">
                  Deck:
                </label>
                <select
                  id="deck-selector"
                  value={activeDeck.id}
                  onChange={(e) => handleSelectDeck(e.target.value)}
                  className="bg-white border border-[#DCE1E8] px-3 py-2 text-xs font-medium text-[#0F172A]"
                >
                  {decks.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.title} ({cards.filter((c) => c.deckId === d.id).length})
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={() =>
                  triggerDownload(
                    'all-questions-and-answers.csv',
                    exportAsCSV(cards),
                    'text/csv;charset=utf-8',
                  )
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white border border-[#DCE1E8] text-[#0F172A] hover:bg-[#F1F4F8] transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export All Q&A ({cards.length})</span>
              </button>
            </div>
          </div>
        )}

        {authError && (
          <div className="bg-[#FEF2F2] border border-[#FECACA] px-4 py-3 text-xs text-[#B91C1C]">
            {authError}
          </div>
        )}

        {/* Active View */}
        {activeDeck && activeTab === 'connect' && (
          <ConnectWorkspace
            deck={activeDeck}
            cards={activeDeckCards}
            onUpdateCards={handleUpdateCards}
            onRecordSession={handleRecordSession}
          />
        )}

        {activeDeck && activeTab === 'drills' && (
          <ScientificStudyModes
            deck={activeDeck}
            cards={activeDeckCards}
            onUpdateCards={handleUpdateCards}
            onRecordSession={handleRecordSession}
          />
        )}

        {activeDeck && activeTab === 'progress' && (
          <ProgressAnalytics
            deck={activeDeck}
            cards={activeDeckCards}
            sessions={sessions}
          />
        )}

        {activeDeck && activeTab === 'master' && (
          <MasterListAndExport
            decks={decks}
            activeDeck={activeDeck}
            allCards={cards}
            onSelectDeck={handleSelectDeck}
            onCreateDeck={handleCreateDeck}
            onAddCards={handleAddCards}
            onEditCard={handleEditCard}
            onDeleteCard={handleDeleteCard}
          />
        )}
      </main>
    </div>
  );
}
