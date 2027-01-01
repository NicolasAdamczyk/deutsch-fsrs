import type { Card as FsrsCard } from 'ts-fsrs';

export type CardType =
  | 'noun'
  | 'verb'
  | 'adjective'
  | 'adverb_connector'
  | 'phrase';

export type CardStatus = 'active' | 'mastered';

export type GermanArticle = 'der' | 'die' | 'das';

export type VerbSyntaxRule = 'position_0' | 'inversion' | 'verb_last';

export type GermanLevel = 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2';

export type ExampleLength = 'short' | 'medium' | 'long';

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

export interface NounMeta {
  article: GermanArticle;
  plural: string;
}

export interface VerbMeta {
  separable: boolean;
  prefix?: string;
  auxiliary: 'haben' | 'sein' | 'haben/sein';
  present3rd: string;
  preterite: string;
  participleII: string;
  caseHint?: string;
}

export interface AdjectiveMeta {
  comparative: string;
  superlative: string;
}

export interface AdverbConnectorMeta {
  syntaxRule: VerbSyntaxRule;
  nuance: string;
}

export interface PhraseMeta {
  literalTranslation?: string;
  grammarNote?: string;
}

export type GrammarMeta =
  | { kind: 'noun'; data: NounMeta }
  | { kind: 'verb'; data: VerbMeta }
  | { kind: 'adjective'; data: AdjectiveMeta }
  | { kind: 'adverb_connector'; data: AdverbConnectorMeta }
  | { kind: 'phrase'; data: PhraseMeta };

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
  fsrs: FsrsCard;
  folderIds?: string[];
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