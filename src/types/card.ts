export type CardType =
  | 'noun'
  | 'verb'
  | 'adjective'
  | 'adverb_connector'
  | 'phrase';

export type CardStatus = 'active' | 'mastered';

export type GermanArticle = 'der' | 'die' | 'das';

export type GermanLevel = 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2';

export type ExampleLength = 'short' | 'medium' | 'long';

export type VerbSyntaxRule = 'position_0' | 'inversion' | 'verb_last';

export interface Folder {
  id: string;
  name: string;
  color: string;
  createdAt: string;
}

export interface ExampleSentence {
  de: string;
  fr: string;
}

export type GrammarMeta =
  | {
      kind: 'noun';
      data: {
        article: GermanArticle;
        plural: string;
      };
    }
  | {
      kind: 'verb';
      data: {
        separable: boolean;
        prefix?: string;
        auxiliary: 'haben' | 'sein' | 'haben/sein';
        present3rd: string;
        preterite: string;
        participleII: string;
        caseHint?: string;
      };
    }
  | {
      kind: 'adjective';
      data: {
        comparative: string;
        superlative: string;
      };
    }
  | {
      kind: 'adverb_connector';
      data: {
        syntaxRule: VerbSyntaxRule;
        nuance: string;
      };
    }
  | {
      kind: 'phrase';
      data: {
        literalTranslation?: string;
        grammarNote?: string;
      };
    };

export interface FsrsState {
  due: Date | string;
  stability: number;
  difficulty: number;
  elapsedDays: number;
  scheduledDays: number;
  learningSteps: number;
  reps: number;
  lapses: number;
  state: number | string;
  lastReview?: Date | string;
  // Compatibilité rétroactive si d'anciens exports/objets contiennent snake_case
  elapsed_days?: number;
  scheduled_days?: number;
  last_review?: Date | string;
}

export interface VocabCard {
  id: string;
  createdAt: string;
  updatedAt: string;
  status: CardStatus;
  masteredAt?: string;
  rawInput: string;
  german: string;
  french: string[];
  type: CardType;
  meta: GrammarMeta;
  examples: ExampleSentence[];
  folderIds?: string[];
  fsrs: FsrsState;
}

export interface EnrichedDraft {
  rawInput: string;
  german: string;
  french: string[];
  type: CardType;
  meta: GrammarMeta;
  examples: ExampleSentence[];
}

export interface UserSettings {
  id: 'default';
  geminiApiKey: string;
  masteryStabilityDays: number;
  reviewDirection: 'de_to_fr' | 'fr_to_de' | 'mixed';
  maxReviewsPerDay: number;
  exampleLevel: GermanLevel;
  exampleLength: ExampleLength;
  speechRate: number;
}