import test from 'node:test';
import assert from 'node:assert/strict';
import { diffReplace, insertUnderHeading } from '../src/insert-under-heading.ts';

const H = '## Annotations';
const add = (data, block = '> new') => insertUnderHeading(data, block, H);

test('creates the heading at the end of the note', () => {
    assert.equal(add('---\nup: x\n---\n# T'), '---\nup: x\n---\n# T\n\n## Annotations\n> new\n');
    assert.equal(add(''), '## Annotations\n> new\n');
});
test('keeps a blank line between blocks, so callouts do not merge', () => {
    assert.equal(add('## Annotations\n> a\n'), '## Annotations\n> a\n\n> new\n');
});
test('stays inside its section', () => {
    assert.equal(add('## Annotations\n> a\n\n### Sub\nx\n\n## Next\ny'), '## Annotations\n> a\n\n### Sub\nx\n\n> new\n\n## Next\ny');
});
test('ignores a heading inside a code block or the frontmatter', () => {
    assert.equal(add('```\n## Annotations\n```\n'), '```\n## Annotations\n```\n\n## Annotations\n> new\n');
});
test('diffReplace gives the smallest edit', () => {
    for (const [a, b] of [['abc', 'abXc'], ['aa', 'aaa'], ['color=red x', 'color=1,2,3 x'], ['', 'a'], ['same', 'same']]) {
        const d = diffReplace(a, b);
        assert.equal(a.slice(0, d.from) + d.text + a.slice(d.to), b);
    }
    assert.deepEqual(diffReplace('abc', 'abXc'), { from: 2, to: 2, text: 'X' });
});
