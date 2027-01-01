import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  ListChecks,
  Sparkles,
  Trash2,
  Volume2,
} from 'lucide-react';
import { db } from '../db/database';
import { createVocabCardFromDraft } from '../services/fsrs';
import * as geminiService from '../services/gemini';
import * as speechService from '../services/speech';
import type {
  EnrichedDraft,
  ExampleLength,
  Folder,
  GermanLevel,
  VocabCard,
} from '../types/card';
import { findDuplicateCardsForDraft } from '../utils/duplicateCheck';
import { cleanWordList } from '../utils/listCleaner';
import { DuplicateBanner } from './DuplicateBanner';
import { FolderPicker } from './FolderPicker';
import { formatGermanLabel, GrammarDetails, TypeBadge } from './GrammarBadge';

interface BulkListImportProps {
  apiKey: string;
  exampleLevel: GermanLevel;
  exampleLength: ExampleLength;
  speechRate: number;
  folders: Folder[];
  existingCards: VocabCard[];
  onImported: (count: number) => void;
  onNeedApiKey: () => void;
  onSpeechError?: (message: string) => void;
}

async function speakWithRate(text: string, rate: number) {
  const mod = speechService as unknown as Record<string, unknown>;
  if (typeof mod.speakGerman === 'function') {
    const fn = mod.speakGerman as (
      t: string,
      r?: number
    ) => Promise<{ ok?: boolean; reason?: string } | void>;
    const res = await fn(text, rate);
    if (res && typeof res === 'object' && 'ok' in res && res.ok === false) {
      return { ok: false, reason: res.reason ?? 'Lecture audio indisponible.' };
    }
    return { ok: true };
  }
  return { ok: false, reason: 'Lecture audio indisponible.' };
}

async function enrichBatchWithOptions(
  apiKey: string,
  items: string[],
  exampleLevel: GermanLevel,
  exampleLength: ExampleLength,
  onProgress: (done: number, total: number) => void
): Promise<EnrichedDraft[]> {
  const lengthHint =
    exampleLength === 'short'
      ? 'courtes (5 à 8 mots)'
      : exampleLength === 'long'
        ? 'longues et détaillées (16 à 24 mots)'
        : 'de longueur moyenne (10 à 15 mots)';

  const enrichedItems = items.map(
    (item) => `${item} [niveau ${exampleLevel}, phrases ${lengthHint}]`
  );

  const mod = geminiService as unknown as Record<string, unknown>;
  if (typeof mod.enrichNotionBatch === 'function') {
    const fn = mod.enrichNotionBatch as (
      key: string,
      lines: string[],
      progress?: (done: number, total: number) => void,
      level?: string
    ) => Promise<EnrichedDraft[]>;
    return fn(apiKey, enrichedItems, onProgress, exampleLevel);
  }
  throw new Error('Fonction enrichNotionBatch introuvable dans gemini.ts.');
}

