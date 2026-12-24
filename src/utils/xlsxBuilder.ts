/**
 * 경량 순수 OOXML(.xlsx) 빌더 (fflate 스트리밍 ZIP 기반)
 * - 외부 거대 라이브러리 없이 Microsoft Excel / Google Sheets / LibreOffice 호환 .xlsx 생성
 * - 헤더 고정(Freeze Pane), 자동 필터(AutoFilter), 숫자 서식(#,##0), 열 너비 지원
 * - XML 1.0 금지 제어문자 제거 및 엑셀 셀 32,767자 상한 클램핑으로 파일 손상 방지
 */

import { Zip, ZipDeflate, strToU8 } from 'fflate';

export interface XlsxColumnDef {
  header: string;
  width?: number;
  type?: 'string' | 'number';
}

export type XlsxCellValue = string | number | boolean | null | undefined;

export interface XlsxSheetInput {
  name: string;
  columns: XlsxColumnDef[];
  rows: XlsxCellValue[][];
}

const MAX_EXCEL_CELL_LEN = 32767;
const MAX_EXCEL_ROWS = 1048575; // 헤더 포함 1,048,576행 제한

/**
 * 0-based 열 인덱스를 엑셀 열 문자(A, B, ..., Z, AA, AB...)로 변환한다.
 */
function colIndexToLetter(index: number): string {
  let n = index + 1;
  let letters = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters;
}

/**
 * XML 1.0 비허용 제어문자를 제거하고 특수문자를 이스케이프한다.
 */
function escapeXmlText(raw: string): string {
  let cleaned = raw.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F\uFFFE\uFFFF]/g, '');
  if (cleaned.length > MAX_EXCEL_CELL_LEN) {
    cleaned = cleaned.slice(0, MAX_EXCEL_CELL_LEN - 14) + '…[truncated]';
  }
  return cleaned
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * 엑셀 시트명 규격 준수 (금지 문자 제거, 최대 31자, 중복 방지)
 */
function sanitizeSheetNames(names: string[]): string[] {
  const used = new Set<string>();
  return names.map((raw, idx) => {
    let base = raw.replace(/[\\/?*[\]:]/g, ' ').trim();
    if (!base) base = `Sheet${idx + 1}`;
    if (base.length > 31) base = base.slice(0, 31).trim();

    let candidate = base;
    let seq = 2;
    while (used.has(candidate.toLowerCase())) {
      const suffix = `_${seq++}`;
      candidate = base.slice(0, 31 - suffix.length) + suffix;
    }
    used.add(candidate.toLowerCase());
    return candidate;
  });
}

function buildContentTypesXml(sheetCount: number): string {
  const overrides = Array.from(
    { length: sheetCount },
    (_, i) =>
      `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
  ).join('');

  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
    overrides +
    '</Types>'
  );
}

const ROOT_RELS_XML =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
  '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
  '</Relationships>';

function buildWorkbookXml(sheetNames: string[]): string {
  const sheetsXml = sheetNames
    .map(
      (name, idx) =>
        `<sheet name="${escapeXmlText(name)}" sheetId="${idx + 1}" r:id="rId${idx + 1}"/>`
    )
    .join('');

  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ' +
    'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    `<sheets>${sheetsXml}</sheets>` +
    '</workbook>'
  );
}

function buildWorkbookRelsXml(sheetCount: number): string {
  const sheetRels = Array.from(
    { length: sheetCount },
    (_, i) =>
      `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`
  ).join('');
  const styleRelId = sheetCount + 1;

  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    sheetRels +
    `<Relationship Id="rId${styleRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
    '</Relationships>'
  );
}

/**
 * 최소 스타일 시트:
 * - xf 0: 일반 텍스트
 * - xf 1: 헤더 (굵게 + 옅은 회색 배경 + 하단 테두리)
 * - xf 2: 정수 천단위 콤마 (#,##0)
 */
const STYLES_XML =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
  '<fonts count="2">' +
  '<font><sz val="10"/><name val="Malgun Gothic"/></font>' +
  '<font><b/><sz val="10"/><name val="Malgun Gothic"/></font>' +
  '</fonts>' +
  '<fills count="3">' +
  '<fill><patternFill patternType="none"/></fill>' +
  '<fill><patternFill patternType="gray125"/></fill>' +
  '<fill><patternFill patternType="solid"><fgColor rgb="FFF1F3F5"/><bgColor indexed="64"/></patternFill></fill>' +
  '</fills>' +
  '<borders count="2">' +
  '<border><left/><right/><top/><bottom/><diagonal/></border>' +
  '<border><left/><right/><top/><bottom style="thin"><color rgb="FFCBD5E1"/></bottom><diagonal/></border>' +
  '</borders>' +
  '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
  '<cellXfs count="3">' +
  '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
  '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>' +
  '<xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
  '</cellXfs>' +
  '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
  '</styleSheet>';

