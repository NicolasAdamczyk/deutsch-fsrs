import type {
  CardType,
  EnrichedDraft,
  GermanArticle,
  GermanLevel,
  GrammarMeta,
  VerbSyntaxRule,
} from '../types/card';

const GEMINI_MODEL = 'gemini-3.5-flash-lite';

interface GeminiDraftPayload {
  german: string;
  french: string[];
  type: CardType;
  article?: GermanArticle | null;
  plural?: string | null;
  separable?: boolean | null;
  prefix?: string | null;
  auxiliary?: 'haben' | 'sein' | 'haben/sein' | null;
  present3rd?: string | null;
  preterite?: string | null;
  participleII?: string | null;
  caseHint?: string | null;
  comparative?: string | null;
  superlative?: string | null;
  syntaxRule?: VerbSyntaxRule | null;
  nuance?: string | null;
  literalTranslation?: string | null;
  grammarNote?: string | null;
  examples: { de: string; fr: string }[];
}

const SYSTEM_INSTRUCTION = `Tu es un assistant linguistique expert en allemand (niveau C1) et en pédagogie francophone.
On te donne une entrée brute issue de notes Notion (vidéos, podcasts, lectures).
Ta mission :
1. Corriger les fautes d'orthographe/frappe (ex: "ungafähr" -> "ungefähr", "dadrauf" -> "darauf").
2. Normaliser le mot : pour un nom, mets uniquement le nom sans article dans "german" (ex: "Lösung die" -> german: "Lösung", article: "die").
3. Si l'entrée contient plusieurs mots séparés par une virgule comme "hoch, gemein", retourne UN objet par entrée distincte dans le tableau "items".
4. Choisir le type parmi : "noun", "verb", "adjective", "adverb_connector", "phrase".
5. Remplir uniquement les champs pertinents pour le type choisi.
6. Générer 1 ou 2 phrases d'exemple naturelles adaptées au niveau demandé, avec leur traduction française.
7. Répondre UNIQUEMENT avec du JSON valide conforme au schéma demandé.`;

const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    items: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          german: { type: 'STRING' },
          french: { type: 'ARRAY', items: { type: 'STRING' } },
          type: {
            type: 'STRING',
            enum: ['noun', 'verb', 'adjective', 'adverb_connector', 'phrase'],
          },
          article: {
            type: 'STRING',
            enum: ['der', 'die', 'das'],
            nullable: true,
          },
          plural: { type: 'STRING', nullable: true },
          separable: { type: 'BOOLEAN', nullable: true },
          prefix: { type: 'STRING', nullable: true },
          auxiliary: {
            type: 'STRING',
            enum: ['haben', 'sein', 'haben/sein'],
            nullable: true,
          },
          present3rd: { type: 'STRING', nullable: true },
          preterite: { type: 'STRING', nullable: true },
          participleII: { type: 'STRING', nullable: true },
          caseHint: { type: 'STRING', nullable: true },
          comparative: { type: 'STRING', nullable: true },
          superlative: { type: 'STRING', nullable: true },
          syntaxRule: {
            type: 'STRING',
            enum: ['position_0', 'inversion', 'verb_last'],
            nullable: true,
          },
          nuance: { type: 'STRING', nullable: true },
          literalTranslation: { type: 'STRING', nullable: true },
          grammarNote: { type: 'STRING', nullable: true },
          examples: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: {
                de: { type: 'STRING' },
                fr: { type: 'STRING' },
              },
              required: ['de', 'fr'],
            },
          },
        },
        required: ['german', 'french', 'type', 'examples'],
      },
    },
  },
  required: ['items'],
};

