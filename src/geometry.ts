import { Rect, SelectionRange } from './annotation-link';
import { TextItem, TextLayer } from './internals';

/** Whether a point on the screen is in a box, or at most `margin` pixels away from it. */
export function isInside(box: DOMRect, x: number, y: number, margin = 0): boolean {
    return x >= box.left - margin && x <= box.right + margin && y >= box.top - margin && y <= box.bottom + margin;
}

/** The rectangles (in PDF coordinates) that cover a text selection: about one for each line. */
export function getSelectionRects({ textDivs, textContentItems: items }: TextLayer, range: SelectionRange): Rect[] {
    const [beginIndex, beginOffset, endIndex, endOffset] = range;
    const rects: Rect[] = [];

    for (let i = beginIndex; i <= Math.min(endIndex, items.length - 1); i++) {
        const item = items[i];
        if (!item.str || !textDivs[i]) continue;
        const from = i === beginIndex ? beginOffset : 0;
        const to = i === endIndex ? Math.min(endOffset, item.str.length) : item.str.length;
        if (from >= to) continue;

        const rect = getRectFromChars(item, from, to) ?? getRectFromTextLayer(item, textDivs[i], from, to);
        const last = rects.length - 1;
        if (last >= 0 && isSameLine(rects[last], rect)) rects[last] = union(rects[last], rect);
        else rects.push(rect);
    }
    return rects;
}

function getRectFromChars(item: TextItem, from: number, to: number): Rect | null {
    const { chars, str } = item;
    if (!chars || chars.length < str.length) return null;
    // `chars` can have spaces around the text that `str` doesn't
    const start = chars.findIndex((char) => char.c === str[0]);
    const first = chars[start + from];
    const last = chars[Math.min(start + to, chars.length) - 1];
    return start !== -1 && first && last ? union(first.r, last.r) : null;
}

function getRectFromTextLayer(item: TextItem, div: HTMLElement, from: number, to: number): Rect {
    const range = div.doc.createRange();
    range.selectNodeContents(div);
    const start = getTextPosition(div, from);
    const end = getTextPosition(div, to);
    if (start) range.setStart(start.node, start.offset);
    if (end) range.setEnd(end.node, end.offset);

    const [x, y] = item.transform.slice(4);
    const part = range.getBoundingClientRect();
    const whole = div.getBoundingClientRect();
    if (!whole.width) return [x, y, x + item.width, y + item.height];
    return [
        x + (part.left - whole.left) / whole.width * item.width,
        y,
        x + (part.right - whole.left) / whole.width * item.width,
        y + item.height,
    ];
}

function getTextPosition(el: HTMLElement, offset: number): { node: Node, offset: number } | null {
    const walker = el.doc.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const length = node.textContent?.length ?? 0;
        if (offset <= length) return { node, offset };
        offset -= length;
    }
    return null;
}

function isSameLine(a: Rect, b: Rect): boolean {
    const isSameRow = Math.abs((a[1] + a[3]) - (b[1] + b[3])) / 2 < Math.max(a[3] - a[1], b[3] - b[1]) / 2;
    if (isSameRow) return true;

    // Vertical text: one narrow character above another
    const widths = [a[2] - a[0], b[2] - b[0]];
    const heights = [a[3] - a[1], b[3] - b[1]];
    const threshold = Math.max(...widths) * 0.1;
    return Math.abs(a[0] - b[0]) < threshold && Math.abs(a[2] - b[2]) < threshold
        && heights.every((height, i) => height / widths[i] > 0.85);
}

function union(a: Rect, b: Rect): Rect {
    return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
}
