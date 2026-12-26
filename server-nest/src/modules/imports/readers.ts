import sharp from 'sharp';
import * as XLSX from 'xlsx';
import { AppError, badRequest } from '../../shared/app-error';
import type { Picture } from '../ai/llm.service';
import { CalendarEvent, parseCalendar } from '../channels/ical';
import { Grid, readBoards } from './board';
import { isJournal } from './books';

export interface Table {
  name: string;
  rows: string[][];
}
export interface Contents {
  tables: Table[];
  text: string;
  pictures: Picture[];
  calendar: CalendarEvent[] | null;
  /** When the workbook was made: the only hint at the year of a report without one. */
  made?: Date | null;
}

const MAX_ROWS = 20_000;
const MAX_PAGES = 12;
const empty = (): Contents => ({ tables: [], text: '', pictures: [], calendar: null });
const ext = (name: string) => /\.([a-z0-9]+)$/i.exec(name)?.[1].toLowerCase() ?? '';

export const ACCEPTED = [
  'xlsx',
  'xls',
  'xlsm',
  'ods',
  'csv',
  'tsv',
  'docx',
  'doc',
  'pdf',
  'txt',
  'md',
  'rtf',
  'html',
  'htm',
  'ics',
  'jpg',
  'jpeg',
  'png',
  'webp',
];

const cell = (v: unknown): string => {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) {
    // Text in a cell formatted as a date is not a day.
    if (Number.isNaN(v.getTime())) return '';
    // A date from Excel may be off by a fraction of a second; one minute keeps it on its own day.
    return new Date(v.getTime() + 60_000).toISOString().slice(0, 10);
  }
  if (typeof v === 'number') return String(Math.round(v * 1e6) / 1e6);
  return (typeof v === 'string' ? v : v === true ? '+' : v === false ? '-' : '').replace(/\s+/g, ' ').trim();
};

export function cleanRows(rows: string[][]): string[][] {
  const kept = rows.filter((r) => r.some((c) => c));
  const width = Math.max(0, ...kept.map((r) => r.reduce((w, c, i) => (c ? i + 1 : w), 0)));
  return kept.map((r) => Array.from({ length: width }, (_, i) => r[i] ?? ''));
}

function readBook(data: Buffer, name: string): Contents {
  const plain = /^(csv|tsv|txt)$/.test(ext(name));
  let book: XLSX.WorkBook;
  if (plain) {
    let text = data.toString('utf8').replace(/^\uFEFF/, '');
    // Old Russian Excel saves CSV in Windows-1251.
    if (text.includes('\uFFFD')) text = new TextDecoder('windows-1251').decode(data);
    // `raw` keeps "03.01.2027" as written instead of guessing the American order.
    book = XLSX.read(text, { type: 'string', raw: true });
  } else {
    book = XLSX.read(data, { type: 'buffer', cellDates: true, UTC: true, dense: true, cellStyles: true });
  }
  const visible = book.SheetNames.filter((_, i) => !book.Workbook?.Sheets?.[i]?.Hidden);
  const all = visible.map((sheet) => ({
    name: sheet,
    rows: cleanRows(
      XLSX.utils
        .sheet_to_json(book.Sheets[sheet], { header: 1, raw: true, defval: null, blankrows: false, UTC: true })
        .slice(0, MAX_ROWS)
        .map((r) => Array.from(r as unknown[], cell)),
    ),
  }));
  // The days of a cash journal follow each other as well, but it is not an occupancy chart.
  const boards = readBoards(
    all.filter((t) => !isJournal(t)).map((t) => gridOf(t.name, book.Sheets[t.name])),
    name,
  );
  const tables: Table[] = all.filter((t) => !boards?.sheets.has(t.name));
  if (boards) tables.unshift({ name: [...boards.sheets].join(', '), rows: boards.rows });
  return { ...empty(), tables: tables.filter((t) => t.rows.length), made: book.Props?.CreatedDate ?? null };
}

/** Cells with their merged blocks and colours, which show how long a stay is in a hand-made chart. */
function gridOf(name: string, sheet: XLSX.WorkSheet): Grid {
  const grid: Grid = { name, text: [], area: [] };
  if (!sheet['!ref']) return grid;
  const { e } = XLSX.utils.decode_range(sheet['!ref']);
  const end = { r: Math.min(e.r, 1500), c: Math.min(e.c, 420) };
  const range = { s: { r: 0, c: 0 }, e: end };
  const values: unknown[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: true, defval: null, blankrows: true, UTC: true, range });
  const cells = (sheet['!data'] ?? []) as ({ s?: { patternType?: string; fgColor?: { rgb?: string } } } | undefined)[][];
  for (let r = 0; r <= end.r; r++) {
    grid.text.push(Array.from({ length: end.c + 1 }, (_, c) => cell(values[r]?.[c])));
    grid.area.push(
      Array.from({ length: end.c + 1 }, (_, c) => {
        const s = cells[r]?.[c]?.s;
        return s?.patternType === 'solid' && s.fgColor && !/^(FF)?FFFFFF$/i.test(s.fgColor.rgb ?? '')
          ? `#${JSON.stringify(s.fgColor)}`
          : '';
      }),
    );
  }
  for (const [i, m] of (sheet['!merges'] ?? []).entries()) {
    for (let r = m.s.r; r <= Math.min(m.e.r, end.r); r++) {
      for (let c = m.s.c; c <= Math.min(m.e.c, end.c); c++) {
        grid.area[r][c] = `m${i}`;
        // One property may take several lines; a guest's block keeps its text in the first cell.
        if (r > m.s.r && c === m.s.c && m.s.c === m.e.c) grid.text[r][c] = grid.text[m.s.r][c];
      }
    }
  }
  return grid;
}

