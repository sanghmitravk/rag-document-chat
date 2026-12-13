import { execSync } from "child_process";
import path from "path";

const databaseUser = process.env.USER || "postgres";
const databaseUrl =
  process.env.TEST_DATABASE_URL ??
  `postgresql://${databaseUser}@localhost:5432/virallens_test?schema=public`;

export default async function globalSetup() {
  execSync("npx prisma migrate deploy", {
    cwd: path.resolve(__dirname, ".."),
    env: { ...process.env, DATABASE_URL: databaseUrl },
    stdio: "inherit",
  });
}
