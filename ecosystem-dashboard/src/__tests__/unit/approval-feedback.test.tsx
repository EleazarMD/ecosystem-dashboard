/** @jest-environment jsdom */

import { ChakraProvider } from '@chakra-ui/react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ApprovalQueue } from '@/components/approvals/ApprovalQueue';
import { ApprovalProvider } from '@/contexts/ApprovalContext';

const cards = [
  ['create', 'create_email_draft', 'Create draft'],
  ['update', 'update_email_draft', 'Update draft'],
  ['legacy', 'email_draft_create', 'Legacy draft'],
  ['other', 'calendar_event_create', 'Create calendar event'],
].map(([id, action_type, title]) => ({
  id, action_type, title, status: 'pending', priority: 'normal',
  risk_level: 'low', summary: 'Test request', agent_name: 'Hermes',
}));

const decisions = [
  { action: 'approve', button: 'Approve', error: 'Approval failed', success: 'Action approved' },
  { action: 'reject', button: 'Reject', error: 'Rejection failed', success: 'Action rejected' },
] as const;

const originalFetch = global.fetch;
const originalVibrate = Object.getOwnPropertyDescriptor(navigator, 'vibrate');
const originalSendBeacon = Object.getOwnPropertyDescriptor(navigator, 'sendBeacon');
const fetchMock = jest.fn();
const vibrate = jest.fn();

function response(ok: boolean, data = {}) {
  return { ok, json: async () => data };
}

function renderQueue(decisionResponse?: Promise<ReturnType<typeof response>>) {
  fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
    if (url === '/api/user/profile') return response(true, { subscriptionTier: 'family' });
    if (url.startsWith('/api/approvals?')) return response(true, { approvals: cards });
    if (init?.method === 'POST') return decisionResponse;
    return response(true);
  });
  render(
    <ChakraProvider>
      <ApprovalProvider userId="reviewer">
        <ApprovalQueue />
      </ApprovalProvider>
    </ChakraProvider>
  );
}

beforeEach(() => {
  global.fetch = fetchMock;
  Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true });
});

afterEach(() => {
  global.fetch = originalFetch;
  if (originalVibrate) Object.defineProperty(navigator, 'vibrate', originalVibrate);
  else Reflect.deleteProperty(navigator, 'vibrate');
  if (originalSendBeacon) Object.defineProperty(navigator, 'sendBeacon', originalSendBeacon);
  else Reflect.deleteProperty(navigator, 'sendBeacon');
  jest.clearAllMocks();
});

it.each([
  ['Approve', 'approve', 200, 'success'],
  ['Reject', 'reject', 403, 'failure'],
  ['Approve', 'approve', null, 'failure'],
] as const)('reports detail %s stages for decision status %s (%s)', async (button, decision, status, outcome) => {
  const approval = { ...cards[0], id: '98195dba-fdcf-4cec-a0d0-bb2cdfafaceb' };
  const sendBeacon = jest.fn(() => false);
  Object.defineProperty(navigator, 'sendBeacon', { value: sendBeacon, configurable: true });
  let finish!: () => void;
  fetchMock.mockImplementation(async (url: string) => {
    if (url === '/api/user/profile') return response(true, { subscriptionTier: 'family' });
    if (url.startsWith('/api/approvals?')) return response(true, { approvals: [approval] });
    if (url.endsWith('/' + decision)) {
      await new Promise<void>(resolve => { finish = resolve; });
      if (status === null) throw new TypeError('Private message: user@example.test');
      return {
        ok: status === 200, status, redirected: false,
        headers: { get: () => 'application/json; charset=utf-8' },
      };
    }
    return response(true);
  });
  render(<ChakraProvider><ApprovalProvider><ApprovalQueue /></ApprovalProvider></ChakraProvider>);
  fireEvent.click(await screen.findByText('Create draft'));
  const dialog = await screen.findByRole('dialog');
  fireEvent.click(within(dialog).getByRole('button', { name: button }));

  const events = () => fetchMock.mock.calls
    .filter(([url]) => url === '/api/approval-decision-events')
    .map(([, init]) => {
      expect(init).toEqual(expect.objectContaining({ method: 'POST', keepalive: true }));
      return JSON.parse(init.body);
    });
  expect(events().map(event => event.stage)).toEqual(['click', 'dispatch']);
  fireEvent.pointerDown(within(dialog).getByRole('button', { name: button }));
  expect(events()[2]).toMatchObject({ stage: 'bail', reason: 'processing' });
  await act(async () => { finish(); });

  expect(events().map(event => event.stage)).toEqual(['click', 'dispatch', 'bail', status === null ? 'error' : 'response', 'ui']);
  expect(events()[3]).toMatchObject(status === null
    ? { errorName: 'TypeError', message: '[redacted]' }
    : { status, ok: status === 200, redirected: false, contentType: 'application/json' });
  expect(events()[4].outcome).toBe(outcome);
  for (const event of events()) {
    expect(event).toMatchObject({
      approvalId: approval.id, actionType: approval.action_type, decision, surface: 'detail',
      pageId: events()[0].pageId, timestamp: expect.any(Number),
    });
    expect(JSON.stringify(event)).not.toContain('user@example.test');
  }
  expect(sendBeacon).toHaveBeenCalledTimes(5);
});

