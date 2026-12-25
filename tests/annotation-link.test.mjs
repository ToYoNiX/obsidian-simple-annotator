import test from 'node:test';
import assert from 'node:assert/strict';
import { annotationKey, extractLinks, getParts, parseAnnotation, recolor, removeBlock, toPlace } from '../src/annotation-link.ts';

const link = (sel, color = '9,8,7', page = 1) => `[[Book.pdf#page=${page}&selection=${sel}&color=${color}|Book, p.${page}]]`;

test('reads a text annotation', () => {
    assert.deepEqual(parseAnnotation('#page=3&selection=1,2,3,4&color=255,0,0'), { page: 3, selection: [1, 2, 3, 4], color: '255,0,0' });
});

test('reads a region annotation', () => {
    assert.deepEqual(parseAnnotation('#page=3&rect=10,20.5,30,40'), { page: 3, rect: [10, 20.5, 30, 40], color: null });
});

test('ignores links that are not annotations', () => {
    for (const subpath of ['', '#page=3', '#page=x&selection=1,2,3,4', '#page=0&rect=1,2,3,4', '#page=1&selection=1,2,3', '#page=1&selection=1,2,3,b', '#page=1&rect=1,,3,4', '#heading']) {
        assert.equal(parseAnnotation(subpath), null, subpath);
    }
});

test('the key ignores the color but not the exact place', () => {
    const key = (subpath) => annotationKey(parseAnnotation(subpath));
    assert.equal(key('#page=1&selection=1,2,3,4&color=9,8,7'), key('#page=1&selection=1,2,3,4'));
    assert.notEqual(key('#page=1&selection=10,0,12,5'), key('#page=1&selection=10,0,12,50'));
    assert.notEqual(key('#page=1&selection=1,2,3,4'), key('#page=11&selection=1,2,3,4'));
});

test('finds wikilinks and markdown links', () => {
    assert.deepEqual(extractLinks(`a ${link('1,2,3,4')} b ![[Book.pdf#page=2]] [x](My%20Book.pdf#page=1&selection=1,2,3,4)`),
        ['Book.pdf#page=1&selection=1,2,3,4&color=9,8,7', 'Book.pdf#page=2', 'My Book.pdf#page=1&selection=1,2,3,4']);
});

const note = `# n\n\n> [!PDF|9,8,7] ${link('1,2,3,4')}\n> text\n\n> [!PDF|7,8,9] ${link('5,0,6,1', '7,8,9')}\n> other\n`;
const ref = (data, original) => ({ original, offset: data.indexOf(original) });

test('recolors the link and its callout, and nothing else', () => {
    assert.equal(recolor(note, ref(note, link('1,2,3,4')), '1,2,3'), note.replace('[!PDF|9,8,7]', '[!PDF|1,2,3]').replace('color=9,8,7', 'color=1,2,3'));
});

test('recoloring adds a color to a link without one', () => {
    assert.equal(recolor('see [[B.pdf#page=1&selection=1,2,3,4|x]]', { original: '[[B.pdf#page=1&selection=1,2,3,4|x]]', offset: 4 }, '1,2,3'), 'see [[B.pdf#page=1&selection=1,2,3,4&color=1,2,3|x]]');
    assert.equal(recolor('[x](B.pdf#page=1&selection=1,2,3,4)', { original: '[x](B.pdf#page=1&selection=1,2,3,4)', offset: 0 }, '1,2,3'), '[x](B.pdf#page=1&selection=1,2,3,4&color=1,2,3)');
});

test('recoloring finds a link that has moved since it was indexed', () => {
    const moved = 'new first line\n' + note;
    const stale = ref(note, link('1,2,3,4'));
    assert.equal(recolor(moved, stale, '1,2,3'), 'new first line\n' + recolor(note, stale, '1,2,3'));
});

test('recoloring refuses to guess when the link is gone or ambiguous', () => {
    const l = link('1,2,3,4');
    assert.equal(recolor('nothing here', { original: l, offset: 3 }, '1,2,3'), null);
    assert.equal(recolor(`x ${l} ${l}`, { original: l, offset: 0 }, '1,2,3'), null);
});

test('recoloring leaves a callout of another kind alone', () => {
    const data = `> [!quote|9,8,7] ${link('1,2,3,4')}\n> text`;
    assert.equal(recolor(data, ref(data, link('1,2,3,4')), '1,2,3'), data.replace('color=9,8,7', 'color=1,2,3'));
});

