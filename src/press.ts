/** What a long press or a right click in a PDF does, depending on what is under it. */

/** The longest system setting for a long press is 1.5 seconds. */
const MAX_LONG_PRESS_MS = 2000;

export type PressTarget = 'selection' | 'highlight' | 'text' | 'blank';

type PressAction =
    /** Leave everything as it is. */
    | 'nothing'
    /** Leave the word that the system has just selected, so that the handles can be adjusted. */
    | 'select'
    /** Only put back the selection from before the press. */
    | 'keep-selection'
    | 'selection-menu'
    | 'highlight-menu'
    | 'region-menu';

export function longPressAction(press: {
    /** How long the finger has been down, or null if no finger is: Android also asks for a menu when a selection handle is let go. */
    fingerDownMs: number | null;
    hadSelection: boolean;
    on: PressTarget;
}): PressAction {
    if (press.fingerDownMs === null || press.fingerDownMs > MAX_LONG_PRESS_MS) return 'nothing';
    switch (press.on) {
        case 'selection': return 'selection-menu';
        case 'highlight': return 'highlight-menu';
        case 'text': return 'select';
        case 'blank': return press.hadSelection ? 'keep-selection' : 'region-menu';
    }
}

export function rightClickAction(click: { hasSelection: boolean, onHighlight: boolean }): PressAction {
    if (click.hasSelection) return 'selection-menu';
    return click.onHighlight ? 'highlight-menu' : 'region-menu';
}
