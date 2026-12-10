import { VocabCard } from '../types/vocab';

function csvEscape(value: string): string {
  const safe = value.replace(/"/g, '""');
  return `"${safe}"`;
}

export function exportAsCSV(cards: VocabCard[]): string {
  const headers = ['Number', 'Question', 'Answer', 'PartOfSpeech', 'Hint', 'Example'];
  const rows = cards.map((card, index) =>
    [
      String(index + 1),
      csvEscape(card.question),
      csvEscape(card.answer),
      csvEscape(card.partOfSpeech),
      csvEscape(card.hint),
      csvEscape(card.example),
    ].join(','),
  );
  return [headers.join(','), ...rows].join('\n');
}

export function exportAsTSV(cards: VocabCard[]): string {
  return cards
    .map((card) => `${card.question.replace(/\t/g, ' ')}\t${card.answer.replace(/\t/g, ' ')}`)
    .join('\n');
}

export function exportAsPlainText(cards: VocabCard[], title: string): string {
  const lines = [
    `${title} (${cards.length} items)`,
    '='.repeat(Math.min(64, title.length + 14)),
    '',
  ];
  cards.forEach((card, idx) => {
    lines.push(`${idx + 1}. Q: ${card.question}`);
    lines.push(`   A: ${card.answer}`);
    if (card.hint) lines.push(`   Note: ${card.hint}`);
    lines.push('');
  });
  return lines.join('\n');
}

export function exportAsMarkdown(cards: VocabCard[], title: string): string {
  const lines = [
    `# ${title}`,
    '',
    `Total items: ${cards.length}`,
    '',
    '| # | Question / Term | Answer / Definition | Part of Speech |',
    '| ---: | :--- | :--- | :--- |',
  ];
  cards.forEach((card, idx) => {
    const q = card.question.replace(/\|/g, '\\|');
    const a = card.answer.replace(/\|/g, '\\|');
    const pos = (card.partOfSpeech || '—').replace(/\|/g, '\\|');
    lines.push(`| ${idx + 1} | ${q} | ${a} | ${pos} |`);
  });
  return lines.join('\n');
}

export function exportAsJSON(cards: VocabCard[], title: string): string {
  return JSON.stringify(
    {
      title,
      exportedAt: new Date().toISOString(),
      count: cards.length,
      items: cards.map((c, idx) => ({
        index: idx + 1,
        question: c.question,
        answer: c.answer,
        partOfSpeech: c.partOfSpeech,
        hint: c.hint,
        example: c.example,
      })),
    },
    null,
    2,
  );
}

export function triggerDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export interface ParsedImportItem {
  question: string;
  answer: string;
  partOfSpeech: string;
  hint: string;
  example: string;
}

/**
 * Parses bulk Q&A text separated by tabs, pipes (`|`), double colons (`::`),
 * ` - `, or `Q: ... / A: ...` pairs.
 */
export function parseBulkImport(raw: string): ParsedImportItem[] {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const items: ParsedImportItem[] = [];
  let pendingQ: string | null = null;

  for (const line of lines) {
    if (/^q[:.]\s+/i.test(line)) {
      pendingQ = line.replace(/^q[:.]\s+/i, '').trim();
      continue;
    }
    if (/^a[:.]\s+/i.test(line) && pendingQ) {
      const answer = line.replace(/^a[:.]\s+/i, '').trim();
      if (pendingQ && answer) {
        items.push({
          question: pendingQ.slice(0, 400),
          answer: answer.slice(0, 600),
          partOfSpeech: '',
          hint: '',
          example: '',
        });
      }
      pendingQ = null;
      continue;
    }

    let parts: string[] = [];
    if (line.includes('\t')) {
      parts = line.split('\t').map((p) => p.trim());
    } else if (line.includes('|')) {
      parts = line.split('|').map((p) => p.trim());
    } else if (line.includes('::')) {
      parts = line.split('::').map((p) => p.trim());
    } else if (line.includes(' — ')) {
      parts = line.split(' — ').map((p) => p.trim());
    } else if (line.includes(' - ')) {
      const idx = line.indexOf(' - ');
      parts = [line.slice(0, idx).trim(), line.slice(idx + 3).trim()];
    } else if (line.includes(': ')) {
      const idx = line.indexOf(': ');
      parts = [line.slice(0, idx).trim(), line.slice(idx + 2).trim()];
    }

    if (parts.length >= 2 && parts[0] && parts[1]) {
      items.push({
        question: parts[0].slice(0, 400),
        answer: parts[1].slice(0, 600),
        partOfSpeech: (parts[2] ?? '').slice(0, 40),
        hint: (parts[3] ?? '').slice(0, 240),
        example: (parts[4] ?? '').slice(0, 400),
      });
    }
  }

  return items;
}
