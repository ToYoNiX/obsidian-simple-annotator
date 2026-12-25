import test from 'node:test';
import assert from 'node:assert/strict';
import { renderTemplate } from '../src/template.ts';

test('fills in the variables', () => {
    assert.equal(renderTemplate('> [!PDF|{{color}}] {{ link }}\n> {{text}}', { color: '1,2,3', link: '[[a]]', text: '$& {{link}}' }), '> [!PDF|1,2,3] [[a]]\n> $& {{link}}');
});

test('leaves unknown variables visible and runs no code', () => {
    assert.equal(renderTemplate('{{nope}} {{1+1}} {{constructor}}', {}), '{{nope}} {{1+1}} {{constructor}}');
});