export function BulkListImport({
  apiKey,
  exampleLevel,
  exampleLength,
  speechRate,
  folders,
  existingCards,
  onImported,
  onNeedApiKey,
  onSpeechError,
}: BulkListImportProps) {
  const [rawText, setRawText] = useState('');
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<EnrichedDraft[]>([]);
  const [selected, setSelected] = useState<boolean[]>([]);
  const [selectedFolderIds, setSelectedFolderIds] = useState<string[]>([]);
  const [allowDuplicateConfirm, setAllowDuplicateConfirm] = useState(false);
  const [speakingKey, setSpeakingKey] = useState<string | null>(null);

  const cleaned = useMemo(() => cleanWordList(rawText), [rawText]);

  const draftDuplicates = useMemo(
    () =>
      drafts.map((draft) =>
        findDuplicateCardsForDraft(draft, existingCards, folders)
      ),
    [drafts, existingCards, folders]
  );

  useEffect(() => {
    setAllowDuplicateConfirm(false);
  }, [drafts, selected]);

  async function handleSpeak(text: string, key: string) {
    setSpeakingKey(key);
    try {
      const res = await speakWithRate(text, speechRate);
      if (!res.ok && res.reason) {
        onSpeechError?.(res.reason);
      }
    } finally {
      setSpeakingKey(null);
    }
  }

  async function handleEnrichOnly(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setAllowDuplicateConfirm(false);

    if (!apiKey.trim()) {
      onNeedApiKey();
      return;
    }

    if (cleaned.items.length === 0) {
      setError('Colle au moins un mot ou une expression à enrichir.');
      return;
    }

    setLoading(true);
    setProgress({ done: 0, total: cleaned.items.length });

    try {
      const result = await enrichBatchWithOptions(
        apiKey,
        cleaned.items,
        exampleLevel,
        exampleLength,
        (done, total) => setProgress({ done, total })
      );
      setDrafts(result);
      setSelected(result.map(() => true));
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Erreur lors de l’enrichissement de la liste.'
      );
    } finally {
      setLoading(false);
      setProgress(null);
    }
  }

  function toggleIndex(idx: number) {
    setSelected((prev) => prev.map((v, i) => (i === idx ? !v : v)));
  }

  function removeDraft(idx: number) {
    setDrafts((prev) => prev.filter((_, i) => i !== idx));
    setSelected((prev) => prev.filter((_, i) => i !== idx));
  }

  async function handleAddSelected() {
    const chosen = drafts.filter((_, i) => selected[i]);
    if (chosen.length === 0) return;

    const selectedHasDuplicates = drafts.some(
      (draft, i) =>
        selected[i] &&
        findDuplicateCardsForDraft(draft, existingCards, folders).length > 0
    );

    if (selectedHasDuplicates && !allowDuplicateConfirm) {
      setAllowDuplicateConfirm(true);
      setError(
        'Un ou plusieurs mots sélectionnés existent déjà dans ta base. Clique à nouveau sur « Ajouter quand même » pour forcer.'
      );
      return;
    }

    const cardsToInsert = chosen.map((draft) => ({
      ...createVocabCardFromDraft(draft),
      folderIds: [...selectedFolderIds],
    }));
    await db.cards.bulkPut(cardsToInsert);

    setRawText('');
    setDrafts([]);
    setSelected([]);
    setSelectedFolderIds([]);
    setAllowDuplicateConfirm(false);
    setError(null);
    onImported(cardsToInsert.length);
  }

  const chosenCount = selected.filter(Boolean).length;

  return (
    <div className="space-y-4 animate-card-enter">
      <form
        onSubmit={handleEnrichOnly}
        className="surface-card rounded-3xl p-5 space-y-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Ajouter une liste de mots
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Étape 1 : nettoyage et enrichissement ({exampleLevel} · {exampleLength}).
            </p>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-blue-700 border border-blue-200">
            <ListChecks className="h-3.5 w-3.5" />
            {cleaned.items.length} détecté(s)
          </span>
        </div>

        <textarea
          rows={6}
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
          placeholder={
            'Exemples :\nhaus - maison ; laufen , schnell\n1. der apfel\n• ungafähr'
          }
          className="w-full rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-sm text-slate-900 transition focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-4 focus:ring-blue-500/10"
        />

        <FolderPicker
          folders={folders}
          selectedIds={selectedFolderIds}
          onChange={setSelectedFolderIds}
          label="Ranger la liste dans"
        />

        {cleaned.items.length > 0 && (
          <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-3 space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
              <span>Aperçu nettoyé avant IA</span>
              {cleaned.removedDuplicates > 0 && (
                <span>{cleaned.removedDuplicates} doublon(s) ignoré(s)</span>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {cleaned.items.slice(0, 8).map((item) => (
                <span
                  key={item}
                  className="rounded-full bg-white border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700"
                >
                  {item}
                </span>
              ))}
              {cleaned.items.length > 8 && (
                <span className="rounded-full bg-slate-200/70 px-2.5 py-1 text-xs font-semibold text-slate-600">
                  +{cleaned.items.length - 8}
                </span>
              )}
            </div>
          </div>
        )}

        {error && (
          <div className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {progress && (
          <p className="text-xs font-semibold text-blue-700">
            Enrichissement en cours : {progress.done} / {progress.total}
          </p>
        )}

        <button
          type="submit"
          disabled={loading}
          className="btn-press w-full min-h-12 inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-blue-600 to-indigo-600 py-3.5 text-sm font-bold text-white shadow-md shadow-blue-600/25 hover:brightness-105 disabled:opacity-50"
        >
          <Sparkles className="h-4 w-4" />
          {loading ? 'Enrichissement…' : 'Enrichir la liste'}
        </button>
      </form>

      {drafts.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-bold text-slate-900">
              Aperçu ({chosenCount} / {drafts.length} sélectionnée(s))
            </span>
            <button
              type="button"
              onClick={() => void handleAddSelected()}
              disabled={chosenCount === 0}
              className={`btn-press inline-flex items-center gap-1.5 rounded-2xl px-4 py-2.5 text-xs font-bold text-white shadow-sm disabled:opacity-50 ${
                allowDuplicateConfirm
                  ? 'bg-amber-600 hover:bg-amber-700'
                  : 'bg-emerald-600 hover:bg-emerald-700'
              }`}
            >
              <Check className="h-4 w-4" />
              {allowDuplicateConfirm ? 'Ajouter quand même' : 'Ajouter la sélection'}
            </button>
          </div>

          <div className="space-y-2.5">
            {drafts.map((draft, idx) => {
              const label = formatGermanLabel(draft.german, draft.type, draft.meta);
              const wordKey = `draft-${idx}`;
              const dupes = draftDuplicates[idx] ?? [];
              return (
                <div
                  key={`${draft.german}-${idx}`}
                  className={`rounded-3xl border p-4 space-y-2.5 transition ${
                    selected[idx]
                      ? 'border-blue-300 bg-white shadow-sm'
                      : 'border-slate-200 bg-slate-100/70 opacity-65'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => toggleIndex(idx)}
                      className="text-left flex-1 space-y-1"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-slate-900">{label}</span>
                        <TypeBadge type={draft.type} />
                      </div>
                      <p className="text-xs text-slate-600">
                        {draft.french.join(', ')}
                      </p>
                    </button>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void handleSpeak(label, wordKey)}
                        aria-label="Écouter le mot"
                        className="rounded-xl border border-slate-200 bg-slate-50 p-2 text-blue-600 hover:bg-blue-50"
                      >
                        <Volume2
                          className={`h-4 w-4 ${
                            speakingKey === wordKey ? 'animate-pulse' : ''
                          }`}
                        />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeDraft(idx)}
                        className="rounded-xl p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        aria-label="Retirer ce brouillon"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  <DuplicateBanner matches={dupes} />

                  <GrammarDetails meta={draft.meta} />

                  {draft.examples.length > 0 && (
                    <div className="rounded-2xl bg-slate-50 p-3 text-xs space-y-2">
                      {draft.examples.slice(0, 2).map((ex, i) => {
                        const exKey = `draft-${idx}-ex-${i}`;
                        return (
                          <div
                            key={i}
                            className="flex items-start justify-between gap-2"
                          >
                            <div className="space-y-0.5">
                              <p className="font-semibold text-slate-800">{ex.de}</p>
                              <p className="text-slate-500">{ex.fr}</p>
                            </div>
                            <button
                              type="button"
                              onClick={() => void handleSpeak(ex.de, exKey)}
                              aria-label={`Écouter l'exemple ${i + 1}`}
                              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-blue-600 hover:bg-blue-50"
                            >
                              <Volume2
                                className={`h-3.5 w-3.5 ${
                                  speakingKey === exKey ? 'animate-pulse' : ''
                                }`}
                              />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}