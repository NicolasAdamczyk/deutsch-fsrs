import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Calendar, GraduationCap, RotateCcw, Trash2, Volume2, X } from 'lucide-react';
import type { Folder, VocabCard } from '../types/card';
import { FolderPicker } from './FolderPicker';
import { formatGermanLabel, GrammarDetails, TypeBadge } from './GrammarBadge';

interface CardDetailModalProps {
  card: VocabCard | null;
  folders: Folder[];
  speakingId: string | null;
  onClose: () => void;
  onSpeak: (text: string, id: string) => void;
  onToggleMastered: (card: VocabCard) => void;
  onRequestDelete: (card: VocabCard) => void;
  onUpdateFolders: (card: VocabCard, folderIds: string[]) => void;
}

export function CardDetailModal({
  card,
  folders,
  speakingId,
  onClose,
  onSpeak,
  onToggleMastered,
  onRequestDelete,
  onUpdateFolders,
}: CardDetailModalProps) {
  useEffect(() => {
    if (!card) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [card]);

  if (!card || typeof document === 'undefined') return null;

  const label = formatGermanLabel(card.german, card.type, card.meta);

  return createPortal(
    <div
      className="fixed inset-0 z-[999] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="surface-card animate-card-enter flex max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-100 px-5 pt-5 pb-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <TypeBadge type={card.type} />
            <span
              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                card.status === 'mastered'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                  : 'border-blue-200 bg-blue-50 text-blue-700'
              }`}
            >
              {card.status === 'mastered' ? 'Maîtrisé' : 'En cours'}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => onRequestDelete(card)}
              aria-label="Supprimer la fiche"
              className="btn-press flex h-9 w-9 items-center justify-center rounded-xl border border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100"
            >
              <Trash2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer la fiche"
              className="btn-press flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <div className="space-y-2.5 rounded-2xl border border-slate-200/80 bg-slate-50 p-4 text-center">
            <h3 className="text-2xl font-extrabold tracking-tight text-slate-900">
              {label}
            </h3>
            <p className="text-base font-semibold text-blue-700">
              {card.french.join(', ')}
            </p>
            <button
              type="button"
              onClick={() => onSpeak(card.german, `detail-${card.id}`)}
              className="btn-press inline-flex items-center gap-2 rounded-full border border-blue-200 bg-white px-4 py-2 text-xs font-bold text-blue-700 hover:bg-blue-50"
            >
              <Volume2
                className={`h-4 w-4 ${
                  speakingId === `detail-${card.id}` ? 'animate-pulse' : ''
                }`}
              />
              Écouter le mot
            </button>
          </div>

          <FolderPicker
            folders={folders}
            selectedIds={card.folderIds ?? []}
            onChange={(nextIds) => onUpdateFolders(card, nextIds)}
            label="Dossiers de cette fiche"
          />

          <div className="space-y-2 rounded-2xl border border-slate-200/80 bg-white p-4">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Grammaire
            </p>
            <GrammarDetails meta={card.meta} />
          </div>

          {card.examples.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Exemples
              </p>
              {card.examples.slice(0, 2).map((ex, idx) => {
                const exKey = `detail-${card.id}-ex-${idx}`;
                return (
                  <div
                    key={idx}
                    className="flex items-start justify-between gap-2.5 rounded-2xl border border-slate-200/80 bg-slate-50 p-3.5 text-xs"
                  >
                    <div className="space-y-0.5">
                      <p className="font-semibold text-slate-800">{ex.de}</p>
                      <p className="text-slate-500">{ex.fr}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onSpeak(ex.de, exKey)}
                      aria-label={`Écouter l'exemple ${idx + 1}`}
                      className="btn-press flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-blue-600 hover:bg-blue-50"
                    >
                      <Volume2
                        className={`h-4 w-4 ${
                          speakingId === exKey ? 'animate-pulse' : ''
                        }`}
                      />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-slate-100/80 px-3.5 py-2.5 text-[11px] font-medium text-slate-600">
            <span className="inline-flex items-center gap-1">
              <Calendar className="h-3.5 w-3.5 text-slate-500" />
              Ajouté le {new Date(card.createdAt).toLocaleDateString('fr-FR')}
            </span>
            <span>
              Stabilité : {card.fsrs.stability.toFixed(1)} j · Prochaine :{' '}
              {new Date(card.fsrs.due).toLocaleDateString('fr-FR')}
            </span>
          </div>
        </div>

        <div className="grid shrink-0 grid-cols-2 gap-2.5 border-t border-slate-100 px-5 pt-3.5 pb-5">
          <button
            type="button"
            onClick={() => onToggleMastered(card)}
            className={`btn-press inline-flex min-h-11 items-center justify-center gap-1.5 rounded-2xl border text-xs font-bold ${
              card.status === 'mastered'
                ? 'border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100'
                : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
            }`}
          >
            {card.status === 'mastered' ? (
              <>
                <RotateCcw className="h-4 w-4" />
                Remettre en révision
              </>
            ) : (
              <>
                <GraduationCap className="h-4 w-4" />
                Marquer maîtrisé
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onClose}
            className="btn-press min-h-11 rounded-2xl bg-slate-900 text-xs font-bold text-white hover:bg-slate-800"
          >
            Fermer
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}