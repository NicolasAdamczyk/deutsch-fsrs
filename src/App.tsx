import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  BookOpen,
  FileUp,
  Layers,
  PlusCircle,
  Settings,
} from 'lucide-react';
import {
  db,
  DEFAULT_SETTINGS,
  deleteAllCards,
  getSettings,
  resetCardsProgress,
  saveSettings,
} from './db/database';
import type { GermanLevel, UserSettings } from './types/card';
import { QuickAdd } from './components/QuickAdd';
import { ReviewDeck } from './components/ReviewDeck';
import { NotionImport } from './components/NotionImport';
import { CardList } from './components/CardList';

type Tab = 'review' | 'add' | 'import' | 'list' | 'settings';

export function App() {
  const [tab, setTab] = useState<Tab>('review');
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);
  const [toast, setToast] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<
    'reset' | 'delete' | null
  >(null);

  const cards = useLiveQuery(() => db.cards.toArray(), [], []);

  useEffect(() => {
    getSettings().then(setSettings);
  }, []);

  function notify(message: string) {
    setToast(message);
    window.setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 3000);
  }

  async function handleSettingsSave(e: React.FormEvent) {
    e.preventDefault();
    const saved = await saveSettings(settings);
    setSettings(saved);
    notify('Réglages enregistrés en local.');
  }

  async function handleResetProgress() {
    const count = await resetCardsProgress();
    setConfirmAction(null);
    notify(`${count} carte(s) remises à zéro (FSRS).`);
  }

  async function handleDeleteAll() {
    await deleteAllCards();
    setConfirmAction(null);
    notify('Toutes les cartes ont été supprimées.');
  }

  const activeCards = cards.filter((c) => c.status === 'active');

  return (
    <div className="min-h-dvh bg-[#F8FAFC] text-slate-900 pb-36">
      <header className="sticky top-0 z-20 border-b border-slate-200/70 bg-white/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-xl items-center justify-between px-4 py-3.5">
          <div>
            <h1 className="text-base font-bold tracking-tight text-slate-900">
              Deutsch FSRS
            </h1>
            <p className="text-[11px] font-medium text-slate-500">
              {activeCards.length} mot(s) actif(s) · Pixel light
            </p>
          </div>
          <button
            type="button"
            onClick={() => setTab('settings')}
            className={`btn-press flex h-11 w-11 items-center justify-center rounded-2xl border shadow-sm transition ${
              tab === 'settings'
                ? 'border-blue-300 bg-blue-600 text-white shadow-blue-600/20'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
            aria-label="Réglages"
          >
            <Settings className="h-5 w-5" />
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-xl px-4 pt-5 space-y-4">
        {tab === 'review' && (
          <ReviewDeck
            cards={activeCards}
            settings={settings}
            onUpdated={(msg) => msg && notify(msg)}
          />
        )}

        {tab === 'add' && (
          <QuickAdd
            apiKey={settings.geminiApiKey}
            exampleLevel={settings.exampleLevel}
            onSaved={(count) => {
              notify(`${count} carte(s) ajoutée(s).`);
              setTab('review');
            }}
            onNeedApiKey={() => {
              notify('Ajoute ta clé API Gemini gratuite dans Réglages.');
              setTab('settings');
            }}
          />
        )}

        {tab === 'import' && (
          <NotionImport
            apiKey={settings.geminiApiKey}
            exampleLevel={settings.exampleLevel}
            onImported={(count) => {
              notify(`${count} carte(s) importée(s) depuis Notion.`);
              setTab('list');
            }}
            onNeedApiKey={() => {
              notify('Ajoute ta clé API Gemini gratuite dans Réglages.');
              setTab('settings');
            }}
          />
        )}

        {tab === 'list' && (
          <CardList cards={cards} onChanged={(msg) => notify(msg)} />
        )}

        {tab === 'settings' && (
          <div className="space-y-4 animate-card-enter">
            <form
              onSubmit={handleSettingsSave}
              className="surface-card rounded-3xl p-5 space-y-4"
            >
              <h2 className="text-sm font-bold text-slate-900">Réglages</h2>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-600">
                  Clé API Gemini (stockée localement sur cet appareil)
                </label>
                <input
                  type="password"
                  value={settings.geminiApiKey}
                  onChange={(e) =>
                    setSettings({ ...settings, geminiApiKey: e.target.value })
                  }
                  placeholder="AIza..."
                  className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-sm text-slate-900 transition duration-200 ease-in-out focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-4 focus:ring-blue-500/10"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-600">
                  Max de mots à réviser par jour (0 = illimité)
                </label>
                <input
                  type="number"
                  min={0}
                  max={500}
                  value={settings.maxReviewsPerDay}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      maxReviewsPerDay: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-sm text-slate-900 transition duration-200 ease-in-out focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-4 focus:ring-blue-500/10"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-600">
                  Niveau de difficulté des phrases d’exemple
                </label>
                <select
                  value={settings.exampleLevel}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      exampleLevel: e.target.value as GermanLevel,
                    })
                  }
                  className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-sm font-medium text-slate-900 transition duration-200 ease-in-out focus:border-blue-500 focus:bg-white focus:outline-none"
                >
                  <option value="A1-A2">A1–A2 (débutant / simple)</option>
                  <option value="B1-B2">B1–B2 (intermédiaire / courant)</option>
                  <option value="C1+">C1+ (avancé / nuancé)</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-600">
                  Seuil de maîtrise automatique (stabilité en jours)
                </label>
                <input
                  type="number"
                  min={7}
                  max={365}
                  value={settings.masteryStabilityDays}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      masteryStabilityDays: Number(e.target.value) || 60,
                    })
                  }
                  className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-sm text-slate-900 transition duration-200 ease-in-out focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-4 focus:ring-blue-500/10"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-600">
                  Sens de révision
                </label>
                <select
                  value={settings.reviewDirection}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      reviewDirection: e.target
                        .value as UserSettings['reviewDirection'],
                    })
                  }
                  className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-sm font-medium text-slate-900 transition duration-200 ease-in-out focus:border-blue-500 focus:bg-white focus:outline-none"
                >
                  <option value="de_to_fr">Allemand → Français</option>
                  <option value="fr_to_de">Français → Allemand</option>
                  <option value="mixed">Mixte</option>
                </select>
              </div>

              <button
                type="submit"
                className="btn-press w-full min-h-12 rounded-2xl bg-blue-600 py-3.5 text-sm font-bold text-white shadow-md shadow-blue-600/25 hover:bg-blue-700"
              >
                Enregistrer
              </button>
            </form>

            <div className="surface-card rounded-3xl border-rose-200/80 p-5 space-y-3">
              <h3 className="text-sm font-bold text-rose-700">
                Zone de reset
              </h3>
              <p className="text-xs text-slate-500">
                Les actions ci-dessous affectent uniquement ta base locale sur
                cet appareil.
              </p>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setConfirmAction('reset')}
                  className="btn-press min-h-11 rounded-2xl border-2 border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-bold text-amber-800 hover:bg-amber-100"
                >
                  Reset progression FSRS
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmAction('delete')}
                  className="btn-press min-h-11 rounded-2xl border-2 border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-bold text-rose-700 hover:bg-rose-100"
                >
                  Tout supprimer
                </button>
              </div>

              {confirmAction === 'reset' && (
                <div className="animate-card-enter rounded-2xl border border-amber-200 bg-amber-50 p-3.5 space-y-2.5 text-xs">
                  <p className="font-medium text-amber-900">
                    Confirmer la remise à zéro de la progression de tous les mots
                    (les mots sont conservés) ?
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={handleResetProgress}
                      className="btn-press flex-1 min-h-11 rounded-xl bg-amber-500 px-3.5 py-2 font-bold text-white shadow-sm"
                    >
                      Confirmer le reset
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmAction(null)}
                      className="btn-press flex-1 min-h-11 rounded-xl bg-white border border-amber-200 px-3.5 py-2 font-semibold text-slate-700"
                    >
                      Annuler
                    </button>
                  </div>
                </div>
              )}

              {confirmAction === 'delete' && (
                <div className="animate-card-enter rounded-2xl border border-rose-200 bg-rose-50 p-3.5 space-y-2.5 text-xs">
                  <p className="font-medium text-rose-900">
                    Confirmer la suppression définitive de toutes les cartes ?
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={handleDeleteAll}
                      className="btn-press flex-1 min-h-11 rounded-xl bg-rose-600 px-3.5 py-2 font-bold text-white shadow-sm"
                    >
                      Tout supprimer
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmAction(null)}
                      className="btn-press flex-1 min-h-11 rounded-xl bg-white border border-rose-200 px-3.5 py-2 font-semibold text-slate-700"
                    >
                      Annuler
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed inset-x-0 bottom-24 z-30 px-4 pointer-events-none"
        >
          <div className="mx-auto max-w-xl animate-toast-enter rounded-2xl border border-emerald-300 bg-emerald-600 px-4 py-3 text-center text-xs font-bold text-white shadow-lg shadow-emerald-900/20">
            {toast}
          </div>
        </div>
      )}

      <nav className="fixed bottom-0 inset-x-0 z-20 px-3 safe-bottom">
        <div className="mx-auto max-w-xl rounded-[26px] border border-slate-200/90 bg-white/95 shadow-lg shadow-slate-900/12 backdrop-blur-xl">
          <div className="grid grid-cols-4">
            {[
              { id: 'review', label: 'Réviser', icon: Layers },
              { id: 'add', label: 'Ajouter', icon: PlusCircle },
              { id: 'import', label: 'Notion', icon: FileUp },
              { id: 'list', label: 'Mots', icon: BookOpen },
            ].map(({ id, label, icon: Icon }) => {
              const active = tab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTab(id as Tab)}
                  className={`btn-press flex flex-col items-center gap-1 py-2.5 text-[11px] font-bold ${
                    active
                      ? 'text-blue-600'
                      : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  <span
                    className={`flex h-8 w-14 items-center justify-center rounded-full transition-colors duration-200 ease-in-out ${
                      active ? 'bg-blue-600 text-white shadow-sm shadow-blue-600/25' : ''
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      </nav>
    </div>
  );
}

export default App;