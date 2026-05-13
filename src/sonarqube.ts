import axios from "axios";

// Returns a health factor (0.0–1.0) derived from SonarQube quality gate status.
// "OK" → 1.0 | "WARN" → 0.75 | "ERROR" → 0.5 | unknown → 0.0
export async function getQualityGateFactor(
  host: string,   // e.g. "https://sonarcloud.io"
  projectKey: string,
  token: string
): Promise<number> {
  const { data } = await axios.get(
    `${host}/api/qualitygates/project_status`,
    {
      params: { projectKey },
      headers: { Authorization: `Bearer ${token}` },
    }
  );

  const status: string = data.projectStatus?.status ?? "UNKNOWN";
  const map: Record<string, number> = { OK: 1.0, WARN: 0.75, ERROR: 0.5 };
  return map[status] ?? 0.0;
}
