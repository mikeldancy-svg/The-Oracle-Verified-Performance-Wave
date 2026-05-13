// In-memory registry stub — replace with real on-chain / API calls.
const registry = new Map<string, number>();

export const DripsWave = {
  async updateRegistry(userId: string, points: number): Promise<void> {
    const prev = registry.get(userId) ?? 0;
    registry.set(userId, prev + points);
    console.log(`[DripsWave] ${userId}: ${prev} → ${prev + points} pts`);
  },

  getRegistry(): ReadonlyMap<string, number> {
    return registry;
  },
};
