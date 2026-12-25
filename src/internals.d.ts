/**
 * The parts of Obsidian's PDF viewer that this plugin reads. None of this is public API, so an Obsidian update
 * can change it: everything here is checked by `isSupported` in pdf-viewer.ts before it is used.
 */
import { Component, FileView, TFile } from 'obsidian';
import { PDFPageProxy, PageViewport } from 'pdfjs-dist';
import { Rect } from './annotation-link';

declare global {
    interface Window {
        pdfjsLib: Omit<typeof import('pdfjs-dist'), 'Util' | 'normalizeUnicode'> & { Util: { normalizeRect(rect: number[]): Rect }, normalizeUnicode(text: string): string };
        pdfjsViewer: { removeNullCharacters(text: string): string };
    }
}

interface PDFView extends FileView {
    viewer: {
        /** Calls back once the viewer is ready. */
        then(callback: (child: PDFViewerChild) => void): void;
    };
}

interface PDFViewerChild {
    file: TFile | null;
    unloaded: boolean;
    pdfViewer: {
        dom: { viewerContainerEl: HTMLElement } | null;
        eventBus: EventBus;
        pagesCount: number;
        pdfViewer: { pagesCount: number, scrollPageIntoView(options: { pageNumber: number }): void } | null;
    } | null;
    getPage(page: number): PDFPageView | undefined;
}

interface EventBus {
    on(name: string, callback: (event: { pageNumber: number }) => void): void;
    off(name: string, callback: (event: { pageNumber: number }) => void): void;
}

interface PDFPageView {
    pageLabel: string | null;
    pdfPage: PDFPageProxy;
    viewport: PageViewport;
    div: HTMLElement;
    textLayer: { textLayer: TextLayer | null } | null;
}

interface TextLayer {
    textDivs: HTMLElement[];
    textContentItems: TextItem[];
}

interface TextItem {
    str: string;
    /** Only in Obsidian's build of PDF.js. */
    chars?: { c: string, r: Rect }[];
    width: number;
    height: number;
    transform: number[];
}

interface EmbedContext {
    containerEl: HTMLElement;
}

interface Embed extends Component {
    loadFile(): Promise<void>;
}

type EmbedCreator = (context: EmbedContext, file: TFile, subpath: string) => Embed;

declare module 'obsidian' {
    interface App {
        embedRegistry?: {
            embedByExtension: Record<string, EmbedCreator>;
            registerExtension(extension: string, creator: EmbedCreator): void;
            unregisterExtension(extension: string): void;
        };
    }
}
