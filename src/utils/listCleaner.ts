export interface CleanedListResult {
  items: string[];
  rawLineCount: number;
  removedDuplicates: number;
}

export function sanitizeRawInput(input: string): string {
  return input
    .replace(/\u00a0/g, ' ')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s*,\s*/g, ', ')
    .replace(/\s+([.!?;:])/g, '$1')
    .replace(/([([{])\s+/g, '$1')
    .replace(/\s+([)\]}])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function normalizeEntryCase(entry: string): string {
  const trimmed = sanitizeRawInput(entry);
  if (!trimmed) return '';

  const articleMatch = trimmed.match(/^(der|die|das)\s+(.+)$/i);
  if (articleMatch) {
    const article = articleMatch[1].toLowerCase();
    const rest = articleMatch[2].trim();
    const formattedRest = rest.charAt(0).toUpperCase() + rest.slice(1);
    return `${article} ${formattedRest}`;
  }

  const pairMatch = trimmed.match(/^([^–—\-:|]+)\s*([–—\-:|])\s*(.+)$/);
  if (pairMatch) {
    const left = pairMatch[1].trim();
    const sep = pairMatch[2] === '|' || pairMatch[2] === ';' ? '—' : pairMatch[2];
    const right = pairMatch[3].trim();
    const cleanLeft = left.charAt(0).toUpperCase() + left.slice(1);
    const cleanRight = right.charAt(0).toLowerCase() + right.slice(1);
    return `${cleanLeft} ${sep} ${cleanRight}`;
  }

  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

export function cleanWordList(rawText: string): CleanedListResult {
  const normalized = rawText
    .replace(/\r\n/g, '\n')
    .replace(/[•▪▸◦]/g, '\n')
    .replace(/(?:^|\n)\s*\d+[.)]\s+/g, '\n')
    .replace(/([;])\s*/g, '\n')
    .replace(/\s+\|\s+/g, '\n');

  const parts = normalized
    .split('\n')
    .map((line) => line.replace(/^[-*–—]\s+/, '').trim())
    .filter(Boolean);

  const seen = new Set<string>();
  const items: string[] = [];
  let removedDuplicates = 0;

  for (const part of parts) {
    const cleaned = normalizeEntryCase(part);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) {
      removedDuplicates += 1;
      continue;
    }
    seen.add(key);
    items.push(cleaned);
  }

  return {
    items,
    rawLineCount: parts.length,
    removedDuplicates,
  };
}