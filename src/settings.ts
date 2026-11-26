// The extension's two settings, checked. Pure: the caller passes a getter.
import { ALLOWED_BASE_URLS, PRODUCTION_BASE_URL } from './constants.ts';

export interface ConversationsSettings {
  baseUrl: string;
  assignmentId: string | null;
  notes: string[];
}

// An assignment id is one unbroken run of visible characters, as My APIs shows it.
export type AssignmentCheck = { ok: true; id: string } | { ok: false; message: string };

export function checkAssignmentId(input: unknown): AssignmentCheck {
  const clean = typeof input === 'string' ? input.trim() : '';
  if (clean === '') return { ok: false, message: 'Paste your assignment id from My APIs in the developer console.' };
  if (clean.length > 200 || !/^[\x21-\x7e]+$/.test(clean)) return { ok: false, message: 'An assignment id has only letters, digits and symbols, with no spaces.' };
  return { ok: true, id: clean };
}

export function readSettings(get: (name: string) => unknown): ConversationsSettings {
  const notes: string[] = [];

  const rawBase = get('apiBaseUrl');
  let baseUrl = PRODUCTION_BASE_URL;
  if (typeof rawBase === 'string' && rawBase.trim() !== '') {
    const clean = rawBase.trim().replace(/\/+$/, '');
    if (ALLOWED_BASE_URLS.includes(clean)) baseUrl = clean;
    else notes.push('conversations.apiBaseUrl is not a Conversations API host, so the production host is used.');
  }

  const rawAssignment = get('assignmentId');
  let assignmentId: string | null = null;
  if (typeof rawAssignment === 'string' && rawAssignment.trim() !== '') {
    const r = checkAssignmentId(rawAssignment);
    if (r.ok) assignmentId = r.id;
    else notes.push('conversations.assignmentId is not a valid assignment id, so none is sent.');
  }

  return { baseUrl, assignmentId, notes };
}
