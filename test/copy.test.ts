// The public copy rules, on every text the extension ships: the listing, the changelog, the
// manifest's words, and the messages the extension shows.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (f: string) => readFileSync(join(root, f), 'utf8');
const manifest = JSON.parse(read('package.json'));

// The string literals in a source file (the messages it can show).
const literals = (source: string) => [...source.matchAll(/'((?:[^'\\\n]|\\.)*)'/g)].map((m) => m[1]).join('\n');

const texts: Record<string, string> = {
  'README.md': read('README.md'),
  'CHANGELOG.md': read('CHANGELOG.md'),
  'package.json': JSON.stringify(manifest),
  'src/activate.ts messages': literals(read('src/activate.ts')),
  'src/settings.ts messages': literals(read('src/settings.ts')),
  'src/keyInput.ts messages': literals(read('src/keyInput.ts')),
  'src/server/env.ts messages': literals(read('src/server/env.ts')),
  'src/server/main.ts messages': literals(read('src/server/main.ts')),
};

test('no em dashes in our own copy', () => {
  for (const [name, text] of Object.entries(texts)) assert.ok(!text.includes('—'), name);
});

test('the Conversations API by its name; no retired product names; what it does, never what it does not', () => {
  for (const [name, text] of Object.entries(texts)) {
    assert.ok(!/\bQuest\b/.test(text), name + ': never "Quest"');
    assert.ok(!/TutorPrep|MathBridge/i.test(text), name);
    assert.ok(!/does not score|doesn't score|no scoring/i.test(text), name);
    assert.ok(!/\bLearn API\b/.test(text), name + ': this is the Conversations extension');
  }
});

test('the price as the public copy says it', () => {
  for (const [name, text] of Object.entries(texts)) {
    assert.ok(!/5¢|five cents|three cents/i.test(text), name);
  }
  assert.match(texts['README.md'], /3¢ per text turn/);
  assert.match(texts['README.md'], /fifty free text attempts/);
});

test('the manifest is what the Marketplace needs', () => {
  assert.equal(manifest.name, 'conversations-api');
  assert.equal(manifest.displayName, 'Conversations API');
  assert.equal(manifest.publisher, 'foreverlearning');
  assert.equal(manifest.license, 'MIT');
  assert.equal(manifest.icon, 'media/icon.png');
  assert.equal(manifest.main, './dist/extension.cjs');
  assert.equal(manifest.engines.vscode, '^1.101.0', 'the first release with the MCP server API');
  assert.equal(manifest.devDependencies['@types/vscode'], '1.101.0', 'typed against the oldest release it accepts');
  for (const word of ['roleplay', 'conversation practice', 'soft skills', 'sales training', 'interview practice', 'MCP']) assert.ok(manifest.keywords.includes(word), word);
  assert.ok(manifest.keywords.length <= 30);
  assert.deepEqual(manifest.dependencies ?? {}, {}, 'everything is bundled');
  for (const c of manifest.contributes.commands) assert.equal(c.category, 'Conversations');
  assert.equal(manifest.devDependencies['@foreverlearning/conversations-mcp'], '0.1.10', 'the published server');
});

test('the icon is a 256 by 256 PNG', () => {
  const png = readFileSync(join(root, 'media', 'icon.png'));
  assert.equal(png.subarray(1, 4).toString('ascii'), 'PNG');
  assert.equal(png.readUInt32BE(16), 256);
  assert.equal(png.readUInt32BE(20), 256);
});
