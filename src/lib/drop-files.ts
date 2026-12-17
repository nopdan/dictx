import { zipSync } from 'fflate';
import { isLevelDbZipEntryName } from './formats/core/binary.ts';

async function collectDirectoryEntries(
  dir: FileSystemDirectoryEntry,
  prefix = '',
): Promise<Array<{ path: string; file: File }>> {
  const reader = dir.createReader();
  const children: FileSystemEntry[] = [];
  while (true) {
    const batch = await new Promise<FileSystemEntry[]>((resolve, reject) =>
      reader.readEntries(resolve, reject),
    );
    if (batch.length === 0) break;
    children.push(...batch);
  }
  const results: Array<{ path: string; file: File }> = [];
  for (const child of children) {
    const rel = prefix ? `${prefix}/${child.name}` : child.name;
    if (child.isFile) {
      const file = await new Promise<File>((resolve, reject) =>
        (child as FileSystemFileEntry).file(resolve, reject),
      );
      results.push({ path: rel, file });
    } else if (child.isDirectory) {
      results.push(...(await collectDirectoryEntries(child as FileSystemDirectoryEntry, rel)));
    }
  }
  return results;
}

/**
 * 从拖拽 DataTransfer 中提取文件列表：
 * - 若拖入微信输入法 LevelDB 文件夹，则在内存中自动打包为 `.wetype.zip` 供 `wetype_leveldb` 解析；
 * - 若拖入普通词库目录，则递归展开其中的文件。
 */
export async function extractFilesFromDataTransfer(dt: DataTransfer): Promise<File[]> {
  const items = Array.from(dt.items ?? []);
  const entries = items
    .map((item) => item.webkitGetAsEntry?.() ?? null)
    .filter((entry): entry is FileSystemEntry => entry !== null);

  if (!entries.some((entry) => entry.isDirectory)) {
    return Array.from(dt.files ?? []);
  }

  const incoming: File[] = [];
  for (const entry of entries) {
    if (entry.isFile) {
      const file = await new Promise<File>((resolve, reject) =>
        (entry as FileSystemFileEntry).file(resolve, reject),
      );
      incoming.push(file);
    } else if (entry.isDirectory) {
      const dirFiles = await collectDirectoryEntries(entry as FileSystemDirectoryEntry, entry.name);
      if (dirFiles.some(({ path }) => isLevelDbZipEntryName(path))) {
        const zipMap: Record<string, Uint8Array> = {};
        for (const item of dirFiles) {
          zipMap[item.path] = new Uint8Array(await item.file.arrayBuffer());
        }
        const zipBytes = zipSync(zipMap, { level: 0 });
        incoming.push(
          new File([zipBytes.buffer as ArrayBuffer], `${entry.name}.wetype.zip`, {
            type: 'application/zip',
          }),
        );
      } else {
        for (const item of dirFiles) incoming.push(item.file);
      }
    }
  }
  return incoming;
}
