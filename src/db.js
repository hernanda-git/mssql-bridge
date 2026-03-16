import sql from "mssql";

function envBool(name, fallback = false) {
  const v = process.env[name];
  if (v == null || v === "") return fallback;
  return ["1", "true", "yes", "y", "on"].includes(String(v).trim().toLowerCase());
}

/**
 * Parse ADO.NET-style connection string into node-mssql config.
 * e.g. Server=host;Initial Catalog=db;User Id=u;Password=p;TrustServerCertificate=True;
 */
function parseConnectionString(s) {
  const parts = s.split(";").map((p) => p.trim()).filter(Boolean);
  const map = {};
  for (const part of parts) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    const key = part.slice(0, eq).trim();
    const value = part.slice(eq + 1).trim();
    map[key] = value;
  }

  const get = (key) => {
    const k = Object.keys(map).find((x) => x.toLowerCase() === key.toLowerCase());
    return (k ? map[k] : "").replace(/^(Server|Data Source)=/i, "").trim();
  };
  const getRaw = (key) => {
    const k = Object.keys(map).find((x) => x.toLowerCase() === key.toLowerCase());
    return (k ? map[k] : "").trim();
  };
  const server = get("Server") || get("Data Source");
  const [host, portPart] = server.includes(",") ? server.split(",").map((x) => x.trim()) : [server, null];
  const port = portPart ? parseInt(portPart, 10) : 1433;
  const encryptFromString = getRaw("Encrypt");
  const trustFromString = getRaw("TrustServerCertificate");
  const appName = getRaw("Application Name") || "mssql-bridge";

  return {
    user: get("User Id") || get("User ID") || get("UID"),
    password: get("Password") || get("Pwd"),
    server: host,
    database: get("Initial Catalog") || get("Database"),
    port: Number.isFinite(port) ? port : 1433,
    options: {
      encrypt: encryptFromString ? /true|1|yes/i.test(encryptFromString) : envBool("DB_ENCRYPT", false),
      trustServerCertificate: trustFromString ? /true|1|yes/i.test(trustFromString) : true,
      enableArithAbort: true,
      appName
    },
    pool: {
      max: 10,
      min: 0,
      idleTimeoutMillis: 30000
    }
  };
}

function buildConfig() {
  const conn = process.env.DB_CONNECTION_STRING?.trim();
  if (conn) {
    return parseConnectionString(conn);
  }
  return {
    user: process.env.DB_USER,
    password: process.env.DB_PASS,
    server: process.env.DB_HOST,
    database: process.env.DB_NAME,
    port: process.env.DB_PORT ? Number(process.env.DB_PORT) : 1433,
    options: {
      encrypt: envBool("DB_ENCRYPT", false),
      trustServerCertificate: envBool("DB_TRUST_SERVER_CERTIFICATE", true),
      enableArithAbort: true
    },
    pool: {
      max: 10,
      min: 0,
      idleTimeoutMillis: 30000
    }
  };
}

export const config = buildConfig();

/** Database name from current config (may be empty if not set). */
export const databaseName = config.database ?? "";

/**
 * Sanitize database name for use as a filesystem folder name.
 * Replaces spaces and invalid path chars with underscore.
 */
export function sanitizeDbName(name) {
  if (typeof name !== "string" || !name.trim()) return "";
  return name.trim().replace(/[\s\\/:*?"<>|]/g, "_").replace(/_+/g, "_") || "default";
}

/** Folder name to use under schema/ for the current database. */
export function getSchemaFolderName() {
  return sanitizeDbName(databaseName);
}

export async function run(queryText, { timeoutMs = 30_000 } = {}) {
  const pool = await sql.connect(config);
  try {
    const req = pool.request();
    req.timeout = timeoutMs;
    const result = await req.query(queryText);
    return result.recordset ?? [];
  } finally {
    await pool.close();
  }
}
