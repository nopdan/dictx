import type { CustomTextOptions, FormatExportOptions } from './formats/core/types.ts';

export function stripDictExtension(filename: string): string {
  return (
    filename
      .replace(/\.dict\.yaml$/i, '')
      .replace(/\.table\.bin$/i, '')
      .replace(/\.userdb\.txt$/i, '')
      .replace(/\.wetype\.zip$/i, '')
      .replace(/\.[^.]+$/, '')
      .trim() || 'dictx-export'
  );
}

/** 统一组装各格式的导出参数包（消除页面层散落的 formatId 硬编码分支） */
export function buildFormatExportPayload(
  exportFormatId: string,
  exportFilename: string,
  f: FormatExportOptions,
  customExportOptions: Partial<CustomTextOptions>,
): Record<string, unknown> {
  const baseName = stripDictExtension(exportFilename).replace(/[\\/:*?"<>|]/g, '_');
  const commonText = {
    encoding: f.textEncoding,
    lineEnding: f.textLineEnding,
  };

  switch (exportFormatId) {
    case 'custom_text':
      return customExportOptions as Record<string, unknown>;
    case 'rime_pinyin':
    case 'rime_wubi':
      return {
        dictName: baseName,
        sortMode: f.rimeSortMode,
        includeFreq: f.rimeIncludeFreq,
        freqScale: f.rimeFreqScale,
        ...commonText,
      };
    case 'rime_userdb':
      return { dictName: baseName, ...commonText };
    case 'ms_wubi_lex':
      return { priorityMode: f.mswbPriorityMode };
    case 'gboard_zip':
      return { localeMode: f.gboardLocaleMode, locale: f.gboardLocale };
    case 'wetype_leveldb':
      return { wetypeVariant: f.wetypeVariant };
    case 'sogou_scel':
    case 'qq_qcel':
      return {
        dictName: f.scelDictName.trim() || baseName,
        category: f.scelCategory.trim() || undefined,
        description: f.scelDescription.trim() || undefined,
        mergeHomophones: f.scelMergeHomophones,
        unknownSyllable: f.scelUnknownSyllable,
      };
    case 'ms_udp':
      return { autoRank: f.msudpAutoRank };
    case 'apple_plist':
      return { duplicateMode: f.macPlistDuplicateMode, ...commonText };
    case 'duoduo_txt':
      return { includeFreq: f.duoduoIncludeFreq, ...commonText };
    case 'baidu_txt':
      return { trailingApostrophe: f.baiduTrailingApostrophe, ...commonText };
    case 'sogou_phrase':
      return { phraseStyle: f.userPhraseStyle, ...commonText };
    default:
      return commonText;
  }
}
