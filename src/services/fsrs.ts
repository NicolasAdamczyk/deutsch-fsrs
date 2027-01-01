import {
  createEmptyCard,
  fsrs,
  Rating,
  State,
  type Card as FsrsCard,
  type Grade,
  type IPreview,
} from 'ts-fsrs';
import type { EnrichedDraft, FsrsState, VocabCard } from '../types/card';

export type ReviewChoice = 'again' | 'hard' | 'good' | 'easy';

export interface ReviewPreviews {
  again: { card: FsrsCard };
  hard: { card: FsrsCard };
  good: { card: FsrsCard };
  easy: { card: FsrsCard };
}

const scheduler = fsrs();

function toDate(value: Date | string | undefined, fallback: Date): Date {
  if (!value) return fallback;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? fallback : d;
}

export function toFsrsState(card: FsrsCard): FsrsState {
  return {
    due: card.due,
    stability: card.stability,
    difficulty: card.difficulty,
    elapsedDays: 0,
    scheduled_days: card.scheduled_days,
    learningSteps: card.learning_steps,
    reps: card.reps,
    lapses: card.lapses,
    state: card.state,
    last_review: card.last_review,
    scheduledDays: card.scheduled_days,
    lastReview: card.last_review,
  };
}

export function toTsFsrsCard(fsrsState: FsrsState, now: Date = new Date()): FsrsCard {
  const base = createEmptyCard(now);
  const rawState = fsrsState.state;
  const state =
    typeof rawState === 'number' && rawState in State
      ? (rawState as State)
      : base.state;

  const rawLastReview = fsrsState.last_review ?? fsrsState.lastReview;

  return {
    ...base,
    due: toDate(fsrsState.due, now),
    stability: fsrsState.stability ?? base.stability,
    difficulty: fsrsState.difficulty ?? base.difficulty,
    scheduled_days:
      fsrsState.scheduled_days ?? fsrsState.scheduledDays ?? base.scheduled_days,
    learning_steps: fsrsState.learningSteps ?? base.learning_steps,
    reps: fsrsState.reps ?? base.reps,
    lapses: fsrsState.lapses ?? base.lapses,
    state,
    last_review: rawLastReview ? toDate(rawLastReview, now) : undefined,
  };
}

export function createVocabCardFromDraft(
  draft: EnrichedDraft,
  now: Date = new Date()
): VocabCard {
  const iso = now.toISOString();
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
    folderIds: [],
    fsrs: toFsrsState(createEmptyCard(now)),
  };
}

export function isCardDue(card: VocabCard, now: Date = new Date()): boolean {
  if (card.status !== 'active') return false;
  const dueDate = toDate(card.fsrs.due, now);
  return dueDate.getTime() <= now.getTime();
}

export function previewRatings(
  card: VocabCard,
  now: Date = new Date()
): ReviewPreviews {
  const fsrsCard = toTsFsrsCard(card.fsrs, now);
  const recordLog: IPreview = scheduler.repeat(fsrsCard, now);
  return {
    again: { card: recordLog[Rating.Again].card },
    hard: { card: recordLog[Rating.Hard].card },
    good: { card: recordLog[Rating.Good].card },
    easy: { card: recordLog[Rating.Easy].card },
  };
}

const CHOICE_TO_GRADE: Record<ReviewChoice, Grade> = {
  again: Rating.Again,
  hard: Rating.Hard,
  good: Rating.Good,
  easy: Rating.Easy,
};

export function applyReview(
  card: VocabCard,
  choice: ReviewChoice,
  masteryStabilityDays: number,
  now: Date = new Date()
): VocabCard {
  const fsrsCard = toTsFsrsCard(card.fsrs, now);
  const recordLog: IPreview = scheduler.repeat(fsrsCard, now);
  const nextFsrsCard = recordLog[CHOICE_TO_GRADE[choice]].card;
  const nextState = toFsrsState(nextFsrsCard);

  const isMastered =
    choice !== 'again' && nextFsrsCard.stability >= masteryStabilityDays;

  return {
    ...card,
    status: isMastered ? 'mastered' : 'active',
    masteredAt: isMastered ? now.toISOString() : undefined,
    updatedAt: now.toISOString(),
    fsrs: nextState,
  };
}

export function markCardMasteredManually(
  card: VocabCard,
  now: Date = new Date()
): VocabCard {
  return {
    ...card,
    status: 'mastered',
    masteredAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };
}

export function reactivateCard(
  card: VocabCard,
  now: Date = new Date()
): VocabCard {
  return {
    ...card,
    status: 'active',
    masteredAt: undefined,
    updatedAt: now.toISOString(),
    fsrs: {
      ...card.fsrs,
      due: now,
    },
  };
}