test('recoloring updates the callout header when the link is further down', () => {
    const data = `> [!PDF|9,8,7] title\n> text ${link('1,2,3,4')}`;
    assert.match(recolor(data, ref(data, link('1,2,3,4')), '1,2,3'), /^> \[!PDF\|1,2,3\] title/);
});

test('reads an annotation that goes on over the next pages', () => {
    assert.deepEqual(parseAnnotation('#page=7&selection=40,0,52,18&next=8,0,0,30,5;9,0,0,3,25&color=1,2,3'), {
        page: 7, selection: [40, 0, 52, 18], color: '1,2,3',
        next: [{ page: 8, selection: [0, 0, 30, 5] }, { page: 9, selection: [0, 0, 3, 25] }],
    });
    assert.deepEqual(parseAnnotation('#page=7&rect=10,0,300,90&next=8,10,700,300,792'), {
        page: 7, rect: [10, 0, 300, 90], color: null, next: [{ page: 8, rect: [10, 700, 300, 792] }],
    });
});

test('a damaged next part leaves the first page as it is', () => {
    for (const next of ['', '8', '8,1,2,3', '0,1,2,3,4', '8,1,2,3,x', '8,0,0,3,25;9']) {
        assert.deepEqual(parseAnnotation(`#page=7&selection=1,2,3,4&next=${next}`), { page: 7, selection: [1, 2, 3, 4], color: null }, next);
    }
});

test('the key has every part and can be read back', () => {
    const subpath = 'page=7&selection=40,0,52,18&next=8,0,0,30,5;9,0,0,3,25';
    assert.equal(annotationKey(parseAnnotation(subpath)), subpath);
    assert.notEqual(annotationKey(parseAnnotation('page=7&selection=40,0,52,18')), subpath);
});

test('parts become a place on the first page, and back', () => {
    const parts = [{ page: 7, rect: [1, 2, 3, 4] }, { page: 8, rect: [5, 6, 7, 8] }];
    assert.deepEqual(toPlace(parts), { ...parts[0], next: [parts[1]] });
    assert.deepEqual(toPlace(parts.slice(0, 1)), parts[0]);
    assert.deepEqual(getParts(parseAnnotation(annotationKey(toPlace(parts)))), parts);
    assert.equal(toPlace([]), null);
});

test('recoloring keeps the next parts, also in a link without a color', () => {
    const original = '[[Book.pdf#page=7&selection=40,0,52,18&next=8,0,0,3,25;9,0,0,1,2|Book, p.7]]';
    const colored = original.replace('|', '&color=1,2,3|');
    assert.equal(recolor(original, { original, offset: 0 }, '1,2,3'), colored);
    assert.equal(recolor(colored, { original: colored, offset: 0 }, '4,5,6'), original.replace('|', '&color=4,5,6|'));
});

const block = (sel, text) => `> [!PDF|9,8,7] ${link(sel)}\n> ${text}`;
const [a, b, c] = [block('1,0,1,5', 'one'), block('2,0,2,5', 'two\n> my own line'), block('3,0,3,5', 'three')];
const remove = (data, sel) => removeBlock(data, ref(data, link(sel)));

test('removes the whole block and one blank line', () => {
    const data = `## Annotations\n${a}\n\n${b}\n\n${c}\n`;
    assert.equal(remove(data, '1,0,1,5'), `## Annotations\n${b}\n\n${c}\n`);
    assert.equal(remove(data, '2,0,2,5'), `## Annotations\n${a}\n\n${c}\n`);
    assert.equal(remove(data, '3,0,3,5'), `## Annotations\n${a}\n\n${b}\n`);
    assert.equal(remove(`## Annotations\n${a}\n`, '1,0,1,5'), '## Annotations\n');
});

test('removing a block leaves the text and the blocks that touch it', () => {
    assert.equal(remove(`before\n${a}\n${b}\nafter`, '1,0,1,5'), `before\n${b}\nafter`);
    assert.equal(remove(`before\n${a}\n${b}\nafter`, '2,0,2,5'), `before\n${a}\nafter`);
});

test('removing refuses to guess when the link is gone', () => {
    assert.equal(removeBlock('nothing here', { original: link('1,0,1,5'), offset: 0 }), null);
});
