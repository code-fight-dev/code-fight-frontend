export const stackEnvironment = {
  COMPOSE_PROJECT_NAME: "codefight-playwright",
  COMPOSE_DISABLE_ENV_FILE: "1",
  BACKEND_PORT: process.env.PLAYWRIGHT_API_PORT ?? "18080",
  FRONTEND_PORT: process.env.PLAYWRIGHT_FRONTEND_PORT ?? "13000",
  JUDGE_API_TOKEN: "playwright-isolated-judge-api-token",
  JUDGE_CALLBACK_TOKEN: "playwright-isolated-judge-callback-token",
};

export const frontendURL = `http://localhost:${stackEnvironment.FRONTEND_PORT}`;
export const apiURL = `http://localhost:${stackEnvironment.BACKEND_PORT}`;
export const composeEnvironment = {
  ...process.env,
  ...stackEnvironment,
  ALLOWED_ORIGINS: frontendURL,
  FRONTEND_PUBLIC_URL: frontendURL,
  BACKEND_PUBLIC_URL: apiURL,
  NEXT_PUBLIC_API_BASE_URL: apiURL,
};
export const composeArguments = [
  "compose",
  "--project-name",
  "codefight-playwright",
  "-f",
  "e2e/compose.yaml",
];
