import Dexie, { type Table } from 'dexie';
import { createEmptyCard } from 'ts-fsrs';
import type { UserSettings, VocabCard } from '../types/card';

export const DEFAULT_SETTINGS: UserSettings = {
  id: 'default',
  geminiApiKey: '',
  masteryStabilityDays: 60,
  reviewDirection: 'de_to_fr',
  maxReviewsPerDay: 20,
  exampleLevel: 'B1',
  exampleLength: 'medium',
  speechRate: 0.95,
};

class DeutschDatabase extends Dexie {
  cards!: Table<VocabCard, string>;
  settings!: Table<UserSettings, string>;

  constructor() {
    super('DeutschFsrsDB');
    this.version(1).stores({
      cards: 'id, status, type, createdAt, updatedAt, fsrs.due',
      settings: 'id',
    });
  }
}

export const db = new DeutschDatabase();

export async function getSettings(): Promise<UserSettings> {
  const existing = await db.settings.get('default');
  if (!existing) {
    await db.settings.put(DEFAULT_SETTINGS);
    return DEFAULT_SETTINGS;
  }
  const merged: UserSettings = {
    ...DEFAULT_SETTINGS,
    ...existing,
    id: 'default',
  };
  return merged;
}

export async function saveSettings(
  patch: Partial<UserSettings>
): Promise<UserSettings> {
  const current = await getSettings();
  const next: UserSettings = { ...current, ...patch, id: 'default' };
  await db.settings.put(next);
  return next;
}

export async function exportCardsJson(): Promise<string> {
  const [cards, settings] = await Promise.all([
    db.cards.toArray(),
    getSettings(),
  ]);
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      version: 1,
      cards,
      settings: {
        masteryStabilityDays: settings.masteryStabilityDays,
        reviewDirection: settings.reviewDirection,
        maxReviewsPerDay: settings.maxReviewsPerDay,
        exampleLevel: settings.exampleLevel,
      },
    },
    null,
    2
  );
}

export async function importCardsJson(rawJson: string): Promise<number> {
  const parsed = JSON.parse(rawJson) as { cards?: VocabCard[] };
  if (!Array.isArray(parsed.cards)) {
    throw new Error('Format JSON invalide : propriété "cards" manquante.');
  }

  const normalized: VocabCard[] = parsed.cards.map((card) => ({
    ...card,
    fsrs: {
      ...card.fsrs,
      due: new Date(card.fsrs.due),
      last_review: card.fsrs.last_review
        ? new Date(card.fsrs.last_review)
        : undefined,
    },
  }));

  await db.cards.bulkPut(normalized);
  return normalized.length;
}

export async function resetCardsProgress(now: Date = new Date()): Promise<number> {
  const all = await db.cards.toArray();
  const iso = now.toISOString();
  const reset = all.map((card) => ({
    ...card,
    status: 'active' as const,
    masteredAt: undefined,
    updatedAt: iso,
    fsrs: createEmptyCard(now),
  }));
  await db.cards.bulkPut(reset);
  return reset.length;
}

export async function deleteAllCards(): Promise<void> {
  await db.cards.clear();
}