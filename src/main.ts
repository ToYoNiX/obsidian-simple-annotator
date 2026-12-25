import { Notice, Platform, Plugin, TFile, loadPdfJs } from 'obsidian';

import { Annotation, parseAnnotation } from './annotation-link';
import { toRgb } from './color';
import { PDFView } from './internals';
import { Notes } from './notes';
import { wrapOpenLinkText } from './open-link';
import { PDFViewer, isSupported } from './pdf-viewer';
import { RegionEmbed } from './region-embed';
import { DEFAULT_SETTINGS, Settings, SettingTab, cleanSettings } from './settings';

export default class SimpleAnnotator extends Plugin {
    settings: Settings = DEFAULT_SETTINGS;
    notes = new Notes(this);
    private viewers: PDFViewer[] = [];
    private hasWarned = false;

    async onload() {
        this.settings = cleanSettings(await this.loadData() as Partial<Settings> | null);
        await loadPdfJs();

        this.addSettingTab(new SettingTab(this));
        this.addCommands();
        this.registerMarkdownPostProcessor((el) => this.colorCallouts(el));
        this.registerRegionEmbeds();
        wrapOpenLinkText(this);

        const { workspace } = this.app;
        workspace.onLayoutReady(() => {
            this.updateViewers();
            for (const event of ['layout-change', 'active-leaf-change', 'file-open'] as const) {
                this.registerEvent(workspace.on(event as 'layout-change', () => this.updateViewers()));
            }
        });
    }

    async saveSettings() {
        await this.saveData(this.settings);
        for (const { highlights } of this.viewers) highlights.update();
    }

    /** Adds annotating to the PDFs that have been opened, and removes it from those that have been closed. */
    private updateViewers() {
        for (const viewer of this.viewers.filter(({ child }) => child.unloaded || !child.pdfViewer)) this.removeChild(viewer);
        for (const leaf of this.app.workspace.getLeavesOfType('pdf')) {
            // Undefined for a tab that hasn't been loaded yet
            (leaf.view as Partial<PDFView>).viewer?.then((child) => {
                if (child.unloaded || this.viewers.some((viewer) => viewer.child === child)) return;
                if (!isSupported(child)) return this.warnUnsupported();
                const viewer = this.addChild(new PDFViewer(this, child));
                this.viewers.push(viewer);
                viewer.register(() => this.viewers.remove(viewer));
            });
        }
    }

    private warnUnsupported() {
        if (this.hasWarned) return;
        this.hasWarned = true;
        new Notice(`${this.manifest.name} doesn't work with the PDF viewer of this version of Obsidian. Your annotations are safe in your notes. Check for an update of the plugin.`, 0);
    }

    private getActiveViewer(): PDFViewer | null {
        const view = this.app.workspace.getMostRecentLeaf()?.view as Partial<PDFView> | undefined;
        return this.viewers.find(({ containerEl }) => view?.containerEl?.contains(containerEl)) ?? null;
    }

    /** Shows an annotation in the tab where the PDF is open. */
    async reveal(file: TFile, annotation: Annotation) {
        for (let attempt = 0; attempt < 100; attempt++) {
            this.updateViewers();
            const viewer = this.viewers.find((viewer) => viewer.file === file && viewer.containerEl.isShown());
            if (viewer) return viewer.highlights.reveal(annotation);
            await new Promise((resolve) => window.setTimeout(resolve, 50));
        }
    }

    async openNote(note: TFile, line?: number) {
        const { workspace } = this.app;
        const leaf = workspace.getLeavesOfType('markdown').find((leaf) => leaf.getViewState().state?.file === note.path)
            ?? workspace.getLeaf(Platform.isPhone ? 'tab' : 'split');
        await leaf.openFile(note, line === undefined ? {} : { eState: { line } });
        await workspace.revealLeaf(leaf);
    }

    private addCommands() {
        const addViewerCommand = (id: string, name: string, icon: string, isAvailable: (viewer: PDFViewer) => boolean, run: (viewer: PDFViewer) => void) => this.addCommand({
            id, name, icon,
            checkCallback: (checking) => {
                const viewer = this.getActiveViewer();
                if (!viewer?.file || !isAvailable(viewer)) return false;
                if (!checking) run(viewer);
                return true;
            },
        });
        addViewerCommand('annotate-selection', 'Annotate selection', 'lucide-highlighter', (viewer) => viewer.hasSelection(), (viewer) => viewer.showSelectionMenuAtSelection());
        addViewerCommand('annotate-region', 'Annotate region', 'lucide-crop', () => true, (viewer) => viewer.annotateRegion());
        addViewerCommand('open-book-note', 'Open the note of this PDF', 'lucide-file-text', () => true, (viewer) => {
            const note = this.notes.getBookNote(viewer.file!);
            if (note) this.openNote(note).catch(console.error);
        });
    }

    /** Gives a `[!PDF|color]` callout the color of its highlight. */
    private colorCallouts(el: HTMLElement) {
        for (const calloutEl of el.findAll('.callout[data-callout="pdf"]')) {
            const rgb = toRgb(calloutEl.dataset.calloutMetadata);
            if (rgb) calloutEl.style.setProperty('--callout-color', `rgb(${rgb})`);
        }
    }

    /** Shows an embedded region of a page as an image. Other PDF embeds are left to Obsidian. */
    private registerRegionEmbeds() {
        const registry = this.app.embedRegistry;
        const createPDFEmbed = registry?.embedByExtension?.pdf;
        if (!registry || !createPDFEmbed) return;

        registry.unregisterExtension('pdf');
        registry.registerExtension('pdf', (context, file, subpath) => {
            const annotation = parseAnnotation(subpath);
            return annotation && 'rect' in annotation
                ? new RegionEmbed(this.app, context.containerEl, file, annotation)
                : createPDFEmbed(context, file, subpath);
        });
        this.register(() => {
            registry.unregisterExtension('pdf');
            registry.registerExtension('pdf', createPDFEmbed);
        });
    }
}
