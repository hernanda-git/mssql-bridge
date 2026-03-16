import "dotenv/config";
import { run } from "./db.js";

const schemaQuery = `
  SELECT
    c.TABLE_SCHEMA AS schema_name,
    c.TABLE_NAME AS table_name,
    c.COLUMN_NAME AS column_name,
    c.ORDINAL_POSITION AS ordinal_position,
    c.DATA_TYPE AS data_type,
    c.CHARACTER_MAXIMUM_LENGTH AS character_maximum_length,
    c.IS_NULLABLE AS is_nullable
  FROM INFORMATION_SCHEMA.COLUMNS c
  INNER JOIN INFORMATION_SCHEMA.TABLES t
    ON t.TABLE_SCHEMA = c.TABLE_SCHEMA AND t.TABLE_NAME = c.TABLE_NAME
  WHERE t.TABLE_TYPE IN ('BASE TABLE', 'VIEW')
  ORDER BY c.TABLE_SCHEMA, c.TABLE_NAME, c.ORDINAL_POSITION;
`;

try {
  const rows = await run(schemaQuery, { timeoutMs: 60_000 });
  process.stdout.write(JSON.stringify(rows, null, 2) + "\n");
} catch (err) {
  process.stderr.write(String(err?.message ?? err) + "\n");
  process.exit(1);
}
