import { Component, Platform, TFile } from 'obsidian';

import { Annotation } from './annotation-link';
import { MenuPlace, showColorMenu, showRegionMenu } from './color-menu';
import { isInside } from './geometry';
import { Highlight, HighlightLayer } from './highlights';
import { PDFViewerChild } from './internals';
import type SimpleAnnotator from './main';
import { getPassage } from './passage';
import { PressTarget, longPressAction, rightClickAction } from './press';
import { RegionSelector } from './region-select';

/** Whether this version of Obsidian still has everything that is used from its PDF viewer. */
export function isSupported(child: PDFViewerChild): boolean {
    const viewer = child.pdfViewer;
    return typeof child.getPage === 'function'
        && typeof viewer?.eventBus?.on === 'function'
        && typeof viewer.eventBus.off === 'function'
        && typeof viewer.dom?.viewerContainerEl?.addEventListener === 'function';
}

/**
 * Adds annotating to a PDF that is open in a tab. It only listens to Obsidian's viewer and draws on its pages:
 * nothing in the viewer is replaced.
 */
export class PDFViewer extends Component {
    readonly highlights: HighlightLayer;
    readonly containerEl: HTMLElement;
    private regionSelector: RegionSelector | null = null;

    /** The last finger, pen or mouse button that went down, and the selection before a long press changed it. */
    private pointer: { isDown: boolean, time: number, touch: boolean, selection: Range | null } | null = null;

    constructor(private plugin: SimpleAnnotator, readonly child: PDFViewerChild) {
        super();
        this.containerEl = child.pdfViewer!.dom!.viewerContainerEl;
        this.highlights = this.addChild(new HighlightLayer(plugin.app, child, (pdf) => plugin.notes.findBookNotes(pdf)));
    }

    get file(): TFile | null {
        return this.child.file;
    }

    onload() {
        const { containerEl } = this;
        const capture = { capture: true };

        this.registerDomEvent(containerEl, 'pointerdown', (evt) => {
            const selection = this.selection;
            this.pointer = {
                isDown: true,
                time: Date.now(),
                // The button on the side of a pen is a right click
                touch: evt.pointerType !== 'mouse' && evt.button === 0,
                selection: selection?.rangeCount && !selection.isCollapsed ? selection.getRangeAt(0).cloneRange() : null,
            };
        }, capture);
        for (const type of ['pointerup', 'pointercancel'] as const) {
            this.registerDomEvent(containerEl, type, () => {
                if (this.pointer) this.pointer.isDown = false;
            }, capture);
        }
        // On Android, a long press on the selection would start dragging the text, which cancels the press
        this.registerDomEvent(containerEl, 'dragstart', (evt) => {
            if (this.pointer?.isDown && this.isTouch) evt.preventDefault();
        });
        // Capture, so that it comes before Obsidian's own menu
        this.registerDomEvent(containerEl, 'contextmenu', (evt) => this.onContextMenu(evt), capture);
        this.registerDomEvent(containerEl, 'dblclick', (evt) => {
            const link = this.highlights.getAt(evt.clientX, evt.clientY)?.links[0];
            if (link) return this.plugin.openNote(link.note, link.line);
        });
    }

    private get selection() {
        return this.containerEl.doc.getSelection();
    }

    private get isTouch() {
        return this.pointer?.touch ?? Platform.isMobile;
    }

    private onContextMenu(evt: MouseEvent) {
        // For a finger, this also keeps Android's own Copy/Share bar away
        evt.preventDefault();
        evt.stopImmediatePropagation();

        const highlight = this.highlights.getAt(evt.clientX, evt.clientY);
        const action = this.isTouch
            ? this.getLongPressAction(evt, highlight)
            : rightClickAction({ hasSelection: this.hasSelection(), onHighlight: !!highlight });
        if (action === 'nothing' || action === 'select') return;

        // A long press has replaced the selection with the word under the finger, or with the nearest text
        if (this.isTouch) this.setSelection(this.pointer?.selection ?? null);

        const place = { x: evt.clientX, y: evt.clientY, doc: evt.doc, touch: this.isTouch };
        if (action === 'selection-menu') this.showSelectionMenu(place);
        else if (action === 'highlight-menu' && highlight) this.showHighlightMenu(place, highlight);
        else if (action === 'region-menu') showRegionMenu(place, () => this.annotateRegion());
    }

    private getLongPressAction(evt: MouseEvent, highlight: Highlight | null) {
        const { clientX: x, clientY: y } = evt;
        const pointer = this.pointer;
        // A fingertip isn't precise
        const isOnSelection = Array.from(pointer?.selection?.getClientRects() ?? []).some((box) => isInside(box, x, y, 6));

        let on: PressTarget = 'blank';
        if (isOnSelection) on = 'selection';
        else if (highlight) on = 'highlight';
        else if (evt.doc.elementsFromPoint(x, y).some((el) => el.closest('.textLayerNode'))) on = 'text';

        return longPressAction({
            fingerDownMs: pointer?.isDown ? Date.now() - pointer.time : null,
            hadSelection: !!pointer?.selection,
            on,
        });
    }

    private setSelection(range: Range | null) {
        this.selection?.removeAllRanges();
        if (range) this.selection?.addRange(range);
    }

    showSelectionMenu(place: MenuPlace) {
        const passage = getPassage(this.selection, this.containerEl);
        const file = this.file;
        if (!passage || !file) return;

        const { text, place: annotated } = passage;
        showColorMenu(place, {
            colors: this.plugin.settings.colors,
            text,
            onPick: annotated ? (color) => {
                this.setSelection(null);
                return this.annotate(file, { ...annotated, color: null }, text, color);
            } : undefined,
        });
    }

    /** For the command: opens the menu at the end of the selection. */
    showSelectionMenuAtSelection() {
        const box = this.selection?.rangeCount ? Array.from(this.selection.getRangeAt(0).getClientRects()).last() : null;
        if (box) this.showSelectionMenu({ x: box.right, y: box.bottom, doc: this.containerEl.doc, touch: this.isTouch });
    }

    hasSelection(): boolean {
        return !!getPassage(this.selection, this.containerEl);
    }

    private showHighlightMenu(place: MenuPlace, highlight: Highlight) {
        showColorMenu(place, {
            colors: this.plugin.settings.colors,
            onPick: (color) => this.plugin.notes.recolor(highlight, color),
            onDelete: () => this.plugin.notes.delete(highlight),
        });
    }

    /** Lets the user drag a box over the pages, and then pick its color. */
    annotateRegion() {
        const file = this.file;
        if (!file || this.regionSelector) return;
        const selector = new RegionSelector(this.child, this.containerEl, (region) => {
            showColorMenu({ ...region.end, doc: this.containerEl.doc, touch: this.isTouch }, {
                colors: this.plugin.settings.colors,
                onPick: (color) => this.annotate(file, { ...region.place, color: null }, null, color),
                onHide: () => region.boxEl.remove(),
            });
        });
        selector.register(() => this.regionSelector = null);
        selector.stop = () => this.removeChild(selector);
        this.regionSelector = selector;
        this.addChild(selector);
    }

    private annotate(file: TFile, annotation: Annotation, text: string | null, color: string) {
        const pageLabel = this.child.getPage(annotation.page)?.pageLabel ?? String(annotation.page);
        return this.plugin.notes.annotate({ file, annotation, pageLabel, text, color });
    }
}
