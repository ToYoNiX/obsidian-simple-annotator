import { App, Component, TFile } from 'obsidian';
import { PDFDocumentProxy } from 'pdfjs-dist';

import { Place, getParts } from './annotation-link';
import { Embed } from './internals';

/** Longest side of a rendered region in pixels; keeps big crops from using too much memory. */
const MAX_SIZE = 2048;
/** Zoom range of the rendering: at least 2x so text stays sharp, at most 4x for small regions. */
const MIN_SCALE = 2;
const MAX_SCALE = 4;
/** Longest side of the image of a region over many pages. Android can't draw much bigger ones. */
const MAX_TOTAL_SIZE = 8192;
/** Between two pages, in PDF units. */
const PAGE_GAP = 8;
/** Keep a PDF open this long after its last embed finished, so the other embeds of a note reuse it. */
const KEEP_OPEN_MS = 30_000;

/** The PDFs currently loaded for region embeds, by path. */
const openDocuments = new Map<string, { promise: Promise<PDFDocumentProxy>, users: number, timer?: number }>();

async function withDocument<T>(app: App, file: TFile, callback: (doc: PDFDocumentProxy) => Promise<T>): Promise<T> {
    let entry = openDocuments.get(file.path);
    if (!entry) {
        const promise = app.vault.readBinary(file).then((data) => window.pdfjsLib.getDocument({
            data,
            cMapPacked: true,
            cMapUrl: '/lib/pdfjs/cmaps/',
            standardFontDataUrl: '/lib/pdfjs/standard_fonts/',
        }).promise);
        entry = { promise, users: 0 };
        openDocuments.set(file.path, entry);
        // Don't keep a failed load around
        promise.catch(() => openDocuments.delete(file.path));
    }

    entry.users++;
    window.clearTimeout(entry.timer);
    try {
        return await callback(await entry.promise);
    } finally {
        if (--entry.users === 0) {
            entry.timer = window.setTimeout(() => {
                if (openDocuments.get(file.path) === entry) openDocuments.delete(file.path);
                entry.promise.then((doc) => doc.destroy()).catch(console.error);
            }, KEEP_OPEN_MS);
        }
    }
}

/** Renders a region to a PNG data URL. Its pages are below each other with a black bar in between, like in a screenshot. */
async function renderRegion(app: App, file: TFile, place: Place): Promise<string> {
    const parts = getParts(place).flatMap((part) => 'rect' in part ? [part] : []);
    return withDocument(app, file, async (doc) => {
        const pages = await Promise.all(parts.map(({ page }) => doc.getPage(page)));

        const measure = (scale: number) => {
            let bottom = 0;
            const boxes = parts.map(({ rect }, i) => {
                const viewport = pages[i].getViewport({ scale });
                const [x, y, right, end] = window.pdfjsLib.Util.normalizeRect(viewport.convertToViewportRectangle(rect).map(Number));
                const box = {
                    x, y,
                    width: Math.max(1, Math.round(right - x)),
                    height: Math.max(1, Math.round(end - y)),
                    // The viewer centers pages of different widths
                    left: x - viewport.width / 2,
                    top: bottom,
                };
                bottom += box.height + Math.round(PAGE_GAP * scale);
                return box;
            });
            const left = Math.min(...boxes.map((box) => box.left));
            return {
                boxes: boxes.map((box) => ({ ...box, left: Math.round(box.left - left) })),
                width: Math.max(...boxes.map((box) => Math.round(box.left - left) + box.width)),
                height: bottom - Math.round(PAGE_GAP * scale),
            };
        };
        const unscaled = measure(1);
        const size = Math.max(unscaled.width, unscaled.height);
        const scale = Math.min(Math.max(MIN_SCALE, Math.min(MAX_SIZE / size, MAX_SCALE)), MAX_TOTAL_SIZE / size);
        const { boxes, width, height } = measure(scale);

        const canvas = createEl('canvas', { attr: { width, height } });
        const context = canvas.getContext('2d')!;
        context.fillStyle = 'black';
        context.fillRect(0, 0, width, height);
        for (const [i, box] of boxes.entries()) {
            // PDF.js clears the whole canvas that it draws on
            const pageCanvas = createEl('canvas', { attr: { width: box.width, height: box.height } });
            // Shift the viewport so that the region starts at the canvas origin; this also handles rotated pages
            const viewport = pages[i].getViewport({ scale, offsetX: -box.x, offsetY: -box.y });
            await pages[i].render({ canvas: pageCanvas, canvasContext: pageCanvas.getContext('2d')!, viewport }).promise;
            context.drawImage(pageCanvas, box.left, box.top);
            pages[i].cleanup();
        }
        return canvas.toDataURL('image/png');
    });
}

/** Shows `![[Book.pdf#page=3&rect=...]]` as an image of that part of the page. Nothing is saved in the vault. */
export class RegionEmbed extends Component implements Embed {
    constructor(private app: App, private containerEl: HTMLElement, private file: TFile, private place: Place) {
        super();
        containerEl.addClass('simple-annotator-region-embed');
    }

    async loadFile() {
        const { app, containerEl, file, place } = this;
        try {
            const src = await renderRegion(app, file, place);
            containerEl.empty();
            containerEl.createEl('img', { attr: { src, alt: `${file.basename}, p.${place.page}` } });
        } catch (error) {
            console.error(error);
            containerEl.setText(`Couldn't show page ${place.page} of "${file.name}".`);
        }
    }
}
