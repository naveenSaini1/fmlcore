const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { transformSync } = require('next/dist/build/swc');

const membership = Promise.resolve(transformSync(fs.readFileSync('lib/membership.js', 'utf8'), {
  jsc: { parser: { syntax: 'ecmascript' } }, module: { type: 'commonjs' },
})).then(({ code }) => {
  const exports = {};
  new Function('exports', code)(exports);
  return exports;
});

test('blocks extra words and oversized pastes without losing existing text', async () => {
  const { limitStoryInput } = await membership;
  assert.equal(limitStoryInput('one two ', 'one two three', 2), 'one two ');
  assert.equal(limitStoryInput('one two', 'pasted words here one two', 2), 'one two');
  assert.equal(limitStoryInput('one', 'one\u00a0two\nthree', 2), 'one');
});

test('allows completing the last word, replacing text, and deleting at the limit', async () => {
  const { limitStoryInput } = await membership;
  for (const next of ['one twos', 'one new', 'one ', '']) {
    assert.equal(limitStoryInput('one two', next, 2), next);
  }
});

test('allows shortening an existing story after a plan downgrade', async () => {
  const { limitStoryInput } = await membership;
  assert.equal(limitStoryInput('one two three', 'one two thre', 2), 'one two thre');
  assert.equal(limitStoryInput('one two three four', 'one two three', 2), 'one two three');
  assert.equal(limitStoryInput('one two three', 'one two three four', 2), 'one two three');
});
