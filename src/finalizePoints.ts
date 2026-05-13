import { getCoverageImpact } from "./codecov";
import { getQualityGateFactor } from "./sonarqube";
import { DripsWave } from "./dripswave";

export interface OracleConfig {
  codecov: { service: string; owner: string; repo: string; token: string };
  sonar:   { host: string; projectKey: string; token: string };
}

// healthFactor = average of CodeCov coverage ratio and SonarQube gate score
export async function finalizePoints(
  userId: string,
  basePoints: number,
  prId: number,
  config: OracleConfig
): Promise<number> {
  const [coverageFactor, qualityFactor] = await Promise.all([
    getCoverageImpact(
      config.codecov.service,
      config.codecov.owner,
      config.codecov.repo,
      prId,
      config.codecov.token
    ),
    getQualityGateFactor(
      config.sonar.host,
      config.sonar.projectKey,
      config.sonar.token
    ),
  ]);

  const healthFactor = (coverageFactor + qualityFactor) / 2;
  const finalPoints  = basePoints * healthFactor;

  console.log(
    `[finalizePoints] PR #${prId} | coverage=${coverageFactor.toFixed(2)} ` +
    `quality=${qualityFactor.toFixed(2)} → health=${healthFactor.toFixed(2)} ` +
    `| ${basePoints} → ${finalPoints.toFixed(2)} pts`
  );

  await DripsWave.updateRegistry(userId, finalPoints);
  return finalPoints;
}
