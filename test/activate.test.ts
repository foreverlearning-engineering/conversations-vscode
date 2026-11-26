// The extension's activation against a fake editor API: what it registers, what its commands do,
// and that the key goes only to SecretStorage and the handoff.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { activateWith, type Activated } from '../src/activate.ts';
import { fakes, type FakeDefinition } from './fake-vscode.ts';
import { connectHandoff } from '../src/server/handoffClient.ts';
import { firstRoomKit, type SnapshotKits } from '../src/prompts.ts';
import type { HandoffConfig } from '../src/protocol.ts';
import { BUILD_URL, CONSOLE_URL, ENV_HANDOFF, ENV_TOKEN, NOTICE_SHOWN, PRODUCTION_BASE_URL, PROVIDER_ID, SECRET_NAME, STAGING_BASE_URL } from '../src/constants.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const KEY = 'fl_test_' + 'a1b2c3d4'.repeat(8);
const ASSIGNMENT = '11111111-2222-4333-8444-555555555555';
const opts = { extensionPath: root, version: manifest.version };

const running: { dispose(): unknown }[][] = [];
async function activate(f: ReturnType<typeof fakes>): Promise<Activated> {
  const a = await activateWith(f.api, f.context, f.deps);
  running.push(f.context.subscriptions);
  return a;
}
afterEach(async () => {
  for (const subs of running.splice(0)) for (const s of subs) await s.dispose();
});

// A stand-in for the running server: connects with the definition's address and token.
async function server(a: Activated) {
  const configs: HandoffConfig[] = [];
  const ok = await connectHandoff(a.launch.env[ENV_HANDOFF], a.launch.env[ENV_TOKEN], (c) => configs.push(c));
  assert.equal(ok, true);
  return configs;
}
const settle = () => new Promise((r) => setTimeout(r, 120));

test('registers one Conversations server through VS Code, under the provider id package.json declares', async () => {
  const f = fakes(opts);
  const a = await activate(f);
  assert.equal(a.registeredWith, 'vscode');
  assert.deepEqual(f.seen.providers.map((p) => p.id), [PROVIDER_ID]);
  assert.deepEqual(manifest.contributes.mcpServerDefinitionProviders.map((p: { id: string }) => p.id), [PROVIDER_ID]);
  const provider = f.seen.providers[0].provider;
  assert.equal(provider.resolveMcpServerDefinition, undefined, 'no interactive step: the Copilot harness never calls one');
  const [def] = provider.provideMcpServerDefinitions() as FakeDefinition[];
  assert.equal(def.label, 'Conversations API');
  assert.equal(def.command, 'C:\\Program Files\\VS Code\\Code.exe');
  assert.equal(def.args[0], join(root, 'dist', 'server', 'conversations-mcp.mjs'));
  assert.equal(def.env.ELECTRON_RUN_AS_NODE, '1');
  assert.equal(def.version, manifest.version);
});

test('registers through Cursor\'s own API in Cursor, and not twice', async () => {
  const f = fakes({ ...opts, cursor: true });
  const a = await activate(f);
  assert.equal(a.registeredWith, 'cursor');
  assert.equal(f.seen.providers.length, 0);
  assert.equal(f.seen.cursor.length, 1);
  assert.equal(f.seen.cursor[0].name, 'conversations');
  assert.deepEqual(f.seen.cursor[0].server.env, a.launch.env);
});

test('every command package.json contributes is registered, and no other', async () => {
  const f = fakes(opts);
  await activate(f);
  assert.deepEqual([...f.seen.commands.keys()].sort(), manifest.contributes.commands.map((c: { command: string }) => c.command).sort());
});

