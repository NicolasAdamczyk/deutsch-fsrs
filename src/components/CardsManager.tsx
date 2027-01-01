import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Calendar,
  CheckSquare,
  Folder as FolderIcon,
  FolderPlus,
  GraduationCap,
  Search,
  Square,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import {
  createFolder,
  db,
  deleteFolderAndDetach,
  FOLDER_COLORS,
  getFolderColorStyle,
} from '../db/database';
import { markCardMasteredManually } from '../services/fsrs';
import type { Folder, VocabCard } from '../types/card';
import { CardDetailModal } from './CardDetailModal';
import { FolderPicker } from './FolderPicker';
import { formatGermanLabel, TypeBadge } from './GrammarBadge';

interface CardsManagerProps {
  cards: VocabCard[];
  folders: Folder[];
  speakingId: string | null;
  onSpeak: (text: string, id: string) => void;
  onToast: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

type StatusFilter = 'all' | 'active' | 'mastered';
type DatePreset = 'all' | 'today' | '7d' | '30d' | '3m' | '1y';
type FolderFilter = 'all' | 'none' | string;

interface PendingConfirm {
  action: 'master' | 'delete' | 'delete-folder';
  ids: string[];
  labels: string[];
  folderId?: string;
}

function getPresetStartMs(preset: DatePreset): number | null {
  if (preset === 'all') return null;
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);

  if (preset === 'today') return start.getTime();
  if (preset === '7d') {
    start.setDate(start.getDate() - 6);
    return start.getTime();
  }
  if (preset === '30d') {
    start.setDate(start.getDate() - 29);
    return start.getTime();
  }
  if (preset === '3m') {
    start.setMonth(start.getMonth() - 3);
    return start.getTime();
  }
  start.setFullYear(start.getFullYear() - 1);
  return start.getTime();
}

