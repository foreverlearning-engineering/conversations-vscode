// Everything the extension does, written against an injected VS Code API so tests can run it
// without the editor. extension.ts passes the real one.
import type * as vscode from 'vscode';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BUILD_URL, CONSOLE_URL, NOTICE_SHOWN, PROVIDER_ID, SECRET_NAME, SERVER_NAME, SNAPSHOT_FILE } from './constants.ts';
import { serverLaunch, type ServerLaunch } from './definition.ts';
import { startHandoff, type Handoff, type HandoffOptions } from './handoff.ts';
import { checkKey } from './keyInput.ts';
import { firstRoomKit, type SnapshotKits } from './prompts.ts';
import type { HandoffConfig } from './protocol.ts';
import { checkAssignmentId, readSettings } from './settings.ts';

export type Api = Pick<typeof vscode, 'lm' | 'commands' | 'window' | 'workspace' | 'env' | 'Uri' | 'McpStdioServerDefinition'>;

// Cursor registers extension servers through its own API (vscode.cursor.mcp).
interface CursorMcp {
  registerServer(config: { name: string; server: { command: string; args: string[]; env: Record<string, string> } }): void;
  unregisterServer(name: string): void;
}

export interface Deps {
  execPath: string;
  startHandoff: (options: HandoffOptions) => Promise<Handoff>;
  // The developer's own environment, read only to decide whether to offer the key notice.
  env: NodeJS.ProcessEnv;
}

export interface Activated {
  handoff: Handoff;
  launch: ServerLaunch;
  registeredWith: 'vscode' | 'cursor' | 'none';
}

type Context = Pick<vscode.ExtensionContext, 'secrets' | 'globalState' | 'subscriptions' | 'extensionPath'> & { extension: { packageJSON: { version: string } } };

