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
  jest.clearAllMocks();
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
