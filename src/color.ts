/** `#ffd000` -> `255,208,0`, the way a color is written in an annotation. */
export function hexToRgb(hex: string): string | null {
    const match = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(hex);
    return match ? match.slice(1).map((part) => parseInt(part, 16)).join(',') : null;
}

/** The `r,g,b` of a color found in an annotation, or null if it isn't a color. */
export function toRgb(color: string | null | undefined): string | null {
    if (!color) return null;
    const parts = color.split(',').map((part) => part.trim());
    return parts.length === 3 && parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) <= 255)
        ? parts.join(',')
        : null;
}
