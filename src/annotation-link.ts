/**
 * An annotation is a link to a place in a PDF:
 * `[[Book.pdf#page=3&selection=1,2,3,4&color=255,208,0|Book, p.3]]`, or `rect=` instead of `selection=` for a region.
 * If it goes on over other pages, `next=4,0,0,5,6;5,0,0,1,2` has the page and the numbers of each other part.
 */

export type Rect = [left: number, bottom: number, right: number, top: number];
export type SelectionRange = [beginIndex: number, beginOffset: number, endIndex: number, endOffset: number];

/** The part of an annotation that is on one page. */
export type Part = { page: number } & ({ selection: SelectionRange } | { rect: Rect });
/** The first part, which is where the link goes, and the parts on other pages. */
export type Place = Part & { next?: Part[] };
export type Annotation = Place & { color: string | null };

/** Where a link was when Obsidian last indexed its note. */
export interface LinkRef {
    original: string;
    offset: number;
}

const INTEGER = /^\d+$/;
const DECIMAL = /^-?\d+(\.\d+)?$/;

function parseNumbers(value: string, pattern: RegExp): number[] | null {
    const numbers = value.split(',').map((number) => number.trim());
    return numbers.every((number) => pattern.test(number)) ? numbers.map(Number) : null;
}

function parsePart(page: string, kind: 'selection' | 'rect', value: string): Part | null {
    const numbers = parseNumbers(value, kind === 'rect' ? DECIMAL : INTEGER);
    if (!INTEGER.test(page.trim()) || Number(page) < 1 || numbers?.length !== 4) return null;
    return { page: Number(page), [kind]: numbers } as Part;
}

export function parseAnnotation(subpath: string): Annotation | null {
    const params = new URLSearchParams(subpath.replace(/^#/, ''));
    const color = params.get('color');

    for (const kind of ['selection', 'rect'] as const) {
        const first = parsePart(params.get('page') ?? '', kind, params.get(kind) ?? '');
        if (!first) continue;
        const next = params.get('next')?.split(';').map((part) => {
            const comma = part.indexOf(',');
            return parsePart(part.slice(0, comma), kind, part.slice(comma + 1));
        });
        return next?.every((part) => part !== null) ? { ...first, next, color } : { ...first, color };
    }
    return null;
}

export function getParts({ next = [], ...first }: Place): Part[] {
    const { page } = first;
    return ['rect' in first ? { page, rect: first.rect } : { page, selection: first.selection }, ...next];
}

export function toPlace([first, ...next]: Part[]): Place | null {
    if (!first) return null;
    return next.length ? { ...first, next } : first;
}

/** Identifies the annotated place, whatever its color. */
export function annotationKey(place: Place): string {
    const [first, ...next] = getParts(place);
    const numbers = (part: Part) => ('rect' in part ? part.rect : part.selection).join(',');
    return `page=${first.page}&${'rect' in first ? 'rect' : 'selection'}=${numbers(first)}`
        + (next.length ? `&next=${next.map((part) => `${part.page},${numbers(part)}`).join(';')}` : '');
}

/** The targets (path and subpath) of the wikilinks and markdown links in a text. */
export function extractLinks(text: string): string[] {
    return Array.from(text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]|\]\(([^)\s]+)\)/g), ([, wiki, markdown]) => {
        if (wiki) return wiki;
        try {
            return decodeURI(markdown);
        } catch {
            return markdown;
        }
    });
}

function findLink(data: string, { original, offset }: LinkRef): number {
    if (data.startsWith(original, offset)) return offset;
    const first = data.indexOf(original);
    return first !== -1 && data.indexOf(original, first + 1) === -1 ? first : -1;
}

/** Removes the callout around a link, and the blank line that separated it. Returns null like `recolor`. */
export function removeBlock(data: string, ref: LinkRef): string | null {
    const start = findLink(data, ref);
    if (start === -1) return null;

    const lines = data.split('\n');
    const isHeader = (i: number) => /^\s*>\s*\[!/.test(lines[i]);
    const isQuote = (i: number) => /^\s*>/.test(lines[i] ?? '');
    let first = data.slice(0, start).split('\n').length - 1;
    let last = first;
    while (!isHeader(first) && isQuote(first) && isQuote(first - 1)) first--;
    while (isQuote(last) && isQuote(last + 1) && !isHeader(last + 1)) last++;
    if (lines[first - 1] === '') first--;
    else if (lines[last + 1] === '' && last + 2 < lines.length) last++;
    lines.splice(first, last - first + 1);
    return lines.join('\n');
}

/**
 * Changes the color of one annotation: in its link, and in the header of the [!PDF] callout around it.
 * Returns null if the link can't be found with certainty, e.g. because the note has changed since it was indexed.
 */
export function recolor(data: string, ref: LinkRef, color: string): string | null {
    const start = findLink(data, ref);
    if (start === -1) return null;

    const link = /([#&]color=)[^&|\])]*/.test(ref.original)
        ? ref.original.replace(/([#&]color=)[^&|\])]*/, `$1${color}`)
        : ref.original.replace(/(#[^|\])]*)(?=[|\])])/, `$1&color=${color}`);
    data = data.slice(0, start) + link + data.slice(start + ref.original.length);

    const lines = data.split('\n');
    for (let i = data.slice(0, start).split('\n').length - 1; i >= 0 && /^\s*>/.test(lines[i]); i--) {
        if (!/^[\s>]*\[![^\]]*\]/.test(lines[i])) continue;
        lines[i] = lines[i].replace(/^([\s>]*\[!pdf)(\|[^\]]*)?\]/i, `$1|${color}]`);
        break;
    }
    return lines.join('\n');
}
