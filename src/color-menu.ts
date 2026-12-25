import { Menu, setIcon } from 'obsidian';

import { isInside } from './geometry';

export interface MenuPlace {
    x: number;
    y: number;
    doc: Document;
    /** Opened with a finger: use bigger items. */
    touch: boolean;
}

function createMenu(touch: boolean): Menu {
    const menu = new Menu().setUseNativeMenu(false);
    if (touch) (menu as Menu & { dom?: HTMLElement }).dom?.addClass('simple-annotator-touch-menu');
    return menu;
}

/** The menu for a new annotation and for changing the color of an old one. */
export function showColorMenu(place: MenuPlace, options: {
    /** `#rrggbb` */
    colors: string[];
    /** Leave this out if a color can't be picked. */
    onPick?: (color: string) => Promise<void>;
    /** Adds a delete button. */
    onDelete?: () => Promise<void>;
    /** Adds "Copy text". */
    text?: string;
    onHide?: () => void;
}) {
    const { colors, onPick, onDelete, text, onHide } = options;
    const menu = createMenu(place.touch);
    let isPicked = false;

    const addButton = (rowEl: HTMLElement, cls: string, label: string, onClick: () => Promise<void>) => {
        const buttonEl = rowEl.createEl('button', { cls, attr: { 'aria-label': label } });
        const pick = (evt: Event) => {
            evt.stopPropagation();
            isPicked = true;
            menu.hide();
            onClick().catch(console.error);
        };
        // Not click: Chromium drops the click of a tap that comes right after a drag, e.g. of a region
        buttonEl.addEventListener('pointerup', (evt) => {
            if (evt.button === 0 && isInside(buttonEl.getBoundingClientRect(), evt.clientX, evt.clientY)) pick(evt);
        });
        // The keyboard
        buttonEl.addEventListener('click', (evt) => {
            if (evt.detail === 0) pick(evt);
            else evt.stopPropagation();
        });
        return buttonEl;
    };

    if (onPick) {
        menu.addItem((item) => item.setIsLabel(true).setTitle(createFragment((fragment) => {
            fragment.createDiv('simple-annotator-swatches', (rowEl) => {
                for (const color of colors) {
                    const swatchEl = addButton(rowEl, 'simple-annotator-swatch', color, () => onPick(color));
                    swatchEl.dataset.color = color;
                    swatchEl.style.backgroundColor = color;
                }
                if (onDelete) setIcon(addButton(rowEl, 'simple-annotator-delete', 'Delete annotation', onDelete), 'lucide-trash-2');
            });
        })));
    }
    if (text) {
        menu.addItem((item) => item.setTitle('Copy text').setIcon('lucide-copy').onClick(() => navigator.clipboard.writeText(text)));
    }
    if (onHide) {
        menu.onHide(onHide);
        // On a phone, onHide waits until the sheet has slid away. That is too late if nothing was picked.
        menu.register(() => isPicked || onHide());
    }
    menu.showAtPosition(place, place.doc);
}

export function showRegionMenu(place: MenuPlace, onClick: () => void) {
    createMenu(place.touch)
        .addItem((item) => item.setTitle('Annotate region').setIcon('lucide-crop').onClick(onClick))
        .showAtPosition(place, place.doc);
}