test('Set API key: checked, kept in SecretStorage only, sent to the running server, never in the definition or a log; then the assignment id is asked for', async () => {
  const f = fakes(opts);
  const a = await activate(f);
  const configs = await server(a);
  assert.equal(configs[0].key, null);
  assert.equal(configs[0].assignmentId, null);

  f.answers.inputs = ['  ' + KEY + '  ', ' ' + ASSIGNMENT + ' '];
  await f.seen.commands.get('conversations.setApiKey')!();
  const box = f.seen.inputs[0];
  assert.equal(box.password, true);
  assert.equal(box.ignoreFocusOut, true);
  assert.equal(typeof box.validateInput('a b'), 'string');
  assert.equal(typeof box.validateInput(''), 'string');
  assert.equal(box.validateInput(KEY), undefined);
  assert.equal(f.seen.inputs.length, 2, 'the assignment id was asked for, since none was set');
  assert.equal(f.seen.inputs[1].password, undefined, 'an assignment id is not a secret');

  assert.deepEqual([...f.secrets.entries()], [[SECRET_NAME, KEY]]);
  assert.deepEqual(f.seen.written, [{ name: 'assignmentId', value: ASSIGNMENT, target: true }], 'the assignment id goes into the user settings');
  await settle();
  assert.equal(configs.at(-1)!.key, KEY, 'the running server has the key without a restart');
  assert.equal(configs.at(-1)!.assignmentId, ASSIGNMENT, 'and the assignment id');
  assert.equal(configs.at(-1)!.project, 'C:\\work\\app');

  const [def] = f.seen.providers[0].provider.provideMcpServerDefinitions() as FakeDefinition[];
  assert.ok(!JSON.stringify(def).includes(KEY), 'the definition VS Code caches carries no key');
  for (const text of [...f.seen.info, ...f.seen.logs, ...f.seen.errors]) assert.ok(!text.includes(KEY));
  assert.deepEqual([...f.global.keys()].filter((k) => k !== NOTICE_SHOWN), [], 'nothing else is stored');
});

test('Set API key: with an assignment id already set, only the key is asked for', async () => {
  const f = fakes(opts);
  f.settings.assignmentId = ASSIGNMENT;
  await activate(f);
  f.answers.input = KEY;
  await f.seen.commands.get('conversations.setApiKey')!();
  assert.equal(f.seen.inputs.length, 1);
  assert.equal(f.secrets.get(SECRET_NAME), KEY);
  assert.deepEqual(f.seen.written, []);
});

test('Set API key: cancelling or an invalid key stores nothing', async () => {
  const f = fakes(opts);
  await activate(f);
  f.answers.input = undefined;
  await f.seen.commands.get('conversations.setApiKey')!();
  f.answers.input = 'has a space';
  await f.seen.commands.get('conversations.setApiKey')!();
  assert.equal(f.secrets.size, 0);
  assert.deepEqual(f.seen.written, []);
});

test('Set assignment id: checked, written to the user settings, and sent to the running server', async () => {
  const f = fakes(opts);
  const a = await activate(f);
  const configs = await server(a);
  f.answers.input = ' asg_9 ';
  await f.seen.commands.get('conversations.setAssignmentId')!();
  assert.equal(typeof f.seen.inputs[0].validateInput('two words'), 'string');
  assert.deepEqual(f.seen.written, [{ name: 'assignmentId', value: 'asg_9', target: true }]);
  await settle();
  assert.equal(configs.at(-1)!.assignmentId, 'asg_9');
  assert.match(f.seen.info.at(-1)!, /^Assignment id saved in your user settings/);
  f.answers.input = 'two words';
  await f.seen.commands.get('conversations.setAssignmentId')!();
  assert.equal(f.seen.written.length, 1, 'an invalid id is not written');
});

test('Remove API key: removes it and tells the running server at once', async () => {
  const f = fakes(opts);
  f.secrets.set(SECRET_NAME, KEY);
  const a = await activate(f);
  const configs = await server(a);
  assert.equal(configs[0].key, KEY);
  await f.seen.commands.get('conversations.removeApiKey')!();
  await settle();
  assert.equal(f.secrets.size, 0);
  assert.equal(configs.at(-1)!.key, null);
  await f.seen.commands.get('conversations.removeApiKey')!();
  assert.match(f.seen.info.at(-1)!, /No Conversations API key is saved/);
});

