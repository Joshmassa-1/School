import { VocabCard, VocabDeck } from '../types/vocab';

const NOW = Date.now();

interface SeedCardInput {
  id: string;
  deckId: string;
  question: string;
  answer: string;
  partOfSpeech: string;
  hint: string;
  example: string;
}

export const DEFAULT_DECK_ID = 'deck-modern-world-vocab';

export const DEFAULT_DECKS: VocabDeck[] = [
  {
    id: DEFAULT_DECK_ID,
    ownerId: 'local',
    title: 'Unit 5 Vocab',
    description:
      'Complete 32-term vocabulary deck covering Enlightenment thinkers, political revolutions, industrialization, and 19th-century global reforms.',
    cardCount: 32,
    createdAtMs: NOW,
    updatedAtMs: NOW,
  },
];

const SEED_ITEMS: SeedCardInput[] = [
  {
    id: 'card-bessemer-process',
    deckId: DEFAULT_DECK_ID,
    question: 'Bessemer Process',
    answer:
      'A more efficient way to produce steel, gaining a monopoly in the German steel industry.',
    partOfSpeech: 'process',
    hint: '',
    example: '',
  },
  {
    id: 'card-proletariat',
    deckId: DEFAULT_DECK_ID,
    question: 'Proletariat',
    answer: 'The working class, worked in factories and mines for little compensation.',
    partOfSpeech: 'social class',
    hint: '',
    example: '',
  },
  {
    id: 'card-enlightenment',
    deckId: DEFAULT_DECK_ID,
    question: 'Enlightenment',
    answer:
      'Shifts in the way that people thought about religion, science, individuality, freedom, self-determination, etc.',
    partOfSpeech: 'movement',
    hint: '',
    example: '',
  },
  {
    id: 'card-montesquieu',
    deckId: DEFAULT_DECK_ID,
    question: 'Montesquieu',
    answer:
      'Praised the British government\'s use of checks and balances in his work "The Spirit of Laws".',
    partOfSpeech: 'thinker',
    hint: '',
    example: '',
  },
  {
    id: 'card-simon-bolivar',
    deckId: DEFAULT_DECK_ID,
    question: 'Simon Bolivar',
    answer:
      'Creole who pushed Enlightenment ideals in Latin Am.; helped in the independence of Venezuela, Columbia, Ecuador, & Peru.',
    partOfSpeech: 'leader',
    hint: '',
    example: '',
  },
  {
    id: 'card-tanzimat-reforms',
    deckId: DEFAULT_DECK_ID,
    question: 'Tanzimat Reforms',
    answer:
      '"Restructuring" reforms by the 19-C Ottoman rulers, intended to move civil law away from the control of religious elites.',
    partOfSpeech: 'reform',
    hint: '',
    example: '',
  },
  {
    id: 'card-peninsulars',
    deckId: DEFAULT_DECK_ID,
    question: 'Peninsulars',
    answer: 'Spanish-born, came to Latin America; highest social class.',
    partOfSpeech: 'social class',
    hint: '',
    example: '',
  },
  {
    id: 'card-mary-wollstonecraft',
    deckId: DEFAULT_DECK_ID,
    question: 'Mary Wollstonecraft',
    answer: "Argued for women's education through the application of reason.",
    partOfSpeech: 'thinker',
    hint: '',
    example: '',
  },
  {
    id: 'card-capitalism',
    deckId: DEFAULT_DECK_ID,
    question: 'Capitalism',
    answer:
      'An economic system in which the means of production are privately owned and are operated for profit.',
    partOfSpeech: 'system',
    hint: '',
    example: '',
  },
  {
    id: 'card-dreyfus-affair',
    deckId: DEFAULT_DECK_ID,
    question: 'Dreyfus Affair',
    answer:
      'Military officer was wrongfully accused of treason as a result of documents forged by people promoting anti-Semitism.',
    partOfSpeech: 'event',
    hint: '',
    example: '',
  },
  {
    id: 'card-emperor-guangxu',
    deckId: DEFAULT_DECK_ID,
    question: 'Emperor Guangxu',
    answer: 'Emperor of China who began a reform program patterned after reforms in Japan.',
    partOfSpeech: 'leader',
    hint: '',
    example: '',
  },
  {
    id: 'card-industrial-revolution',
    deckId: DEFAULT_DECK_ID,
    question: 'Industrial Revolution',
    answer:
      'A period of rapid growth in the use of machines in manufacturing and production that began in the mid-1700s.',
    partOfSpeech: 'movement',
    hint: '',
    example: '',
  },
  {
    id: 'card-enclosure-movement',
    deckId: DEFAULT_DECK_ID,
    question: 'Enclosure Movement',
    answer:
      "Gov't fencing off the commons to give exclusive use of it to people who paid for the privilege or who purchased the land.",
    partOfSpeech: 'reform',
    hint: '',
    example: '',
  },
  {
    id: 'card-toussaint-louverture',
    deckId: DEFAULT_DECK_ID,
    question: "Toussaint L'Ouverture",
    answer:
      'A former slave who led a general rebellion against slavery during the Haitian revolution.',
    partOfSpeech: 'leader',
    hint: '',
    example: '',
  },
  {
    id: 'card-otto-von-bismarck',
    deckId: DEFAULT_DECK_ID,
    question: 'Otto Von Bismarck',
    answer: 'German statesman under whose leadership Germany was united.',
    partOfSpeech: 'leader',
    hint: '',
    example: '',
  },
  {
    id: 'card-eli-whitney',
    deckId: DEFAULT_DECK_ID,
    question: 'Eli Whitney',
    answer: 'Created the interchangeable parts system and invented the cotton gin.',
    partOfSpeech: 'inventor',
    hint: '',
    example: '',
  },
  {
    id: 'card-adam-smith',
    deckId: DEFAULT_DECK_ID,
    question: 'Adam Smith',
    answer:
      'Called for freer trade; believed businesses and consumers should make their own choices, guided by the "invisible hand".',
    partOfSpeech: 'thinker',
    hint: '',
    example: '',
  },
  {
    id: 'card-self-strengthening-movement',
    deckId: DEFAULT_DECK_ID,
    question: 'Self-Strengthening Movement',
    answer:
      '19th C. movement in which the Chinese modernized their army & encouraged Western investment in factories and railways.',
    partOfSpeech: 'movement',
    hint: '',
    example: '',
  },
  {
    id: 'card-matthew-perry',
    deckId: DEFAULT_DECK_ID,
    question: 'Matthew Perry',
    answer: 'The commodore of the US navy who compelled the opening of Japan to the west.',
    partOfSpeech: 'leader',
    hint: '',
    example: '',
  },
  {
    id: 'card-karl-marx',
    deckId: DEFAULT_DECK_ID,
    question: 'Karl Marx',
    answer: 'A German scholar and writer who argued for socialism; founder of Communism.',
    partOfSpeech: 'thinker',
    hint: '',
    example: '',
  },
  {
    id: 'card-tenement',
    deckId: DEFAULT_DECK_ID,
    question: 'Tenement',
    answer:
      'Building where several families rent rooms or apartments, with little sanitation or safety; owned by factory owners.',
    partOfSpeech: 'institution',
    hint: '',
    example: '',
  },
  {
    id: 'card-bourgeoisie',
    deckId: DEFAULT_DECK_ID,
    question: 'Bourgeoisie',
    answer:
      'The middle class and investors who owned machinery and factories where workers produced goods.',
    partOfSpeech: 'social class',
    hint: '',
    example: '',
  },
  {
    id: 'card-maroons',
    deckId: DEFAULT_DECK_ID,
    question: 'Maroons',
    answer: 'Escaped slaves in the Caribbean.',
    partOfSpeech: 'social class',
    hint: '',
    example: '',
  },
  {
    id: 'card-richard-arkwright',
    deckId: DEFAULT_DECK_ID,
    question: 'Richard Arkwright',
    answer: 'Inventor of the water frame.',
    partOfSpeech: 'inventor',
    hint: '',
    example: '',
  },
  {
    id: 'card-laissez-faire',
    deckId: DEFAULT_DECK_ID,
    question: 'Laissez-faire',
    answer: 'An approach that governments should reduce their intervention in economic decisions.',
    partOfSpeech: 'system',
    hint: '',
    example: '',
  },
  {
    id: 'card-haiti',
    deckId: DEFAULT_DECK_ID,
    question: 'Haiti',
    answer:
      'The rich French sugar and coffee colony on the western third of the island of St. Domingue.',
    partOfSpeech: 'place',
    hint: '',
    example: '',
  },
  {
    id: 'card-giuseppe-mazzini',
    deckId: DEFAULT_DECK_ID,
    question: 'Giuseppe Mazzini',
    answer:
      'Italian nationalist whose writings spurred the movement for a unified and independent Italy.',
    partOfSpeech: 'thinker',
    hint: '',
    example: '',
  },
  {
    id: 'card-corporations',
    deckId: DEFAULT_DECK_ID,
    question: 'Corporations',
    answer: 'A business chartered by a government as a legal entity owned by stockholders.',
    partOfSpeech: 'institution',
    hint: '',
    example: '',
  },
  {
    id: 'card-empress-cixi',
    deckId: DEFAULT_DECK_ID,
    question: 'Empress Cixi',
    answer:
      'Empress of China, mother of Emperor Guangxi..., supported anti-foreign movements like the Boxers, resisted reforms/armies.',
    partOfSpeech: 'leader',
    hint: '',
    example: '',
  },
  {
    id: 'card-conservatism',
    deckId: DEFAULT_DECK_ID,
    question: 'Conservatism',
    answer:
      'A belief in traditional institutions, favoring reliance on practical experience over ideological theories.',
    partOfSpeech: 'ideology',
    hint: '',
    example: '',
  },
  {
    id: 'card-nationalism',
    deckId: DEFAULT_DECK_ID,
    question: 'Nationalism',
    answer: 'A feeling of intense loyalty to others who share ones language and culture.',
    partOfSpeech: 'ideology',
    hint: '',
    example: '',
  },
  {
    id: 'card-meiji-restoration',
    deckId: DEFAULT_DECK_ID,
    question: 'Meiji Restoration',
    answer:
      'Program that followed Tokugawa Shogunate in 1868, young leaders set Japan on path centralization & industrialization.',
    partOfSpeech: 'reform',
    hint: '',
    example: '',
  },
];

export function createSeedCards(): VocabCard[] {
  return SEED_ITEMS.map((item) => ({
    ...item,
    ownerId: 'local',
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
}
