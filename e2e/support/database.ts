import { execFileSync } from "node:child_process";
import { composeArguments, composeEnvironment } from "./environment";

export function prepareDatabase(sql: string) {
  return execFileSync(
    "docker",
    [
      ...composeArguments,
      "exec",
      "-T",
      "postgres",
      "psql",
      "-U",
      "codefight",
      "-d",
      "codefight_e2e",
      "-v",
      "ON_ERROR_STOP=1",
      "-c",
      sql,
    ],
    { env: composeEnvironment, encoding: "utf8" },
  );
}

export function makeOrganizer(id: string) {
  if (!/^[\da-f-]{36}$/i.test(id)) throw new Error("Expected a user UUID");
  prepareDatabase(
    `UPDATE users SET role = 'organizer', role_version = role_version + 1 WHERE id = '${id}'::uuid;`,
  );
}
