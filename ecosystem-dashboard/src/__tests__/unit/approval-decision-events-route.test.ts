import type { NextApiRequest, NextApiResponse } from 'next';
import { getServerSession } from 'next-auth';
import handler, { config } from '@/pages/api/approval-decision-events';

jest.mock('next-auth', () => ({ getServerSession: jest.fn() }));
jest.mock('@/pages/api/auth/[...nextauth]', () => ({ authOptions: {} }));

const session = jest.mocked(getServerSession);
const event = {
  approvalId: '98195dba-fdcf-4cec-a0d0-bb2cdfafaceb', actionType: 'create_email_draft',
  decision: 'approve', surface: 'detail', pageId: 'ca396a40aa614c1a80a526397e05868e',
  timestamp: 1740000000000, stage: 'click',
};

function request(body: unknown, origin = 'https://dashboard.example.test') {
  const req = {
    method: 'POST',
    headers: { host: 'dashboard.example.test', origin, cookie: 'never-log-this' },
    body,
  } as NextApiRequest;
  const res = { status: jest.fn().mockReturnThis(), end: jest.fn() };
  return { req, res: res as unknown as NextApiResponse };
}

afterEach(() => jest.restoreAllMocks());

it('requires a session and does not log unauthenticated input', async () => {
  session.mockResolvedValue(null);
  const log = jest.spyOn(console, 'info').mockImplementation(() => {});
  const { req, res } = request(event);
  await handler(req, res);
  expect(res.status).toHaveBeenCalledWith(401);
  expect(log).not.toHaveBeenCalled();
});

it('accepts only the event fields and logs one timestamped line', async () => {
  session.mockResolvedValue({ user: { id: 'user-not-logged' } });
  const log = jest.spyOn(console, 'info').mockImplementation(() => {});
  const { req, res } = request({ ...event, email: 'user@example.test', payload: { subject: 'private' }, userAgent: 'private' });
  await handler(req, res);
  expect(config.api.bodyParser.sizeLimit).toBe('1kb');
  expect(res.status).toHaveBeenCalledWith(204);
  expect(log).toHaveBeenCalledTimes(1);
  const row = JSON.parse(log.mock.calls[0][0]);
  expect(row).toEqual({ event: 'approval_decision', at: expect.any(String), ...event });
  expect(row.at).toEqual(new Date(row.at).toISOString());
});

it.each([
  [{ ...event, stage: 'error', errorName: 'TypeError', message: 'user@example.test' }, 'https://dashboard.example.test', 400],
  [{ ...event, actionType: 'private_message' }, 'https://dashboard.example.test', 400],
  [event, 'https://other.example.test', 403],
])('rejects unsafe data or an off-origin post', async (body, origin, status) => {
  session.mockResolvedValue({ user: { id: 'reviewer' } });
  const log = jest.spyOn(console, 'info').mockImplementation(() => {});
  const { req, res } = request(body, origin);
  await handler(req, res);
  expect(res.status).toHaveBeenCalledWith(status);
  expect(log).not.toHaveBeenCalled();
});
