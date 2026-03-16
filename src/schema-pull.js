import "dotenv/config";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { run, getSchemaFolderName, databaseName } from "./db.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function groupBy(rows, keyFn) {
  const m = new Map();
  for (const r of rows) {
    const k = keyFn(r);
    const arr = m.get(k);
    if (arr) arr.push(r);
    else m.set(k, [r]);
  }
  return m;
}

async function main() {
  const folderName = getSchemaFolderName();
  if (!folderName) {
    process.stderr.write("No database name in config; set DB_NAME or use DB_CONNECTION_STRING with Initial Catalog.\n");
    process.exit(1);
  }

  const schemaDir = path.resolve(__dirname, "..", "schema", folderName);
  fs.mkdirSync(schemaDir, { recursive: true });

  const tables = await run(`
    SELECT
      TABLE_SCHEMA AS schema_name,
      TABLE_NAME AS table_name,
      TABLE_TYPE AS table_type
    FROM INFORMATION_SCHEMA.TABLES
    WHERE TABLE_TYPE IN ('BASE TABLE', 'VIEW')
    ORDER BY TABLE_SCHEMA, TABLE_NAME;
  `);

  const columns = await run(`
    SELECT
      TABLE_SCHEMA AS schema_name,
      TABLE_NAME AS table_name,
      COLUMN_NAME AS column_name,
      ORDINAL_POSITION AS ordinal_position,
      DATA_TYPE AS data_type,
      CHARACTER_MAXIMUM_LENGTH AS character_maximum_length,
      NUMERIC_PRECISION AS numeric_precision,
      NUMERIC_SCALE AS numeric_scale,
      DATETIME_PRECISION AS datetime_precision,
      IS_NULLABLE AS is_nullable,
      COLUMN_DEFAULT AS column_default
    FROM INFORMATION_SCHEMA.COLUMNS
    ORDER BY TABLE_SCHEMA, TABLE_NAME, ORDINAL_POSITION;
  `);

  const identityCols = await run(`
    SELECT
      s.name AS schema_name,
      t.name AS table_name,
      c.name AS column_name,
      CAST(c.is_identity AS bit) AS is_identity
    FROM sys.tables t
    INNER JOIN sys.schemas s ON s.schema_id = t.schema_id
    INNER JOIN sys.columns c ON c.object_id = t.object_id
    WHERE c.is_identity = 1;
  `);

  const pkCols = await run(`
    SELECT
      kcu.TABLE_SCHEMA AS schema_name,
      kcu.TABLE_NAME AS table_name,
      kcu.COLUMN_NAME AS column_name,
      kcu.ORDINAL_POSITION AS ordinal_position
    FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS tc
    INNER JOIN INFORMATION_SCHEMA.KEY_COLUMN_USAGE kcu
      ON tc.CONSTRAINT_NAME = kcu.CONSTRAINT_NAME
     AND tc.TABLE_SCHEMA = kcu.TABLE_SCHEMA
     AND tc.TABLE_NAME = kcu.TABLE_NAME
    WHERE tc.CONSTRAINT_TYPE = 'PRIMARY KEY'
    ORDER BY kcu.TABLE_SCHEMA, kcu.TABLE_NAME, kcu.ORDINAL_POSITION;
  `);

  const foreignKeys = await run(`
    SELECT
      fk.name AS fk_name,
      sch_from.name AS from_schema,
      t_from.name AS from_table,
      c_from.name AS from_column,
      sch_to.name AS to_schema,
      t_to.name AS to_table,
      c_to.name AS to_column,
      fkc.constraint_column_id AS column_ordinal,
      fk.delete_referential_action_desc AS on_delete,
      fk.update_referential_action_desc AS on_update
    FROM sys.foreign_keys fk
    INNER JOIN sys.foreign_key_columns fkc
      ON fkc.constraint_object_id = fk.object_id
    INNER JOIN sys.tables t_from
      ON t_from.object_id = fkc.parent_object_id
    INNER JOIN sys.schemas sch_from
      ON sch_from.schema_id = t_from.schema_id
    INNER JOIN sys.columns c_from
      ON c_from.object_id = t_from.object_id
     AND c_from.column_id = fkc.parent_column_id
    INNER JOIN sys.tables t_to
      ON t_to.object_id = fkc.referenced_object_id
    INNER JOIN sys.schemas sch_to
      ON sch_to.schema_id = t_to.schema_id
    INNER JOIN sys.columns c_to
      ON c_to.object_id = t_to.object_id
     AND c_to.column_id = fkc.referenced_column_id
    ORDER BY sch_from.name, t_from.name, fk.name, fkc.constraint_column_id;
  `);

  const identitySet = new Set(
    identityCols.map((r) => `${r.schema_name}.${r.table_name}.${r.column_name}`)
  );

  const columnsByTable = groupBy(columns, (r) => `${r.schema_name}.${r.table_name}`);
  const pkByTable = groupBy(pkCols, (r) => `${r.schema_name}.${r.table_name}`);
  const fkByTable = groupBy(foreignKeys, (r) => `${r.from_schema}.${r.from_table}`);

  const tableList = [];
  for (const t of tables) {
    const key = `${t.schema_name}.${t.table_name}`;
    const cols = (columnsByTable.get(key) ?? []).map((c) => ({
      name: c.column_name,
      ordinalPosition: Number(c.ordinal_position),
      type: c.data_type,
      nullable: String(c.is_nullable).toUpperCase() === "YES",
      maxLength: c.character_maximum_length == null ? null : Number(c.character_maximum_length),
      numericPrecision: c.numeric_precision == null ? null : Number(c.numeric_precision),
      numericScale: c.numeric_scale == null ? null : Number(c.numeric_scale),
      datetimePrecision: c.datetime_precision == null ? null : Number(c.datetime_precision),
      default: c.column_default ?? null,
      identity: identitySet.has(`${t.schema_name}.${t.table_name}.${c.column_name}`)
    }));

    const pk = (pkByTable.get(key) ?? [])
      .sort((a, b) => Number(a.ordinal_position) - Number(b.ordinal_position))
      .map((r) => r.column_name);

    const fks = (fkByTable.get(key) ?? []);
    const fksByName = groupBy(fks, (r) => r.fk_name);
    const foreignKeyList = [...fksByName.entries()].map(([fkName, parts]) => {
      const sorted = [...parts].sort(
        (a, b) => Number(a.column_ordinal) - Number(b.column_ordinal)
      );
      return {
        name: fkName,
        columns: sorted.map((p) => p.from_column),
        referencedTable: {
          schema: sorted[0]?.to_schema ?? null,
          name: sorted[0]?.to_table ?? null,
          columns: sorted.map((p) => p.to_column)
        },
        onDelete: sorted[0]?.on_delete ?? null,
        onUpdate: sorted[0]?.on_update ?? null
      };
    });

    const tableDef = {
      schema: t.schema_name,
      name: t.table_name,
      type: t.table_type,
      primaryKey: pk,
      columns: cols,
      foreignKeys: foreignKeyList
    };

    const fileName = `${t.schema_name}.${t.table_name}.json`;
    const filePath = path.join(schemaDir, fileName);
    fs.writeFileSync(filePath, JSON.stringify(tableDef, null, 2) + "\n", "utf8");
    tableList.push({ key, type: t.table_type, pk, tableDef });
  }

  const instructionsLines = [
    `# Database: ${databaseName || folderName}`,
    "",
    "Schema pulled from this database. Use this folder when writing queries for natural-language questions.",
    "",
    "## Tables",
    ""
  ];

  for (const { key, type, pk, tableDef } of tableList) {
    instructionsLines.push(`### \`${key}\` (${type})`);
    instructionsLines.push("");
    if (pk.length) {
      instructionsLines.push(`- **Primary key**: ${pk.join(", ")}`);
    }
    instructionsLines.push(`- **Columns**: ${tableDef.columns.map((c) => c.name).join(", ")}`);
    if (tableDef.foreignKeys.length) {
      instructionsLines.push(`- **References**: ${tableDef.foreignKeys.map((f) => `${f.referencedTable.schema}.${f.referencedTable.name}`).join(", ")}`);
    }
    instructionsLines.push("");
  }

  instructionsLines.push("## Quick reference");
  instructionsLines.push("");
  instructionsLines.push("Refer to the table JSON files in this folder (e.g. `dbo.Users.json`) for full column types and foreign keys. Use `INSTRUCTIONS.md` (this file) to pick the right table for a task.");
  instructionsLines.push("");

  const instructionsPath = path.join(schemaDir, "INSTRUCTIONS.md");
  fs.writeFileSync(instructionsPath, instructionsLines.join("\n"), "utf8");

  process.stdout.write(`Wrote schema to schema/${folderName}/ (${tableList.length} tables, INSTRUCTIONS.md)\n`);
}

main().catch((err) => {
  process.stderr.write(String(err?.stack ?? err) + "\n");
  process.exitCode = 1;
});
