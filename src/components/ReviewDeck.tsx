import { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, RotateCcw, Volume2 } from 'lucide-react';
import { db } from '../db/database';
import {
  applyReview,
  isCardDue,
  markCardMasteredManually,
  previewRatings,
  type ReviewChoice,
} from '../services/fsrs';
import { speakGerman } from '../services/speech';
import type { UserSettings, VocabCard } from '../types/card';
import { formatGermanLabel, GrammarDetails, TypeBadge } from './GrammarBadge';

interface ReviewDeckProps {
  cards: VocabCard[];
  settings: UserSettings;
  onUpdated: (message?: string) => void;
}

type Direction = 'de_to_fr' | 'fr_to_de';

interface SessionItem {
  key: string;
  cardId: string;
  direction: Direction;
}

function formatInterval(dueDate: Date | string, nowMs: number): string {
  const diffMs = new Date(dueDate).getTime() - nowMs;
  const mins = Math.max(1, Math.round(diffMs / 60000));
  if (mins < 60) return `${mins} min`;
  const hours = Math.round(mins / 60);
  if (hours < 36) return `${hours} h`;
  const days = Math.round(hours / 24);
  return `${days} j`;
}

function buildSessionItems(
  dueIds: string[],
  reviewDirection: UserSettings['reviewDirection']
): SessionItem[] {
  if (reviewDirection === 'de_to_fr') {
    return dueIds.map((cardId) => ({
      key: `${cardId}:de_to_fr`,
      cardId,
      direction: 'de_to_fr',
    }));
  }

  if (reviewDirection === 'fr_to_de') {
    return dueIds.map((cardId) => ({
      key: `${cardId}:fr_to_de`,
      cardId,
      direction: 'fr_to_de',
    }));
  }

  const firstPass: SessionItem[] = dueIds.map((cardId) => ({
    key: `${cardId}:de_to_fr`,
    cardId,
    direction: 'de_to_fr',
  }));
  const secondPass: SessionItem[] = dueIds.map((cardId) => ({
    key: `${cardId}:fr_to_de`,
    cardId,
    direction: 'fr_to_de',
  }));
  return [...firstPass, ...secondPass];
}

