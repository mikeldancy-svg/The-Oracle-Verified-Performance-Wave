import axios from "axios";

const BASE = "https://codecov.io/api/v2";

// Returns a health factor (0.0–1.0) based on coverage change for a PR.
// healthFactor = coverageAfter / coverageBefore (capped at 1.0)
export async function getCoverageImpact(
  service: string, // e.g. "github"
  owner: string,
  repo: string,
  prId: number,
  token: string
): Promise<number> {
  const headers = { Authorization: `Bearer ${token}` };

  const { data } = await axios.get(
    `${BASE}/${service}/${owner}/${repo}/pulls/${prId}`,
    { headers }
  );

  const before: number = data.base_totals?.coverage ?? 100;
  const after: number = data.head_totals?.coverage ?? 100;

  return Math.min(after / before, 1.0);
}
