// Facts the extension and its bundled server share, kept in one place.

// The provider id in package.json (contributes.mcpServerDefinitionProviders) and the label
// VS Code shows for the server.
export const PROVIDER_ID = 'conversations';
export const SERVER_NAME = 'conversations';
export const SERVER_LABEL = 'Conversations API';

// The API hosts the conversations.apiBaseUrl setting may name. The key is sent to this host, so
// no other host is accepted (and the setting is machine-scoped, so a workspace cannot change it).
export const PRODUCTION_BASE_URL = 'https://developers-api.foreverlearning.ai/v1';
export const STAGING_BASE_URL = 'https://developers-api-staging.foreverlearning.ai/v1';
export const ALLOWED_BASE_URLS: readonly string[] = [PRODUCTION_BASE_URL, STAGING_BASE_URL];

export const BUILD_URL = 'https://developers.foreverlearning.ai/build/conversations/';
export const GUIDE_URL = 'https://developers.foreverlearning.ai/docs/conversation-practice/';
export const CONSOLE_URL = 'https://developers.foreverlearning.ai/console/';

// Where the key lives: VS Code's SecretStorage, under this name. Nowhere else.
export const SECRET_NAME = 'conversations.apiKey';
// Set once the one-time "set your key" notice has been shown.
export const NOTICE_SHOWN = 'conversations.keyNoticeShown';

// The built files, relative to the extension's folder.
export const SERVER_SCRIPT = ['dist', 'server', 'conversations-mcp.mjs'] as const;
export const SNAPSHOT_FILE = ['dist', 'snapshot', 'conversations-docs.json'] as const;

// The environment the server starts with: how to reach this window's key handoff, never the key.
export const ENV_HANDOFF = 'CONVERSATIONS_VSCODE_HANDOFF';
export const ENV_TOKEN = 'CONVERSATIONS_VSCODE_TOKEN';
// The handoff pipe's name begins with this.
export const PIPE_PREFIX = 'conversations-vscode-';
