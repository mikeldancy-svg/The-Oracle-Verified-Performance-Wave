import { finalizePoints, OracleConfig } from "./finalizePoints";

const config: OracleConfig = {
  codecov: {
    service: process.env.CODECOV_SERVICE ?? "github",
    owner:   process.env.CODECOV_OWNER   ?? "my-org",
    repo:    process.env.CODECOV_REPO    ?? "my-repo",
    token:   process.env.CODECOV_TOKEN   ?? "",
  },
  sonar: {
    host:       process.env.SONAR_HOST        ?? "https://sonarcloud.io",
    projectKey: process.env.SONAR_PROJECT_KEY ?? "my-org_my-repo",
    token:      process.env.SONAR_TOKEN       ?? "",
  },
};

// Example: contributor "alice" earned 100 base points for PR #42
finalizePoints("alice", 100, 42, config)
  .then((pts) => console.log(`Final awarded points: ${pts.toFixed(2)}`))
  .catch(console.error);