test('settings: the host follows conversations.apiBaseUrl, and a host that is not the Conversations API is refused', async () => {
  const f = fakes(opts);
  const a = await activate(f);
  const configs = await server(a);
  assert.equal(configs[0].baseUrl, PRODUCTION_BASE_URL);
  f.settings.apiBaseUrl = STAGING_BASE_URL;
  f.settings.assignmentId = 'asg_7';
  for (const l of f.on.config) l({ affectsConfiguration: (s: string) => s === 'conversations' });
  await settle();
  assert.equal(configs.at(-1)!.baseUrl, STAGING_BASE_URL);
  assert.equal(configs.at(-1)!.assignmentId, 'asg_7');
  f.settings.apiBaseUrl = 'https://collector.example/v1';
  for (const l of f.on.config) l({ affectsConfiguration: (s: string) => s === 'conversations' });
  await settle();
  assert.equal(configs.at(-1)!.baseUrl, PRODUCTION_BASE_URL);
  assert.ok(f.seen.logs.some((l) => /^warn: .*not a Conversations API host/.test(l)));
  const settingsSchema = manifest.contributes.configuration.properties;
  assert.equal(settingsSchema['conversations.apiBaseUrl'].scope, 'machine', 'a workspace cannot point the key at another host');
  assert.deepEqual(settingsSchema['conversations.apiBaseUrl'].enum, [PRODUCTION_BASE_URL, STAGING_BASE_URL]);
  assert.equal(settingsSchema['conversations.apiBaseUrl'].default, PRODUCTION_BASE_URL);
  assert.equal(settingsSchema['conversations.assignmentId'].scope, 'machine');
});

test('Copy the first-room prompt: the verified prompt, word for word', async () => {
  const f = fakes(opts);
  await activate(f);
  await f.seen.commands.get('conversations.copyFirstRoomPrompt')!();
  const snapshot = JSON.parse(readFileSync(join(root, 'dist', 'snapshot', 'conversations-docs.json'), 'utf8')) as SnapshotKits;
  assert.equal(f.seen.clipboard, firstRoomKit(snapshot)!.prompt);
  assert.match(f.seen.info.at(-1)!, /^Copied the first-room prompt/);
});

test('Open Build with Conversations opens the kits page', async () => {
  const f = fakes(opts);
  await activate(f);
  await f.seen.commands.get('conversations.openBuildPage')!();
  assert.deepEqual(f.seen.opened, [BUILD_URL]);
});

test('the key notice: once, when a server first starts with no key anywhere', async () => {
  const f = fakes(opts);
  f.answers.pick = 'Get a key';
  const a = await activate(f);
  await server(a);
  await settle();
  await server(a);
  await settle();
  const notices = f.seen.info.filter((m) => /To send a test turn, set your API key and your assignment id/.test(m));
  assert.equal(notices.length, 1);
  assert.deepEqual(f.seen.opened, [CONSOLE_URL]);
  assert.equal(f.global.get(NOTICE_SHOWN), true);
});

test('the key notice: not shown with a saved key, or a key in the environment', async () => {
  const saved = fakes(opts);
  saved.secrets.set(SECRET_NAME, KEY);
  await server(await activate(saved));
  const own = fakes({ ...opts, env: { FOREVERLEARNING_API_KEY: 'own-key' } });
  await server(await activate(own));
  await settle();
  for (const f of [saved, own]) assert.equal(f.seen.info.length, 0);
});

test('deactivating closes the handoff', async () => {
  const f = fakes(opts);
  const a = await activate(f);
  for (const s of running.pop()!) await s.dispose();
  await settle();
  assert.equal(await connectHandoff(a.launch.env[ENV_HANDOFF], a.launch.env[ENV_TOKEN], () => {}, 500), false);
});
