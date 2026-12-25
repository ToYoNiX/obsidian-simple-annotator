/**
 * Pure helpers for inserting an annotation block under a heading of a markdown note.
 * No imports from "obsidian" here, so that it can be tested in isolation.
 */

const HEADING_REGEX = /^(#{1,6})[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/;
const FENCE_REGEX = /^[ \t]{0,3}(`{3,}|~{3,})/;

function parseHeadingSetting(heading: string): { level: number, text: string } {
    heading = heading.trim();
    const match = heading.match(HEADING_REGEX);
    if (match) return { level: match[1].length, text: match[2].trim() };
    return { level: 2, text: heading.replace(/^#+/, '').trim() };
}

export function normalizeHeadingSetting(heading: string) {
    const { level, text } = parseHeadingSetting(heading);
    return '#'.repeat(level) + ' ' + text;
}

/** Returns the index of the first body line, i.e. the line right after the YAML frontmatter (0 if there is none). */
function getBodyStartLine(lines: string[]) {
    if (lines[0]?.trimEnd() !== '---') return 0;
    for (let i = 1; i < lines.length; i++) {
        const line = lines[i].trimEnd();
        if (line === '---' || line === '...') return i + 1;
    }
    return 0;
}

/** Returns the heading level of each line (0 for non-heading lines), ignoring lines inside code blocks and the frontmatter. */
function getHeadingLevels(lines: string[]) {
    const levels: { level: number, text: string }[] = lines.map(() => ({ level: 0, text: '' }));
    let fence: string | null = null;
    for (let i = getBodyStartLine(lines); i < lines.length; i++) {
        const line = lines[i];
        const fenceMatch = line.match(FENCE_REGEX);
        if (fenceMatch) {
            const marker = fenceMatch[1];
            if (fence === null) fence = marker;
            else if (marker[0] === fence[0] && marker.length >= fence.length) fence = null;
            continue;
        }
        if (fence !== null) continue;
        const match = line.match(HEADING_REGEX);
        if (match) levels[i] = { level: match[1].length, text: match[2].trim() };
    }
    return levels;
}

function findSection(lines: string[], heading: string): { headingLine: number, endLine: number } | null {
    const { level, text } = parseHeadingSetting(heading);
    const levels = getHeadingLevels(lines);
    const target = text.toLowerCase();

    const headingLine = levels.findIndex((h) => h.level === level && h.text.toLowerCase() === target);
    if (headingLine === -1) return null;

    let endLine = lines.length;
    for (let i = headingLine + 1; i < lines.length; i++) {
        if (levels[i].level && levels[i].level <= level) {
            endLine = i;
            break;
        }
    }
    return { headingLine, endLine };
}

const isBlank = (line: string | undefined) => line === undefined || line.trim() === '';

/**
 * Appends `block` to the end of the section under `heading`, keeping a blank line between blocks
 * (adjacent callouts would merge otherwise). If the heading is missing, it is created at the end of the note.
 */
export function insertUnderHeading(data: string, block: string, heading: string): string {
    const blockLines = block.replace(/\r\n/g, '\n').replace(/\s+$/, '').split('\n');
    const lines = data.split('\n');
    const section = findSection(lines, heading);

    if (!section) {
        // Only append, never touch the existing content
        let prefix = data;
        if (prefix && !prefix.endsWith('\n')) prefix += '\n';
        if (prefix.trim() && !prefix.endsWith('\n\n')) prefix += '\n';
        return prefix + normalizeHeadingSetting(heading) + '\n' + blockLines.join('\n') + '\n';
    }

    const { headingLine, endLine } = section;

    // Right after the last non-blank line of the section
    let index = endLine;
    while (index > headingLine + 1 && isBlank(lines[index - 1])) index--;

    const before = index > headingLine + 1 ? [''] : [];
    const after = isBlank(lines[index]) ? [] : [''];
    lines.splice(index, 0, ...before, ...blockLines, ...after);
    return lines.join('\n');
}

/** The smallest single replacement that turns `oldData` into `newData`. */
export function diffReplace(oldData: string, newData: string): { from: number, to: number, text: string } {
    const max = Math.min(oldData.length, newData.length);
    let start = 0;
    while (start < max && oldData[start] === newData[start]) start++;
    let end = 0;
    while (end < max - start && oldData[oldData.length - 1 - end] === newData[newData.length - 1 - end]) end++;
    return { from: start, to: oldData.length - end, text: newData.slice(start, newData.length - end) };
}
