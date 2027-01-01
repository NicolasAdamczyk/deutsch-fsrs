import { useState } from 'react';
import { Loader2, Plus, Sparkles, Trash2 } from 'lucide-react';
import { db } from '../db/database';
import { enrichSingleEntry } from '../services/gemini';
import { createVocabCardFromDraft } from '../services/fsrs';
import type { CardType, EnrichedDraft, GermanLevel } from '../types/card';
import { formatGermanLabel, GrammarDetails, TypeBadge } from './GrammarBadge';

interface QuickAddProps {
  apiKey: string;
  exampleLevel: GermanLevel;
  onSaved: (count: number) => void;
  onNeedApiKey: () => void;
}

export function QuickAdd({
  apiKey,
  exampleLevel,
  onSaved,
  onNeedApiKey,
}: QuickAddProps) {
  const [rawInput, setRawInput] = useState('');
  const [hintType, setHintType] = useState<CardType | ''>('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<EnrichedDraft[]>([]);

  async function handleEnrich(e: React.FormEvent) {
    e.preventDefault();
    if (!rawInput.trim()) return;

    if (!apiKey.trim()) {
      onNeedApiKey();
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const result = await enrichSingleEntry(
        apiKey,
        rawInput,
        hintType || undefined,
        exampleLevel
      );
      setDrafts(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur inconnue.');
    } finally {
      setLoading(false);
    }
  }

  function updateDraftField(index: number, patch: Partial<EnrichedDraft>) {
    setDrafts((prev) =>
      prev.map((d, i) => (i === index ? { ...d, ...patch } : d))
    );
  }

  function removeDraft(index: number) {
    setDrafts((prev) => prev.filter((_, i) => i !== index));
  }

  async function handleSaveAll() {
    if (drafts.length === 0) return;
    const cards = drafts.map((d) => createVocabCardFromDraft(d));
    await db.cards.bulkAdd(cards);
    setRawInput('');
    setDrafts([]);
    onSaved(cards.length);
  }

  return (
    <div className="space-y-4 animate-card-enter">
      <form
        onSubmit={handleEnrich}
        className="surface-card rounded-3xl p-4 sm:p-5 space-y-3.5"
      >
        <label className="block text-sm font-semibold text-slate-900">
          Mot, expression ou phrase brute
        </label>
        <textarea
          rows={2}
          value={rawInput}
          onChange={(e) => setRawInput(e.target.value)}
          placeholder="Ex. : Lösung die, vorhaben, hoch, gemein, ungafähr..."
          className="w-full rounded-2xl border border-slate-200 bg-slate-50/80 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 transition duration-200 ease-in-out focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-4 focus:ring-blue-500/10"
        />

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={hintType}
            onChange={(e) => setHintType(e.target.value as CardType | '')}
            className="rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-medium text-slate-700 transition duration-200 ease-in-out focus:border-blue-500 focus:bg-white focus:outline-none"
          >
            <option value="">Type auto</option>
            <option value="noun">Nom</option>
            <option value="verb">Verbe</option>
            <option value="adjective">Adjectif</option>
            <option value="adverb_connector">Adverbe / Liaison</option>
            <option value="phrase">Phrase</option>
          </select>

          <button
            type="submit"
            disabled={loading || !rawInput.trim()}
            className="btn-press ml-auto inline-flex items-center gap-2 rounded-2xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm shadow-blue-600/20 hover:bg-blue-700 disabled:opacity-50"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Sparkles className="h-4 w-4" />
            )}
            Enrichir
          </button>
        </div>

        {error && (
          <p className="rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
            {error}
          </p>
        )}
      </form>

      {drafts.length > 0 && (
        <div className="space-y-3">
          {drafts.map((draft, idx) => (
            <div
              key={`${draft.german}-${idx}`}
              className="surface-card animate-card-enter rounded-3xl p-4 sm:p-5 space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-1.5 flex-1">
                  <div className="flex items-center gap-2">
                    <TypeBadge type={draft.type} />
                    <span className="text-sm font-semibold text-blue-700">
                      {formatGermanLabel(draft.german, draft.type, draft.meta)}
                    </span>
                  </div>
                  <input
                    value={draft.german}
                    onChange={(e) =>
                      updateDraftField(idx, { german: e.target.value })
                    }
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-base font-semibold text-slate-900 transition duration-200 ease-in-out focus:border-blue-500 focus:bg-white focus:outline-none"
                  />
                  <input
                    value={draft.french.join(', ')}
                    onChange={(e) =>
                      updateDraftField(idx, {
                        french: e.target.value
                          .split(',')
                          .map((s) => s.trim())
                          .filter(Boolean),
                      })
                    }
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700 transition duration-200 ease-in-out focus:border-blue-500 focus:bg-white focus:outline-none"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => removeDraft(idx)}
                  className="btn-press rounded-xl p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                  aria-label="Supprimer ce brouillon"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>

              <GrammarDetails meta={draft.meta} />

              {draft.examples.length > 0 && (
                <div className="space-y-2 border-t border-slate-100 pt-3">
                  {draft.examples.map((ex, i) => (
                    <div key={i} className="text-xs space-y-0.5">
                      <p className="font-medium text-slate-800">{ex.de}</p>
                      <p className="text-slate-500">{ex.fr}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}

          <button
            type="button"
            onClick={handleSaveAll}
            className="btn-press w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white shadow-sm shadow-emerald-600/20 hover:bg-emerald-700"
          >
            <Plus className="h-4 w-4" />
            Ajouter {drafts.length} {drafts.length > 1 ? 'cartes' : 'carte'} à la file
          </button>
        </div>
      )}
    </div>
  );
}