import { Part, Place, toPlace } from './annotation-link';

/** The selected text, and where it is unless it runs over a page that isn't loaded. */
interface Passage {
    text: string;
    place: Place | null;
}

export function getPassage(selection: Selection | null, viewerEl: HTMLElement): Passage | null {
    if (!selection?.rangeCount || selection.isCollapsed) return null;
    const range = selection.getRangeAt(0);
    if (!viewerEl.contains(range.startContainer)) return null;
    const text = toSingleLine(selection.toString()).trim();
    return text ? { text, place: getPlace(range, viewerEl) } : null;
}

function getPlace(range: Range, viewerEl: HTMLElement): Place | null {
    const pageEls = Array.from(viewerEl.querySelectorAll<HTMLElement>('.page[data-page-number]')).filter((el) => range.intersectsNode(el));
    if (pageEls.some((el) => !el.dataset.loaded)) return null;
    return toPlace(pageEls.map((el) => getPart(range, el)).filter((part) => part !== null));
}

function getPart(range: Range, pageEl: HTMLElement): Part | null {
    const nodes = Array.from(pageEl.querySelectorAll<HTMLElement>('.textLayerNode[data-idx]')).filter((node) => range.intersectsNode(node));
    const first = nodes.first();
    const last = nodes.last();
    if (!first || !last) return null;

    const beginOffset = first.contains(range.startContainer) ? getOffset(first, range.startContainer, range.startOffset) : 0;
    const endOffset = last.contains(range.endContainer) ? getOffset(last, range.endContainer, range.endOffset) : last.textContent?.length ?? 0;

    // Dragging past the last line of a page puts the end of the selection at the start of the next page
    const text = first === last
        ? first.textContent?.slice(beginOffset, endOffset)
        : [first.textContent?.slice(beginOffset), ...nodes.slice(1, -1).map((node) => node.textContent), last.textContent?.slice(0, endOffset)].join('');
    if (!text?.trim()) return null;
    return { page: Number(pageEl.dataset.pageNumber), selection: [Number(first.dataset.idx), beginOffset, Number(last.dataset.idx), endOffset] };
}

function getOffset(el: HTMLElement, container: Node, offset: number): number {
    const before = el.doc.createRange();
    before.setStart(el, 0);
    before.setEnd(container, offset);
    return before.toString().length;
}

const CHINESE_OR_JAPANESE = '[\\u4e00-\\u9fff\\u3400-\\u4dbf\\u3040-\\u309F\\u30A0-\\u30FF\\uFF65-\\uFF9F\\u31F0-\\u31FF\\u3000-\\u303F]';

/** Joins the lines of a passage: words split by a hyphen are put back together, and Chinese and Japanese need no spaces. */
function toSingleLine(text: string): string {
    const cj = new RegExp(CHINESE_OR_JAPANESE);
    text = text.replace(/(.?)[\r\n]+(.?)/g, (_, previous: string, next: string) => {
        if (cj.test(previous) && cj.test(next)) return previous + next;
        if (previous === '-' && /[a-zA-Z]/.test(next)) return next;
        return next ? `${previous} ${next}` : previous;
    });
    text = text.replace(new RegExp(`(${CHINESE_OR_JAPANESE}) (?=${CHINESE_OR_JAPANESE})`, 'g'), '$1');
    return window.pdfjsViewer.removeNullCharacters(window.pdfjsLib.normalizeUnicode(text));
}
