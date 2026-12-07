/** @jest-environment jsdom */

import type { GetServerSidePropsContext } from 'next';
import { getServerSession } from 'next-auth';
import { render, waitFor } from '@testing-library/react';
import ApprovalsPage, { getServerSideProps } from '@/pages/approvals';

jest.mock('next-auth', () => ({ getServerSession: jest.fn() }));
jest.mock('@/pages/api/auth/[...nextauth]', () => ({ authOptions: {} }));
jest.mock('@/components/approvals', () => ({ ApprovalQueue: () => null }));
jest.mock('@/components/layout/DashboardLayout', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('@/hooks/useSemanticToken', () => ({ useSemanticToken: () => 'black' }));

const context = { req: {}, res: {}, query: { user_id: 'other-account' } } as GetServerSidePropsContext;

describe('Approvals page session scope', () => {
  const originalFetch = global.fetch;
  const fetchMock = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    global.fetch = fetchMock;
    fetchMock.mockImplementation(async () => ({
      ok: true,
      json: async () => ({}),
    }));
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('uses the authenticated user, not an ID supplied in the page URL', async () => {
    jest.mocked(getServerSession).mockResolvedValue({ user: { id: 'signed-in+user' } });
    const result = await getServerSideProps(context);
    expect(result).toEqual({ props: { userId: 'signed-in+user' } });
    if (!('props' in result)) throw new Error('Expected authenticated page props');
    render(<ApprovalsPage {...await result.props} />);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith('/api/approvals?status=pending&user_id=signed-in%2Buser');
    });
    expect(fetchMock).not.toHaveBeenCalledWith('/api/user/profile');
  });

  it('redirects when the session has no authenticated user ID', async () => {
    jest.mocked(getServerSession).mockResolvedValue({ user: {} });
    await expect(getServerSideProps(context)).resolves.toEqual({
      redirect: { destination: '/auth/signin?callbackUrl=/approvals', permanent: false },
    });
  });
});
