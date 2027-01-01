import { useState } from 'react';
import { FolderPlus, Folder as FolderIcon, Check } from 'lucide-react';
import { createFolder, FOLDER_COLORS, getFolderColorStyle } from '../db/database';
import type { Folder } from '../types/card';

interface FolderPickerProps {
  folders: Folder[];
  selectedIds: string[];
  onChange: (nextIds: string[]) => void;
  label?: string;
}

export function FolderPicker({
  folders,
  selectedIds,
  onChange,
  label = 'Dossiers (optionnel)',
}: FolderPickerProps) {
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState<string>('blue');

  function toggleFolder(id: string) {
    if (selectedIds.includes(id)) {
      onChange(selectedIds.filter((item) => item !== id));
    } else {
      onChange([...selectedIds, id]);
    }
  }

  async function handleQuickCreate() {
    const trimmed = newName.trim();
    if (!trimmed) return;
    const created = await createFolder(trimmed, newColor);
    onChange([...selectedIds, created.id]);
    setNewName('');
    setCreating(false);
  }

  return (
    <div className="space-y-2 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700">
          <FolderIcon className="h-3.5 w-3.5 text-blue-600" />
          {label}
        </span>
        <button
          type="button"
          onClick={() => setCreating((v) => !v)}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-blue-600 hover:bg-blue-50"
        >
          <FolderPlus className="h-3 w-3" />
          Nouveau
        </button>
      </div>

      {creating && (
        <div className="space-y-2 rounded-xl border border-blue-200 bg-white p-2.5">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Nom du dossier (ex. : Verbes, Travail…)"
            className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs focus:border-blue-500 focus:bg-white focus:outline-none"
          />
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {FOLDER_COLORS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setNewColor(c.id)}
                  aria-label={c.label}
                  className={`h-5 w-5 rounded-full ${c.dot} ${
                    newColor === c.id ? 'ring-2 ring-offset-2 ring-slate-900' : ''
                  }`}
                />
              ))}
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setCreating(false)}
                className="rounded-lg px-2 py-1 text-[11px] font-semibold text-slate-500 hover:bg-slate-100"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={() => void handleQuickCreate()}
                className="rounded-lg bg-blue-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-blue-700"
              >
                Créer
              </button>
            </div>
          </div>
        </div>
      )}

      {folders.length === 0 ? (
        <p className="text-[11px] text-slate-500">
          Aucun dossier créé. Les mots seront rangés « Sans dossier ».
        </p>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {folders.map((folder) => {
            const active = selectedIds.includes(folder.id);
            const style = getFolderColorStyle(folder.color);
            return (
              <button
                key={folder.id}
                type="button"
                onClick={() => toggleFolder(folder.id)}
                className={`btn-press inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                  active
                    ? `${style.bg} ${style.text} ${style.border} ring-2 ring-blue-500/20`
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                }`}
              >
                <span className={`h-2 w-2 rounded-full ${style.dot}`} />
                <span>{folder.name}</span>
                {active && <Check className="h-3 w-3" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}