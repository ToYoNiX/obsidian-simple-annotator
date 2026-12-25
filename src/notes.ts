import { App, MarkdownView, Notice, TFile, getLinkpath, parseLinktext } from 'obsidian';

import { Annotation, annotationKey, extractLinks, parseAnnotation, recolor, removeBlock } from './annotation-link';
import { hexToRgb } from './color';
import { Highlight, findHighlights } from './highlights';
import { diffReplace, insertUnderHeading } from './insert-under-heading';
import type SimpleAnnotator from './main';
import { renderTemplate } from './template';

interface NewAnnotation {
    file: TFile;
    annotation: Annotation;
    pageLabel: string;
    /** Null for a region, which is shown as an image instead. */
    text: string | null;
    /** `#rrggbb` */
    color: string;
}

/** Reads and writes the annotations in the notes. */
export class Notes {
    private app: App;

    constructor(private plugin: SimpleAnnotator) {
        this.app = plugin.app;
    }

    /** The notes that link a PDF in the property. There should be only one: the note of that book. */
    findBookNotes(pdf: TFile): TFile[] {
        return this.app.vault.getMarkdownFiles().filter((note) => this.linksInProperty(note, pdf))
            .sort((a, b) => a.path.localeCompare(b.path));
    }

    /** Returns the book note, or says why there isn't one. */
    getBookNote(pdf: TFile, hint = ''): TFile | null {
        const notes = this.findBookNotes(pdf);
        if (notes.length === 1) return notes[0];
        this.notify(notes.length
            ? `More than one note links "${pdf.name}" in "${this.property}": ${notes.map((note) => note.basename).join(', ')}. Keep the link in only one of them.${hint}`
            : `No note links "${pdf.name}" in its "${this.property}" property.${hint}`);
        return null;
    }

    private get property() {
        return this.plugin.settings.property;
    }

    private linksInProperty(note: TFile, pdf: TFile): boolean {
        const cache = this.app.metadataCache.getFileCache(note);
        if (!cache?.frontmatter) return false;
        const property = this.property.toLowerCase();
        const isPDF = (link: string) => this.app.metadataCache.getFirstLinkpathDest(getLinkpath(link), note.path) === pdf;

        // The keys of a list are `up.0`, `up.1`, ...
        if (cache.frontmatterLinks?.some(({ key, link }) => key.toLowerCase().replace(/\.\d+$/, '') === property && isPDF(link))) return true;
        // A plain path, e.g. `up: Books/Book.pdf`
        return Object.entries(cache.frontmatter).some(([key, value]) => key.toLowerCase() === property
            && [value].flat().some((path) => typeof path === 'string' && !path.includes('[[') && isPDF(path.trim())));
    }

    async annotate(source: NewAnnotation) {
        const { file, annotation } = source;
        const note = this.getBookNote(file, ' The annotation was copied instead.');
        if (!note) return navigator.clipboard.writeText(this.getBlock(source, ''));
        const key = annotationKey(annotation);
        if (findHighlights(this.app, file, [note]).has(key)) return this.notify('Already annotated.');

        await this.edit(note, (data) => {
            // Obsidian indexes a note a moment after it changes, so look in the text too
            const isDuplicate = extractLinks(data).some((link) => {
                const { path, subpath } = parseLinktext(link);
                const other = parseAnnotation(subpath);
                return other && annotationKey(other) === key && this.app.metadataCache.getFirstLinkpathDest(path, note.path) === file;
            });
            return isDuplicate ? data : insertUnderHeading(data, this.getBlock(source, note.path), this.plugin.settings.heading);
        });
    }

    private getBlock({ file, annotation, pageLabel, text, color }: NewAnnotation, notePath: string): string {
        const place = '#' + annotationKey(annotation);
        const rgb = hexToRgb(color) ?? '';
        const getLink = (subpath: string, alias?: string) => this.app.fileManager.generateMarkdownLink(file, notePath, subpath, alias).replace(/^!/, '');
        return renderTemplate(this.plugin.settings.template, {
            link: getLink(`${place}&color=${rgb}`),
            linkWithDisplay: getLink(`${place}&color=${rgb}`, `${file.basename}, p.${pageLabel}`),
            text: text ?? '!' + getLink(place),
            color: rgb,
            page: annotation.page,
            pageLabel,
        });
    }

    async recolor(highlight: Highlight, color: string) {
        const rgb = hexToRgb(color);
        if (!rgb) return;
        // If the annotation was copied, a link without a color doesn't decide the color of the highlight
        const colored = highlight.links.filter((link) => link.hasColor);
        for (const link of colored.length ? colored : highlight.links) {
            await this.editAnnotation(link.note, (data) => recolor(data, link, rgb));
        }
    }

    async delete({ links: [link] }: Highlight) {
        await this.editAnnotation(link.note, (data) => removeBlock(data, link));
    }

    private editAnnotation(note: TFile, change: (data: string) => string | null) {
        return this.edit(note, (data) => {
            const newData = change(data);
            if (newData === null) this.notify(`"${note.basename}" has just changed. Try again in a moment.`);
            return newData ?? data;
        });
    }

    /** Changes a note, through the editor if it is open in one, which keeps the undo history and text that isn't saved yet. */
    private async edit(note: TFile, change: (data: string) => string) {
        try {
            const view = this.app.workspace.getLeavesOfType('markdown')
                .map((leaf) => leaf.view)
                .find((view): view is MarkdownView => view instanceof MarkdownView && view.file === note && view.getMode() === 'source');
            if (!view) {
                await this.app.vault.process(note, change);
                return;
            }
            const { editor } = view;
            const oldData = editor.getValue();
            const newData = change(oldData);
            if (newData === oldData) return;
            const { from, to, text } = diffReplace(oldData, newData);
            editor.replaceRange(text, editor.offsetToPos(from), editor.offsetToPos(to));
            await view.save();
        } catch (error) {
            console.error(error);
            this.notify(`Couldn't change "${note.basename}": ${error instanceof Error ? error.message : String(error)}`);
        }
    }

    private notify(message: string) {
        new Notice(`${this.plugin.manifest.name}: ${message}`);
    }
}
