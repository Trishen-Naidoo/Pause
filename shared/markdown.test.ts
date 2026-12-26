import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseMessage, splitInline } from './markdown.ts';

test('parseMessage splits a reply into headings, lists, dividers and paragraphs', () => {
  const reply = '## Plan\nSave more\nthis week.\n\n- One\n- Two\n---\n1. First\n\n2. Second\n\nDone.';
  assert.deepEqual(parseMessage(reply), [
    { type: 'heading', text: 'Plan' },
    { type: 'paragraph', text: 'Save more this week.' },
    { type: 'list', ordered: false, items: ['One', 'Two'] },
    { type: 'rule' },
    { type: 'list', ordered: true, items: ['First', 'Second'] },
    { type: 'paragraph', text: 'Done.' },
  ]);
});

test('parseMessage keeps paragraphs separated by a blank line apart', () => {
  assert.equal(parseMessage('One.\n\nTwo.').length, 2);
  assert.deepEqual(parseMessage(''), []);
});

test('splitInline finds bold and code, and leaves unfinished marks as text', () => {
  assert.deepEqual(splitInline('Save **₹500** in `Food`'), [
    { text: 'Save ', style: 'plain' },
    { text: '₹500', style: 'bold' },
    { text: ' in ', style: 'plain' },
    { text: 'Food', style: 'code' },
  ]);
  assert.deepEqual(splitInline('a ** b'), [{ text: 'a ** b', style: 'plain' }]);
});
