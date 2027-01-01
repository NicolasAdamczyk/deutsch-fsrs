import { useEffect, useState } from 'react';
import { Database, ShieldCheck, X } from 'lucide-react';

interface StorageInfoModalProps {
  open: boolean;
  cardCount: number;
  onClose: () => void;
}

export function StorageInfoModal({
  open,
  cardCount,
  onClose,
}: StorageInfoModalProps) {
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [usageMb, setUsageMb] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;

    if (navigator.storage?.persisted) {
      void navigator.storage.persisted().then(setPersisted);
    }
    if (navigator.storage?.estimate) {
      void navigator.storage.estimate().then((est) => {
        if (typeof est.usage === 'number') {
          setUsageMb((est.usage / (1024 * 1024)).toFixed(2));
        }
      });
    }
  }, [open]);

  if (!open) return null;

  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'local';

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs">
      <div className="surface-card animate-card-enter w-full max-w-md rounded-3xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Database className="h-5 w-5 text-blue-600" />
            <h3 className="text-base font-bold text-slate-900">
              Où sont enregistrées tes données ?
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50"
            aria-label="Fermer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-2.5 text-xs text-slate-600">
          <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-3 space-y-1">
            <p className="font-bold text-slate-800">Stockage local automatique</p>
            <p>
              Tes cartes, ta progression FSRS et ta clé API sont enregistrées
              automatiquement dans <strong>IndexedDB (Dexie)</strong> sur ce
              téléphone, sans compte ni base cloud.
            </p>
          </div>

          <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-3 space-y-1">
            <p className="font-semibold text-slate-800">Espace lié à cette adresse</p>
            <p className="break-all font-mono text-[11px] text-slate-600">
              {origin}
            </p>
            <p className="pt-1">
              Cartes stockées : <strong>{cardCount}</strong>
              {usageMb ? ` · Espace utilisé : ~${usageMb} Mo` : ''}
            </p>
            <p>
              Protection anti-nettoyage :{' '}
              <strong>
                {persisted === null
                  ? 'Non vérifiée'
                  : persisted
                    ? 'Active'
                    : 'Standard navigateur'}
              </strong>
            </p>
          </div>

          <div className="flex items-start gap-2 rounded-2xl bg-emerald-50 border border-emerald-200 p-3 text-emerald-900">
            <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5 text-emerald-700" />
            <p>
              Les mises à jour de l’application remplacent uniquement le code
              mis en cache, pas ta base locale. Seul un vidage complet des
              données du site effacerait tes mots.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="btn-press w-full min-h-11 rounded-2xl bg-slate-900 py-3 text-sm font-bold text-white"
        >
          Compris
        </button>
      </div>
    </div>
  );
}