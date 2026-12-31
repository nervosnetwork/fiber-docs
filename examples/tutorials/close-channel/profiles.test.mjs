import assert from 'node:assert/strict';
import test from 'node:test';
import { nodeChoices } from './lib/profiles.ts';

const choices = (...keys) => nodeChoices({ getItem: key => keys.includes(key) ? '{}' : null });

test('new users can start either type of channel', () => {
  assert.deepEqual(choices().map(node => [node.saved, node.oneWay]), [[false, false], [false, true]]);
});

test('existing starter nodes come first and keep their channel type', () => {
  const a = 'fiber-tutorial-profile-v1';
  const b = 'fiber-unidirectional-profile-v1';
  assert.equal(choices(b)[0].key, b);
  assert.deepEqual(choices(a, b).map(node => [node.key, node.oneWay]), [[a, false], [b, true]]);
});

test('earlier close starter and same-origin docs nodes are offered only when saved', () => {
  for (const key of ['close-profile-v1', 'fiber-docs:wasm-quickstart-profile-v1', 'fiber-docs:unidirectional-channel-v1']) {
    assert.equal(choices(key)[0].key, key);
    assert.equal(choices(key)[0].saved, true);
  }
});
