import {
  createEmptyCard,
  fsrs,
  generatorParameters,
  Rating,
  type Card as FsrsCard,
  type Grade,
  type RecordLogItem,
} from 'ts-fsrs';
import type { EnrichedDraft, VocabCard } from '../types/card';

export const DEFAULT_MASTERY_STABILITY_DAYS = 60;

const scheduler = fsrs(
  generatorParameters({
    enable_fuzz: true,
  })
);

export type ReviewChoice = 'again' | 'hard' | 'good' | 'easy';

export function choiceToGrade(choice: ReviewChoice): Grade {
  switch (choice) {
    case 'again':
      return Rating.Again;
    case 'hard':
      return Rating.Hard;
    case 'good':
      return Rating.Good;
    case 'easy':
      return Rating.Easy;
  }
}

export function createVocabCardFromDraft(
  draft: EnrichedDraft,
  now: Date = new Date()
): VocabCard {
  const iso = now.toISOString();
  const fsrsCard: FsrsCard = createEmptyCard(now);

  return {
    id: crypto.randomUUID(),
    createdAt: iso,
    updatedAt: iso,
    status: 'active',
    rawInput: draft.rawInput,
    german: draft.german,
    french: draft.french,
    type: draft.type,
    meta: draft.meta,
    examples: draft.examples,
    fsrs: fsrsCard,
  };
}

export function previewRatings(card: VocabCard, now: Date = new Date()) {
  const recordLog = scheduler.repeat(card.fsrs, now);
  return {
    again: recordLog[Rating.Again],
    hard: recordLog[Rating.Hard],
    good: recordLog[Rating.Good],
    easy: recordLog[Rating.Easy],
  };
}

export function applyReview(
  card: VocabCard,
  choice: ReviewChoice,
  masteryStabilityDays: number = DEFAULT_MASTERY_STABILITY_DAYS,
  now: Date = new Date()
): VocabCard {
  const grade = choiceToGrade(choice);
  const recordLog = scheduler.repeat(card.fsrs, now);
  const outcome: RecordLogItem = recordLog[grade];
  const nextFsrs = outcome.card;

  const isMasteredByStability = nextFsrs.stability >= masteryStabilityDays;
  const status = isMasteredByStability ? 'mastered' : 'active';

  return {
    ...card,
    updatedAt: now.toISOString(),
    status,
    masteredAt:
      status === 'mastered'
        ? card.masteredAt ?? now.toISOString()
        : undefined,
    fsrs: nextFsrs,
  };
}

export function markCardMasteredManually(
  card: VocabCard,
  now: Date = new Date()
): VocabCard {
  return {
    ...card,
    updatedAt: now.toISOString(),
    status: 'mastered',
    masteredAt: now.toISOString(),
  };
}

export function reactivateCard(
  card: VocabCard,
  now: Date = new Date()
): VocabCard {
  return {
    ...card,
    updatedAt: now.toISOString(),
    status: 'active',
    masteredAt: undefined,
    fsrs: {
      ...card.fsrs,
      due: now,
    },
  };
}

export function isCardDue(card: VocabCard, now: Date = new Date()): boolean {
  if (card.status !== 'active') return false;
  return new Date(card.fsrs.due).getTime() <= now.getTime();
}