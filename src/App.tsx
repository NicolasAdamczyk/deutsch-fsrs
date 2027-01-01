import { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Database,
  Download,
  Eye,
  Folder as FolderIcon,
  Layers,
  ListChecks,
  Plus,
  PlusCircle,
  RotateCcw,
  Settings,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react';
import {
  db,
  exportCardsJson,
  getFolderColorStyle,
  importCardsJson,
} from './db/database';
import {
  applyReview,
  createVocabCardFromDraft,
  isCardDue,
  previewRatings,
  type ReviewChoice,
} from './services/fsrs';
import * as geminiService from './services/gemini';
import * as speechService from './services/speech';
import type {
  EnrichedDraft,
  ExampleLength,
  GermanLevel,
  UserSettings,
} from './types/card';
import { findDuplicateCardsForDraft } from './utils/duplicateCheck';
import { sanitizeRawInput } from './utils/listCleaner';
import { BulkListImport } from './components/BulkListImport';
import { CardsManager } from './components/CardsManager';
import { DuplicateBanner } from './components/DuplicateBanner';
import { FolderPicker } from './components/FolderPicker';
import { StorageInfoModal } from './components/StorageInfoModal';
import { formatGermanLabel, GrammarDetails, TypeBadge } from './components/GrammarBadge';

type TabKey = 'review' | 'add' | 'import' | 'cards' | 'settings';
type ReviewMode = 'mixed' | 'de_to_fr' | 'fr_to_de';

const API_KEY_BACKUP_STORAGE = 'deutsch_fsrs_gemini_api_key_v1';

const DEFAULT_SETTINGS: UserSettings = {
  id: 'default',
  geminiApiKey: '',
  masteryStabilityDays: 60,
  reviewDirection: 'de_to_fr',
  maxReviewsPerDay: 20,
  exampleLevel: 'B1',
  exampleLength: 'medium',
  speechRate: 0.95,
};

const GERMAN_LEVELS: GermanLevel[] = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

function normalizeGermanLevel(raw: unknown): GermanLevel {
  if (typeof raw !== 'string') return 'B1';
  if (GERMAN_LEVELS.includes(raw as GermanLevel)) return raw as GermanLevel;
  if (raw.startsWith('A1') || raw.startsWith('A2')) return 'A2';
  if (raw.startsWith('C1') || raw.startsWith('C2')) return 'C1';
  return 'B1';
}

function readBackupApiKey(): string {
  try {
    return window.localStorage.getItem(API_KEY_BACKUP_STORAGE)?.trim() ?? '';
  } catch {
    return '';
  }
}

function writeBackupApiKey(key: string) {
  try {
    const clean = key.trim();
    if (clean) {
      window.localStorage.setItem(API_KEY_BACKUP_STORAGE, clean);
    } else {
      window.localStorage.removeItem(API_KEY_BACKUP_STORAGE);
    }
  } catch {
    // Ignore si indisponible
  }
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

function stopSpeechSafe() {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

async function speakGermanWithRate(text: string, rate: number) {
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

async function enrichSingleWithOptions(
  apiKey: string,
  input: string,
  exampleLevel: GermanLevel,
  exampleLength: ExampleLength
): Promise<EnrichedDraft[]> {
  const lengthHint =
    exampleLength === 'short'
      ? 'courtes (5 à 8 mots)'
      : exampleLength === 'long'
        ? 'longues et détaillées (16 à 24 mots)'
        : 'de longueur moyenne (10 à 15 mots)';

  const enrichedInput = `${input} [niveau ${exampleLevel}, phrases ${lengthHint}]`;
  const mod = geminiService as unknown as Record<string, unknown>;
  if (typeof mod.enrichSingleEntry === 'function') {
    const fn = mod.enrichSingleEntry as (
      key: string,
      raw: string,
      hintType?: undefined,
      level?: string
    ) => Promise<EnrichedDraft[]>;
    return fn(apiKey, enrichedInput, undefined, exampleLevel);
  }
  throw new Error('Fonction enrichSingleEntry introuvable dans gemini.ts.');
}

export function App() {
  const [activeTab, setActiveTab] = useState<TabKey>('review');
  const [reviewMode, setReviewMode] = useState<ReviewMode>('mixed');
  const [reviewFolderIds, setReviewFolderIds] = useState<string[]>([]);

  const [rawInput, setRawInput] = useState('');
  const [addFolderIds, setAddFolderIds] = useState<string[]>([]);
  const [cleanedInputPreview, setCleanedInputPreview] = useState<string | null>(null);
  const [enriching, setEnriching] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [pendingDrafts, setPendingDrafts] = useState<EnrichedDraft[]>([]);
  const [allowDuplicateConfirm, setAllowDuplicateConfirm] = useState(false);

  const [showAnswer, setShowAnswer] = useState(false);
  const [currentDirection, setCurrentDirection] = useState<'de_to_fr' | 'fr_to_de'>('de_to_fr');
  const [sessionReviewed, setSessionReviewed] = useState(0);
  const [speakingId, setSpeakingId] = useState<string | null>(null);

  const [apiKeyDraft, setApiKeyDraft] = useState(() => readBackupApiKey());
  const [exampleLevelDraft, setExampleLevelDraft] = useState<GermanLevel>('B1');
  const [exampleLengthDraft, setExampleLengthDraft] = useState<ExampleLength>('medium');
  const [speechRateDraft, setSpeechRateDraft] = useState<number>(0.95);
  const [masteryDaysDraft, setMasteryDaysDraft] = useState<number>(60);
  const [maxReviewsDraft, setMaxReviewsDraft] = useState<number>(20);
  const settingsInitializedRef = useRef(false);

  const [storageModalOpen, setStorageModalOpen] = useState(false);

  const [toast, setToast] = useState<{
    message: string;
    tone: 'success' | 'error' | 'info';
  } | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const cards =
    useLiveQuery(() => db.cards.orderBy('createdAt').reverse().toArray(), []) ?? [];
  const folders =
    useLiveQuery(() => db.folders.orderBy('createdAt').toArray(), []) ?? [];
  const settings = useLiveQuery(() => db.settings.get('default'), []);

  useEffect(() => {
    const validIds = new Set(folders.map((f) => f.id));
    setReviewFolderIds((prev) => prev.filter((id) => validIds.has(id)));
    setAddFolderIds((prev) => prev.filter((id) => validIds.has(id)));
  }, [folders]);

  useEffect(() => {
    setAllowDuplicateConfirm(false);
  }, [pendingDrafts]);

  function showToast(message: string, tone: 'success' | 'error' | 'info' = 'info') {
    setToast({ message, tone });
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 3200);
  }

  useEffect(() => {
    if (settings === undefined) return;

    if (!settings) {
      const backupKey = readBackupApiKey();
      const initial: UserSettings = {
        ...DEFAULT_SETTINGS,
        geminiApiKey: backupKey,
      };
      void db.settings.put(initial);
      if (!settingsInitializedRef.current) {
        setApiKeyDraft(backupKey);
        settingsInitializedRef.current = true;
      }
      return;
    }

    const persistedKey = settings.geminiApiKey?.trim() || readBackupApiKey();
    if (!settings.geminiApiKey && persistedKey) {
      void db.settings.put({ ...settings, geminiApiKey: persistedKey });
    } else if (settings.geminiApiKey) {
      writeBackupApiKey(settings.geminiApiKey);
    }

    if (!settingsInitializedRef.current) {
      setApiKeyDraft(persistedKey);
      setExampleLevelDraft(normalizeGermanLevel(settings.exampleLevel));
      setExampleLengthDraft(settings.exampleLength ?? 'medium');
      setSpeechRateDraft(
        typeof settings.speechRate === 'number' ? settings.speechRate : 0.95
      );
      setMasteryDaysDraft(settings.masteryStabilityDays ?? 60);
      setMaxReviewsDraft(settings.maxReviewsPerDay ?? 20);
      settingsInitializedRef.current = true;
    }
  }, [settings]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.storage) return;
    void (async () => {
      try {
        if (navigator.storage.persisted) {
          const alreadyPersisted = await navigator.storage.persisted();
          if (!alreadyPersisted && navigator.storage.persist) {
            await navigator.storage.persist();
          }
        }
      } catch {
        // Silencieux si refusé par le navigateur
      }
    })();
  }, []);

  useEffect(() => {
    return () => {
      stopSpeechSafe();
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const activeSettings: UserSettings = useMemo(() => {
    const fallbackKey = readBackupApiKey();
    if (!settings) {
      return { ...DEFAULT_SETTINGS, geminiApiKey: fallbackKey };
    }
    return {
      ...DEFAULT_SETTINGS,
      ...settings,
      geminiApiKey: settings.geminiApiKey?.trim() || fallbackKey,
      exampleLevel: normalizeGermanLevel(settings.exampleLevel),
      exampleLength: settings.exampleLength ?? 'medium',
      speechRate:
        typeof settings.speechRate === 'number' ? settings.speechRate : 0.95,
    };
  }, [settings]);

  const dueCards = useMemo(() => {
    const now = new Date();
    const filterSet = new Set(reviewFolderIds);
    return cards.filter((c) => {
      if (!isCardDue(c, now)) return false;
      if (filterSet.size === 0) return true;
      return (c.folderIds ?? []).some((id) => filterSet.has(id));
    });
  }, [cards, reviewFolderIds]);

  const currentCard = dueCards[0] ?? null;

  useEffect(() => {
    setShowAnswer(false);
    if (!currentCard) return;

    if (reviewMode === 'mixed') {
      setCurrentDirection(Math.random() < 0.5 ? 'de_to_fr' : 'fr_to_de');
    } else {
      setCurrentDirection(reviewMode);
    }
  }, [currentCard?.id, reviewMode]);

  function toggleReviewFolder(folderId: string) {
    setReviewFolderIds((prev) =>
      prev.includes(folderId)
        ? prev.filter((id) => id !== folderId)
        : [...prev, folderId]
    );
  }

  async function handleSpeak(text: string, id: string) {
    setSpeakingId(id);
    try {
      const res = await speakGermanWithRate(text, activeSettings.speechRate);
      if (!res.ok && res.reason) {
        showToast(res.reason, 'error');
      }
    } finally {
      setSpeakingId(null);
    }
  }

  async function handleEnrichSingle(e: React.FormEvent) {
    e.preventDefault();
    setAddError(null);
    setAllowDuplicateConfirm(false);

    if (!activeSettings.geminiApiKey.trim()) {
      setActiveTab('settings');
      showToast('Ajoute ta clé API Gemini dans Réglages.', 'info');
      return;
    }

    const sanitized = sanitizeRawInput(rawInput);
    if (!sanitized) {
      setAddError('Saisis un mot ou une expression en allemand.');
      return;
    }

    setCleanedInputPreview(sanitized !== rawInput.trim() ? sanitized : null);
    setEnriching(true);

    try {
      const drafts = await enrichSingleWithOptions(
        activeSettings.geminiApiKey,
        sanitized,
        activeSettings.exampleLevel,
        activeSettings.exampleLength
      );
      setPendingDrafts(drafts);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Erreur lors de l’enrichissement.';
      setAddError(msg);
      showToast(msg, 'error');
    } finally {
      setEnriching(false);
    }
  }

  function updatePendingDraft(index: number, patch: Partial<EnrichedDraft>) {
    setPendingDrafts((prev) =>
      prev.map((d, i) => (i === index ? { ...d, ...patch } : d))
    );
  }

  function removePendingDraft(index: number) {
    setPendingDrafts((prev) => prev.filter((_, i) => i !== index));
  }

  async function handleConfirmAddDrafts() {
    if (pendingDrafts.length === 0) return;

    const hasDuplicates = pendingDrafts.some(
      (draft) => findDuplicateCardsForDraft(draft, cards, folders).length > 0
    );

    if (hasDuplicates && !allowDuplicateConfirm) {
      setAllowDuplicateConfirm(true);
      showToast(
        'Doublon détecté : clique à nouveau sur Ajouter pour forcer l’insertion.',
        'info'
      );
      return;
    }

    const newCards = pendingDrafts.map((draft) => ({
      ...createVocabCardFromDraft(draft),
      folderIds: [...addFolderIds],
    }));
    await db.cards.bulkPut(newCards);
    setPendingDrafts([]);
    setAllowDuplicateConfirm(false);
    setCleanedInputPreview(null);
    setRawInput('');
    setAddFolderIds([]);
    showToast(`${newCards.length} carte(s) ajoutée(s).`, 'success');
    setActiveTab('review');
  }

  async function handleRate(choice: ReviewChoice) {
    if (!currentCard) return;
    stopSpeechSafe();
    const now = new Date();
    const updated = applyReview(
      currentCard,
      choice,
      activeSettings.masteryStabilityDays,
      now
    );

    await db.cards.put(updated);
    setSessionReviewed((n) => n + 1);
    setShowAnswer(false);
    showToast(
      updated.status === 'mastered'
        ? `« ${formatGermanLabel(updated.german, updated.type, updated.meta)} » est maîtrisé.`
        : `Prochaine révision : ${formatInterval(updated.fsrs.due, now.getTime())}`,
      'info'
    );
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    const cleanKey = apiKeyDraft.trim();
    const nextSettings: UserSettings = {
      ...activeSettings,
      id: 'default',
      geminiApiKey: cleanKey,
      exampleLevel: exampleLevelDraft,
      exampleLength: exampleLengthDraft,
      speechRate: speechRateDraft,
      masteryStabilityDays: Math.max(7, Number(masteryDaysDraft) || 60),
      maxReviewsPerDay: Math.max(1, Number(maxReviewsDraft) || 20),
    };
    writeBackupApiKey(cleanKey);
    await db.settings.put(nextSettings);
    showToast('Réglages enregistrés en local.', 'success');
  }

  async function handleExportJson() {
    const json = await exportCardsJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `deutsch-fsrs-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Sauvegarde JSON exportée.', 'success');
  }

  async function handleImportJson(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const count = await importCardsJson(text);
      showToast(`${count} carte(s) importée(s).`, 'success');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Échec de l’import JSON.',
        'error'
      );
    } finally {
      e.target.value = '';
    }
  }

  const masteredCount = useMemo(
    () => cards.filter((c) => c.status === 'mastered').length,
    [cards]
  );

  const nowMs = Date.now();
  const previews = currentCard ? previewRatings(currentCard, new Date(nowMs)) : null;

  return (
    <div className="min-h-dvh bg-[radial-gradient(ellipse_at_top,_#eff6ff_0%,_#f8fafc_55%,_#f1f5f9_100%)] text-slate-900 flex flex-col font-sans antialiased">
      <header className="sticky top-0 z-30 border-b border-slate-200/70 bg-white/80 backdrop-blur-xl">
        <div className="mx-auto flex max-w-2xl items-center justify-between px-4 py-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 via-indigo-600 to-sky-500 text-xs font-extrabold text-white shadow-md shadow-blue-600/20">
              DE
            </div>
            <div>
              <h1 className="text-base font-extrabold tracking-tight text-slate-900">
                Deutsch FSRS
              </h1>
              <p className="text-[11px] font-medium text-slate-500">
                {dueCards.length} à revoir · {cards.length} mots · {masteredCount} maîtrisés
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setActiveTab('settings')}
            aria-label="Réglages"
            className={`btn-press flex h-10 w-10 items-center justify-center rounded-xl border ${
              activeTab === 'settings'
                ? 'border-blue-600 bg-blue-50 text-blue-700 shadow-xs'
                : 'border-slate-200/90 bg-white text-slate-600 hover:border-blue-300 hover:bg-blue-50/50 hover:text-blue-700'
            }`}
          >
            <Settings className="h-5 w-5" />
          </button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-4 pb-28 space-y-4">
        {activeTab === 'review' && (
          <section className="space-y-4 animate-card-enter">
            <div className="grid grid-cols-3 gap-1.5 rounded-2xl border border-slate-200/80 bg-white/90 p-1.5 shadow-xs">
              {(
                [
                  { id: 'mixed', label: 'Mixte' },
                  { id: 'de_to_fr', label: 'Allemand' },
                  { id: 'fr_to_de', label: 'Français' },
                ] as const
              ).map((m) => {
                const active = reviewMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setReviewMode(m.id)}
                    className={`btn-press rounded-xl py-2.5 text-xs font-semibold tracking-tight ${
                      active
                        ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-md shadow-blue-600/20'
                        : 'text-slate-600 hover:bg-slate-100/90 hover:text-slate-900'
                    }`}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>

            {folders.length > 0 && (
              <div className="surface-card flex items-center gap-1.5 overflow-x-auto rounded-2xl px-3 py-2">
                <FolderIcon className="h-3.5 w-3.5 shrink-0 text-blue-600 mr-0.5" />
                <button
                  type="button"
                  onClick={() => setReviewFolderIds([])}
                  className={`btn-press shrink-0 rounded-full border px-3 py-1 text-[11px] font-semibold ${
                    reviewFolderIds.length === 0
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  Tout
                </button>
                {folders.map((folder) => {
                  const style = getFolderColorStyle(folder.color);
                  const active = reviewFolderIds.includes(folder.id);
                  const dueInFolder = cards.filter(
                    (c) =>
                      isCardDue(c, new Date()) &&
                      (c.folderIds ?? []).includes(folder.id)
                  ).length;
                  return (
                    <button
                      key={folder.id}
                      type="button"
                      onClick={() => toggleReviewFolder(folder.id)}
                      className={`btn-press inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold ${
                        active
                          ? `${style.bg} ${style.text} ${style.border} ring-2 ring-blue-500/20`
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <span className={`h-2 w-2 rounded-full ${style.dot}`} />
                      <span>{folder.name}</span>
                      <span className="opacity-70">({dueInFolder})</span>
                    </button>
                  );
                })}
              </div>
            )}

            {currentCard && previews ? (
              <div
                key={`${currentCard.id}-${currentDirection}`}
                className="surface-card animate-card-enter rounded-[28px] p-5 sm:p-6 space-y-5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <TypeBadge type={currentCard.type} />
                    <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600">
                      {currentCard.fsrs.stability.toFixed(1)} j
                    </span>
                  </div>
                  <span className="text-[11px] font-semibold text-slate-400">
                    Session · {sessionReviewed}
                  </span>
                </div>

                <div className="py-4 text-center space-y-3">
                  <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">
                    {currentDirection === 'de_to_fr' ? 'Allemand' : 'Français'}
                  </p>
                  <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900">
                    {currentDirection === 'de_to_fr'
                      ? formatGermanLabel(currentCard.german, currentCard.type, currentCard.meta)
                      : currentCard.french.join(', ')}
                  </h2>

                  {currentDirection === 'de_to_fr' && (
                    <button
                      type="button"
                      onClick={() => void handleSpeak(currentCard.german, currentCard.id)}
                      className="btn-press inline-flex items-center gap-2 rounded-full border border-blue-200/90 bg-blue-50/80 px-4 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                    >
                      <Volume2
                        className={`h-4 w-4 ${
                          speakingId === currentCard.id ? 'animate-pulse' : ''
                        }`}
                      />
                      Écouter
                    </button>
                  )}
                </div>

                {!showAnswer ? (
                  <button
                    type="button"
                    onClick={() => {
                      setShowAnswer(true);
                      if (currentDirection === 'fr_to_de') {
                        void handleSpeak(currentCard.german, currentCard.id);
                      }
                    }}
                    className="btn-press w-full min-h-12 inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-blue-600 to-indigo-600 py-3.5 text-sm font-bold text-white shadow-lg shadow-blue-600/25 hover:brightness-105"
                  >
                    <Eye className="h-4 w-4" />
                    Afficher la réponse
                  </button>
                ) : (
                  <div className="space-y-4 border-t border-slate-100 pt-4 animate-card-enter">
                    <div className="relative overflow-hidden rounded-3xl border border-blue-100 bg-gradient-to-b from-blue-50/70 via-white to-slate-50/90 p-5 text-center space-y-2.5 shadow-xs">
                      <div className="flex items-center justify-center gap-2">
                        <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-blue-600">
                          {currentDirection === 'de_to_fr' ? 'Français' : 'Allemand'}
                        </span>
                        {currentDirection === 'fr_to_de' && (
                          <button
                            type="button"
                            onClick={() =>
                              void handleSpeak(currentCard.german, currentCard.id)
                            }
                            className="btn-press inline-flex items-center gap-1 rounded-full border border-blue-200 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-blue-700 hover:bg-blue-50"
                          >
                            <Volume2
                              className={`h-3 w-3 ${
                                speakingId === currentCard.id ? 'animate-pulse' : ''
                              }`}
                            />
                            Écouter
                          </button>
                        )}
                      </div>

                      <p className="text-2xl font-extrabold tracking-tight text-slate-900">
                        {currentDirection === 'de_to_fr'
                          ? currentCard.french.join(', ')
                          : formatGermanLabel(currentCard.german, currentCard.type, currentCard.meta)}
                      </p>

                      <div className="flex justify-center pt-0.5">
                        <GrammarDetails meta={currentCard.meta} />
                      </div>
                    </div>

                    {currentCard.examples.length > 0 && (
                      <div className="space-y-2">
                        <p className="text-xs font-bold text-slate-500">Exemples</p>
                        {currentCard.examples.slice(0, 2).map((ex, idx) => {
                          const exId = `${currentCard.id}-ex-${idx}`;
                          return (
                            <div
                              key={idx}
                              className="surface-card flex items-start justify-between gap-2 rounded-2xl p-3.5 text-xs"
                            >
                              <div className="space-y-0.5">
                                <p className="font-semibold text-slate-800">{ex.de}</p>
                                <p className="text-slate-500">{ex.fr}</p>
                              </div>
                              <button
                                type="button"
                                onClick={() => void handleSpeak(ex.de, exId)}
                                aria-label={`Écouter l'exemple ${idx + 1}`}
                                className="btn-press flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-blue-600 hover:border-blue-300 hover:bg-blue-50"
                              >
                                <Volume2
                                  className={`h-4 w-4 ${
                                    speakingId === exId ? 'animate-pulse' : ''
                                  }`}
                                />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    <div className="grid grid-cols-4 gap-2 pt-1">
                      {(
                        [
                          { choice: 'again' as ReviewChoice, label: 'Encore', due: previews.again.card.due, cls: 'bg-rose-50/90 text-rose-700 border-rose-200 hover:bg-rose-100' },
                          { choice: 'hard' as ReviewChoice, label: 'Difficile', due: previews.hard.card.due, cls: 'bg-amber-50/90 text-amber-700 border-amber-200 hover:bg-amber-100' },
                          { choice: 'good' as ReviewChoice, label: 'Bien', due: previews.good.card.due, cls: 'bg-emerald-50/90 text-emerald-700 border-emerald-200 hover:bg-emerald-100' },
                          { choice: 'easy' as ReviewChoice, label: 'Facile', due: previews.easy.card.due, cls: 'bg-blue-50/90 text-blue-700 border-blue-200 hover:bg-blue-100' },
                        ]
                      ).map((btn) => (
                        <button
                          key={btn.choice}
                          type="button"
                          onClick={() => void handleRate(btn.choice)}
                          className={`btn-press min-h-14 flex flex-col items-center justify-center rounded-2xl border px-1 py-2 text-xs font-bold ${btn.cls}`}
                        >
                          <span>{btn.label}</span>
                          <span className="text-[10px] opacity-80">
                            {formatInterval(btn.due, nowMs)}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="surface-card rounded-3xl p-8 text-center space-y-3">
                <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
                <h2 className="text-lg font-extrabold text-slate-900">
                  {reviewFolderIds.length > 0
                    ? 'Aucune carte à revoir dans cette sélection de dossiers'
                    : 'Aucune carte à revoir pour l’instant'}
                </h2>
                <div className="flex justify-center gap-2 pt-2">
                  {reviewFolderIds.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => setReviewFolderIds([])}
                      className="btn-press rounded-2xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white"
                    >
                      Réviser tout
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => setActiveTab('add')}
                        className="btn-press rounded-2xl bg-blue-600 px-4 py-2.5 text-xs font-bold text-white"
                      >
                        Ajouter un mot
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveTab('import')}
                        className="btn-press rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700"
                      >
                        Importer une liste
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}
          </section>
        )}

        {activeTab === 'add' && (
          <section className="space-y-4 animate-card-enter">
            <form
              onSubmit={handleEnrichSingle}
              className="surface-card rounded-3xl p-5 space-y-4"
            >
              <div>
                <h2 className="text-base font-bold text-slate-900">Ajouter un mot</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Étape 1 : enrichissement ({activeSettings.exampleLevel} ·{' '}
                  {activeSettings.exampleLength}) avant validation.
                </p>
              </div>

              <input
                type="text"
                value={rawInput}
                onChange={(e) => setRawInput(e.target.value)}
                placeholder="Ex. : ungafähr, sich erinnern , der Bahnhof"
                className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-4 focus:ring-blue-500/10"
              />

              <FolderPicker
                folders={folders}
                selectedIds={addFolderIds}
                onChange={setAddFolderIds}
                label="Ranger dans un ou plusieurs dossiers"
              />

              {cleanedInputPreview && (
                <p className="rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs font-medium text-amber-800">
                  Espaces/ponctuation nettoyés : « {cleanedInputPreview} »
                </p>
              )}

              {addError && (
                <p className="rounded-2xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700">
                  {addError}
                </p>
              )}

              <button
                type="submit"
                disabled={enriching}
                className="btn-press w-full min-h-12 inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-blue-600 to-indigo-600 py-3.5 text-sm font-bold text-white shadow-lg shadow-blue-600/25 hover:brightness-105 disabled:opacity-50"
              >
                <Sparkles className="h-4 w-4" />
                {enriching ? 'Enrichissement…' : 'Enrichir'}
              </button>
            </form>

            {pendingDrafts.length > 0 && (
              <div className="space-y-3 animate-card-enter">
                {pendingDrafts.map((draft, idx) => {
                  const label = formatGermanLabel(draft.german, draft.type, draft.meta);
                  const wordKey = `draft-${idx}`;
                  const duplicates = findDuplicateCardsForDraft(draft, cards, folders);
                  return (
                    <div
                      key={`${draft.german}-${idx}`}
                      className="surface-card rounded-3xl p-5 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="space-y-2 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <TypeBadge type={draft.type} />
                            <span className="text-sm font-bold text-blue-700">
                              {label}
                            </span>
                          </div>
                          <input
                            value={draft.german}
                            onChange={(e) =>
                              updatePendingDraft(idx, { german: e.target.value })
                            }
                            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-base font-semibold text-slate-900"
                          />
                          <input
                            value={draft.french.join(', ')}
                            onChange={(e) =>
                              updatePendingDraft(idx, {
                                french: e.target.value
                                  .split(',')
                                  .map((s) => s.trim())
                                  .filter(Boolean),
                              })
                            }
                            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700"
                          />
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void handleSpeak(label, wordKey)}
                            aria-label="Écouter le mot"
                            className="btn-press rounded-xl border border-slate-200 bg-slate-50 p-2 text-blue-600 hover:bg-blue-50"
                          >
                            <Volume2
                              className={`h-4 w-4 ${
                                speakingId === wordKey ? 'animate-pulse' : ''
                              }`}
                            />
                          </button>
                          <button
                            type="button"
                            onClick={() => removePendingDraft(idx)}
                            className="btn-press rounded-xl p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            aria-label="Supprimer ce brouillon"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>

                      <DuplicateBanner matches={duplicates} />

                      <GrammarDetails meta={draft.meta} />

                      {draft.examples.length > 0 && (
                        <div className="space-y-2 border-t border-slate-100 pt-3 text-xs">
                          {draft.examples.slice(0, 2).map((ex, i) => {
                            const exKey = `draft-${idx}-ex-${i}`;
                            return (
                              <div
                                key={i}
                                className="flex items-start justify-between gap-2 rounded-2xl bg-slate-50 p-3"
                              >
                                <div className="space-y-0.5">
                                  <p className="font-semibold text-slate-800">{ex.de}</p>
                                  <p className="text-slate-500">{ex.fr}</p>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => void handleSpeak(ex.de, exKey)}
                                  aria-label={`Écouter l'exemple ${i + 1}`}
                                  className="btn-press flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-blue-600 hover:bg-blue-50"
                                >
                                  <Volume2
                                    className={`h-3.5 w-3.5 ${
                                      speakingId === exKey ? 'animate-pulse' : ''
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

                <button
                  type="button"
                  onClick={() => void handleConfirmAddDrafts()}
                  className={`btn-press w-full min-h-12 inline-flex items-center justify-center gap-2 rounded-2xl py-3.5 text-sm font-bold text-white shadow-md ${
                    allowDuplicateConfirm
                      ? 'bg-amber-600 hover:bg-amber-700'
                      : 'bg-emerald-600 hover:bg-emerald-700'
                  }`}
                >
                  <Plus className="h-4 w-4" />
                  {allowDuplicateConfirm
                    ? 'Ajouter quand même'
                    : `Ajouter ${pendingDrafts.length} ${
                        pendingDrafts.length > 1 ? 'cartes' : 'carte'
                      }`}
                </button>
              </div>
            )}
          </section>
        )}

        {activeTab === 'import' && (
          <BulkListImport
            apiKey={activeSettings.geminiApiKey}
            exampleLevel={activeSettings.exampleLevel}
            exampleLength={activeSettings.exampleLength}
            speechRate={activeSettings.speechRate}
            folders={folders}
            existingCards={cards}
            onImported={(count) => {
              showToast(`${count} carte(s) ajoutée(s) depuis la liste.`, 'success');
              setActiveTab('review');
            }}
            onNeedApiKey={() => {
              setActiveTab('settings');
              showToast('Ajoute ta clé API Gemini dans Réglages.', 'info');
            }}
            onSpeechError={(message) => showToast(message, 'error')}
          />
        )}

        {activeTab === 'cards' && (
          <CardsManager
            cards={cards}
            folders={folders}
            speakingId={speakingId}
            onSpeak={(text, id) => void handleSpeak(text, id)}
            onToast={showToast}
          />
        )}

        {activeTab === 'settings' && (
          <section className="space-y-4 animate-card-enter">
            <form
              onSubmit={(e) => void handleSaveSettings(e)}
              className="surface-card rounded-3xl p-5 space-y-4"
            >
              <div>
                <h2 className="text-base font-bold text-slate-900">Réglages</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Paramètres enregistrés localement sur cet appareil.
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">
                  Clé API Gemini
                </label>
                <input
                  type="password"
                  autoComplete="off"
                  value={apiKeyDraft}
                  onChange={(e) => {
                    const val = e.target.value;
                    setApiKeyDraft(val);
                    writeBackupApiKey(val);
                  }}
                  placeholder="AIza..."
                  className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-blue-500 focus:bg-white focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700">
                    Niveau d’exemples
                  </label>
                  <select
                    value={exampleLevelDraft}
                    onChange={(e) =>
                      setExampleLevelDraft(e.target.value as GermanLevel)
                    }
                    className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm"
                  >
                    {GERMAN_LEVELS.map((lvl) => (
                      <option key={lvl} value={lvl}>
                        {lvl}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700">
                    Taille des exemples
                  </label>
                  <select
                    value={exampleLengthDraft}
                    onChange={(e) =>
                      setExampleLengthDraft(e.target.value as ExampleLength)
                    }
                    className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm"
                  >
                    <option value="short">Courtes (5–8 mots)</option>
                    <option value="medium">Moyennes (10–15 mots)</option>
                    <option value="long">Longues (16–24 mots)</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs font-bold text-slate-700">
                  <label htmlFor="speech-rate-range">Vitesse de lecture audio</label>
                  <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-blue-700 border border-blue-200">
                    {speechRateDraft.toFixed(2)}x
                  </span>
                </div>
                <input
                  id="speech-rate-range"
                  type="range"
                  min="0.65"
                  max="1.25"
                  step="0.05"
                  value={speechRateDraft}
                  onChange={(e) => setSpeechRateDraft(Number(e.target.value))}
                  className="w-full accent-blue-600"
                />
                <div className="flex justify-between text-[10px] text-slate-400">
                  <span>0.65x (lent)</span>
                  <span>1.00x (normal)</span>
                  <span>1.25x (rapide)</span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700">
                    Quota journalier
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={200}
                    value={maxReviewsDraft}
                    onChange={(e) => setMaxReviewsDraft(Number(e.target.value))}
                    className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700">
                    Maîtrise (jours)
                  </label>
                  <input
                    type="number"
                    min={7}
                    max={365}
                    value={masteryDaysDraft}
                    onChange={(e) => setMasteryDaysDraft(Number(e.target.value))}
                    className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm"
                  />
                </div>
              </div>

              <button
                type="submit"
                className="btn-press w-full min-h-11 rounded-2xl bg-gradient-to-r from-blue-600 to-indigo-600 py-3 text-sm font-bold text-white shadow-md shadow-blue-600/20"
              >
                Enregistrer les réglages
              </button>
            </form>

            <div className="surface-card rounded-3xl p-5 space-y-3">
              <button
                type="button"
                onClick={() => setStorageModalOpen(true)}
                className="btn-press flex w-full items-center justify-between rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3.5 text-left hover:border-blue-300 hover:bg-blue-50/50"
              >
                <span className="flex items-center gap-2.5 text-sm font-bold text-slate-900">
                  <Database className="h-4 w-4 text-blue-600" />
                  Où sont mes données ?
                </span>
                <ChevronRight className="h-4 w-4 text-slate-400" />
              </button>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => void handleExportJson()}
                  className="btn-press inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  <Download className="h-4 w-4" />
                  Exporter JSON
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="btn-press inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  <Upload className="h-4 w-4" />
                  Importer JSON
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/json"
                  onChange={(e) => void handleImportJson(e)}
                  className="hidden"
                />
              </div>

              <button
                type="button"
                onClick={() => stopSpeechSafe()}
                className="btn-press inline-flex min-h-10 items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Arrêter la lecture audio
              </button>
            </div>
          </section>
        )}
      </main>

      {toast && (
        <div className="pointer-events-none fixed inset-x-0 bottom-20 z-40 mx-auto max-w-md px-4 animate-card-enter">
          <div
            className={`rounded-2xl px-4 py-3 text-center text-xs font-bold shadow-lg ${
              toast.tone === 'success'
                ? 'bg-emerald-600 text-white'
                : toast.tone === 'error'
                  ? 'bg-rose-600 text-white'
                  : 'bg-slate-900 text-white'
            }`}
          >
            {toast.message}
          </div>
        </div>
      )}

      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200/80 bg-white/90 backdrop-blur-xl">
        <div className="mx-auto grid max-w-2xl grid-cols-4 px-2 py-1.5">
          {(
            [
              { id: 'review', label: 'Réviser', Icon: BookOpen },
              { id: 'add', label: 'Ajouter', Icon: PlusCircle },
              { id: 'import', label: 'Liste', Icon: ListChecks },
              { id: 'cards', label: 'Mots', Icon: Layers },
            ] as const
          ).map(({ id, label, Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`btn-press flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-bold ${
                  active
                    ? 'text-blue-600 bg-blue-50/70'
                    : 'text-slate-500 hover:bg-slate-100/70 hover:text-slate-800'
                }`}
              >
                <Icon className="h-5 w-5" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <StorageInfoModal
        open={storageModalOpen}
        cardCount={cards.length}
        onClose={() => setStorageModalOpen(false)}
      />
    </div>
  );
}

export default App;