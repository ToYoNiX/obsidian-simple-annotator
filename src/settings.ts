import { PluginSettingTab, SettingDefinitionItem } from 'obsidian';

import { hexToRgb } from './color';
import { normalizeHeadingSetting } from './insert-under-heading';
import type SimpleAnnotator from './main';

export interface Settings {
    property: string;
    template: string;
    heading: string;
    /** `#rrggbb`, in the order of the menu. */
    colors: string[];
}

export const DEFAULT_SETTINGS: Settings = {
    property: 'up',
    template: '> [!PDF|{{color}}] {{linkWithDisplay}}\n> {{text}}',
    heading: '## Annotations',
    colors: ['#ffd000', '#ea5252', '#086ddd', '#bb61e5'],
};

const TEMPLATE_VARIABLES = ['linkWithDisplay', 'link', 'text', 'color', 'page', 'pageLabel'];

/** Replaces everything that is missing or can't be used with its default. */
export function cleanSettings(data: Partial<Settings> | null): Settings {
    const getText = (key: 'property' | 'template' | 'heading') => {
        const value = data?.[key];
        return typeof value === 'string' && value.replace(/^[#\s]+/, '').trim() ? value : DEFAULT_SETTINGS[key];
    };
    const colors = Array.isArray(data?.colors) ? data.colors.filter((color) => typeof color === 'string' && hexToRgb(color)) : [];
    return {
        property: getText('property').trim(),
        template: getText('template'),
        heading: normalizeHeadingSetting(getText('heading')),
        colors: colors.length ? colors : [...DEFAULT_SETTINGS.colors],
    };
}

export class SettingTab extends PluginSettingTab {
    constructor(private plugin: SimpleAnnotator) {
        super(plugin.app, plugin);
    }

    getSettingDefinitions(): SettingDefinitionItem[] {
        const { colors } = this.plugin.settings;
        const change = (edit: () => void) => {
            edit();
            this.update();
            this.plugin.saveSettings().catch(console.error);
        };

        return [{
            type: 'group',
            cls: 'simple-annotator-settings',
            items: [{
                name: 'Property',
                desc: 'The note that links a PDF in this property gets the annotations of that PDF.',
                control: { type: 'text', key: 'property', placeholder: DEFAULT_SETTINGS.property },
            }, {
                name: 'Heading',
                desc: 'Annotations go at the end of this section. If the note doesn\'t have it, it is added at the end.',
                control: { type: 'text', key: 'heading', placeholder: DEFAULT_SETTINGS.heading },
            }, {
                name: 'Template',
                desc: `What is added to the note for each annotation. You can use ${TEMPLATE_VARIABLES.map((name) => `{{${name}}}`).join(', ')}. Highlights are drawn from the links, so keep one of the two links.`,
                control: { type: 'textarea', key: 'template', placeholder: DEFAULT_SETTINGS.template, rows: 4 },
            }],
        }, {
            type: 'list',
            cls: 'simple-annotator-settings',
            heading: 'Colors',
            items: colors.map((_, i) => ({ name: `Color ${i + 1}`, control: { type: 'color', key: `colors.${i}` } })),
            addItem: { name: 'Add color', action: () => change(() => colors.push(DEFAULT_SETTINGS.colors[0])) },
            onReorder: (from, to) => change(() => colors.splice(to, 0, ...colors.splice(from, 1))),
            onDelete: colors.length > 1 ? (i) => change(() => colors.splice(i, 1)) : undefined,
        }];
    }

    getControlValue(key: string): unknown {
        const [name, i] = key.split('.');
        return i ? this.plugin.settings.colors[Number(i)] : this.plugin.settings[name as keyof Settings];
    }

    async setControlValue(key: string, value: unknown) {
        const { settings } = this.plugin;
        const [name, i] = key.split('.');
        if (i) settings.colors[Number(i)] = value as string;
        else Object.assign(settings, { [name]: value });
        await this.plugin.saveSettings();
    }

    hide() {
        // Edited in place, because the open viewers use the same object
        Object.assign(this.plugin.settings, cleanSettings(this.plugin.settings));
        this.plugin.saveSettings().catch(console.error);
        super.hide();
    }
}
