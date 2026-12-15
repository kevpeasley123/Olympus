import { build } from 'esbuild';
import assert from 'node:assert/strict';
await build({ entryPoints: ['src/services/chatNavigation.ts'], bundle: true, platform: 'node', format: 'esm', outfile: 'output/tests/chat-navigation.mjs', logLevel: 'warning' });
const { createChatNavigation } = await import('../output/tests/chat-navigation.mjs');
function deferred() { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; }
{
  const nav = createChatNavigation(), first = deferred(), second = deferred(), selected = [];
  const apply = value => { selected.push(value); return null; };
  const old = nav.open(() => first.promise, apply, String);
  const latest = nav.open(() => second.promise, apply, String);
  second.resolve('second'); await latest;
  first.resolve('first'); await old;
  assert.deepEqual(selected, ['second'], 'a slow old load cannot replace the latest selected chat');
}
{
  const nav = createChatNavigation(), first = deferred(), errors = [];
  const old = nav.open(() => first.promise, () => null, error => { errors.push(error); return 'stale failure'; });
  await nav.open(async () => 'current', () => null, String);
  first.reject(new Error('old load failed'));
  assert.equal(await old, undefined); assert.deepEqual(errors, [], 'stale errors do not interrupt the current chat');
}
{
  const nav = createChatNavigation(), load = deferred(), selected = [];
  const pending = nav.open(() => load.promise, value => { selected.push(value); return null; }, String);
  nav.invalidate(); // a new/temporary chat or unmount abandons old reads
  load.resolve('saved chat'); await pending;
  assert.deepEqual(selected, [], 'a pending read cannot overwrite a new or temporary chat');
  assert.equal(await nav.open(async () => { throw Error('current failure'); }, () => null, error => error.message), 'current failure');
  assert.equal(await nav.open(async () => 'chat', () => 'busy', String), 'busy', 'the hook may reject a selection if a reply started during the read');
}
console.log('PASS latest chat selection, stale errors, invalidation and active failures');
