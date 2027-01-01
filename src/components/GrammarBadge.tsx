import type { CardType, GermanArticle, GrammarMeta } from '../types/card';

export function getArticleColors(article: GermanArticle) {
  switch (article) {
    case 'der':
      return {
        bg: 'bg-sky-50',
        text: 'text-sky-700',
        border: 'border-sky-200',
      };
    case 'die':
      return {
        bg: 'bg-rose-50',
        text: 'text-rose-700',
        border: 'border-rose-200',
      };
    case 'das':
      return {
        bg: 'bg-emerald-50',
        text: 'text-emerald-700',
        border: 'border-emerald-200',
      };
  }
}

export function formatGermanLabel(
  german: string,
  type: CardType,
  meta?: GrammarMeta
): string {
  const trimmed = german.trim();
  if (type !== 'noun' || meta?.kind !== 'noun') return trimmed;
  const article = meta.data.article;
  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('der ') ||
    lower.startsWith('die ') ||
    lower.startsWith('das ')
  ) {
    return `${lower.slice(0, 3)} ${trimmed.slice(4)}`;
  }
  return `${article} ${trimmed}`;
}

export function getTypeLabel(type: CardType): string {
  switch (type) {
    case 'noun':
      return 'Nom';
    case 'verb':
      return 'Verbe';
    case 'adjective':
      return 'Adjectif';
    case 'adverb_connector':
      return 'Adverbe / Liaison';
    case 'phrase':
      return 'Phrase';
  }
}

function getSyntaxLabel(rule: 'position_0' | 'inversion' | 'verb_last'): string {
  switch (rule) {
    case 'position_0':
      return 'Position 0 (ordre normal)';
    case 'inversion':
      return 'Inversion (verbe en 2e position)';
    case 'verb_last':
      return 'Verbe à la fin';
  }
}

export function TypeBadge({ type }: { type: CardType }) {
  return (
    <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600 border border-slate-200/80 transition-colors duration-200 ease-in-out">
      {getTypeLabel(type)}
    </span>
  );
}

export function GrammarDetails({ meta }: { meta: GrammarMeta }) {
  switch (meta.kind) {
    case 'noun': {
      const colors = getArticleColors(meta.data.article);
      return (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span
            className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors duration-200 ease-in-out ${colors.bg} ${colors.text} ${colors.border}`}
          >
            {meta.data.article}
          </span>
          {meta.data.plural && (
            <span className="text-slate-600">
              pl.{' '}
              <span className="font-semibold text-slate-900">
                {meta.data.plural}
              </span>
            </span>
          )}
        </div>
      );
    }

    case 'verb': {
      const v = meta.data;
      return (
        <div className="space-y-1.5 text-sm text-slate-600">
          <div className="flex flex-wrap items-center gap-1.5">
            {v.separable && (
              <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-700 border border-amber-200">
                Séparable{v.prefix ? ` (${v.prefix}-)` : ''}
              </span>
            )}
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700 border border-slate-200">
              Aux. : {v.auxiliary}
            </span>
            {v.caseHint && (
              <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700 border border-indigo-200">
                {v.caseHint}
              </span>
            )}
          </div>
          <p className="font-medium text-slate-800">
            {[v.present3rd, v.preterite, v.participleII]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
      );
    }

    case 'adjective': {
      const a = meta.data;
      if (!a.comparative && !a.superlative) return null;
      return (
        <p className="text-sm font-medium text-slate-700">
          {[a.comparative, a.superlative].filter(Boolean).join(' · ')}
        </p>
      );
    }

    case 'adverb_connector': {
      const c = meta.data;
      return (
        <div className="space-y-1 text-sm">
          <span className="inline-block rounded-full bg-violet-50 px-2.5 py-0.5 text-xs font-semibold text-violet-700 border border-violet-200">
            {getSyntaxLabel(c.syntaxRule)}
          </span>
          {c.nuance && <p className="text-slate-600">{c.nuance}</p>}
        </div>
      );
    }

    case 'phrase': {
      const p = meta.data;
      if (!p.literalTranslation && !p.grammarNote) return null;
      return (
        <div className="space-y-1 text-sm text-slate-600">
          {p.literalTranslation && (
            <p className="italic text-slate-500">
              Litt. : «&nbsp;{p.literalTranslation}&nbsp;»
            </p>
          )}
          {p.grammarNote && <p>{p.grammarNote}</p>}
        </div>
      );
    }
  }
}