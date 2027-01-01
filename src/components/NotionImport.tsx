import { useState } from 'react';
import { Check, FileText, Loader2, Upload } from 'lucide-react';
import { db } from '../db/database';
import { createVocabCardFromDraft } from '../services/fsrs';
import { enrichNotionBatch } from '../services/gemini';
import type { EnrichedDraft, GermanLevel } from '../types/card';
import { formatGermanLabel, GrammarDetails, TypeBadge } from './GrammarBadge';

interface NotionImportProps {
  apiKey: string;
  exampleLevel: GermanLevel;
  onImported: (count: number) => void;
  onNeedApiKey: () => void;
}

function parseNotionLines(raw: string): string[] {
  const sectionHeaders = [
    /^les noms/i,
    /^les verbes/i,
    /^les adjectifs/i,
    /^les adverbes/i,
    /^phrases/i,
  ];

  return raw
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*[-*•]\s*/, '').trim())
    .filter((line) => line.length > 0)
    .filter((line) => !sectionHeaders.some((rx) => rx.test(line)));
}

export function NotionImport({
  apiKey,
  exampleLevel,
  onImported,
  onNeedApiKey,
}: NotionImportProps) {
  const [rawText, setRawText] = useState('');
  const [progress, setProgress] = useState<{
    done: number;
    total: number;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<EnrichedDraft[]>([]);
  const [selected, setSelected] = useState<boolean[]>([]);

  const lines = parseNotionLines(rawText);

  async function handleParseAndEnrich() {
    if (lines.length === 0) return;
    if (!apiKey.trim()) {
      onNeedApiKey();
      return;
    }

    setLoading(true);
    setError(null);
    setProgress({ done: 0, total: lines.length });

    try {
      const result = await enrichNotionBatch(
        apiKey,
        lines,
        (done, total) => {
          setProgress({ done, total });
        },
        exampleLevel
      );
      setDrafts(result);
      setSelected(result.map(() => true));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de l’import.');
    } finally {
      setLoading(false);
      setProgress(null);
    }
  }

  function toggleIndex(index: number) {
    setSelected((prev) => prev.map((v, i) => (i === index ? !v : v)));
  }

  async function handleSaveSelected() {
    const chosen = drafts.filter((_, i) => selected[i]);
    if (chosen.length === 0) return;

    const cards = chosen.map((d) => createVocabCardFromDraft(d));
    await db.cards.bulkAdd(cards);
    setRawText('');
    setDrafts([]);
    setSelected([]);
    onImported(cards.length);
  }

  const chosenCount = selected.filter(Boolean).length;

  return (
    <div className="space-y-4 animate-card-enter">
      <div className="surface-card rounded-3xl p-4 sm:p-5 space-y-3.5">
        <div className="flex items-center justify-between">
          <label className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900">
            <FileText className="h-4 w-4 text-blue-600" />
            Coller un bloc Notion
          </label>
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
            {lines.length} ligne(s)
          </span>
        </div>

        <textarea
          rows={7}
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
          placeholder={'- Lösung die\n- vorhaben\n- ungafähr\n- Das stimmt nicht'}
          className="w-full rounded-2xl border border-slate-200 bg-slate-50/80 p-3.5 text-sm text-slate-900 placeholder:text-slate-400 transition duration-200 ease-in-out focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-4 focus:ring-blue-500/10"
        />

        <button
          type="button"
          disabled={loading || lines.length === 0}
          onClick={handleParseAndEnrich}
          className="btn-press w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-blue-600 px-4 py-3 text-sm font-semibold text-white shadow-sm shadow-blue-600/20 hover:bg-blue-700 disabled:opacity-50"
        >
          {loading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Enrichissement ({progress?.done ?? 0}/{progress?.total ?? lines.length})
            </>
          ) : (
            <>
              <Upload className="h-4 w-4" />
              Analyser et enrichir par lots
            </>
          )}
        </button>

        {error && (
          <p className="rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
            {error}
          </p>
        )}
      </div>

      {drafts.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-slate-800">
              {chosenCount} / {drafts.length} sélectionnée(s)
            </span>
            <button
              type="button"
              onClick={handleSaveSelected}
              disabled={chosenCount === 0}
              className="btn-press inline-flex items-center gap-1.5 rounded-2xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-sm shadow-emerald-600/20 hover:bg-emerald-700 disabled:opacity-50"
            >
              <Check className="h-4 w-4" />
              Importer la sélection
            </button>
          </div>

          <div className="space-y-2.5">
            {drafts.map((draft, i) => (
              <button
                key={`${draft.german}-${i}`}
                type="button"
                onClick={() => toggleIndex(i)}
                className={`btn-press w-full text-left rounded-3xl border p-4 transition space-y-2 ${
                  selected[i]
                    ? 'border-blue-300 bg-white shadow-sm ring-2 ring-blue-500/10'
                    : 'border-slate-200 bg-slate-100/70 opacity-65'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900">
                    {formatGermanLabel(draft.german, draft.type, draft.meta)}
                  </span>
                  <TypeBadge type={draft.type} />
                </div>
                <p className="text-xs text-slate-600">
                  {draft.french.join(', ')}
                </p>
                <GrammarDetails meta={draft.meta} />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}