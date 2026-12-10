import React, { useMemo, useState } from 'react';
import { Check, Copy, Download, Pencil, Plus, Search, Trash2, Upload, X } from 'lucide-react';
import {
  exportAsCSV,
  exportAsJSON,
  exportAsMarkdown,
  exportAsPlainText,
  exportAsTSV,
  parseBulkImport,
  triggerDownload,
} from '../lib/exportUtils';
import { VocabCard, VocabDeck } from '../types/vocab';

interface MasterListAndExportProps {
  decks: VocabDeck[];
  activeDeck: VocabDeck;
  allCards: VocabCard[];
  onSelectDeck: (deckId: string) => void;
  onCreateDeck: (title: string, description: string) => VocabDeck;
  onAddCards: (
    deckId: string,
    items: Array<{
      question: string;
      answer: string;
      partOfSpeech: string;
      hint: string;
      example: string;
    }>,
  ) => void;
  onEditCard: (card: VocabCard) => void;
  onDeleteCard: (cardId: string) => void;
}

export const MasterListAndExport: React.FC<MasterListAndExportProps> = ({
  decks,
  activeDeck,
  allCards,
  onSelectDeck,
  onCreateDeck,
  onAddCards,
  onEditCard,
  onDeleteCard,
}) => {
  const [exportScope, setExportScope] = useState<'all' | 'active'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedState, setCopiedState] = useState(false);
  const [showPlainPreview, setShowPlainPreview] = useState(false);

  // Single add form
  const [newQ, setNewQ] = useState('');
  const [newA, setNewA] = useState('');
  const [newPos, setNewPos] = useState('');
  const [newHint, setNewHint] = useState('');
  const [newExample, setNewExample] = useState('');

  // Bulk import & new deck form
  const [showBulkPanel, setShowBulkPanel] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [newDeckTitle, setNewDeckTitle] = useState('');
  const [importFeedback, setImportFeedback] = useState<string | null>(null);

  // Inline edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editQ, setEditQ] = useState('');
  const [editA, setEditA] = useState('');
  const [editPos, setEditPos] = useState('');

  const scopedCards = useMemo(() => {
    if (exportScope === 'all') return allCards;
    return allCards.filter((c) => c.deckId === activeDeck.id);
  }, [activeDeck.id, allCards, exportScope]);

  const filteredCards = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return scopedCards;
    return scopedCards.filter(
      (c) =>
        c.question.toLowerCase().includes(q) ||
        c.answer.toLowerCase().includes(q) ||
        c.partOfSpeech.toLowerCase().includes(q),
    );
  }, [scopedCards, searchQuery]);

  const deckTitleById = useMemo(
    () => new Map(decks.map((d) => [d.id, d.title])),
    [decks],
  );

  const exportTitle =
    exportScope === 'all' ? 'Complete Vocabulary Question & Answer List' : activeDeck.title;

  const plainTextSnapshot = useMemo(
    () => exportAsPlainText(scopedCards, exportTitle),
    [exportTitle, scopedCards],
  );

  const handleCopyAll = async () => {
    try {
      await navigator.clipboard.writeText(plainTextSnapshot);
      setCopiedState(true);
      window.setTimeout(() => setCopiedState(false), 1800);
    } catch {
      setShowPlainPreview(true);
    }
  };

  const handleAddSingle = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newQ.trim() || !newA.trim()) return;
    onAddCards(activeDeck.id, [
      {
        question: newQ.trim(),
        answer: newA.trim(),
        partOfSpeech: newPos.trim(),
        hint: newHint.trim(),
        example: newExample.trim(),
      },
    ]);
    setNewQ('');
    setNewA('');
    setNewPos('');
    setNewHint('');
    setNewExample('');
  };

  const handleBulkImport = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseBulkImport(bulkText);
    if (parsed.length === 0) {
      setImportFeedback(
        'No valid pairs found. Separate questions and answers with "|", tab, " - ", or "Q: ... / A: ...".',
      );
      return;
    }

    let targetDeckId = activeDeck.id;
    if (newDeckTitle.trim()) {
      const created = onCreateDeck(
        newDeckTitle.trim(),
        `Custom imported list (${parsed.length} items).`,
      );
      targetDeckId = created.id;
      onSelectDeck(created.id);
    }

    onAddCards(targetDeckId, parsed);
    setImportFeedback(`Imported ${parsed.length} question-answer pairs.`);
    setBulkText('');
    setNewDeckTitle('');
  };

  const beginEdit = (card: VocabCard) => {
    setEditingId(card.id);
    setEditQ(card.question);
    setEditA(card.answer);
    setEditPos(card.partOfSpeech);
  };

  const commitEdit = (card: VocabCard) => {
    if (!editQ.trim() || !editA.trim()) return;
    onEditCard({
      ...card,
      question: editQ.trim(),
      answer: editA.trim(),
      partOfSpeech: editPos.trim(),
    });
    setEditingId(null);
  };

  return (
    <section aria-label="Master Question List and Export" className="space-y-6">
      {/* Export Control Sheet */}
      <div className="bg-white border border-[#DCE1E8] p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-serif text-xl font-semibold text-[#0F172A]">
              Complete Question & Answer Export
            </h2>
            <p className="text-xs text-[#475569] mt-1">
              Export every single question and its corresponding answer in plain text, spreadsheet, or flashcard formats.
            </p>
          </div>
          <div className="inline-flex bg-[#F1F4F8] p-1 border border-[#E2E8F0]">
            <button
              type="button"
              onClick={() => setExportScope('all')}
              className={`px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                exportScope === 'all'
                  ? 'bg-white text-[#0F172A] border border-[#DCE1E8]'
                  : 'text-[#475569]'
              }`}
            >
              Every Item ({allCards.length})
            </button>
            <button
              type="button"
              onClick={() => setExportScope('active')}
              className={`px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                exportScope === 'active'
                  ? 'bg-white text-[#0F172A] border border-[#DCE1E8]'
                  : 'text-[#475569]'
              }`}
            >
              Active Deck ({allCards.filter((c) => c.deckId === activeDeck.id).length})
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleCopyAll}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#1D4ED8] text-white hover:bg-[#1E40AF] transition-colors whitespace-nowrap shrink-0"
          >
            {copiedState ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedState ? 'Copied All Q&A' : 'Copy Full Q&A List'}</span>
          </button>

          <button
            type="button"
            onClick={() =>
              triggerDownload(
                'vocab-questions-answers.csv',
                exportAsCSV(scopedCards),
                'text/csv;charset=utf-8',
              )
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[#DCE1E8] text-[#0F172A] hover:bg-[#F1F4F8] transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>

          <button
            type="button"
            onClick={() =>
              triggerDownload(
                'vocab-questions-answers.tsv',
                exportAsTSV(scopedCards),
                'text/tab-separated-values;charset=utf-8',
              )
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[#DCE1E8] text-[#0F172A] hover:bg-[#F1F4F8] transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>TSV (Anki / Quizlet)</span>
          </button>

          <button
            type="button"
            onClick={() =>
              triggerDownload(
                'vocab-questions-answers.txt',
                plainTextSnapshot,
                'text/plain;charset=utf-8',
              )
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[#DCE1E8] text-[#0F172A] hover:bg-[#F1F4F8] transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Plain Text</span>
          </button>

          <button
            type="button"
            onClick={() =>
              triggerDownload(
                'vocab-questions-answers.md',
                exportAsMarkdown(scopedCards, exportTitle),
                'text/markdown;charset=utf-8',
              )
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[#DCE1E8] text-[#0F172A] hover:bg-[#F1F4F8] transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Markdown</span>
          </button>

          <button
            type="button"
            onClick={() =>
              triggerDownload(
                'vocab-questions-answers.json',
                exportAsJSON(scopedCards, exportTitle),
                'application/json;charset=utf-8',
              )
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[#DCE1E8] text-[#0F172A] hover:bg-[#F1F4F8] transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>JSON</span>
          </button>

          <button
            type="button"
            onClick={() => setShowPlainPreview((v) => !v)}
            className="ml-auto text-xs font-medium text-[#1D4ED8] hover:underline whitespace-nowrap"
          >
            {showPlainPreview ? 'Hide Raw Text Sheet' : 'View Raw Text Sheet'}
          </button>
        </div>

        {showPlainPreview && (
          <textarea
            readOnly
            value={plainTextSnapshot}
            rows={10}
            aria-label="Plain text preview of every question and answer"
            className="w-full font-mono text-xs bg-[#F8FAFC] border border-[#DCE1E8] p-4 text-[#0F172A] focus:outline-none"
          />
        )}
      </div>

      {/* Add & Bulk Import Bar */}
      <div className="bg-white border border-[#DCE1E8] p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h3 className="font-serif text-lg font-semibold text-[#0F172A]">
            Add or Import Questions to “{activeDeck.title}”
          </h3>
          <button
            type="button"
            onClick={() => setShowBulkPanel((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium border border-[#DCE1E8] text-[#0F172A] hover:bg-[#F1F4F8] transition-colors"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>{showBulkPanel ? 'Single Entry Mode' : 'Bulk Paste List / New Deck'}</span>
          </button>
        </div>

        {showBulkPanel ? (
          <form onSubmit={handleBulkImport} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="new-deck-title"
                  className="block text-xs font-medium text-[#475569] mb-1"
                >
                  Optional: Create a new deck for this import (leave blank to add to {activeDeck.title})
                </label>
                <input
                  id="new-deck-title"
                  type="text"
                  value={newDeckTitle}
                  onChange={(e) => setNewDeckTitle(e.target.value)}
                  placeholder="e.g., Biology Chapter 4 Terms"
                  className="w-full border border-[#DCE1E8] px-3 py-2 text-sm text-[#0F172A] focus:outline-none focus:border-[#1D4ED8]"
                />
              </div>
            </div>
            <div>
              <label
                htmlFor="bulk-import-textarea"
                className="block text-xs font-medium text-[#475569] mb-1"
              >
                Paste lines formatted as <span className="font-mono">Question | Answer</span>,{' '}
                <span className="font-mono">Term - Definition</span>, tab-separated, or{' '}
                <span className="font-mono">Q: ... / A: ...</span>
              </label>
              <textarea
                id="bulk-import-textarea"
                rows={6}
                value={bulkText}
                onChange={(e) => setBulkText(e.target.value)}
                placeholder={'Mitosis | Cell division yielding two identical daughter nuclei\nOsmosis - Diffusion of water across a semipermeable membrane'}
                className="w-full font-mono text-xs border border-[#DCE1E8] p-3 text-[#0F172A] focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#0F172A] text-white hover:bg-[#1E293B] transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Import Parsed Items</span>
              </button>
              {importFeedback && (
                <span className="text-xs text-[#334155]">{importFeedback}</span>
              )}
            </div>
          </form>
        ) : (
          <form onSubmit={handleAddSingle} className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <input
              type="text"
              value={newQ}
              onChange={(e) => setNewQ(e.target.value)}
              placeholder="Question or vocab word *"
              required
              className="md:col-span-3 border border-[#DCE1E8] px-3 py-2 text-sm text-[#0F172A] focus:outline-none focus:border-[#1D4ED8]"
            />
            <input
              type="text"
              value={newA}
              onChange={(e) => setNewA(e.target.value)}
              placeholder="Answer or definition *"
              required
              className="md:col-span-4 border border-[#DCE1E8] px-3 py-2 text-sm text-[#0F172A] focus:outline-none focus:border-[#1D4ED8]"
            />
            <input
              type="text"
              value={newPos}
              onChange={(e) => setNewPos(e.target.value)}
              placeholder="Part of speech"
              className="md:col-span-2 border border-[#DCE1E8] px-3 py-2 text-sm text-[#0F172A] focus:outline-none focus:border-[#1D4ED8]"
            />
            <input
              type="text"
              value={newHint}
              onChange={(e) => setNewHint(e.target.value)}
              placeholder="Root or hint"
              className="md:col-span-2 border border-[#DCE1E8] px-3 py-2 text-sm text-[#0F172A] focus:outline-none focus:border-[#1D4ED8]"
            />
            <button
              type="submit"
              className="md:col-span-1 inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-semibold bg-[#0F172A] text-white hover:bg-[#1E293B] transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add</span>
            </button>
          </form>
        )}
      </div>

      {/* Complete Ledger Table */}
      <div className="bg-white border border-[#DCE1E8]">
        <div className="px-6 py-4 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <h3 className="font-serif text-lg font-semibold text-[#0F172A]">
              Master Index
            </h3>
            <span className="font-mono text-xs text-[#64748B] tabular-nums">
              {filteredCards.length} of {scopedCards.length} shown
            </span>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter questions or answers..."
              aria-label="Filter questions or answers"
              className="w-full border border-[#DCE1E8] pl-8 pr-3 py-1.5 text-xs text-[#0F172A] focus:outline-none focus:border-[#1D4ED8]"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] font-mono text-xs text-[#475569]">
                <th className="py-3 px-4 w-12">#</th>
                <th className="py-3 px-4 w-1/4">Question</th>
                <th className="py-3 px-4">Answer</th>
                <th className="py-3 px-4 w-28">Deck</th>
                <th className="py-3 px-4 w-24 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {filteredCards.map((card, idx) => {
                const isEditing = editingId === card.id;
                return (
                  <tr key={card.id} className="hover:bg-[#F8FAFC] align-top">
                    <td className="py-3 px-4 font-mono text-xs text-[#64748B] tabular-nums">
                      {String(idx + 1).padStart(2, '0')}
                    </td>
                    <td className="py-3 px-4">
                      {isEditing ? (
                        <div className="space-y-2">
                          <input
                            type="text"
                            value={editQ}
                            onChange={(e) => setEditQ(e.target.value)}
                            className="w-full border border-[#1D4ED8] px-2 py-1 text-sm"
                          />
                          <input
                            type="text"
                            value={editPos}
                            onChange={(e) => setEditPos(e.target.value)}
                            placeholder="Part of speech"
                            className="w-full border border-[#DCE1E8] px-2 py-1 text-xs"
                          />
                        </div>
                      ) : (
                        <div>
                          <div className="font-serif font-semibold text-[#0F172A]">
                            {card.question}
                          </div>
                          {card.partOfSpeech && (
                            <div className="text-xs text-[#64748B] mt-0.5">
                              {card.partOfSpeech}
                            </div>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      {isEditing ? (
                        <input
                          type="text"
                          value={editA}
                          onChange={(e) => setEditA(e.target.value)}
                          className="w-full border border-[#1D4ED8] px-2 py-1 text-sm"
                        />
                      ) : (
                        <div>
                          <div className="text-[#0F172A]">{card.answer}</div>
                          {card.hint && (
                            <div className="text-xs text-[#64748B] mt-1">
                              Hint: {card.hint}
                            </div>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs text-[#475569]">
                      {deckTitleById.get(card.deckId) || 'Deck'}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      {isEditing ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => commitEdit(card)}
                            aria-label="Save changes"
                            className="p-1.5 text-[#15803D] hover:bg-[#F0FDF4]"
                          >
                            <Check className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            aria-label="Cancel editing"
                            className="p-1.5 text-[#64748B] hover:bg-[#F1F4F8]"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => beginEdit(card)}
                            aria-label={`Edit ${card.question}`}
                            className="p-1.5 text-[#475569] hover:text-[#0F172A]"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteCard(card.id)}
                            aria-label={`Delete ${card.question}`}
                            className="p-1.5 text-[#475569] hover:text-[#B91C1C]"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
};
