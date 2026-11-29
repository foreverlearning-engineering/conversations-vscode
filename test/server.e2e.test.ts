// The built server (dist/server/conversations-mcp.mjs), started the way the editor starts it: the
// definition's command, arguments and environment, over stdio, with the extension's key handoff
// listening. Against a local mock of the Conversations API: nothing leaves this computer.
//
// CONVERSATIONS_TEST_RUNTIME picks the runtime: by default this Node.js; set it to the editor's own
// executable (Code.exe) to run the server exactly as VS Code does, with ELECTRON_RUN_AS_NODE.
// CONVERSATIONS_TEST_EXTENSION_PATH runs an installed copy instead of this repository's build.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { serverLaunch, type ServerLaunch } from '../src/definition.ts';
import { startHandoff, type Handoff } from '../src/handoff.ts';
import { firstRoomKit, type SnapshotKits } from '../src/prompts.ts';
import type { HandoffConfig } from '../src/protocol.ts';
import { startMock, TEST_KEY, ASSIGNMENT, LINES, type Mock } from './mock-conversations.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const runtime = process.env.CONVERSATIONS_TEST_RUNTIME || process.execPath;
const extensionPath = process.env.CONVERSATIONS_TEST_EXTENSION_PATH || root;
const snapshot = JSON.parse(readFileSync(join(extensionPath, 'dist', 'snapshot', 'conversations-docs.json'), 'utf8')) as SnapshotKits;
const TOOLS = ['conversations_contract', 'conversations_guide', 'conversations_kit', 'conversations_lookup_request', 'conversations_search', 'conversations_starter_file', 'conversations_test_turn'];

let mock: Mock;
let handoff: Handoff;
let config: HandoffConfig;
let stateDir: string;
const outputs: string[] = []; // every tool result and server log line, for the key checks

before(async () => {
  mock = await startMock();
  handoff = await startHandoff({ getConfig: async () => config });
});
after(async () => {
  await handoff.close();
  await mock.close();
  for (const text of outputs) assert.ok(!text.includes(TEST_KEY), 'the key never appears in a tool result or a log line');
});
beforeEach(() => {
  mock.reset();
  stateDir = mkdtempSync(join(tmpdir(), 'conversations-vscode-e2e-'));
  config = { key: null, baseUrl: mock.url, assignmentId: ASSIGNMENT, project: join(stateDir, 'project') };
});

async function start(options: { launch?: ServerLaunch; env?: Record<string, string> } = {}) {
  const launch = options.launch ?? serverLaunch({ execPath: runtime, extensionPath, handoff, version: 'test' });
  const transport = new StdioClientTransport({
    command: launch.command,
    args: launch.args,
    // The editor's own environment, then the definition's, as VS Code merges them.
    env: { PATH: process.env.PATH ?? '', SYSTEMROOT: process.env.SYSTEMROOT ?? '', CONVERSATIONS_MCP_STATE_DIR: stateDir, ...options.env, ...launch.env },
    stderr: 'pipe',
  });
  let stderr = '';
  const waiters: { pattern: RegExp; resolve: () => void }[] = [];
  transport.stderr?.on('data', (d: Buffer) => {
    stderr += d.toString();
    for (const w of waiters.splice(0)) {
      if (w.pattern.test(stderr)) w.resolve();
      else waiters.push(w);
    }
  });
  const client = new Client({ name: 'e2e', version: '0' });
  await client.connect(transport);
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const r = await client.callTool({ name, arguments: args }) as { content: { text: string }[]; isError?: boolean };
    const text = r.content.map((c) => c.text).join('\n');
    outputs.push(text);
    return { text, isError: r.isError === true };
  };
  const logged = (pattern: RegExp) => new Promise<void>((resolve, reject) => {
    if (pattern.test(stderr)) return resolve();
    const timer = setTimeout(() => reject(new Error('the server did not log ' + pattern + '; it logged: ' + stderr)), 10_000);
    waiters.push({ pattern, resolve: () => { clearTimeout(timer); resolve(); } });
  });
  return {
    client, call, logged,
    stderr: () => stderr,
    close: async () => {
      await client.close();
      outputs.push(stderr);
    },
  };
}

// The mock is not the staging host, so to the server it is a live key: calls that send set allow_live.
const chats = () => mock.requests.filter((r) => r.path === '/chat');
const prepares = () => mock.requests.filter((r) => r.path === '/conversation/sessions' && r.method === 'POST');

test('the server runs with the editor runtime and serves the docs and prompts without a key', async () => {
  const s = await start();
  await s.logged(/settings from VS Code, no key: docs only/);
  assert.deepEqual((await s.client.listTools()).tools.map((t) => t.name).sort(), TOOLS);
  assert.deepEqual((await s.client.listPrompts()).prompts.map((p) => p.name).sort(), ['embed-practice-room', 'first-practice-room']);

  const verified = firstRoomKit(snapshot)!.prompt;
  const kit = await s.call('conversations_kit', { kit: '01-first-room' });
  assert.ok(kit.text.includes(verified.trim()), 'conversations_kit serves the verified prompt word for word');
  const prompt = await s.client.getPrompt({ name: 'first-practice-room' });
  assert.ok((prompt.messages[0].content as { text: string }).text.includes(verified.trim()), 'the first-practice-room prompt is the prompt the copy command copies');
  assert.match((await s.call('conversations_guide', { topic: 'turns' })).text, /turn/i);

  const turn = await s.call('conversations_test_turn', { opening: true, confirm: true, allow_live: true });
  assert.match(turn.text, /^No test turn can be sent: FOREVERLEARNING_API_KEY is not set/);
  assert.match(turn.text, /runs "Conversations: Set API key" from the Command Palette.*picks them up at once, with no restart\. Never paste the key into the conversation\./s, 'the VS Code way to add a key');
  assert.doesNotMatch(turn.text, /in the environment this server runs in/);
  assert.equal(mock.requests.length, 0, 'nothing reached the API');
  assert.equal(handoff.connected(), 1);
  await s.close();
});