export function CardsManager({
  cards,
  folders,
  speakingId,
  onSpeak,
  onToast,
}: CardsManagerProps) {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [folderFilter, setFolderFilter] = useState<FolderFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [datePreset, setDatePreset] = useState<DatePreset>('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [confirmState, setConfirmState] = useState<PendingConfirm | null>(null);
  const [inspectedCardId, setInspectedCardId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Création dossier
  const [showNewFolderForm, setShowNewFolderForm] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [newFolderColor, setNewFolderColor] = useState<string>('blue');

  // Rangement groupé
  const [showBulkFolderModal, setShowBulkFolderModal] = useState(false);
  const [bulkFolderIds, setBulkFolderIds] = useState<string[]>([]);

  const folderById = useMemo(
    () => new Map(folders.map((f) => [f.id, f])),
    [folders]
  );

  const inspectedCard = useMemo(
    () => (inspectedCardId ? cards.find((c) => c.id === inspectedCardId) ?? null : null),
    [cards, inspectedCardId]
  );

  const filteredCards = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const startMs = getPresetStartMs(datePreset);

    return cards.filter((card) => {
      if (statusFilter !== 'all' && card.status !== statusFilter) return false;

      if (folderFilter === 'none') {
        if ((card.folderIds ?? []).length > 0) return false;
      } else if (folderFilter !== 'all') {
        if (!(card.folderIds ?? []).includes(folderFilter)) return false;
      }

      if (startMs !== null) {
        const createdMs = new Date(card.createdAt).getTime();
        if (Number.isNaN(createdMs) || createdMs < startMs) return false;
      }

      if (!q) return true;
      return (
        card.german.toLowerCase().includes(q) ||
        card.french.some((f) => f.toLowerCase().includes(q)) ||
        card.rawInput.toLowerCase().includes(q)
      );
    });
  }, [cards, statusFilter, folderFilter, searchQuery, datePreset]);

  const filteredIdSet = useMemo(
    () => new Set(filteredCards.map((c) => c.id)),
    [filteredCards]
  );

  useEffect(() => {
    setSelectedIds((prev) => prev.filter((id) => filteredIdSet.has(id)));
  }, [filteredIdSet]);

  useEffect(() => {
    if (!confirmState && !showBulkFolderModal) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [confirmState, showBulkFolderModal]);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const allFilteredSelected =
    filteredCards.length > 0 && filteredCards.every((c) => selectedSet.has(c.id));

  function toggleSelect(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  function toggleSelectAllFiltered() {
    if (allFilteredSelected) {
      setSelectedIds([]);
      return;
    }
    setSelectedIds(filteredCards.map((c) => c.id));
  }

  async function handleCreateFolder(e: React.FormEvent) {
    e.preventDefault();
    try {
      const folder = await createFolder(newFolderName, newFolderColor);
      setNewFolderName('');
      setShowNewFolderForm(false);
      onToast(`Dossier « ${folder.name} » créé.`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Erreur création dossier.', 'error');
    }
  }

  function openConfirmForIds(action: 'master' | 'delete', ids: string[]) {
    if (ids.length === 0) return;
    const byId = new Map(cards.map((c) => [c.id, c]));
    const labels = ids.slice(0, 4).map((id) => {
      const card = byId.get(id);
      return card ? formatGermanLabel(card.german, card.type, card.meta) : id;
    });
    setConfirmState({ action, ids, labels });
  }

  async function handleUpdateCardFolders(card: VocabCard, folderIds: string[]) {
    await db.cards.update(card.id, {
      folderIds,
      updatedAt: new Date().toISOString(),
    });
  }

  async function handleApplyBulkFolders() {
    if (selectedIds.length === 0) return;
    const idSet = new Set(selectedIds);
    const nowIso = new Date().toISOString();
    const updated = cards
      .filter((c) => idSet.has(c.id))
      .map((c) => ({
        ...c,
        folderIds: [...bulkFolderIds],
        updatedAt: nowIso,
      }));
    await db.cards.bulkPut(updated);
    setShowBulkFolderModal(false);
    setSelectedIds([]);
    onToast(`Dossiers mis à jour pour ${updated.length} mot(s).`, 'success');
  }

  async function handleToggleMasteredFromDetail(card: VocabCard) {
    if (card.status === 'mastered') {
      await db.cards.update(card.id, {
        status: 'active',
        masteredAt: undefined,
        updatedAt: new Date().toISOString(),
      });
      onToast('Carte remise en révision.', 'info');
      return;
    }

    const updated = markCardMasteredManually(card, new Date());
    await db.cards.put(updated);
    onToast('Carte marquée comme maîtrisée.', 'success');
  }

  async function executeConfirmedAction() {
    if (!confirmState || busy) return;
    setBusy(true);
    try {
      const { action, ids, folderId } = confirmState;

      if (action === 'delete-folder' && folderId) {
        await deleteFolderAndDetach(folderId);
        if (folderFilter === folderId) {
          setFolderFilter('all');
        }
        onToast('Dossier supprimé (les mots sont conservés).', 'info');
        setConfirmState(null);
        return;
      }

      const idSet = new Set(ids);
      if (action === 'delete') {
        await db.cards.bulkDelete(ids);
        setSelectedIds((prev) => prev.filter((id) => !idSet.has(id)));
        if (inspectedCardId && idSet.has(inspectedCardId)) {
          setInspectedCardId(null);
        }
        onToast(
          ids.length === 1 ? 'Carte supprimée.' : `${ids.length} cartes supprimées.`,
          'info'
        );
      } else {
        const now = new Date();
        const targets = cards.filter((c) => idSet.has(c.id));
        const updated = targets.map((c) => markCardMasteredManually(c, now));
        if (updated.length > 0) {
          await db.cards.bulkPut(updated);
        }
        setSelectedIds((prev) => prev.filter((id) => !idSet.has(id)));
        onToast(
          updated.length === 1
            ? 'Carte marquée comme maîtrisée.'
            : `${updated.length} cartes marquées comme maîtrisées.`,
          'success'
        );
      }
      setConfirmState(null);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Action impossible.', 'error');
    } finally {
      setBusy(false);
    }
  }

  const confirmModal =
    confirmState && typeof document !== 'undefined'
      ? createPortal(
          <div
            className="fixed inset-0 z-[1100] flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm"
            onClick={() => !busy && setConfirmState(null)}
            role="dialog"
            aria-modal="true"
          >
            <div
              className="surface-card animate-card-enter w-full max-w-md rounded-3xl p-5 space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div
                    className={`flex h-10 w-10 items-center justify-center rounded-2xl ${
                      confirmState.action === 'master'
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-rose-50 text-rose-600'
                    }`}
                  >
                    <AlertTriangle className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-slate-900">
                      {confirmState.action === 'delete-folder'
                        ? 'Supprimer ce dossier ?'
                        : confirmState.action === 'delete'
                          ? 'Confirmer la suppression'
                          : 'Confirmer le passage en maîtrisé'}
                    </h3>
                    <p className="text-xs text-slate-500">
                      {confirmState.action === 'delete-folder'
                        ? 'Les mots qu’il contient ne seront pas supprimés.'
                        : `${confirmState.ids.length} mot(s) concerné(s)`}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmState(null)}
                  aria-label="Fermer"
                  className="btn-press flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-500 hover:bg-slate-50"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="rounded-2xl border border-slate-200/80 bg-slate-50 p-3 text-xs text-slate-700 space-y-1.5">
                <div className="flex flex-wrap gap-1.5">
                  {confirmState.labels.map((lbl, idx) => (
                    <span
                      key={`${lbl}-${idx}`}
                      className="rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-slate-800"
                    >
                      {lbl}
                    </span>
                  ))}
                  {confirmState.ids.length > confirmState.labels.length && (
                    <span className="rounded-full bg-slate-200/70 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                      +{confirmState.ids.length - confirmState.labels.length}
                    </span>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmState(null)}
                  className="btn-press min-h-11 rounded-2xl border border-slate-200 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  Annuler
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void executeConfirmedAction()}
                  className={`btn-press min-h-11 rounded-2xl text-xs font-bold text-white disabled:opacity-50 ${
                    confirmState.action === 'master'
                      ? 'bg-emerald-600 hover:bg-emerald-700'
                      : 'bg-rose-600 hover:bg-rose-700'
                  }`}
                >
                  {busy
                    ? 'Traitement…'
                    : confirmState.action === 'master'
                      ? 'Marquer maîtrisé'
                      : 'Supprimer'}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )
      : null;

  const bulkFolderModal =
    showBulkFolderModal && typeof document !== 'undefined'
      ? createPortal(
          <div
            className="fixed inset-0 z-[1050] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
            onClick={() => setShowBulkFolderModal(false)}
            role="dialog"
            aria-modal="true"
          >
            <div
              className="surface-card animate-card-enter w-full max-w-md rounded-3xl p-5 space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-slate-900">
                  Ranger {selectedIds.length} mot(s)
                </h3>
                <button
                  type="button"
                  onClick={() => setShowBulkFolderModal(false)}
                  className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-500 hover:bg-slate-50"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <FolderPicker
                folders={folders}
                selectedIds={bulkFolderIds}
                onChange={setBulkFolderIds}
                label="Choisir les dossiers (remplace l'affectation)"
              />

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowBulkFolderModal(false)}
                  className="btn-press min-h-11 rounded-2xl border border-slate-200 bg-white text-xs font-bold text-slate-700"
                >
                  Annuler
                </button>
                <button
                  type="button"
                  onClick={() => void handleApplyBulkFolders()}
                  className="btn-press min-h-11 rounded-2xl bg-blue-600 text-xs font-bold text-white hover:bg-blue-700"
                >
                  Appliquer
                </button>
              </div>
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <section className="space-y-3 animate-card-enter">
      {/* Bloc Dossiers */}
      <div className="surface-card rounded-3xl p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800">
            <FolderIcon className="h-4 w-4 text-blue-600" />
            Dossiers
          </span>
          <button
            type="button"
            onClick={() => setShowNewFolderForm((v) => !v)}
            className="btn-press inline-flex items-center gap-1 rounded-xl border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-blue-700 hover:bg-blue-100"
          >
            <FolderPlus className="h-3.5 w-3.5" />
            Nouveau dossier
          </button>
        </div>

        {showNewFolderForm && (
          <form
            onSubmit={(e) => void handleCreateFolder(e)}
            className="space-y-2.5 rounded-2xl border border-blue-200 bg-blue-50/40 p-3"
          >
            <input
              type="text"
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              placeholder="Ex. : Verbes à préposition, Travail, B1…"
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
            />
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                {FOLDER_COLORS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setNewFolderColor(c.id)}
                    aria-label={c.label}
                    className={`h-5 w-5 rounded-full ${c.dot} ${
                      newFolderColor === c.id ? 'ring-2 ring-offset-2 ring-slate-900' : ''
                    }`}
                  />
                ))}
              </div>
              <button
                type="submit"
                className="rounded-xl bg-blue-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-blue-700"
              >
                Créer
              </button>
            </div>
          </form>
        )}

        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <button
            type="button"
            onClick={() => setFolderFilter('all')}
            className={`btn-press shrink-0 rounded-full border px-3 py-1 text-[11px] font-semibold ${
              folderFilter === 'all'
                ? 'border-slate-900 bg-slate-900 text-white'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
            }`}
          >
            Tous ({cards.length})
          </button>
          <button
            type="button"
            onClick={() => setFolderFilter('none')}
            className={`btn-press shrink-0 rounded-full border px-3 py-1 text-[11px] font-semibold ${
              folderFilter === 'none'
                ? 'border-slate-900 bg-slate-900 text-white'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
            }`}
          >
            Sans dossier ({cards.filter((c) => (c.folderIds ?? []).length === 0).length})
          </button>
          {folders.map((folder) => {
            const style = getFolderColorStyle(folder.color);
            const active = folderFilter === folder.id;
            const count = cards.filter((c) => (c.folderIds ?? []).includes(folder.id)).length;
            return (
              <div
                key={folder.id}
                className={`inline-flex shrink-0 items-center gap-1 rounded-full border pl-2.5 pr-1 py-0.5 text-[11px] font-semibold ${
                  active
                    ? `${style.bg} ${style.text} ${style.border} ring-2 ring-blue-500/20`
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setFolderFilter(folder.id)}
                  className="inline-flex items-center gap-1.5"
                >
                  <span className={`h-2 w-2 rounded-full ${style.dot}`} />
                  <span>{folder.name}</span>
                  <span className="opacity-70">({count})</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setConfirmState({
                      action: 'delete-folder',
                      ids: [],
                      labels: [folder.name],
                      folderId: folder.id,
                    })
                  }
                  aria-label={`Supprimer le dossier ${folder.name}`}
                  className="rounded-full p-0.5 text-slate-400 hover:bg-rose-100 hover:text-rose-600"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Filtres : recherche, statut, période */}
      <div className="surface-card rounded-3xl p-4 space-y-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Rechercher un mot (DE ou FR)…"
            className="w-full rounded-2xl border border-slate-200/90 bg-slate-50/80 pl-10 pr-3.5 py-2.5 text-sm transition focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-4 focus:ring-blue-500/10"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex gap-1.5">
            {(
              [
                { id: 'all', label: 'Toutes' },
                { id: 'active', label: 'Actives' },
                { id: 'mastered', label: 'Maîtrisées' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id)}
                className={`btn-press rounded-xl px-3 py-1.5 text-xs font-semibold tracking-tight ${
                  statusFilter === f.id
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'bg-slate-100/90 text-slate-600 hover:bg-slate-200/70 hover:text-slate-900'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <span className="text-[11px] font-semibold text-slate-500">
            {filteredCards.length} résultat(s)
          </span>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 pt-1">
          <Calendar className="h-3.5 w-3.5 shrink-0 text-blue-600 mr-0.5" />
          {(
            [
              { id: 'all', label: 'Tout' },
              { id: 'today', label: 'Auj.' },
              { id: '7d', label: '7 j' },
              { id: '30d', label: '30 j' },
              { id: '3m', label: '3 mois' },
              { id: '1y', label: '1 an' },
            ] as const
          ).map((preset) => {
            const active = datePreset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => setDatePreset(preset.id)}
                className={`btn-press shrink-0 rounded-full border px-3 py-1 text-[11px] font-semibold tracking-tight ${
                  active
                    ? 'border-blue-600 bg-blue-600 text-white shadow-xs shadow-blue-600/25'
                    : 'border-slate-200/90 bg-white text-slate-600 hover:border-blue-300 hover:bg-blue-50/60 hover:text-blue-700'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>

      {filteredCards.length > 0 && (
        <div className="surface-card flex flex-wrap items-center justify-between gap-2 rounded-2xl px-3.5 py-2.5">
          <button
            type="button"
            onClick={toggleSelectAllFiltered}
            className="btn-press inline-flex items-center gap-2 text-xs font-semibold text-slate-700 hover:text-slate-900"
          >
            {allFilteredSelected ? (
              <CheckSquare className="h-4 w-4 text-blue-600" />
            ) : (
              <Square className="h-4 w-4 text-slate-400" />
            )}
            <span>
              {selectedIds.length > 0
                ? `${selectedIds.length} sélectionné(s)`
                : 'Tout sélectionner'}
            </span>
          </button>

          {selectedIds.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setBulkFolderIds([]);
                  setShowBulkFolderModal(true);
                }}
                className="btn-press inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100"
              >
                <FolderIcon className="h-3.5 w-3.5" />
                Dossiers
              </button>
              <button
                type="button"
                onClick={() => openConfirmForIds('master', selectedIds)}
                className="btn-press inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
              >
                <GraduationCap className="h-3.5 w-3.5" />
                Maîtriser
              </button>
              <button
                type="button"
                onClick={() => openConfirmForIds('delete', selectedIds)}
                className="btn-press inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Supprimer
              </button>
            </div>
          )}
        </div>
      )}

      {filteredCards.length === 0 ? (
        <div className="surface-card rounded-3xl p-6 text-center text-xs font-medium text-slate-500">
          Aucun mot ne correspond aux filtres actifs.
        </div>
      ) : (
        <div className="space-y-2">
          {filteredCards.map((card) => {
            const checked = selectedSet.has(card.id);
            const label = formatGermanLabel(card.german, card.type, card.meta);
            const cardFolders = (card.folderIds ?? [])
              .map((id) => folderById.get(id))
              .filter((f): f is Folder => Boolean(f));

            return (
              <div
                key={card.id}
                className={`surface-card flex items-center justify-between gap-2.5 rounded-2xl p-3.5 ${
                  checked ? 'ring-2 ring-blue-500/40 border-blue-300' : ''
                }`}
              >
                <button
                  type="button"
                  onClick={() => toggleSelect(card.id)}
                  aria-label={`Sélectionner ${label}`}
                  className="btn-press flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
                >
                  {checked ? (
                    <CheckSquare className="h-5 w-5 text-blue-600" />
                  ) : (
                    <Square className="h-5 w-5 text-slate-300" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setInspectedCardId(card.id)}
                  className="group min-w-0 flex-1 text-left rounded-xl py-0.5 transition"
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="truncate text-sm font-bold tracking-tight text-slate-900 group-hover:text-blue-600 transition-colors">
                      {label}
                    </p>
                    <TypeBadge type={card.type} />
                    {card.status === 'mastered' && (
                      <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 border border-emerald-200">
                        Maîtrisé
                      </span>
                    )}
                  </div>
                  <p className="truncate text-xs text-slate-500">
                    {card.french.join(', ')}
                  </p>
                  {cardFolders.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-1">
                      {cardFolders.map((f) => {
                        const style = getFolderColorStyle(f.color);
                        return (
                          <span
                            key={f.id}
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${style.bg} ${style.text} ${style.border}`}
                          >
                            <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} />
                            {f.name}
                          </span>
                        );
                      })}
                    </div>
                  )}
                </button>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => onSpeak(card.german, card.id)}
                    aria-label="Écouter"
                    className="btn-press flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200/90 bg-white text-slate-600 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-600"
                  >
                    <Volume2
                      className={`h-4 w-4 ${
                        speakingId === card.id ? 'text-blue-600 animate-pulse' : ''
                      }`}
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => openConfirmForIds('delete', [card.id])}
                    aria-label="Supprimer"
                    className="btn-press flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200/90 bg-white text-rose-600 hover:border-rose-300 hover:bg-rose-50"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <CardDetailModal
        card={inspectedCard}
        folders={folders}
        speakingId={speakingId}
        onClose={() => setInspectedCardId(null)}
        onSpeak={onSpeak}
        onToggleMastered={(target) => void handleToggleMasteredFromDetail(target)}
        onRequestDelete={(target) => openConfirmForIds('delete', [target.id])}
        onUpdateFolders={(target, ids) => void handleUpdateCardFolders(target, ids)}
      />

      {bulkFolderModal}
      {confirmModal}
    </section>
  );
}