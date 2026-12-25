import test from 'node:test';
import assert from 'node:assert/strict';
import { longPressAction, rightClickAction } from '../src/press.ts';

const press = (o = {}) => longPressAction({ fingerDownMs: 500, hadSelection: false, on: 'blank', ...o });

test('long press on text only selects it', () => assert.equal(press({ on: 'text' }), 'select'));
test('long press on other text starts a new selection', () => assert.equal(press({ on: 'text', hadSelection: true }), 'select'));
test('long press on the selection opens its menu', () => assert.equal(press({ on: 'selection', hadSelection: true }), 'selection-menu'));
test('long press on a blank spot offers a region', () => assert.equal(press(), 'region-menu'));
test('long press on a blank spot keeps an existing selection', () => assert.equal(press({ hadSelection: true }), 'keep-selection'));
test('long press on a highlight opens its colors', () => {
    assert.equal(press({ on: 'highlight' }), 'highlight-menu');
    assert.equal(press({ on: 'highlight', hadSelection: true }), 'highlight-menu');
});
test('letting go of a selection handle does nothing', () => {
    for (const on of ['text', 'selection', 'blank', 'highlight']) assert.equal(press({ on, fingerDownMs: null, hadSelection: true }), 'nothing');
});
test('a finger that has been down too long is not a long press', () => assert.equal(press({ fingerDownMs: 5000 }), 'nothing'));

test('right click', () => {
    assert.equal(rightClickAction({ hasSelection: true, onHighlight: true }), 'selection-menu');
    assert.equal(rightClickAction({ hasSelection: false, onHighlight: true }), 'highlight-menu');
    assert.equal(rightClickAction({ hasSelection: false, onHighlight: false }), 'region-menu');
});