function toGrammarMeta(payload: GeminiDraftPayload): GrammarMeta {
  switch (payload.type) {
    case 'noun':
      return {
        kind: 'noun',
        data: {
          article: payload.article ?? 'die',
          plural: payload.plural ?? payload.german,
        },
      };
    case 'verb':
      return {
        kind: 'verb',
        data: {
          separable: Boolean(payload.separable),
          prefix: payload.prefix ?? undefined,
          auxiliary: payload.auxiliary ?? 'haben',
          present3rd: payload.present3rd ?? '',
          preterite: payload.preterite ?? '',
          participleII: payload.participleII ?? '',
          caseHint: payload.caseHint ?? undefined,
        },
      };
    case 'adjective':
      return {
        kind: 'adjective',
        data: {
          comparative: payload.comparative ?? '',
          superlative: payload.superlative ?? '',
        },
      };
    case 'adverb_connector':
      return {
        kind: 'adverb_connector',
        data: {
          syntaxRule: payload.syntaxRule ?? 'inversion',
          nuance: payload.nuance ?? '',
        },
      };
    case 'phrase':
      return {
        kind: 'phrase',
        data: {
          literalTranslation: payload.literalTranslation ?? undefined,
          grammarNote: payload.grammarNote ?? undefined,
        },
      };
  }
}

async function callGeminiBatch(
  apiKey: string,
  promptText: string,
  exampleLevel: GermanLevel
): Promise<GeminiDraftPayload[]> {
  if (!apiKey.trim()) {
    throw new Error('Clé API Gemini manquante. Ajoute-la dans Réglages.');
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(apiKey.trim())}`;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: {
        parts: [
          {
            text: `${SYSTEM_INSTRUCTION}\nNiveau des phrases d'exemple : ${exampleLevel}.`,
          },
        ],
      },
      contents: [
        {
          role: 'user',
          parts: [{ text: promptText }],
        },
      ],
      generationConfig: {
        temperature: 0.2,
        responseMimeType: 'application/json',
        responseSchema: RESPONSE_SCHEMA,
      },
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Erreur Gemini (${response.status}) : ${errText}`);
  }

  const data = (await response.json()) as {
    candidates?: {
      content?: { parts?: { text?: string }[] };
    }[];
  };

  const rawJson = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawJson) {
    throw new Error('Réponse Gemini vide ou mal formée.');
  }

  const parsed = JSON.parse(rawJson) as { items?: GeminiDraftPayload[] };
  if (!Array.isArray(parsed.items) || parsed.items.length === 0) {
    throw new Error('Aucun élément enrichi retourné par Gemini.');
  }

  return parsed.items;
}

export async function enrichSingleEntry(
  apiKey: string,
  rawInput: string,
  hintType?: CardType,
  exampleLevel: GermanLevel = 'B1-B2'
): Promise<EnrichedDraft[]> {
  const cleaned = rawInput.trim();
  const prompt = hintType
    ? `Entrée brute (indice de catégorie : ${hintType}) : ${cleaned}`
    : `Entrée brute : ${cleaned}`;

  const items = await callGeminiBatch(apiKey, prompt, exampleLevel);
  return items.map((item) => ({
    rawInput: cleaned,
    german: item.german.trim(),
    french: item.french.map((f) => f.trim()).filter(Boolean),
    type: item.type,
    meta: toGrammarMeta(item),
    examples: item.examples.slice(0, 2),
  }));
}

export async function enrichNotionBatch(
  apiKey: string,
  rawLines: string[],
  onProgress?: (done: number, total: number) => void,
  exampleLevel: GermanLevel = 'B1-B2'
): Promise<EnrichedDraft[]> {
  const drafts: EnrichedDraft[] = [];
  const chunkSize = 8;

  for (let i = 0; i < rawLines.length; i += chunkSize) {
    const chunk = rawLines.slice(i, i + chunkSize).filter((l) => l.trim());
    if (chunk.length === 0) continue;

    const prompt = [
      'Enrichis chacune de ces lignes issues de Notion :',
      ...chunk.map((line, idx) => `${idx + 1}. ${line}`),
    ].join('\n');

    const items = await callGeminiBatch(apiKey, prompt, exampleLevel);
    for (const item of items) {
      drafts.push({
        rawInput: chunk.join(' | '),
        german: item.german.trim(),
        french: item.french.map((f) => f.trim()).filter(Boolean),
        type: item.type,
        meta: toGrammarMeta(item),
        examples: item.examples.slice(0, 2),
      });
    }

    onProgress?.(Math.min(i + chunk.length, rawLines.length), rawLines.length);
  }

  return drafts;
}