export function ReviewDeck({ cards, settings, onUpdated }: ReviewDeckProps) {
  const [revealed, setRevealed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sessionItems, setSessionItems] = useState<SessionItem[]>([]);
  const [completedKeys, setCompletedKeys] = useState<string[]>([]);
  const [pendingFirstPassRating, setPendingFirstPassRating] = useState<
    Record<string, ReviewChoice>
  >({});
  const initializedDirectionRef = useRef<UserSettings['reviewDirection'] | null>(
    null
  );

  const reviewedTodayCount = useMemo(() => {
    const todayKey = new Date().toISOString().slice(0, 10);
    return cards.filter((c) => {
      const last = c.fsrs.lastReview ?? c.fsrs.last_review;
      return last && new Date(last).toISOString().slice(0, 10) === todayKey;
    }).length;
  }, [cards]);

  const remainingQuota =
    settings.maxReviewsPerDay > 0
      ? Math.max(0, settings.maxReviewsPerDay - reviewedTodayCount)
      : Infinity;

  const dueCardsBase = useMemo(() => {
    const now = new Date();
    const due = cards
      .filter((c) => isCardDue(c, now))
      .sort(
        (a, b) =>
          new Date(a.fsrs.due).getTime() - new Date(b.fsrs.due).getTime()
      );
    return Number.isFinite(remainingQuota)
      ? due.slice(0, remainingQuota)
      : due;
  }, [cards, remainingQuota]);

  useEffect(() => {
    const dueIds = dueCardsBase.map((c) => c.id);

    if (initializedDirectionRef.current !== settings.reviewDirection) {
      initializedDirectionRef.current = settings.reviewDirection;
      setSessionItems(buildSessionItems(dueIds, settings.reviewDirection));
      setCompletedKeys([]);
      setPendingFirstPassRating({});
      setRevealed(false);
      return;
    }

    setSessionItems((prev) => {
      const cardMap = new Map(cards.map((c) => [c.id, c]));
      const kept = prev.filter((item) => {
        const card = cardMap.get(item.cardId);
        return card && card.status === 'active';
      });
      const existingKeys = new Set([
        ...kept.map((i) => i.key),
        ...completedKeys,
      ]);
      const candidates = buildSessionItems(dueIds, settings.reviewDirection);
      const additions = candidates.filter((item) => !existingKeys.has(item.key));
      return [...kept, ...additions];
    });
  }, [dueCardsBase, cards, settings.reviewDirection, completedKeys]);

  const cardById = useMemo(
    () => new Map(cards.map((c) => [c.id, c])),
    [cards]
  );

  const currentItem = sessionItems[0];
  const current = currentItem ? cardById.get(currentItem.cardId) : undefined;

  if (!current || !currentItem) {
    return (
      <div className="surface-card animate-card-enter rounded-3xl p-8 text-center space-y-2.5">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
          <CheckCircle2 className="h-6 w-6" />
        </div>
        <h2 className="text-lg font-bold text-slate-900">
          Rien à réviser pour l’instant
        </h2>
        <p className="text-sm text-slate-500">
          {settings.maxReviewsPerDay > 0 && remainingQuota === 0
            ? `Quota journalier atteint (${reviewedTodayCount}/${settings.maxReviewsPerDay}).`
            : 'Ajoute de nouveaux mots ou reviens quand l’échéance FSRS arrive.'}
        </p>
      </div>
    );
  }

  const displayGerman = formatGermanLabel(
    current.german,
    current.type,
    current.meta
  );

  const showFrenchFirst = currentItem.direction === 'fr_to_de';
  const now = new Date();
  const previews = previewRatings(current, now);

  const choices: {
    key: ReviewChoice;
    label: string;
    due: Date | string;
    style: string;
  }[] = [
    {
      key: 'again',
      label: 'À revoir',
      due: previews.again.card.due,
      style:
        'border-rose-300 bg-rose-50 text-rose-800 shadow-sm hover:bg-rose-100',
    },
    {
      key: 'hard',
      label: 'Difficile',
      due: previews.hard.card.due,
      style:
        'border-amber-300 bg-amber-50 text-amber-800 shadow-sm hover:bg-amber-100',
    },
    {
      key: 'good',
      label: 'Bien',
      due: previews.good.card.due,
      style:
        'border-emerald-300 bg-emerald-50 text-emerald-800 shadow-sm hover:bg-emerald-100',
    },
    {
      key: 'easy',
      label: 'Facile',
      due: previews.easy.card.due,
      style:
        'border-sky-300 bg-sky-50 text-sky-800 shadow-sm hover:bg-sky-100',
    },
  ];

  async function handleSpeak(text: string) {
    const res = await speakGerman(text);
    if (!res.ok && res.reason) {
      onUpdated(res.reason);
    }
  }

  async function handleRate(choice: ReviewChoice) {
    if (!current || !currentItem || busy) return;
    setBusy(true);
    try {
      if (choice === 'again') {
        const updated = applyReview(
          current,
          'again',
          settings.masteryStabilityDays,
          new Date()
        );
        await db.cards.put(updated);
        setRevealed(false);

        setSessionItems((prev) => {
          const rest = prev.slice(1);
          const insertAt = Math.min(2, rest.length);
          const next = [...rest];
          next.splice(insertAt, 0, currentItem);
          return next;
        });
        onUpdated(`« ${displayGerman} » reviendra bientôt dans cette session.`);
        return;
      }

      if (settings.reviewDirection === 'mixed') {
        const otherRemaining = sessionItems
          .slice(1)
          .some((item) => item.cardId === current.id);

        if (otherRemaining) {
          setPendingFirstPassRating((prev) => ({
            ...prev,
            [current.id]: choice,
          }));
          setCompletedKeys((prev) =>
            prev.includes(currentItem.key) ? prev : [...prev, currentItem.key]
          );
          setSessionItems((prev) => prev.slice(1));
          setRevealed(false);
          onUpdated('Premier sens validé, l’autre sens suivra.');
          return;
        }
      }

      const firstRating = pendingFirstPassRating[current.id];
      const ratingOrder: Record<ReviewChoice, number> = {
        again: 0,
        hard: 1,
        good: 2,
        easy: 3,
      };
      const finalChoice =
        firstRating && ratingOrder[firstRating] < ratingOrder[choice]
          ? firstRating
          : choice;

      const updated = applyReview(
        current,
        finalChoice,
        settings.masteryStabilityDays,
        new Date()
      );
      await db.cards.put(updated);
      setRevealed(false);

      setPendingFirstPassRating((prev) => {
        const next = { ...prev };
        delete next[current.id];
        return next;
      });
      setCompletedKeys((prev) =>
        prev.includes(currentItem.key) ? prev : [...prev, currentItem.key]
      );
      setSessionItems((prev) => prev.slice(1));

      onUpdated(
        updated.status === 'mastered'
          ? `« ${formatGermanLabel(updated.german, updated.type, updated.meta)} » est passé en Maîtrisé.`
          : undefined
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleManualMaster() {
    if (!current || !currentItem || busy) return;
    setBusy(true);
    try {
      const updated = markCardMasteredManually(current, new Date());
      await db.cards.put(updated);
      setRevealed(false);

      setSessionItems((prev) =>
        prev.filter((item) => item.cardId !== current.id)
      );
      setCompletedKeys((prev) => [
        ...prev,
        `${current.id}:de_to_fr`,
        `${current.id}:fr_to_de`,
      ]);
      setPendingFirstPassRating((prev) => {
        const next = { ...prev };
        delete next[current.id];
        return next;
      });
      onUpdated(`« ${displayGerman} » archivé dans Maîtrisés.`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3.5 animate-card-enter">
      <div className="flex items-center justify-between text-xs font-medium text-slate-500 px-1">
        <span>
          {sessionItems.length} étape(s) restante(s)
          {settings.maxReviewsPerDay > 0
            ? ` · ${reviewedTodayCount}/${settings.maxReviewsPerDay} aujourd’hui`
            : ''}
        </span>
        <span className="rounded-full bg-white px-2.5 py-1 border border-slate-200/80 text-slate-600">
          {current.fsrs.stability.toFixed(1)} j / {settings.masteryStabilityDays} j
        </span>
      </div>

      <div
        key={currentItem.key}
        className="surface-card animate-card-enter rounded-[28px] p-5 sm:p-6 space-y-5"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <TypeBadge type={current.type} />
            <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-bold text-blue-700 border border-blue-200">
              {showFrenchFirst ? 'FR → DE' : 'DE → FR'}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {!showFrenchFirst && (
              <button
                type="button"
                onClick={() => void handleSpeak(displayGerman)}
                className="btn-press inline-flex min-h-10 items-center gap-1.5 rounded-full border-2 border-blue-200 bg-blue-50 px-3.5 py-1.5 text-xs font-bold text-blue-700 shadow-sm hover:bg-blue-100"
              >
                <Volume2 className="h-4 w-4" />
                Écouter
              </button>
            )}
            <button
              type="button"
              onClick={handleManualMaster}
              disabled={busy}
              className="btn-press min-h-10 rounded-full border-2 border-emerald-200 bg-emerald-50 px-3.5 py-1.5 text-xs font-bold text-emerald-700 shadow-sm hover:bg-emerald-100 disabled:opacity-50"
            >
              Je maîtrise
            </button>
          </div>
        </div>

        <div className="py-6 text-center space-y-2">
          <p className="text-3xl font-bold tracking-tight text-slate-900">
            {showFrenchFirst ? current.french.join(', ') : displayGerman}
          </p>
          {!revealed && (
            <p className="text-xs font-medium text-slate-400">
              {showFrenchFirst ? 'Traduis en allemand' : 'Sens & grammaire'}
            </p>
          )}
        </div>

        {revealed ? (
          <div className="animate-card-enter space-y-4 border-t border-slate-100 pt-5">
            <div className="flex items-center justify-center gap-2.5">
              <p className="text-xl font-bold text-blue-600">
                {showFrenchFirst ? displayGerman : current.french.join(', ')}
              </p>
              {showFrenchFirst && (
                <button
                  type="button"
                  onClick={() => void handleSpeak(displayGerman)}
                  className="btn-press flex h-10 w-10 items-center justify-center rounded-full border-2 border-blue-200 bg-blue-50 text-blue-700 shadow-sm hover:bg-blue-100"
                  aria-label="Écouter le mot allemand"
                >
                  <Volume2 className="h-4 w-4" />
                </button>
              )}
            </div>

            <GrammarDetails meta={current.meta} />

            {current.examples.length > 0 && (
              <div className="space-y-2.5 rounded-2xl bg-slate-50 border border-slate-200/70 p-3.5">
                {current.examples.map((ex, i) => (
                  <div key={i} className="flex items-start justify-between gap-2">
                    <div className="text-xs space-y-0.5">
                      <p className="font-semibold text-slate-800">{ex.de}</p>
                      <p className="text-slate-500">{ex.fr}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleSpeak(ex.de)}
                      className="btn-press flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-blue-600 shadow-sm hover:bg-blue-50"
                      aria-label="Écouter l’exemple"
                    >
                      <Volume2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5 pt-1 sm:grid-cols-4">
              {choices.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  disabled={busy}
                  onClick={() => void handleRate(c.key)}
                  className={`btn-press flex min-h-14 flex-col items-center justify-center rounded-2xl border-2 px-2 py-3 text-xs font-bold ${c.style}`}
                >
                  <span>{c.label}</span>
                  <span className="mt-0.5 text-[11px] font-semibold opacity-85">
                    {formatInterval(c.due, now.getTime())}
                  </span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setRevealed(true)}
            className="btn-press w-full min-h-14 inline-flex items-center justify-center gap-2 rounded-2xl bg-blue-600 py-4 text-sm font-bold text-white shadow-md shadow-blue-600/25 hover:bg-blue-700"
          >
            <RotateCcw className="h-4 w-4" />
            Voir la réponse
          </button>
        )}
      </div>
    </div>
  );
}