import test from 'node:test';
import assert from 'node:assert/strict';
import { hexToRgb, toRgb } from '../src/color.ts';

test('a picked color is written as r,g,b', () => {
    assert.equal(hexToRgb('#ffd000'), '255,208,0');
    assert.equal(hexToRgb('nope'), null);
});

test('reads r,g,b and rejects anything else', () => {
    assert.equal(toRgb('1, 2,3'), '1,2,3');
    for (const c of [null, '', '1,2', '1,2,300', 'url(x)', '1,2,3;x', 'yellow']) assert.equal(toRgb(c), null, String(c));
});