test('a key saved in VS Code reaches the running server through the handoff, and a confirmed opening uses it', async () => {
  const s = await start();
  await s.logged(/no key: docs only/);
  config = { ...config, key: TEST_KEY };
  handoff.push(config);
  await s.logged(/settings updated from VS Code; key set/);

  const preview = await s.call('conversations_test_turn', { opening: true, allow_live: true });
  assert.match(preview.text, /^Not sent yet/);
  assert.equal(mock.requests.length, 0, 'the cost comes first: not even a free read');

  const turn = await s.call('conversations_test_turn', { opening: true, confirm: true, allow_live: true });
  assert.equal(turn.isError, false, turn.text);
  assert.ok(turn.text.includes(LINES.opening) && turn.text.includes(LINES.coach), 'the opening and the Coach, word for word');
  assert.equal(prepares().length, 1, 'one session prepared');
  assert.equal(chats().length, 1, 'one turn sent');
  for (const r of mock.requests) {
    assert.equal(r.headers.authorization, 'Bearer ' + TEST_KEY);
    assert.equal(r.headers['x-assignment-id'], ASSIGNMENT, 'the assignment from the extension settings');
  }
  const state = readdirSync(stateDir).map((f) => f.endsWith('.json') ? readFileSync(join(stateDir, f), 'utf8') : '').join('');
  assert.ok(!state.includes(TEST_KEY), 'the key is not in the state file');

  config = { ...config, key: null };
  handoff.push(config);
  await s.logged(/settings updated from VS Code; no key: docs only/);
  assert.match((await s.call('conversations_test_turn', { message: 'hi', confirm: true, allow_live: true })).text, /No test turn can be sent/, 'a removed key is gone at once');
  await s.close();
});

test('the definition the editor caches and forwards carries no key', async () => {
  config = { ...config, key: TEST_KEY };
  const launch = serverLaunch({ execPath: runtime, extensionPath, handoff, version: 'test' });
  assert.ok(!JSON.stringify(launch).includes(TEST_KEY));
  const s = await start({ launch });
  await s.logged(/key set: test turns on/);
  await s.close();
});

test('a server with the wrong token gets nothing, and still serves the docs', async () => {
  config = { ...config, key: TEST_KEY };
  const launch = serverLaunch({ execPath: runtime, extensionPath, handoff: { address: handoff.address, token: 'f'.repeat(64) }, version: 'test' });
  const s = await start({ launch });
  await s.logged(/VS Code could not be reached, so its saved key is not used, no key: docs only/);
  assert.equal(handoff.connected(), 0);
  const unreachable = (await s.call('conversations_test_turn', { opening: true, confirm: true, allow_live: true })).text;
  assert.match(unreachable, /^No test turn can be sent/);
  assert.match(unreachable, /could not reach VS Code .* restart the Conversations API server/s);
  assert.match((await s.call('conversations_kit')).text, /01-first-room/);
  assert.equal(mock.requests.length, 0);
  await s.close();
});

test('a server started from a stale cached definition (no handoff listening) still serves the docs', async () => {
  const gone = await startHandoff({ getConfig: async () => ({ ...config, key: TEST_KEY }) });
  const launch = serverLaunch({ execPath: runtime, extensionPath, handoff: gone, version: 'test' });
  await gone.close();
  const s = await start({ launch });
  await s.logged(/could not be reached/);
  assert.match((await s.call('conversations_kit')).text, /01-first-room/);
  assert.match((await s.call('conversations_test_turn', { opening: true, confirm: true, allow_live: true })).text, /No test turn can be sent.*restart the Conversations API server/s);
  await s.close();
});

test("with no key saved in VS Code, the developer's own environment key, assignment and host are used", async () => {
  const own = 'fl_test_' + '0f1e2d3c'.repeat(8);
  mock.keys = [own];
  config = { ...config, baseUrl: 'https://developers-api.foreverlearning.ai/v1', assignmentId: null };
  const s = await start({ env: { FOREVERLEARNING_API_KEY: own, FOREVERLEARNING_BASE_URL: mock.url, FOREVERLEARNING_ASSIGNMENT_ID: ASSIGNMENT } });
  await s.logged(/settings from VS Code, key set/);
  assert.match((await s.call('conversations_test_turn', { opening: true, allow_live: true })).text, /^Not sent yet/);
  const turn = await s.call('conversations_test_turn', { opening: true, confirm: true, allow_live: true });
  assert.equal(turn.isError, false, turn.text);
  assert.equal(mock.requests[0].headers.authorization, 'Bearer ' + own);
  assert.equal(mock.requests[0].headers['x-assignment-id'], ASSIGNMENT);
  await s.close();
  outputs.push(s.stderr());
  for (const text of outputs) assert.ok(!text.includes(own));
});
