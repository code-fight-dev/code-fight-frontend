import { spawnSync } from "node:child_process";
import { prepareDatabase } from "./database";
import { apiURL, composeArguments, composeEnvironment, frontendURL } from "./environment";

function run(
  command: string,
  args: string[],
  env: NodeJS.ProcessEnv = composeEnvironment,
) {
  const result = spawnSync(command, args, { env, stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

const action = process.argv[2];
if (action === "up") {
  run("docker", [
    ...composeArguments,
    "up",
    "--build",
    "--wait",
    "--wait-timeout",
    "600",
  ]);
  prepareDatabase("UPDATE tasks SET is_active = (slug = 'mirror-log');");
  console.log(`E2E Frontend: ${frontendURL}; API: ${apiURL}`);
} else if (action === "down") {
  run("docker", [...composeArguments, "down", "--volumes", "--remove-orphans"]);
} else if (action === "test") {
  run(
    "bunx",
    [
      "playwright",
      "test",
      "--workers=1",
      ...process.argv.slice(3).filter((arg) => arg !== "--"),
    ],
    {
      ...composeEnvironment,
      PLAYWRIGHT_BASE_URL: frontendURL,
      PLAYWRIGHT_COMPOSE_API_URL: apiURL,
      PLAYWRIGHT_EXTERNAL_SERVER: "1",
    },
  );
} else if (action === "logs") {
  run("docker", [...composeArguments, "logs", "--no-color"]);
} else {
  throw new Error("Expected up, down, test or logs");
}
