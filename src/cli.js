import "dotenv/config";
import { run } from "./db.js";

const raw = process.argv.slice(2).join(" ").trim();
if (!raw) {
  process.stderr.write(
    "Usage: npm run query -- \"SELECT ...\"\n"
  );
  process.exit(1);
}

try {
  const rows = await run(raw, { timeoutMs: 60_000 });
  process.stdout.write(JSON.stringify(rows, null, 2) + "\n");
} catch (err) {
  process.stderr.write(String(err?.message ?? err) + "\n");
  process.exit(2);
}
