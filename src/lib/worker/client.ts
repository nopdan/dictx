import type { ConvertOptions, SourceRole } from '../core/convert.ts';
import type { EntryRow, EntrySection } from '../core/types.ts';
import type { CustomTextOptions } from '../formats/core/types.ts';
import type {
  ConvertRunResult,
  CustomCharsetMeta,
  CustomCharTableMeta,
  ExportPreviewResult,
  ResultFilterMode,
  SourceFileMeta,
  TableQueryResult,
  WorkerMessage,
  WorkerRequest,
  WorkerResponse,
} from './protocol.ts';

/** 深度剥离 Svelte 5 $state Proxy，保留 ArrayBuffer 供 Transferable 零拷贝使用 */
function stripProxies<T>(value: T): T {
  if (value === null || value === undefined || typeof value !== 'object') return value;
  if (value instanceof ArrayBuffer || ArrayBuffer.isView(value)) return value;
  if (Array.isArray(value)) return value.map((item) => stripProxies(item)) as unknown as T;
  const plain: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (v !== undefined) plain[k] = stripProxies(v);
  }
  return plain as T;
}

class DictWorkerClient {
  private worker: Worker | null = null;
  private seq = 1;
  private pending = new Map<
    number,
    { resolve: (value: unknown) => void; reject: (err: Error) => void }
  >();

  private ensureWorker(): Worker {
    if (typeof window === 'undefined') {
      throw new Error('DictWorkerClient 仅在浏览器环境可用');
    }
    if (!this.worker) {
      this.worker = new Worker(new URL('./dict.worker.ts', import.meta.url), {
        type: 'module',
      });
      this.worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
        const resp = event.data;
        const entry = this.pending.get(resp.reqId);
        if (!entry) return;
        this.pending.delete(resp.reqId);
        if (resp.ok) entry.resolve(resp.data);
        else entry.reject(new Error(resp.error));
      };
      this.worker.onerror = (err) => {
        for (const entry of this.pending.values()) {
          entry.reject(new Error(err.message || 'Worker 执行异常'));
        }
        this.pending.clear();
      };
    }
    return this.worker;
  }

  private call<T>(payload: WorkerRequest, transfer?: Transferable[]): Promise<T> {
    const worker = this.ensureWorker();
    const reqId = this.seq++;
    const cleanPayload = stripProxies(payload);
    return new Promise<T>((resolve, reject) => {
      this.pending.set(reqId, { resolve: resolve as (v: unknown) => void, reject });
      const msg: WorkerMessage = { reqId, payload: cleanPayload };
      if (transfer && transfer.length > 0) worker.postMessage(msg, transfer);
      else worker.postMessage(msg);
    });
  }

  addSourceFile(params: {
    id: string;
    filename: string;
    buffer: ArrayBuffer;
    formatId?: string;
    customTextOptions?: Partial<CustomTextOptions>;
  }): Promise<SourceFileMeta> {
    return this.call<SourceFileMeta>({ type: 'addSourceFile', ...params }, [params.buffer]);
  }

  addSourceText(params: {
    id: string;
    name: string;
    text: string;
    formatId: string;
    customTextOptions?: Partial<CustomTextOptions>;
  }): Promise<SourceFileMeta> {
    return this.call<SourceFileMeta>({ type: 'addSourceText', ...params });
  }

  reparseSource(params: {
    id: string;
    formatId: string;
    customTextOptions?: Partial<CustomTextOptions>;
  }): Promise<SourceFileMeta> {
    return this.call<SourceFileMeta>({ type: 'reparseSource', ...params });
  }

  getSourceSampleText(id: string, maxLines = 8): Promise<string> {
    return this.call<string>({ type: 'getSourceSampleText', id, maxLines });
  }

  loadSampleSource(id: string): Promise<SourceFileMeta> {
    return this.call<SourceFileMeta>({ type: 'loadSampleSource', id });
  }

  toggleSourceRole(id: string): Promise<SourceFileMeta> {
    return this.call<SourceFileMeta>({ type: 'toggleSourceRole', id });
  }

  setSourceRole(id: string, role: SourceRole): Promise<SourceFileMeta> {
    return this.call<SourceFileMeta>({ type: 'setSourceRole', id, role });
  }

  setSourceSections(
    id: string,
    enabledSections: EntrySection[],
    blacklistAsSubtract?: boolean,
  ): Promise<SourceFileMeta> {
    return this.call<SourceFileMeta>({
      type: 'setSourceSections',
      id,
      enabledSections,
      blacklistAsSubtract,
    });
  }

  removeSource(id: string): Promise<boolean> {
    return this.call<boolean>({ type: 'removeSource', id });
  }

  clearSources(): Promise<boolean> {
    return this.call<boolean>({ type: 'clearSources' });
  }

  clearManualEdits(): Promise<boolean> {
    return this.call<boolean>({ type: 'clearManualEdits' });
  }

  uploadCharTable(
    filename: string,
    buffer: ArrayBuffer,
    formatId?: string,
    customTextOptions?: Partial<CustomTextOptions>,
  ): Promise<CustomCharTableMeta> {
    return this.call<CustomCharTableMeta>(
      { type: 'uploadCharTable', filename, buffer, formatId, customTextOptions },
      [buffer],
    );
  }

  uploadCustomCharset(filename: string, buffer: ArrayBuffer): Promise<CustomCharsetMeta> {
    return this.call<CustomCharsetMeta>({ type: 'uploadCustomCharset', filename, buffer }, [
      buffer,
    ]);
  }

  applyOptions(options: ConvertOptions): Promise<ConvertRunResult> {
    return this.call<ConvertRunResult>({ type: 'applyOptions', options });
  }

  queryResultRows(
    search: string,
    filterMode: ResultFilterMode,
    offset: number,
    limit: number,
  ): Promise<TableQueryResult> {
    return this.call<TableQueryResult>({
      type: 'queryResultRows',
      search,
      filterMode,
      offset,
      limit,
    });
  }

  editResultRow(params: {
    rowIndex: number;
    action: 'update' | 'delete';
    row?: EntryRow;
  }): Promise<ConvertRunResult> {
    return this.call<ConvertRunResult>({ type: 'editResultRow', ...params });
  }

  addResultRow(row: EntryRow): Promise<ConvertRunResult> {
    return this.call<ConvertRunResult>({ type: 'addResultRow', row });
  }

  undoLastEdit(): Promise<ConvertRunResult> {
    return this.call<ConvertRunResult>({ type: 'undoLastEdit' });
  }

  previewExport(
    formatId: string,
    options?: Record<string, unknown>,
    maxRows = 40,
  ): Promise<ExportPreviewResult> {
    return this.call<ExportPreviewResult>({
      type: 'previewExport',
      formatId,
      options,
      maxRows,
    });
  }

  async exportResult(formatId: string, options?: Record<string, unknown>): Promise<Uint8Array> {
    const buf = await this.call<ArrayBuffer>({ type: 'exportResult', formatId, options });
    return new Uint8Array(buf);
  }
}

export const workerClient = new DictWorkerClient();
