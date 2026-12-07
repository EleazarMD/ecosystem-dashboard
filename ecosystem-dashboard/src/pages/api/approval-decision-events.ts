import type { NextApiRequest, NextApiResponse } from 'next';
import { getServerSession } from 'next-auth';
import { authOptions } from './auth/[...nextauth]';
import { parseDecisionEvent } from '@/lib/approval-decision-events';

export const config = { api: { bodyParser: { sizeLimit: '1kb' } } };

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).end();
  }

  const session = await getServerSession(req, res, authOptions);
  if (!session?.user?.id) return res.status(401).end();

  const { origin, host, 'sec-fetch-site': fetchSite } = req.headers;
  if (!host || (origin !== `https://${host}` && origin !== `http://${host}`) ||
      (fetchSite && fetchSite !== 'same-origin')) return res.status(403).end();

  const event = parseDecisionEvent(req.body);
  if (!event) return res.status(400).end();

  console.info(JSON.stringify({ event: 'approval_decision', at: new Date().toISOString(), ...event }));
  return res.status(204).end();
}
