import { AlertTriangle, Folder as FolderIcon } from 'lucide-react';
import type { DuplicateMatch } from '../utils/duplicateCheck';

interface DuplicateBannerProps {
  matches: DuplicateMatch[];
}

export function DuplicateBanner({ matches }: DuplicateBannerProps) {
  if (matches.length === 0) return null;

  return (
    <div className="rounded-2xl border border-amber-300 bg-amber-50/95 p-3.5 text-xs text-amber-950 space-y-2">
      <div className="flex items-center gap-2 font-bold text-amber-900">
        <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
        <span>
          Déjà présent dans ta base ({matches.length} correspondance
          {matches.length > 1 ? 's' : ''})
        </span>
      </div>

      <div className="space-y-1.5">
        {matches.slice(0, 3).map((m) => (
          <div
            key={m.card.id}
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200/80 bg-white/95 px-3 py-2"
          >
            <div>
              <span className="font-bold text-slate-900">{m.label}</span>
              <span className="text-slate-500"> — {m.card.french.join(', ')}</span>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
              <FolderIcon className="h-3 w-3" />
              {m.folderNames.length > 0 ? m.folderNames.join(', ') : 'Sans dossier'}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}