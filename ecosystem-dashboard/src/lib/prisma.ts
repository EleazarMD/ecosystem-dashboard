// Stub prisma client - replace with actual implementation when needed
const stubModel = () => ({
  findMany: async (_args?: unknown): Promise<any[]> => [],
  findUnique: async (_args?: unknown): Promise<any> => null,
  count: async (_args?: unknown): Promise<number> => 0,
});

export const prisma = {
  user: stubModel(),
  agent: stubModel(),
  alert: stubModel(),
  activity: stubModel(),
  tenant: stubModel(),
};
export default prisma;
