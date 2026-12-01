import { execSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

const MIN_NODE_MAJOR = 20;

function fail(message) {
  console.error(`\n[setup] ${message}\n`);
  process.exit(1);
}

function run(command) {
  console.log(`\n[setup] $ ${command}`);
  execSync(command, { stdio: "inherit" });
}

function readEnvKeys(path) {
  if (!existsSync(path)) return {};
  const entries = {};
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (match) entries[match[1]] = match[2];
  }
  return entries;
}

const nodeMajor = Number(process.versions.node.split(".")[0]);
if (nodeMajor < MIN_NODE_MAJOR) {
  fail(`Node ${MIN_NODE_MAJOR}+ é obrigatório (encontrado ${process.versions.node}).`);
}

if (!existsSync(".env")) {
  fail("Arquivo .env ausente. Copie .env.example para .env e preencha DATABASE_URL/SESSION_SECRET.");
}

const fileEnv = readEnvKeys(".env");
if (!process.env.DATABASE_URL && !fileEnv.DATABASE_URL) {
  fail("DATABASE_URL não definida no .env.");
}

if (!existsSync("node_modules")) {
  run("npm install");
} else {
  console.log("[setup] node_modules já existe — pulando npm install.");
}

run("npx drizzle-kit push");

console.log("\n[setup] Pronto. Rode `npm run dev` e abra http://localhost:3000/login.\n");
