import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

test('dashboard dependencies are staged and served by the Worker', async () => {
  const [html, stage, worker] = await Promise.all([
    readFile(new URL('./index.html', import.meta.url), 'utf8'),
    readFile(new URL('./stage-preview.mjs', import.meta.url), 'utf8'),
    readFile(new URL('./worker.mjs', import.meta.url), 'utf8'),
  ]);
  const dependencies = [...html.matchAll(/<(?:script|link)\b[^>]*?\b(?:src|href)="([^"?]+)(?:\?[^\"]*)?"/g)]
    .map((match) => match[1])
    .filter((path) => !/^(?:https?:|data:|#)/.test(path) && !path.endsWith('/'));
  for (const path of dependencies) {
    assert.match(stage, new RegExp(`['"]${path.replaceAll('.', '\\.')}['"]`), `${path} missing from stage`);
    assert.match(worker, new RegExp(`['"]/${path.replaceAll('.', '\\.')}['"]`), `${path} missing from Worker allowlist`);
  }
});