function encodeCellXml(colLetter: string, rowNum: number, val: XlsxCellValue, colType?: 'string' | 'number'): string {
  if (val === null || val === undefined || val === '') return '';
  const ref = `${colLetter}${rowNum}`;

  if (typeof val === 'number' && Number.isFinite(val)) {
    const styleAttr = colType === 'number' ? ' s="2"' : '';
    return `<c r="${ref}"${styleAttr}><v>${val}</v></c>`;
  }

  const str = typeof val === 'boolean' ? (val ? 'Y' : 'N') : String(val);
  if (!str) return '';
  const escaped = escapeXmlText(str);
  const preserve = /^\s|\s$|\n/.test(str) ? ' xml:space="preserve"' : '';
  return `<c r="${ref}" t="inlineStr"><is><t${preserve}>${escaped}</t></is></c>`;
}

export interface BuildXlsxAsyncOptions {
  signal?: AbortSignal;
  onProgress?: (writtenRows: number, totalRows: number) => void;
}

function yieldFrame(): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, 0));
}

/**
 * 시트 XML을 청크 단위로 스트리밍 인코딩해 ZipDeflate 엔트리에 기록한다 (비동기 메인 스레드 양보 지원).
 */
async function writeWorksheetToZipAsync(
  zip: Zip,
  sheetIndex1Based: number,
  sheet: XlsxSheetInput,
  progressState: { written: number; total: number },
  opts?: BuildXlsxAsyncOptions
): Promise<void> {
  const entry = new ZipDeflate(`xl/worksheets/sheet${sheetIndex1Based}.xml`, { level: 6 });
  zip.add(entry);

  const colCount = sheet.columns.length;
  const colLetters = sheet.columns.map((_, idx) => colIndexToLetter(idx));
  const rowCount = Math.min(sheet.rows.length, MAX_EXCEL_ROWS);
  const lastCol = colLetters[Math.max(0, colCount - 1)] || 'A';

  const colsXml = sheet.columns
    .map((col, idx) => {
      const w = col.width ?? 16;
      return `<col min="${idx + 1}" max="${idx + 1}" width="${w}" customWidth="1"/>`;
    })
    .join('');

  const headerCells = sheet.columns
    .map((col, idx) => {
      const ref = `${colLetters[idx]}1`;
      return `<c r="${ref}" s="1" t="inlineStr"><is><t>${escapeXmlText(col.header)}</t></is></c>`;
    })
    .join('');

  const headXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<sheetViews><sheetView workbookViewId="0">' +
    '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>' +
    '</sheetView></sheetViews>' +
    '<sheetFormatPr defaultRowHeight="18"/>' +
    `<cols>${colsXml}</cols>` +
    '<sheetData>' +
    `<row r="1" ht="22" customHeight="1">${headerCells}</row>`;

  entry.push(strToU8(headXml), false);

  // 400행 단위로 압축 스트림에 push하고 2,000행마다 메인 스레드에 양보해 UI 프리즈 방지
  const CHUNK_ROWS = 400;
  const YIELD_EVERY_CHUNKS = 5;
  let chunkIdx = 0;
  for (let start = 0; start < rowCount; start += CHUNK_ROWS) {
    if (opts?.signal?.aborted) {
      throw new DOMException('사용자가 다운로드를 취소했습니다.', 'AbortError');
    }
    const end = Math.min(start + CHUNK_ROWS, rowCount);
    const parts: string[] = [];
    for (let r = start; r < end; r++) {
      const row = sheet.rows[r];
      const rowNum = r + 2;
      let cellsXml = '';
      for (let c = 0; c < colCount; c++) {
        cellsXml += encodeCellXml(colLetters[c], rowNum, row[c], sheet.columns[c].type);
      }
      parts.push(`<row r="${rowNum}">${cellsXml}</row>`);
    }
    entry.push(strToU8(parts.join('')), false);
    progressState.written += end - start;
    chunkIdx++;
    if (chunkIdx % YIELD_EVERY_CHUNKS === 0) {
      opts?.onProgress?.(progressState.written, progressState.total);
      await yieldFrame();
    }
  }

  const totalExcelRows = rowCount + 1;
  const tailXml =
    '</sheetData>' +
    `<autoFilter ref="A1:${lastCol}${totalExcelRows}"/>` +
    '</worksheet>';

  entry.push(strToU8(tailXml), true);
  opts?.onProgress?.(progressState.written, progressState.total);
}

/**
 * 하나 이상의 시트를 담은 표준 .xlsx Blob을 비동기 청크 양보 방식으로 생성한다.
 * 대용량(15만 행+) 내보내기 시 브라우저 메인 스레드 블로킹을 방지하고 중단(AbortSignal)을 지원한다.
 */
