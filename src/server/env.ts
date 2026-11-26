// How the bundled server applies what the extension hands it. Pure: it changes the env object
// it is given (the server process's own process.env), which conversations-mcp reads at each tool call.
//
// The rules:
// - A key saved in VS Code ("Conversations: Set API key") wins. With it go the host and assignment
//   from the extension's settings.
// - With no key saved in VS Code, a developer who set FOREVERLEARNING_API_KEY in their own
//   environment keeps their whole setup: their key, and their host and assignment if they set them.
// - The project the test user belongs to is the first workspace folder, unless the developer set
//   CONVERSATIONS_MCP_PROJECT themselves.
import type { HandoffConfig } from '../protocol.ts';

export interface Inherited {
  key: string;
  baseUrl: string;
  assignmentId: string;
  project: string;
}

const read = (env: NodeJS.ProcessEnv, name: string) => (env[name] ?? '').trim();

export function captureInherited(env: NodeJS.ProcessEnv): Inherited {
  return {
    key: read(env, 'FOREVERLEARNING_API_KEY'),
    baseUrl: read(env, 'FOREVERLEARNING_BASE_URL'),
    assignmentId: read(env, 'FOREVERLEARNING_ASSIGNMENT_ID'),
    project: read(env, 'CONVERSATIONS_MCP_PROJECT'),
  };
}

function put(env: NodeJS.ProcessEnv, name: string, value: string | null): void {
  if (value) env[name] = value;
  else delete env[name];
}

// What conversations-mcp tells the assistant when no key or assignment is set
// (CONVERSATIONS_MCP_KEY_HELP replaces its "put them in the environment and restart" paragraph).
// It depends on whether this run reached the extension. A developer's own words are kept.
export function setKeyHelp(env: NodeJS.ProcessEnv, handoff: 'connected' | 'unreachable' | 'none'): void {
  if ((env.CONVERSATIONS_MCP_KEY_HELP ?? '').trim() !== '' || handoff === 'none') return;
  const how = 'In VS Code, the developer runs "Conversations: Set API key" from the Command Palette and pastes their server key from My APIs in the developer console, '
    + 'and sets their assignment id with "Conversations: Set assignment id". VS Code keeps the key in its secret storage.';
  env.CONVERSATIONS_MCP_KEY_HELP = handoff === 'connected'
    ? how + ' This server picks them up at once, with no restart.'
    : how + ' This run of the server could not reach VS Code to receive a saved key, so if one is already saved, restart the Conversations API server (MCP: List Servers).';
}

export function applyConfig(env: NodeJS.ProcessEnv, inherited: Inherited, config: HandoffConfig): void {
  const ownSetup = !config.key && inherited.key !== '';
  if (ownSetup) {
    put(env, 'FOREVERLEARNING_API_KEY', inherited.key);
    put(env, 'FOREVERLEARNING_BASE_URL', inherited.baseUrl || config.baseUrl);
    put(env, 'FOREVERLEARNING_ASSIGNMENT_ID', inherited.assignmentId || config.assignmentId);
  } else {
    put(env, 'FOREVERLEARNING_API_KEY', config.key);
    put(env, 'FOREVERLEARNING_BASE_URL', config.baseUrl);
    put(env, 'FOREVERLEARNING_ASSIGNMENT_ID', config.assignmentId);
  }
  put(env, 'CONVERSATIONS_MCP_PROJECT', inherited.project || config.project);
}