it('reports the batch decision stages for each selected approval', async () => {
  let resolve!: (value: ReturnType<typeof response>) => void;
  renderQueue(new Promise(finish => { resolve = finish; }));
  await screen.findByText('Create draft');
  fireEvent.click(screen.getByRole('button', { name: 'Select' }));
  fireEvent.click(screen.getAllByRole('checkbox')[0]);
  fireEvent.click(screen.getByRole('button', { name: 'Approve', exact: true }));
  await act(async () => { resolve(response(true)); });
  expect(fetchMock).toHaveBeenCalledWith('/api/approvals/batch', expect.objectContaining({ method: 'POST' }));
  const events = fetchMock.mock.calls
    .filter(([url]) => url === '/api/approval-decision-events')
    .map(([, init]) => JSON.parse(init.body));
  for (const { id, action_type } of cards) {
    const itemEvents = events.filter(event => event.approvalId === id);
    expect(itemEvents.map(event => event.stage)).toEqual(['click', 'dispatch', 'response', 'ui']);
    expect(itemEvents[3]).toMatchObject({ surface: 'batch', decision: 'approve', actionType: action_type, outcome: 'success' });
  }
});

it.each(decisions)('keeps the card and detail open and reports a failed $action', async ({ action, button, error }) => {
  let resolve!: (value: ReturnType<typeof response>) => void;
  renderQueue(new Promise((finish) => { resolve = finish; }));
  fireEvent.click(await screen.findByText('Create draft'));
  const dialog = await screen.findByRole('dialog');
  fireEvent.click(within(dialog).getByRole('button', { name: button }));

  const hapticsBeforeResponse = vibrate.mock.calls.length;
  await act(async () => { resolve(response(false)); });
  expect(await screen.findByText(error)).toBeVisible();
  expect(fetchMock).toHaveBeenCalledWith(`/api/approvals/create/${action}`, expect.objectContaining({ method: 'POST' }));
  expect(hapticsBeforeResponse).toBe(0);
  expect(vibrate).toHaveBeenCalledTimes(1);
  expect(vibrate).toHaveBeenLastCalledWith([30, 50, 30]);
  expect(dialog).toBeVisible();
  expect(screen.getAllByText('Create draft')).toHaveLength(2);
});

it.each(decisions)('only removes the card and gives success feedback after a successful $action', async ({ button, success }) => {
  let resolve!: (value: ReturnType<typeof response>) => void;
  renderQueue(new Promise((finish) => { resolve = finish; }));
  fireEvent.click(await screen.findByText('Create draft'));
  const dialog = await screen.findByRole('dialog');
  fireEvent.click(within(dialog).getByRole('button', { name: button }));

  expect(vibrate).not.toHaveBeenCalled();
  expect(dialog).toBeVisible();
  expect(screen.getAllByText('Create draft')).toHaveLength(2);

  await act(async () => { resolve(response(true)); });
  expect(await screen.findByText(success)).toBeVisible();
  expect(vibrate).toHaveBeenCalledWith([10, 50, 10]);
  await waitFor(() => expect(screen.queryByText('Create draft')).not.toBeInTheDocument());
});

it('shows both actual draft action types and the legacy alias in Email', async () => {
  renderQueue();
  await waitFor(() => expect(screen.getByText('Create calendar event')).toBeVisible());
  fireEvent.click(screen.getByRole('button', { name: /^Email/ }));

  await waitFor(() => expect(screen.queryByText('Create calendar event')).not.toBeInTheDocument());
  expect(screen.getByText('Create draft')).toBeVisible();
  expect(screen.getByText('Update draft')).toBeVisible();
  expect(screen.getByText('Legacy draft')).toBeVisible();
});
