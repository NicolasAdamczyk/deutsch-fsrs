import Dexie, { type Table } from 'dexie';
import { createEmptyCard } from 'ts-fsrs';
import { toFsrsState } from '../services/fsrs';
import type { Folder, UserSettings, VocabCard } from '../types/card';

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

export const FOLDER_COLORS = [
  { id: 'blue', label: 'Bleu', bg: 'bg-blue-50', text: 'text-blue-700', border: 'border-blue-200', dot: 'bg-blue-500' },
  { id: 'emerald', label: 'Émeraude', bg: 'bg-emerald-50', text: 'text-emerald-700', border: 'border-emerald-200', dot: 'bg-emerald-500' },
  { id: 'amber', label: 'Ambre', bg: 'bg-amber-50', text: 'text-amber-700', border: 'border-amber-200', dot: 'bg-amber-500' },
  { id: 'rose', label: 'Rose', bg: 'bg-rose-50', text: 'text-rose-700', border: 'border-rose-200', dot: 'bg-rose-500' },
  { id: 'violet', label: 'Violet', bg: 'bg-violet-50', text: 'text-violet-700', border: 'border-violet-200', dot: 'bg-violet-500' },
  { id: 'slate', label: 'Gris', bg: 'bg-slate-100', text: 'text-slate-700', border: 'border-slate-200', dot: 'bg-slate-500' },
] as const;

export function getFolderColorStyle(colorId: string) {
  return FOLDER_COLORS.find((c) => c.id === colorId) ?? FOLDER_COLORS[0];
}

class DeutschDatabase extends Dexie {
  cards!: Table<VocabCard, string>;
  settings!: Table<UserSettings, string>;
  folders!: Table<Folder, string>;

  constructor() {
    super('DeutschFsrsDB');
    this.version(1).stores({
      cards: 'id, status, type, createdAt, updatedAt, fsrs.due',
      settings: 'id',
    });
    this.version(2).stores({
      cards: 'id, status, type, createdAt, updatedAt, fsrs.due, *folderIds',
      settings: 'id',
      folders: 'id, name, createdAt',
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
  return {
    ...DEFAULT_SETTINGS,
    ...existing,
    id: 'default',
  };
}

export async function saveSettings(
  patch: Partial<UserSettings>
): Promise<UserSettings> {
  const current = await getSettings();
  const next: UserSettings = { ...current, ...patch, id: 'default' };
  await db.settings.put(next);
  return next;
}

export async function createFolder(name: string, color = 'blue'): Promise<Folder> {
  const trimmed = name.trim();
  if (!trimmed) {
    throw new Error('Le nom du dossier ne peut pas être vide.');
  }
  const folder: Folder = {
    id: crypto.randomUUID(),
    name: trimmed,
    color,
    createdAt: new Date().toISOString(),
  };
  await db.folders.put(folder);
  return folder;
}

export async function deleteFolderAndDetach(folderId: string): Promise<void> {
  await db.transaction('rw', db.folders, db.cards, async () => {
    const affected = await db.cards.where('folderIds').equals(folderId).toArray();
    if (affected.length > 0) {
      const updated = affected.map((card) => ({
        ...card,
        folderIds: (card.folderIds ?? []).filter((id) => id !== folderId),
        updatedAt: new Date().toISOString(),
      }));
      await db.cards.bulkPut(updated);
    }
    await db.folders.delete(folderId);
  });
}

export async function exportCardsJson(): Promise<string> {
  const [cards, folders, settings] = await Promise.all([
    db.cards.toArray(),
    db.folders.toArray(),
    getSettings(),
  ]);
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      version: 2,
      folders,
      cards,
      settings: {
        masteryStabilityDays: settings.masteryStabilityDays,
        reviewDirection: settings.reviewDirection,
        maxReviewsPerDay: settings.maxReviewsPerDay,
        exampleLevel: settings.exampleLevel,
        exampleLength: settings.exampleLength,
        speechRate: settings.speechRate,
      },
    },
    null,
    2
  );
}

export async function importCardsJson(rawJson: string): Promise<number> {
  const parsed = JSON.parse(rawJson) as {
    cards?: VocabCard[];
    folders?: Folder[];
  };
  if (!Array.isArray(parsed.cards)) {
    throw new Error('Format JSON invalide : propriété "cards" manquante.');
  }

  if (Array.isArray(parsed.folders) && parsed.folders.length > 0) {
    await db.folders.bulkPut(parsed.folders);
  }

  const normalized: VocabCard[] = parsed.cards.map((card) => {
    const due = new Date(card.fsrs.due);
    const rawLastReview = card.fsrs.lastReview ?? card.fsrs.last_review;
    const lastReview = rawLastReview ? new Date(rawLastReview) : undefined;
    return {
      ...card,
      folderIds: Array.isArray(card.folderIds) ? card.folderIds : [],
      fsrs: {
        ...card.fsrs,
        due,
        lastReview,
        last_review: lastReview,
      },
    };
  });

  await db.cards.bulkPut(normalized);
  return normalized.length;
}

export async function resetCardsProgress(now: Date = new Date()): Promise<number> {
  const all = await db.cards.toArray();
  const iso = now.toISOString();
  const freshFsrs = toFsrsState(createEmptyCard(now));
  const reset: VocabCard[] = all.map((card) => ({
    ...card,
    status: 'active',
    masteredAt: undefined,
    updatedAt: iso,
    fsrs: { ...freshFsrs },
  }));
  await db.cards.bulkPut(reset);
  return reset.length;
}

export async function deleteAllCards(): Promise<void> {
  await db.cards.clear();
}