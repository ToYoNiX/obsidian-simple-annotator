import { App, Component, TFile, debounce, getLinkpath, parseLinktext } from 'obsidian';

import { Annotation, LinkRef, Part, Rect, annotationKey, getParts, parseAnnotation } from './annotation-link';
import { toRgb } from './color';
import { getSelectionRects, isInside } from './geometry';
import { PDFPageView, PDFViewerChild } from './internals';

/** An annotated place in a PDF, with the links to it in the book note. */
export interface Highlight {
    annotation: Annotation;
    color: string | null;
    links: (LinkRef & { note: TFile, line: number, hasColor: boolean })[];
}

/** Finds the annotations of a PDF in its book note, the only place where they are stored. */
export function findHighlights({ metadataCache }: App, pdf: TFile, bookNotes: TFile[]): Map<string, Highlight> {
    const highlights = new Map<string, Highlight>();

    for (const note of bookNotes) {
        const cache = metadataCache.getFileCache(note);
        if (!cache) continue;

        for (const link of [...cache.links ?? [], ...cache.embeds ?? []]) {
            const { subpath } = parseLinktext(link.link);
            const annotation = parseAnnotation(subpath);
            if (!annotation || metadataCache.getFirstLinkpathDest(getLinkpath(link.link), note.path) !== pdf) continue;

            const key = annotationKey(annotation);
            const highlight = highlights.get(key) ?? { annotation, color: null, links: [] };
            highlight.color ??= toRgb(annotation.color);
            const { offset, line } = link.position.start;
            highlight.links.push({ note, line, offset, original: link.original, hasColor: annotation.color !== null });
            highlights.set(key, highlight);
        }
    }
    return highlights;
}

/** Draws the highlights of the PDF that is open in a viewer. */
export class HighlightLayer extends Component {
    private file: TFile | null = null;
    private highlights = new Map<string, Highlight>();
    private drawn = new Map<HTMLElement, { highlight: Highlight, page: number }>();
    private rects = new Map<string, Rect[]>();

    constructor(private app: App, private child: PDFViewerChild, private findBookNotes: (pdf: TFile) => TFile[]) {
        super();
    }

    onload() {
        const { eventBus } = this.child.pdfViewer!;
        // Obsidian can render a page again after its text layer is ready, so either event redraws everything that can be drawn
        const onRendered = ({ pageNumber }: { pageNumber: number }) => {
            if (this.child.file !== this.file) this.update();
            else this.drawPage(pageNumber);
        };
        for (const event of ['pagerendered', 'textlayerrendered']) {
            eventBus.on(event, onRendered);
            this.register(() => eventBus.off(event, onRendered));
        }

        const update = debounce(() => this.update(), 50);
        this.registerEvent(this.app.metadataCache.on('resolve', update));
        this.registerEvent(this.app.metadataCache.on('deleted', update));
        this.registerEvent(this.app.vault.on('rename', update));
        this.register(() => update.cancel());
        this.update();
    }

    onunload() {
        for (const el of this.drawn.keys()) el.remove();
        this.drawn.clear();
    }

    update() {
        if (this.child.file !== this.file) {
            this.file = this.child.file;
            this.rects.clear();
        }
        this.highlights = this.file ? findHighlights(this.app, this.file, this.findBookNotes(this.file)) : new Map<string, Highlight>();
        for (let page = 1; page <= (this.child.pdfViewer?.pagesCount ?? 0); page++) this.drawPage(page);
    }

    getAt(x: number, y: number): Highlight | null {
        for (const [el, { highlight }] of this.drawn) {
            if (isInside(el.getBoundingClientRect(), x, y)) return highlight;
        }
        return null;
    }

    private drawPage(page: number) {
        for (const [el, drawn] of this.drawn) {
            if (drawn.page !== page) continue;
            el.remove();
            this.drawn.delete(el);
        }
        for (const highlight of this.highlights.values()) {
            for (const part of getParts(highlight.annotation)) {
                if (part.page !== page) continue;
                for (const el of this.draw(part, 'rect' in part ? 'mod-region' : 'mod-text')) {
                    if (highlight.color) el.style.setProperty('--simple-annotator-color', `rgb(${highlight.color})`);
                    this.drawn.set(el, { highlight, page });
                }
            }
        }
    }

    /** Returns nothing if the page isn't rendered yet. */
    private draw(part: Part, cls: string): HTMLElement[] {
        const pageView = this.child.getPage(part.page);
        if (!pageView?.pdfPage || !pageView.div.dataset.loaded) return [];

        const key = annotationKey(part);
        let rects = this.rects.get(key);
        if (!rects) {
            const textLayer = pageView.textLayer?.textLayer;
            if ('rect' in part) rects = [part.rect];
            else if (textLayer?.textDivs?.length) rects = getSelectionRects(textLayer, part.selection);
            else return [];
            this.rects.set(key, rects);
        }
        return rects.map((rect) => placeRect(pageView, rect, cls));
    }

    /** Scrolls to the start of an annotation and points it out for a moment. */
    async reveal(annotation: Annotation) {
        const win = this.child.pdfViewer?.dom?.viewerContainerEl.win ?? window;
        const [first, ...next] = getParts(annotation);
        let isScrolled = false;
        for (let attempt = 0; attempt < 100 && !this.child.unloaded; attempt++) {
            const els = this.draw(first, 'mod-flash');
            if (els.length) {
                els[0].scrollIntoView({ block: 'center' });
                els.push(...next.flatMap((part) => this.draw(part, 'mod-flash')));
                win.setTimeout(() => els.forEach((el) => el.remove()), 1500);
                return;
            }
            const pages = this.child.pdfViewer?.pdfViewer;
            if (!isScrolled && pages && pages.pagesCount >= first.page) {
                pages.scrollPageIntoView({ pageNumber: first.page });
                isScrolled = true;
            }
            await new Promise((resolve) => win.setTimeout(resolve, 50));
        }
    }
}

function placeRect(pageView: PDFPageView, rect: Rect, cls: string): HTMLElement {
    const layerEl = pageView.div.querySelector<HTMLElement>('.simple-annotator-layer')
        ?? pageView.div.createDiv('simple-annotator-layer', (el) => window.pdfjsLib.setLayerDimensions(el, pageView.viewport));
    const [pageLeft, pageBottom, pageRight, pageTop] = pageView.pdfPage.view;
    const [left, bottom, right, top] = window.pdfjsLib.Util.normalizeRect(rect);
    const width = pageRight - pageLeft;
    const height = pageTop - pageBottom;

    const el = layerEl.createDiv(`simple-annotator-highlight ${cls}`);
    el.setCssStyles({
        left: `${100 * (left - pageLeft) / width}%`,
        top: `${100 * (pageTop - top) / height}%`,
        width: `${100 * (right - left) / width}%`,
        height: `${100 * (top - bottom) / height}%`,
    });
    return el;
}
