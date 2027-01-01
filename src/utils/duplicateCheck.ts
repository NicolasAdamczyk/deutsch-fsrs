import { formatGermanLabel } from '../components/GrammarBadge';
import type { EnrichedDraft, Folder, VocabCard } from '../types/card';

export interface DuplicateMatch {
  card: VocabCard;
  label: string;
  folderNames: string[];
  matchKind: 'exact_german' | 'normalized_german' | 'french';
}

export function normalizeGermanForCompare(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\b(der|die|das|den|dem|des|ein|eine|einen|einem|eines)\b/gi, ' ')
    .replace(/[.,!?;:()"'«»„“–—/-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeFrenchForCompare(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[.,!?;:()"'«»„“–—/-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function findDuplicateCardsForDraft(
  draft: Pick<EnrichedDraft, 'german' | 'french' | 'type' | 'meta'>,
  existingCards: VocabCard[],
  folders: Folder[]
): DuplicateMatch[] {
  const folderMap = new Map(folders.map((f) => [f.id, f.name]));
  const rawGerman = draft.german.trim().toLowerCase();
  const normGerman = normalizeGermanForCompare(draft.german);
  const normFrenchSet = new Set(
    draft.french.map(normalizeFrenchForCompare).filter((s) => s.length >= 3)
  );

  const matches: DuplicateMatch[] = [];

  for (const card of existingCards) {
    const cardRawGerman = card.german.trim().toLowerCase();
    const cardNormGerman = normalizeGermanForCompare(card.german);

    let matchKind: DuplicateMatch['matchKind'] | null = null;

    if (rawGerman && cardRawGerman === rawGerman) {
      matchKind = 'exact_german';
    } else if (normGerman && cardNormGerman && cardNormGerman === normGerman) {
      matchKind = 'normalized_german';
    } else if (normFrenchSet.size > 0) {
      const hasSharedFrench = card.french.some((fr) =>
        normFrenchSet.has(normalizeFrenchForCompare(fr))
      );
      if (hasSharedFrench && cardNormGerman === normGerman) {
        matchKind = 'french';
      }
    }

    if (matchKind) {
      const folderNames = (card.folderIds ?? [])
        .map((id) => folderMap.get(id))
        .filter((name): name is string => Boolean(name));

      matches.push({
        card,
        label: formatGermanLabel(card.german, card.type, card.meta),
        folderNames,
        matchKind,
      });
    }
  }

  return matches;
}