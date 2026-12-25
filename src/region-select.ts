import { Component, Notice } from 'obsidian';

import { Part, Place, Rect, toPlace } from './annotation-link';
import { PDFPageView, PDFViewerChild } from './internals';

/** A shorter drag (in pixels) is a tap, which cancels. */
const MIN_DRAG = 6;

interface Region {
    place: Place;
    /** The box over the pages. Remove it when it isn't needed anymore. */
    boxEl: HTMLElement;
    /** Where the drag ended, on the screen. */
    end: { x: number, y: number };
}

interface Point {
    x: number;
    y: number;
}

/** Lets the user drag a box over one or more pages with a mouse, a pen or a finger. Esc or a tap cancels. */
export class RegionSelector extends Component {
    /** Set by the owner. */
    stop = () => this.unload();
    private boxEl: HTMLElement | null = null;

    constructor(private child: PDFViewerChild, private containerEl: HTMLElement, private onSelect: (region: Region) => void) {
        super();
    }

    onload() {
        const { containerEl } = this;
        const { doc } = containerEl;
        const block = (evt: Event) => {
            evt.preventDefault();
            evt.stopPropagation();
        };

        containerEl.addClass('simple-annotator-region-mode');
        this.register(() => containerEl.removeClass('simple-annotator-region-mode'));
        this.register(() => this.boxEl?.remove());
        doc.getSelection()?.empty();

        const notice = new Notice('Drag a box over the page. Esc or a tap cancels.', 0);
        this.register(() => notice.hide());

        // Capture, so that nothing else sees these events
        const capture = { capture: true };
        this.registerDomEvent(containerEl, 'pointerdown', (evt) => {
            if (evt.pointerType === 'mouse' && evt.button !== 0) return;
            block(evt);
            this.start(evt);
        }, capture);
        this.registerDomEvent(containerEl, 'contextmenu', (evt) => {
            block(evt);
            evt.stopImmediatePropagation();
        }, capture);
        // On a phone, a sideways drag would open a sidebar
        for (const type of ['touchstart', 'touchmove'] as const) {
            this.registerDomEvent(containerEl, type, (evt) => evt.stopPropagation(), capture);
        }
        this.registerDomEvent(doc, 'keydown', (evt) => {
            if (evt.key !== 'Escape') return;
            block(evt);
            this.stop();
        }, capture);
    }

    private start(evt: PointerEvent) {
        // A second finger
        if (this.boxEl) return;
        const { containerEl } = this;
        if (!(evt.target as HTMLElement).closest('.page[data-page-number]')) return this.stop();

        const start = toContentPoint(containerEl, evt);
        let last = evt;
        const boxEl = this.boxEl = containerEl.createDiv('simple-annotator-region-box');
        const draw = () => {
            const end = toContentPoint(containerEl, last);
            boxEl.setCssStyles({
                left: `${Math.min(start.x, end.x)}px`,
                top: `${Math.min(start.y, end.y)}px`,
                width: `${Math.abs(end.x - start.x)}px`,
                height: `${Math.abs(end.y - start.y)}px`,
            });
        };
        draw();
        containerEl.setPointerCapture(evt.pointerId);

        const isSamePointer = (other: PointerEvent) => other.pointerId === evt.pointerId;
        this.registerDomEvent(containerEl, 'pointermove', (move) => {
            if (!isSamePointer(move)) return;
            last = move;
            draw();
        });
        // With the wheel, while the button is down
        this.registerDomEvent(containerEl, 'scroll', draw);
        this.registerDomEvent(containerEl, 'pointercancel', (cancel) => {
            if (isSamePointer(cancel)) this.stop();
        });
        this.registerDomEvent(containerEl, 'pointerup', (up) => {
            if (!isSamePointer(up)) return;
            last = up;
            draw();
            const box = boxEl.getBoundingClientRect();
            const place = box.width < MIN_DRAG || box.height < MIN_DRAG ? null : this.getPlace(box);
            if (!place) return this.stop();

            // Keep the box until a color is picked
            this.boxEl = null;
            this.stop();
            // After the click that follows, which would close the menu
            containerEl.win.setTimeout(() => this.onSelect({ place, boxEl, end: { x: up.clientX, y: up.clientY } }));
        });
    }

    /** The parts of the pages that are under a box on the screen. */
    private getPlace(box: DOMRect): Place | null {
        const parts: Part[] = [];
        for (const pageEl of Array.from(this.containerEl.querySelectorAll<HTMLElement>('.page[data-page-number]'))) {
            const page = Number(pageEl.dataset.pageNumber);
            const pageView = this.child.getPage(page);
            const outer = pageEl.getBoundingClientRect();
            if (!pageView?.viewport || outer.bottom < box.top || outer.top > box.bottom) continue;

            // Differs from 1 only while the page is scaled with a CSS transform
            const scale = outer.width / pageEl.offsetWidth || 1;
            const x = (clientX: number) => Math.clamp((clientX - outer.left) / scale - pageEl.clientLeft, 0, pageEl.clientWidth);
            const y = (clientY: number) => Math.clamp((clientY - outer.top) / scale - pageEl.clientTop, 0, pageEl.clientHeight);
            const start = { x: x(box.left), y: y(box.top) };
            const end = { x: x(box.right), y: y(box.bottom) };
            // Only the edge of this page
            if (end.x - start.x < MIN_DRAG || end.y - start.y < MIN_DRAG) continue;
            parts.push({ page, rect: toPDFRect(pageView, pageEl, start, end) });
        }
        return toPlace(parts);
    }
}

/** A position in the scrolled content of an element. */
function toContentPoint(el: HTMLElement, evt: PointerEvent): Point {
    const box = el.getBoundingClientRect();
    return {
        x: Math.clamp(evt.clientX - box.left, 0, el.clientWidth) + el.scrollLeft,
        y: Math.clamp(evt.clientY - box.top, 0, el.clientHeight) + el.scrollTop,
    };
}

function toPDFRect({ viewport }: PDFPageView, pageEl: HTMLElement, start: Point, end: Point): Rect {
    const ratioX = viewport.width / pageEl.clientWidth;
    const ratioY = viewport.height / pageEl.clientHeight;
    return window.pdfjsLib.Util.normalizeRect([start, end].flatMap(({ x, y }) => viewport.convertToPdfPoint(x * ratioX, y * ratioY).map(Math.round)));
}