const strip = (html: string) =>
  html
    .replace(/<(br|\/p|\/li|\/h\d|\/div|\/tr)[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');

/** Tables become rows; the remaining text is kept separately. */
export function readHtml(html: string): Contents {
  const tables: Table[] = [];
  const rest = html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, '').replace(/<table[\s\S]*?<\/table>/gi, (block) => {
    const rows = [...block.matchAll(/<tr[\s\S]*?<\/tr>/gi)].map((tr) =>
      [...tr[0].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((td) => cell(strip(td[1]))),
    );
    const clean = cleanRows(rows);
    if (clean.length) tables.push({ name: `${tables.length + 1}`, rows: clean });
    return '\n';
  });
  return {
    ...empty(),
    tables,
    text: strip(rest)
      .replace(/\n\s*\n+/g, '\n')
      .trim(),
  };
}

interface Word {
  text: string;
  left: number;
  right: number;
  y: number;
}
type PdfFile = Awaited<ReturnType<(typeof import('unpdf'))['getDocumentProxy']>>;

/**
 * A wide Excel table printed to PDF continues to the right on the next pages. Titles with days
 * give the columns, equal heights give the lines, and the pages are joined back into one table.
 */
async function printedPivot(pdf: PdfFile): Promise<Table | null> {
  const isDay = (w: Word) => /^\d{1,4}[./-]\d{1,2}[./-]\d{2,4}$/.test(w.text);
  const lines: { y: number; cells: string[] }[] = [];
  let width = 0;
  let titleY = 0;
  for (let n = 1; n <= Math.min(pdf.numPages, 40); n++) {
    const { items } = await (await pdf.getPage(n)).getTextContent();
    const words: Word[] = items.flatMap((i) => {
      if (!('str' in i) || !i.str.trim()) return [];
      const [left, y] = [Number(i.transform[4]), Number(i.transform[5])];
      return [{ text: i.str.trim(), left, right: left + i.width, y }];
    });
    const first = words.find((w) => isDay(w) && words.filter((x) => isDay(x) && Math.abs(x.y - w.y) < 3).length >= (n === 1 ? 3 : 1));
    if (!first || (n > 1 && Math.abs(first.y - titleY) > 4)) return null;
    titleY ||= first.y;
    const heads = words.filter((w) => Math.abs(w.y - first.y) < 3).sort((a, b) => a.left - b.left);
    // The labels of the lines stand only on the first page.
    if (n === 1 && isDay(heads[0])) return null;
    for (const w of words) {
      if (w.y > first.y + 3) continue;
      let col = 0;
      if (n > 1 || w.left >= heads[1].left - 20) {
        // Numbers and dates are aligned to the right edge of their column.
        const near = heads.map((h) => Math.abs(h.right - w.right));
        col = near.indexOf(Math.min(...near));
        if (near[col] > 25) return null;
      }
      let line = lines.find((l) => Math.abs(l.y - w.y) < 4);
      if (!line) {
        if (n > 1) return null;
        lines.push((line = { y: w.y, cells: [] }));
      }
      const c = width + col;
      line.cells[c] = line.cells[c] ? `${line.cells[c]} ${w.text}` : w.text;
    }
    width += heads.length;
  }
  if (lines.length < 3) return null;
  lines.sort((a, b) => b.y - a.y);
  return { name: '1', rows: cleanRows(lines.map((l) => Array.from({ length: width }, (_, c) => l.cells[c] ?? ''))) };
}

async function readPdf(data: Buffer): Promise<Contents> {
  const { extractText, getDocumentProxy, renderPageAsImage } = await import('unpdf');
  const pdf = await getDocumentProxy(new Uint8Array(data));
  const table = await printedPivot(pdf);
  if (table) return { ...empty(), tables: [table] };
  const { text } = await extractText(pdf, { mergePages: false });
  const joined = text.join('\n').trim();
  if (joined.length > 40 * Math.min(text.length, 3)) return { ...empty(), text: joined };
  // A scan has no text: its pages are read as pictures.
  const pictures: Picture[] = [];
  for (let page = 1; page <= Math.min(pdf.numPages, MAX_PAGES); page++) {
    const image = await renderPageAsImage(new Uint8Array(data), page, { canvasImport: () => import('@napi-rs/canvas'), width: 1400 });
    pictures.push({
      mime: 'image/jpeg',
      data: await sharp(Buffer.from(image)).flatten({ background: '#fff' }).jpeg({ quality: 85 }).toBuffer(),
    });
  }
  return { ...empty(), pictures };
}

export async function readContents(name: string, data: Buffer): Promise<Contents> {
  const type = ext(name);
  if (!ACCEPTED.includes(type)) {
    throw badRequest(
      `Файлы .${type || '?'} не поддерживаются. Подойдут Excel, Word, PDF, CSV и фото.`,
      `.${type || '?'} files are not supported. Use Excel, Word, PDF, CSV or photos.`,
    );
  }
  try {
    if (/^(jpe?g|png|webp)$/.test(type)) {
      const picture = await sharp(data, { limitInputPixels: 80_000_000 })
        .rotate()
        .resize(1800, 1800, { fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: 88 })
        .toBuffer();
      return { ...empty(), pictures: [{ mime: 'image/jpeg', data: picture }] };
    }
    if (type === 'pdf') return await readPdf(data);
    if (type === 'docx') {
      const mammoth = await import('mammoth');
      const { value } = await mammoth.convertToHtml(
        { buffer: data },
        { convertImage: mammoth.images.imgElement(() => Promise.resolve({ src: '' })) },
      );
      return readHtml(value);
    }
    if (type === 'doc') {
      const WordExtractor = (await import('word-extractor')).default;
      const doc = await new WordExtractor().extract(data);
      return tabbed(doc.getBody());
    }
    if (type === 'ics') {
      const calendar = parseCalendar(data.toString('utf8'));
      if (!calendar) throw badRequest('Это не календарь', 'This is not a calendar');
      return { ...empty(), calendar };
    }
    if (/^html?$/.test(type)) return readHtml(data.toString('utf8'));
    if (type === 'rtf') return tabbed(rtfText(data));
    if (/^(txt|md)$/.test(type)) {
      const text = data.toString('utf8');
      return { ...empty(), text: text.includes('\uFFFD') ? new TextDecoder('windows-1251').decode(data) : text };
    }
    return readBook(data, name);
  } catch (error) {
    if (error instanceof AppError) throw error;
    const locked = /password|encrypt/i.test(error instanceof Error ? error.message : '');
    throw locked
      ? badRequest(
          'Файл защищён паролем. Снимите пароль и загрузите снова.',
          'The file is password-protected. Remove the password and upload it again.',
        )
      : badRequest('Файл не открывается: возможно, он повреждён', 'The file cannot be opened: it may be damaged');
  }
}

/** Old formats separate table cells with tabs; such lines become a table and leave the text. */
export function tabbed(text: string): Contents {
  const lines = text.split(/\r?\n/);
  const rows = lines.filter((l) => l.includes('\t')).map((l) => l.split('\t').map(cell));
  if (rows.length < 3) return { ...empty(), text };
  return {
    ...empty(),
    tables: [{ name: '1', rows: cleanRows(rows) }],
    text: lines
      .filter((l) => !l.includes('\t'))
      .join('\n')
      .trim(),
  };
}

/** Text of an RTF file: enough for letters, notes and simple tables. */
export function rtfText(data: Buffer): string {
  const cp1251 = new TextDecoder('windows-1251');
  // Fonts, colours, styles and pictures are not text.
  const src = data
    .toString('latin1')
    .replace(/\{\\(?:\*|fonttbl|colortbl|stylesheet|info|pict)(?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*\}/g, '');
  const token = /\\uc(\d+) ?|\\u(-?\d+) ?|\\'([0-9a-f]{2})|\\([a-z]+)(?:-?\d+)? ?|\\([^a-z])|[{}\r\n]|([^\\{}\r\n]+)/gi;
  let fallback = 1;
  let skip = 0;
  let bytes: number[] = [];
  let out = '';
  const flush = () => {
    if (bytes.length) out += cp1251.decode(Uint8Array.from(bytes));
    bytes = [];
  };
  for (const m of src.matchAll(token)) {
    const [, uc, unicode, hex, word, symbol, plain] = m;
    if (hex) {
      // A character written twice: as Unicode and as an old code page.
      if (skip) skip--;
      else bytes.push(parseInt(hex, 16));
      continue;
    }
    flush();
    if (uc) fallback = Number(uc);
    else if (unicode) {
      out += String.fromCharCode((Number(unicode) + 65536) % 65536);
      skip = fallback;
    } else if (word) {
      skip = 0;
      if (/^(par|line|row|sect|page)$/.test(word)) out += '\n';
      else if (/^(tab|cell)$/.test(word)) out += '\t';
    } else if (symbol) out += symbol === '\n' || symbol === '\r' ? '\n' : symbol === '~' ? ' ' : /[\\{}]/.test(symbol) ? symbol : '';
    else if (plain) {
      out += plain.slice(skip);
      skip = Math.max(0, skip - plain.length);
    }
  }
  flush();
  return out.replace(/[ \t]+\n/g, '\n').trim();
}