export async function buildXlsxBlobAsync(
  sheets: XlsxSheetInput[],
  opts?: BuildXlsxAsyncOptions
): Promise<Blob> {
  if (sheets.length === 0) {
    throw new Error('생성할 엑셀 시트가 없습니다.');
  }

  const safeNames = sanitizeSheetNames(sheets.map((s) => s.name));
  const outChunks: BlobPart[] = [];
  let zipError: Error | null = null;

  const zip = new Zip((err, data) => {
    if (err) {
      zipError = err;
      return;
    }
    if (data && data.length > 0) {
      outChunks.push(new Uint8Array(data));
    }
  });

  const addXml = (path: string, xml: string) => {
    const entry = new ZipDeflate(path, { level: 6 });
    zip.add(entry);
    entry.push(strToU8(xml), true);
  };

  addXml('[Content_Types].xml', buildContentTypesXml(sheets.length));
  addXml('_rels/.rels', ROOT_RELS_XML);
  addXml('xl/workbook.xml', buildWorkbookXml(safeNames));
  addXml('xl/_rels/workbook.xml.rels', buildWorkbookRelsXml(sheets.length));
  addXml('xl/styles.xml', STYLES_XML);

  const totalRows = sheets.reduce((sum, s) => sum + Math.min(s.rows.length, MAX_EXCEL_ROWS), 0);
  const progressState = { written: 0, total: totalRows };

  for (let idx = 0; idx < sheets.length; idx++) {
    await writeWorksheetToZipAsync(zip, idx + 1, sheets[idx], progressState, opts);
  }

  zip.end();

  if (zipError) {
    throw zipError;
  }

  return new Blob(outChunks, {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

/**
 * 시트 XML을 청크 단위로 스트리밍 인코딩해 ZipDeflate 엔트리에 기록한다.
 */
function writeWorksheetToZip(zip: Zip, sheetIndex1Based: number, sheet: XlsxSheetInput): void {
  const entry = new ZipDeflate(`xl/worksheets/sheet${sheetIndex1Based}.xml`, { level: 6 });
  zip.add(entry);

  const colCount = sheet.columns.length;
  const colLetters = sheet.columns.map((_, idx) => colIndexToLetter(idx));
  const rowCount = Math.min(sheet.rows.length, MAX_EXCEL_ROWS);
  const lastCol = colLetters[Math.max(0, colCount - 1)] || 'A';

  const colsXml = sheet.columns
    .map((col, idx) => {
      const w = col.width ?? 16;
      return `<col min="${idx + 1}" max="${idx + 1}" width="${w}" customWidth="1"/>`;
    })
    .join('');

  const headerCells = sheet.columns
    .map((col, idx) => {
      const ref = `${colLetters[idx]}1`;
      return `<c r="${ref}" s="1" t="inlineStr"><is><t>${escapeXmlText(col.header)}</t></is></c>`;
    })
    .join('');

  const headXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<sheetViews><sheetView workbookViewId="0">' +
    '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>' +
    '</sheetView></sheetViews>' +
    '<sheetFormatPr defaultRowHeight="18"/>' +
    `<cols>${colsXml}</cols>` +
    '<sheetData>' +
    `<row r="1" ht="22" customHeight="1">${headerCells}</row>`;

  entry.push(strToU8(headXml), false);

  // 400행 단위로 묶어 압축 스트림에 push (단일 거대 문자열 생성 방지)
  const CHUNK_ROWS = 400;
  for (let start = 0; start < rowCount; start += CHUNK_ROWS) {
    const end = Math.min(start + CHUNK_ROWS, rowCount);
    const parts: string[] = [];
    for (let r = start; r < end; r++) {
      const row = sheet.rows[r];
      const rowNum = r + 2;
      let cellsXml = '';
      for (let c = 0; c < colCount; c++) {
        cellsXml += encodeCellXml(colLetters[c], rowNum, row[c], sheet.columns[c].type);
      }
      parts.push(`<row r="${rowNum}">${cellsXml}</row>`);
    }
    entry.push(strToU8(parts.join('')), false);
  }

  const totalExcelRows = rowCount + 1;
  const tailXml =
    '</sheetData>' +
    `<autoFilter ref="A1:${lastCol}${totalExcelRows}"/>` +
    '</worksheet>';

  entry.push(strToU8(tailXml), true);
}

/**
 * 하나 이상의 시트를 담은 표준 .xlsx Blob을 생성한다.
 */
export function buildXlsxBlob(sheets: XlsxSheetInput[]): Blob {
  if (sheets.length === 0) {
    throw new Error('생성할 엑셀 시트가 없습니다.');
  }

  const safeNames = sanitizeSheetNames(sheets.map((s) => s.name));
  const outChunks: BlobPart[] = [];
  let zipError: Error | null = null;

  const zip = new Zip((err, data) => {
    if (err) {
      zipError = err;
      return;
    }
    if (data && data.length > 0) {
      outChunks.push(new Uint8Array(data));
    }
  });

  const addXml = (path: string, xml: string) => {
    const entry = new ZipDeflate(path, { level: 6 });
    zip.add(entry);
    entry.push(strToU8(xml), true);
  };

  addXml('[Content_Types].xml', buildContentTypesXml(sheets.length));
  addXml('_rels/.rels', ROOT_RELS_XML);
  addXml('xl/workbook.xml', buildWorkbookXml(safeNames));
  addXml('xl/_rels/workbook.xml.rels', buildWorkbookRelsXml(sheets.length));
  addXml('xl/styles.xml', STYLES_XML);

  sheets.forEach((sheet, idx) => {
    writeWorksheetToZip(zip, idx + 1, sheet);
  });

  zip.end();

  if (zipError) {
    throw zipError;
  }

  return new Blob(outChunks, {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}
