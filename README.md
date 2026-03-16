<p align="center">
  <img src="https://img.shields.io/badge/Node.js-18+-339933?style=for-the-badge&logo=node.js&logoColor=white" alt="Node 18+"/>
  <img src="https://img.shields.io/badge/SQL%20Server-Microsoft-CC2927?style=for-the-badge&logo=microsoft-sql-server&logoColor=white" alt="MS SQL Server"/>
  <img src="https://img.shields.io/badge/Agentic-Cursor%20%7C%20Windsurf%20%7C%20Claude-000000?style=for-the-badge" alt="Agentic IDEs"/>
</p>

# mssql-bridge

> **Natural language → SQL.** A minimal bridge that lets you query Microsoft SQL Server from the terminal and from **agentic IDEs** (Cursor, Windsurf, Claude Code) or **CLIs** (e.g. Claude CLI). Ask in plain language—*"which users have admin permission?"*—and the agent runs the right SQL and returns results.

---

## Table of contents

- [Quick start](#quick-start)
- [What it does](#what-it-does)
- [Prerequisites](#prerequisites)
- [Setup](#setup)
- [How it works](#how-it-works)
- [Agent walkthroughs](#agent-walkthroughs)
- [Project structure](#project-structure)
- [Usage & workflows](#usage--workflows)
- [Commands reference](#commands-reference)
- [Example task](#example-task)
- [Troubleshooting](#troubleshooting)
- [Summary](#summary)

---

## Quick start

```bash
git clone <your-repo>/mssql-bridge && cd mssql-bridge
npm install
cp .env.example .env   # edit with your DB credentials
npm run query -- "SELECT 1 AS test"   # verify connection
npm run schema:pull   # one-time: dump schema for your agent
```

Then in your agentic IDE or CLI: ask *"Which users have admin permission?"* — the agent uses the `schema/` folder and runs `npm run query` to return results.

---

## What it does

| | |
|---|---|
| **Connects** | To MS SQL Server using credentials from `.env` |
| **Runs SQL** | Via CLI: `npm run query -- "SELECT ..."` → JSON to stdout |
| **Caches schema** | Tables, columns, keys under `schema/<DatabaseName>/` so your agent can generate accurate SQL without hitting the DB on every question |

**Two workflows:**

1. **Schema** — Pull DB structure once (or when it changes) into `schema/<DatabaseName>/`.
2. **Query** — Ask in natural language; the agent reads the schema, writes SQL, runs it through this bridge.

---

## Prerequisites

- **Node.js** v18+
- **MS SQL Server** access (host, database, user, password)
- **Agentic IDE or CLI** (Cursor, Windsurf, Claude Code, Claude CLI) — optional but recommended for natural-language questions

---

## Setup

### 1. Install

```bash
cd mssql-bridge
npm install
```

### 2. Configure database

Copy the example env and set your credentials:

```bash
# Windows
copy .env.example .env

# macOS / Linux
cp .env.example .env
```

**Option A — Connection string**

```env
DB_CONNECTION_STRING=Server=your_server;Initial Catalog=your_database;User Id=your_user;Password=your_password;TrustServerCertificate=True;
```

**Option B — Separate variables**

```env
DB_HOST=localhost
DB_USER=your_user
DB_PASS=your_password
DB_NAME=your_database
DB_PORT=1433
```

### 3. Test connection

```bash
npm run query -- "SELECT 1 AS test"
```

Expected: `[{ "test": 1 }]`.

### 4. Pull schema (first time or after DB changes)

```bash
npm run schema:pull
```

Creates/updates `schema/<YourDatabaseName>/` with:

- One JSON file per table (e.g. `dbo.Users.json`)
- `INSTRUCTIONS.md` — overview and quick reference for the agent

> Run schema pull in a **separate** prompt from "ask a question" prompts.

---

## How it works

```mermaid
flowchart LR
  subgraph You
    Q["Natural language question"]
  end
  subgraph Agent
    R[Read schema/]
    G[Generate SELECT]
    C["npm run query"]
  end
  subgraph mssql-bridge
    DB[(MS SQL Server)]
  end
  Q --> R --> G --> C --> DB
  DB --> JSON[JSON result]
  JSON --> You
```

1. You ask in natural language (e.g. in Cursor or Claude CLI).
2. The agent reads `schema/<DatabaseName>/` (INSTRUCTIONS.md + table JSONs).
3. It generates a `SELECT` and runs `npm run query -- "SELECT ..."` from the project root.
4. The bridge executes the query and returns JSON; the agent shows you the result.

---

## Agent walkthroughs

After setup, use mssql-bridge from any agentic environment. The agent must run commands from the **project root** and, for natural-language questions, read the `schema/` folder.

### Cursor

1. Open this project in Cursor.
2. The rule `.cursor/rules/mssql-bridge.mdc` tells the agent to use this bridge for DB questions.
3. **Schema (once):** In chat: *"Pull schema for this database"* → agent runs `npm run schema:pull`.
4. **Query:** Ask e.g. *"Which users have admin permission?"* → agent uses schema, runs `npm run query`, shows result.

Raw SQL in terminal: `npm run query -- "SELECT TOP 10 * FROM dbo.YourTable"`.

---

### Windsurf

1. Open the `mssql-bridge` folder in Windsurf.
2. Add context: for DB questions, use this project — `npm run schema:pull` only when asked to refresh schema; for queries, read `schema/<DatabaseName>/`, generate `SELECT`, run `npm run query -- "<SQL>"` from project root.
3. **Schema (once):** *"Pull schema for this database"* or *"Run schema pull for mssql-bridge"*.
4. **Query:** *"Which users have admin permission?"* — agent uses schema and runs the query.

If the schema folder name is unclear: *"List the contents of schema/"*.

---

### Claude Code / Claude (IDE)

1. Open mssql-bridge in your Claude IDE with project context.
2. Tell the agent: *"For database questions, use mssql-bridge in this project; run commands from the project root."*
3. **Schema (once):** *"Pull the database schema for mssql-bridge"* or *"Run npm run schema:pull in mssql-bridge"*.
4. **Query:** *"Which users have admin permission?"* — agent reads schema, runs `npm run query`, shows JSON.

---

### Agentic CLI (e.g. Claude CLI)

1. Start the CLI from the project directory:
   ```bash
   cd /path/to/mssql-bridge
   claude   # or your CLI
   ```
2. **Schema (once):** *"Pull the database schema: run npm run schema:pull in the current directory."* Then confirm `schema/<DatabaseName>/` exists (e.g. *"List the schema directory"*).
3. **Query:** *"Which users have admin permission? Use the schema in schema/ to write a SELECT and run it with npm run query."*
4. **Optional — pin the workflow:** At session start: *"This project is mssql-bridge. For DB questions, read schema/<DatabaseName>/ then run: npm run query -- \"<SQL>\". Do not run schema:pull unless I ask to refresh schema."*

> **Tip:** If the CLI isn’t in the project, say explicitly: *"From the mssql-bridge folder, run npm run schema:pull"* and give the full path.

---

## Project structure

```
mssql-bridge/
├── .env                 # DB credentials (from .env.example)
├── .env.example         # Template
├── package.json
├── README.md
├── schema/              # Schema cache (from schema:pull)
│   └── <DatabaseName>/
│       ├── INSTRUCTIONS.md
│       ├── dbo.Users.json
│       └── ...
└── src/
    ├── db.js            # Connection & run()
    ├── cli.js           # Query CLI
    ├── schema.js        # Print schema to stdout
    └── schema-pull.js   # Write schema to schema/<DatabaseName>/
```

---

## Usage & workflows

### Workflow 1: Schema (separate prompt)

**When:** First time or after DB structure changes.

1. Open your agentic IDE/CLI in this project.
2. Say: *"Pull schema for this database"* or *"Refresh the schema"*.
3. Agent runs `npm run schema:pull` → `schema/<DatabaseName>/` is created/updated.

Do **not** mix schema pull with "ask a question" in the same prompt.

---

### Workflow 2: Query (natural language)

**When:** You want data (e.g. *"which users have admin permission"*, *"list last week's orders"*).

1. Schema must have been pulled at least once (Workflow 1).
2. In IDE chat or CLI, ask in plain language: *"Tell me which users have admin permission."*
3. Agent reads schema, generates `SELECT`, runs `npm run query`, shows result.

The agent does **not** run `schema:pull` in this prompt; it only uses the existing schema folder.

---

### Running raw SQL (no agent)

```bash
npm run query -- "SELECT TOP 10 * FROM dbo.YourTable"
```

Output: JSON to stdout.

---

## Commands reference

| Command | Description |
|--------|-------------|
| `npm run schema:pull` | Create/update `schema/<DatabaseName>/` (table JSONs + INSTRUCTIONS.md) |
| `npm run schema` | Print schema as JSON to stdout (one-off) |
| `npm run query -- "SQL"` | Execute SQL and print result as JSON |

---

## Example task

**Goal:** Answer *"Which users have admin permission?"* with mssql-bridge and your agent.

Assume tables like `Users` and `Roles` (or `UserRoles`); "admin" is a role name or flag.

1. **Setup:** Create `.env` from `.env.example`, then `npm run schema:pull`. Check `schema/<YourDatabaseName>/` for `INSTRUCTIONS.md` and e.g. `dbo.Users.json`, `dbo.Roles.json`.
2. **Ask:** In a new chat/turn: *"Tell me which users have admin permission."* (or *"List all users with admin role"*, *"Who has admin access?"*).
3. **Under the hood:** Agent resolves DB folder from `.env`, reads INSTRUCTIONS + table JSONs, infers how "admin" is represented, writes a `SELECT`, runs `npm run query -- "SELECT ..."`, shows you the JSON (or a summary).
4. **Result:** You get the list of users with admin permission.

---

## Troubleshooting

| Issue | Fix |
|-------|-----|
| **No schema folder** | Run `npm run schema:pull` once, then ask again. |
| **Wrong or empty result** | Schema may use different names (e.g. `Permission` vs `Role`). Say: *"Use the table that stores permissions"* or *"Check schema/MyAppDb/INSTRUCTIONS.md for the correct table."* |
| **Connection error** | Check `.env` (server, database, user, password, port). Test: `npm run query -- "SELECT 1 AS test"`. |

---

## Summary

| Step | Action |
|------|--------|
| 1 | `npm install`, copy `.env.example` → `.env`, set credentials |
| 2 | Test: `npm run query -- "SELECT 1 AS test"` |
| 3 | Pull schema (separate prompt): `npm run schema:pull` |
| 4 | Ask questions in your agentic IDE or CLI; agent uses schema + bridge to run SQL and show results |

mssql-bridge is minimal: connection, schema cache, and a CLI—no extra domain logic. Use it from the terminal or from any agentic IDE/CLI with natural language.

---

<p align="center">
  <sub>Use with Cursor, Windsurf, Claude Code, or Claude CLI — ask in plain language, get SQL results.</sub>
</p>
