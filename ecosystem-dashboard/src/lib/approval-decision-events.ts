import { ACTION_TYPE_LABELS } from '@/types/approval';

export const APPROVAL_DECISION_EVENT_PATH = '/api/approval-decision-events';

const actionTypes = new Set([
  ...Object.keys(ACTION_TYPE_LABELS),
  'create_email_draft', 'update_email_draft', 'agent_workflow_start',
  'workspace_page_create', 'workspace_page_update', 'workspace_page_delete',
  'pic_memory_injection', 'pic_identity_update', 'pic_preference_update',
  'pic_goal_update', 'pic_relationship_update', 'pcg_write',
  'service_restart', 'service_start', 'service_stop', 'docker_restart', 'docker_stop',
  'refresh_config', 'reload_service', 'clear_cache', 'modify_config', 'update_environment',
  'deploy_service', 'install_package', 'code_fix', 'code_patch', 'self_heal',
  'browser_automation', 'browser_sensitive_action', 'unknown',
]);
const errorNames = ['Error', 'TypeError', 'AbortError', 'TimeoutError', 'NetworkError', 'UnknownError'];
const contentTypes = ['application/json', 'application/problem+json', 'text/html', 'text/plain', 'application/octet-stream', 'other'];
const redactedMessage = '[redacted]';
const approvalIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const pageIdPattern = /^[0-9a-f]{32}$/;

export type Decision = 'approve' | 'reject';
export type DecisionSurface = 'card' | 'detail' | 'swipe' | 'batch';
type Stage =
  | { stage: 'click' | 'dispatch' }
  | { stage: 'bail'; reason: 'processing' }
  | { stage: 'response'; status: number; ok: boolean; redirected: boolean; contentType: string | null }
  | { stage: 'error'; errorName: string; message: typeof redactedMessage }
  | { stage: 'ui'; outcome: 'success' | 'failure' };

export type ReportDecisionEvent = (event: Stage) => void;
type DecisionTarget = { id: string; action_type: string };
let pageId: string | undefined;

export function decisionReporter(
  targets: DecisionTarget[], decision: Decision, surface: DecisionSurface
): ReportDecisionEvent {
  return stage => {
    for (const target of targets) {
      try {
        pageId ??= Array.from(window.crypto.getRandomValues(new Uint8Array(16)), byte =>
          byte.toString(16).padStart(2, '0')).join('');
        const body = JSON.stringify({
          approvalId: target.id,
          actionType: actionTypes.has(target.action_type) ? target.action_type : 'unknown',
          decision, surface, pageId, timestamp: Date.now(), ...stage,
        });
        try {
          if (navigator.sendBeacon?.(APPROVAL_DECISION_EVENT_PATH, new Blob([body], { type: 'application/json' }))) continue;
        } catch {
          // Fall back to fetch if the browser rejects the beacon.
        }
        void fetch(APPROVAL_DECISION_EVENT_PATH, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true,
        }).catch(() => {});
      } catch {
        // Diagnostics must not change the decision flow.
      }
    }
  };
}

export function reportDecisionError(report: ReportDecisionEvent, error: unknown) {
  const name = error instanceof Error ? error.name : '';
  report({ stage: 'error', errorName: errorNames.includes(name) ? name : 'UnknownError', message: redactedMessage });
}

export async function fetchDecision(url: string, init: RequestInit, report: ReportDecisionEvent) {
  report({ stage: 'dispatch' });
  let response: Response;
  try {
    response = await fetch(url, init);
  } catch (error) {
    reportDecisionError(report, error);
    throw error;
  }
  const mime = response.headers?.get('content-type')?.split(';')[0].trim().toLowerCase() ?? null;
  report({
    stage: 'response', status: response.status, ok: response.ok, redirected: response.redirected,
    contentType: mime === null || contentTypes.includes(mime) ? mime : 'other',
  });
  return response;
}

export function parseDecisionEvent(body: unknown) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const { approvalId, actionType, decision, surface, pageId, timestamp, stage } = body as Record<string, unknown>;
  if (typeof approvalId !== 'string' || !approvalIdPattern.test(approvalId) ||
      typeof actionType !== 'string' || !actionTypes.has(actionType) ||
      (decision !== 'approve' && decision !== 'reject') ||
      (surface !== 'card' && surface !== 'detail' && surface !== 'swipe' && surface !== 'batch') ||
      typeof pageId !== 'string' || !pageIdPattern.test(pageId) ||
      typeof timestamp !== 'number' || !Number.isSafeInteger(timestamp) || timestamp < 0) return null;

  const base = { approvalId, actionType, decision, surface, pageId, timestamp, stage };
  const { reason, status, ok, redirected, contentType, errorName, message, outcome } = body as Record<string, unknown>;
  switch (stage) {
    case 'click':
    case 'dispatch':
      return base;
    case 'bail':
      return reason === 'processing' ? { ...base, reason } : null;
    case 'response':
      return typeof status === 'number' && Number.isInteger(status) && (status === 0 || (status >= 100 && status <= 599)) &&
        typeof ok === 'boolean' && typeof redirected === 'boolean' &&
        (contentType === null || (typeof contentType === 'string' && contentTypes.includes(contentType)))
        ? { ...base, status, ok, redirected, contentType } : null;
    case 'error':
      return typeof errorName === 'string' && errorNames.includes(errorName) && message === redactedMessage
        ? { ...base, errorName, message } : null;
    case 'ui':
      return outcome === 'success' || outcome === 'failure' ? { ...base, outcome } : null;
    default:
      return null;
  }
}