export async function activateWith(api: Api, context: Context, deps: Deps = { execPath: process.execPath, startHandoff, env: process.env }): Promise<Activated> {
  const log = api.window.createOutputChannel('Conversations API', { log: true });
  context.subscriptions.push(log);

  const settingsOf = () => api.workspace.getConfiguration('conversations');
  const getConfig = async (): Promise<HandoffConfig> => {
    const key = (await context.secrets.get(SECRET_NAME)) ?? null;
    const settings = readSettings((name) => settingsOf().get(name));
    for (const note of settings.notes) log.warn(note);
    const folder = api.workspace.workspaceFolders?.find((f) => f.uri.scheme === 'file');
    return { key, baseUrl: settings.baseUrl, assignmentId: settings.assignmentId, project: folder ? folder.uri.fsPath : null };
  };

  let noticePending = false;
  const offerKey = async () => {
    if (noticePending || context.globalState.get<boolean>(NOTICE_SHOWN)) return;
    if (await context.secrets.get(SECRET_NAME)) return;
    if ((deps.env.FOREVERLEARNING_API_KEY ?? '').trim() !== '') return;
    noticePending = true;
    await context.globalState.update(NOTICE_SHOWN, true);
    const pick = await api.window.showInformationMessage(
      'The Conversations API is in your chat tools. Its guide, contract and kits work now. To send a test turn, set your API key and your assignment id.',
      'Set API key', 'Get a key');
    if (pick === 'Set API key') await api.commands.executeCommand('conversations.setApiKey');
    else if (pick === 'Get a key') await api.env.openExternal(api.Uri.parse(CONSOLE_URL));
  };

  const handoff = await deps.startHandoff({
    getConfig,
    onServer: () => {
      log.info('The Conversations server connected.');
      void offerKey();
    },
  });
  context.subscriptions.push({ dispose: () => void handoff.close() });

  const update = async (why: string) => {
    handoff.push(await getConfig());
    log.info(why + ' Sent to ' + handoff.connected() + ' running Conversations server' + (handoff.connected() === 1 ? '' : 's') + '.');
  };
  context.subscriptions.push(
    context.secrets.onDidChange((e) => { if (e.key === SECRET_NAME) void update('The saved key changed.'); }),
    api.workspace.onDidChangeConfiguration((e) => { if (e.affectsConfiguration('conversations')) void update('The Conversations settings changed.'); }),
    api.workspace.onDidChangeWorkspaceFolders(() => void update('The workspace folders changed.')),
  );

  const launch = serverLaunch({ execPath: deps.execPath, extensionPath: context.extensionPath, handoff, version: context.extension.packageJSON.version });

  let registeredWith: Activated['registeredWith'] = 'none';
  const cursorMcp = (api as unknown as { cursor?: { mcp?: Partial<CursorMcp> } }).cursor?.mcp;
  if (typeof cursorMcp?.registerServer === 'function') {
    cursorMcp.registerServer({ name: SERVER_NAME, server: { command: launch.command, args: launch.args, env: launch.env } });
    context.subscriptions.push({ dispose: () => cursorMcp.unregisterServer?.(SERVER_NAME) });
    registeredWith = 'cursor';
  } else if (typeof api.lm?.registerMcpServerDefinitionProvider === 'function') {
    context.subscriptions.push(api.lm.registerMcpServerDefinitionProvider(PROVIDER_ID, {
      provideMcpServerDefinitions: () => [new api.McpStdioServerDefinition(launch.label, launch.command, launch.args, launch.env, launch.version)],
    }));
    registeredWith = 'vscode';
  } else {
    log.error('This editor has no API for registering MCP servers, so the Conversations server is not available here.');
  }
  log.info('Conversations server registered (' + registeredWith + ').');

  // Every test turn names the developer's assignment, so the id is asked for with the key. It goes
  // into the user settings (never a workspace's), where the server reads it with the host.
  const askAssignmentId = async (): Promise<boolean> => {
    const value = await api.window.showInputBox({
      title: 'Conversations: Set assignment id',
      prompt: 'Your Conversations API assignment id, from My APIs in the developer console. Every test turn names it. VS Code keeps it in your user settings.',
      placeHolder: 'Paste your assignment id',
      ignoreFocusOut: true,
      validateInput: (v) => {
        const r = checkAssignmentId(v);
        return r.ok ? undefined : r.message;
      },
    });
    if (value === undefined) return false;
    const r = checkAssignmentId(value);
    if (!r.ok) return false;
    await settingsOf().update('assignmentId', r.id, true);
    return true;
  };

  context.subscriptions.push(
    api.commands.registerCommand('conversations.setApiKey', async () => {
      const value = await api.window.showInputBox({
        title: 'Conversations: Set API key',
        prompt: 'Your Conversations API server key, from My APIs in the developer console. VS Code keeps it in its secret storage, never in your settings or files.',
        placeHolder: 'Paste your server key',
        password: true,
        ignoreFocusOut: true,
        validateInput: (v) => {
          const r = checkKey(v);
          return r.ok ? undefined : r.message;
        },
      });
      if (value === undefined) return;
      const r = checkKey(value);
      if (!r.ok) return;
      await context.secrets.store(SECRET_NAME, r.key);
      await update('A key was saved.');
      void api.window.showInformationMessage('Conversations API key saved. The test-turn tool uses it from now on.');
      if (!readSettings((name) => settingsOf().get(name)).assignmentId) {
        if (await askAssignmentId()) void api.window.showInformationMessage('Assignment id saved in your user settings.');
      }
    }),

    api.commands.registerCommand('conversations.setAssignmentId', async () => {
      if (await askAssignmentId()) void api.window.showInformationMessage('Assignment id saved in your user settings. The test-turn tool uses it from now on.');
    }),

    api.commands.registerCommand('conversations.removeApiKey', async () => {
      if (!(await context.secrets.get(SECRET_NAME))) {
        void api.window.showInformationMessage('No Conversations API key is saved in VS Code.');
        return;
      }
      await context.secrets.delete(SECRET_NAME);
      await update('The saved key was removed.');
      void api.window.showInformationMessage('Conversations API key removed from VS Code. The guide, contract and kits still work.');
    }),

    api.commands.registerCommand('conversations.openBuildPage', () => api.env.openExternal(api.Uri.parse(BUILD_URL))),

    api.commands.registerCommand('conversations.copyFirstRoomPrompt', async () => {
      let kit: ReturnType<typeof firstRoomKit>;
      try {
        kit = firstRoomKit(JSON.parse(readFileSync(join(context.extensionPath, ...SNAPSHOT_FILE), 'utf8')) as SnapshotKits);
      } catch (error) {
        log.error('Could not read the bundled docs: ' + String((error as Error).message));
      }
      if (!kit) {
        void api.window.showErrorMessage('The first-room prompt is missing from this install of the Conversations extension.');
        return;
      }
      await api.env.clipboard.writeText(kit.prompt);
      void api.window.showInformationMessage(
        'Copied the first-room prompt. Open a new, empty folder and paste it into chat in agent mode. The app it builds reads your key from FOREVERLEARNING_API_KEY and your assignment id from FOREVERLEARNING_ASSIGNMENT_ID in its own environment.',
        'Open Build with Conversations',
      ).then((pick) => { if (pick) void api.env.openExternal(api.Uri.parse(BUILD_URL)); });
    }),
  );

  return { handoff, launch, registeredWith };
}
