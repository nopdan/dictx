import type { ConvertOptions, ConvertStats, SourceRole } from '../core/convert.ts';
import type { ExportDiagnosticSummary, QualityMetrics } from '../core/preflight.ts';
import type { EntryRow, EntrySection } from '../core/types.ts';
import type {
  CustomTextOptions,
  DictDocMeta,
  FormatCodeKind,
  SectionStats,
} from '../formats/core/types.ts';

export type ResultFilterMode = 'all' | 'empty' | 'duplicate' | 'missing' | `diagnostic:${string}`;

export interface SourceFileMeta {
  id: string;
  name: string;
  formatId: string;
  formatName: string;
  isBinary: boolean;
  rowCount: number;
  codedCount: number;
  detectedCodeKind?: FormatCodeKind;
  role: SourceRole;
  canReparse: boolean;
  docMeta?: DictDocMeta;
  sectionStats?: SectionStats;
  enabledSections?: EntrySection[];
  blacklistAsSubtract?: boolean;
  notices?: string[];
}

export interface CustomCharTableMeta {
  name: string;
  formatId: string;
  formatName: string;
  rowCount: number;
  codedCharCount: number;
}

export interface CustomCharsetMeta {
  name: string;
  charCount: number;
}

export interface TableQueryResult {
  rows: Array<{ index: number; row: EntryRow }>;
  total: number;
}

export interface ConvertRunResult {
  stats: ConvertStats;
  quality: QualityMetrics;
  manualEditCount: number;
  canUndo: boolean;
  undoLabel?: string;
}

export interface ExportPreviewResult {
  formatId: string;
  formatName: string;
  isBinary: boolean;
  totalCount: number;
  exportableCount: number;
  skippedCount: number;
  routedToPhraseCount?: number;
  diagnostics: ExportDiagnosticSummary[];
  resolvedEncoding?: string;
  resolvedLineEnding?: string;
  previewText: string;
  truncated: boolean;
  error?: string;
}

export type WorkerRequest =
  | {
      type: 'addSourceFile';
      id: string;
      filename: string;
      buffer: ArrayBuffer;
      formatId?: string;
      customTextOptions?: Partial<CustomTextOptions>;
    }
  | {
      type: 'addSourceText';
      id: string;
      name: string;
      text: string;
      formatId: string;
      customTextOptions?: Partial<CustomTextOptions>;
    }
  | {
      type: 'reparseSource';
      id: string;
      formatId: string;
      customTextOptions?: Partial<CustomTextOptions>;
    }
  | {
      type: 'getSourceSampleText';
      id: string;
      maxLines?: number;
    }
  | {
      type: 'loadSampleSource';
      id: string;
    }
  | {
      type: 'toggleSourceRole';
      id: string;
    }
  | {
      type: 'setSourceRole';
      id: string;
      role: SourceRole;
    }
  | {
      type: 'setSourceSections';
      id: string;
      enabledSections: EntrySection[];
      blacklistAsSubtract?: boolean;
    }
  | {
      type: 'removeSource';
      id: string;
    }
  | {
      type: 'clearSources';
    }
  | {
      type: 'clearManualEdits';
    }
  | {
      type: 'uploadCharTable';
      filename: string;
      buffer: ArrayBuffer;
      formatId?: string;
      customTextOptions?: Partial<CustomTextOptions>;
    }
  | {
      type: 'uploadCustomCharset';
      filename: string;
      buffer: ArrayBuffer;
    }
  | {
      type: 'applyOptions';
      options: ConvertOptions;
    }
  | {
      type: 'queryResultRows';
      search: string;
      filterMode: ResultFilterMode;
      offset: number;
      limit: number;
    }
  | {
      type: 'editResultRow';
      rowIndex: number;
      action: 'update' | 'delete';
      row?: EntryRow;
    }
  | {
      type: 'addResultRow';
      row: EntryRow;
    }
  | {
      type: 'undoLastEdit';
    }
  | {
      type: 'previewExport';
      formatId: string;
      options?: Record<string, unknown>;
      maxRows?: number;
    }
  | {
      type: 'exportResult';
      formatId: string;
      options?: Record<string, unknown>;
    };

export type WorkerMessage = { reqId: number; payload: WorkerRequest };

export type WorkerResponse =
  { reqId: number; ok: true; data: unknown } | { reqId: number; ok: false; error: string };

export type { ConvertOptions, ConvertStats, ExportDiagnosticSummary, QualityMetrics, SourceRole };
