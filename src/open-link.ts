import { Workspace, WorkspaceLeaf, parseLinktext } from 'obsidian';

import { parseAnnotation } from './annotation-link';
import type SimpleAnnotator from './main';

/**
 * Opens a link to a PDF in the tab that already shows that PDF, and shows the annotation it points to.
 * This is the only function of Obsidian that the plugin wraps.
 */
export function wrapOpenLinkText(plugin: SimpleAnnotator) {
    const { workspace, metadataCache } = plugin.app;
    // Another plugin may have wrapped it already
    const wrapped = Object.getOwnPropertyDescriptor(workspace, 'openLinkText');
    const openWrapped = wrapped && workspace.openLinkText.bind(workspace);
    let isActive = true;

    const openLinkText: Workspace['openLinkText'] = async (...args) => {
        const [linktext, sourcePath, newLeaf] = args;
        const openNormally = () => openWrapped ? openWrapped(...args) : Workspace.prototype.openLinkText.apply(workspace, args);
        const { path, subpath } = parseLinktext(linktext);
        const file = metadataCache.getFirstLinkpathDest(path, sourcePath);
        if (!isActive || file?.extension !== 'pdf') return openNormally();

        const annotation = parseAnnotation(subpath);
        const leaf = newLeaf ? null : findLeaf(workspace, file.path);
        if (leaf) {
            // Read this first: revealing the tab can change the active one
            const isInSameGroup = leaf.parent === workspace.getMostRecentLeaf()?.parent;
            await workspace.revealLeaf(leaf);
            if (isInSameGroup) workspace.setActiveLeaf(leaf, { focus: true });
            if (!annotation && subpath) leaf.setEphemeralState({ subpath });
        } else {
            await openNormally();
        }
        if (annotation) await plugin.reveal(file, annotation);
    };

    workspace.openLinkText = openLinkText;
    plugin.register(() => {
        isActive = false;
        // If another plugin has wrapped ours since, it has to stay
        if (workspace.openLinkText !== openLinkText) return;
        if (wrapped) Object.defineProperty(workspace, 'openLinkText', wrapped);
        else delete (workspace as Partial<Workspace>).openLinkText;
    });
}

function findLeaf(workspace: Workspace, path: string): WorkspaceLeaf | undefined {
    // A tab that hasn't been loaded yet has no `view.file`, but it does have a state
    return workspace.getLeavesOfType('pdf').find((leaf) => leaf.getViewState().state?.file === path);
}
