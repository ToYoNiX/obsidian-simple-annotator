/** Fills in `{{variable}}`. A name that isn't a variable is left as it is, so that a typo is easy to see. */
export function renderTemplate(template: string, variables: Record<string, string | number>): string {
    return template.replace(/{{\s*(\w+)\s*}}/g, (match, name: string) => Object.hasOwn(variables, name) ? String(variables[name]) : match);
}
