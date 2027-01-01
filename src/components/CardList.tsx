import { useMemo, useState } from 'react';
import { Download, RotateCcw, Search, Trash2, Upload } from 'lucide-react';
import { db, exportCardsJson, importCardsJson } from '../db/database';
import { reactivateCard } from '../services/fsrs';
import type { CardStatus, VocabCard } from '../types/card';
import { formatGermanLabel, GrammarDetails, TypeBadge } from './GrammarBadge';

interface CardListProps {
  cards: VocabCard[];
  onChanged: (message: string) => void;
}

export function CardList({ cards, onChanged }: CardListProps) {
  const [tab, setTab] = useState<CardStatus>('active');
  const [query, setQuery] = useState('');
  const [importError, setImportError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return cards
      .filter((c) => c.status === tab)
      .filter((c) => {
        if (!q) return true;
        return (
          c.german.toLowerCase().includes(q) ||
          c.french.some((f) => f.toLowerCase().includes(q)) ||
          c.rawInput.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [cards, tab, query]);

  const activeCount = cards.filter((c) => c.status === 'active').length;
  const masteredCount = cards.filter((c) => c.status === 'mastered').length;

  async function handleExport() {
    const json = await exportCardsJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `deutsch-fsrs-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onChanged('Export JSON téléchargé.');
  }

  async function handleImportFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError(null);
    try {
      const text = await file.text();
      const count = await importCardsJson(text);
      onChanged(`${count} carte(s) importée(s) depuis JSON.`);
    } catch (err) {
      setImportError(
        err instanceof Error ? err.message : 'Erreur d’import JSON.'
      );
    } finally {
      e.target.value = '';
    }
  }

  async function handleReactivate(card: VocabCard) {
    await db.cards.put(reactivateCard(card));
    onChanged(
      `« ${formatGermanLabel(card.german, card.type, card.meta)} » remis en révision.`
    );
  }

  async function handleDelete(card: VocabCard) {
    await db.cards.delete(card.id);
    onChanged(
      `« ${formatGermanLabel(card.german, card.type, card.meta)} » supprimé.`
    );
  }

  return (
    <div className="space-y-4 animate-card-enter">
      <div className="grid grid-cols-2 gap-2 rounded-2xl bg-slate-200/70 p-1">
        <button
          type="button"
          onClick={() => setTab('active')}
          className={`btn-press rounded-xl py-2 text-xs font-semibold transition ${
            tab === 'active'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          En cours ({activeCount})
        </button>
        <button
          type="button"
          onClick={() => setTab('mastered')}
          className={`btn-press rounded-xl py-2 text-xs font-semibold transition ${
            tab === 'mastered'
              ? 'bg-white text-emerald-700 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Maîtrisés ({masteredCount})
        </button>
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Rechercher en allemand ou français..."
          className="w-full rounded-2xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 shadow-sm transition duration-200 ease-in-out focus:border-blue-500 focus:outline-none focus:ring-4 focus:ring-blue-500/10"
        />
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={handleExport}
          className="btn-press inline-flex items-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50"
        >
          <Download className="h-3.5 w-3.5 text-blue-600" />
          Exporter JSON
        </button>
        <label className="btn-press inline-flex cursor-pointer items-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50">
          <Upload className="h-3.5 w-3.5 text-emerald-600" />
          Importer JSON
          <input
            type="file"
            accept="application/json"
            onChange={handleImportFile}
            className="hidden"
          />
        </label>
      </div>

      {importError && (
        <p className="rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
          {importError}
        </p>
      )}

      {filtered.length === 0 ? (
        <div className="surface-card rounded-3xl p-6 text-center text-sm text-slate-500">
          Aucune carte dans cet onglet.
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((card) => (
            <div
              key={card.id}
              className="surface-card animate-card-enter rounded-3xl p-4 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-base font-bold text-slate-900">
                      {formatGermanLabel(card.german, card.type, card.meta)}
                    </span>
                    <TypeBadge type={card.type} />
                  </div>
                  <p className="text-sm text-slate-600">
                    {card.french.join(', ')}
                  </p>
                </div>

                <div className="flex items-center gap-1">
                  {card.status === 'mastered' && (
                    <button
                      type="button"
                      onClick={() => handleReactivate(card)}
                      className="btn-press rounded-xl p-2 text-slate-400 hover:bg-blue-50 hover:text-blue-600"
                      title="Remettre en révision"
                    >
                      <RotateCcw className="h-4 w-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleDelete(card)}
                    className="btn-press rounded-xl p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    title="Supprimer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <GrammarDetails meta={card.meta} />

              <p className="text-[11px] font-medium text-slate-400">
                Stabilité : {card.fsrs.stability.toFixed(1)} j · Prochaine :{' '}
                {new Date(card.fsrs.due).toLocaleDateString('fr-FR')}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}