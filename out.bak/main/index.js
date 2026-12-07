"use strict";
const electron = require("electron");
const path = require("path");
const os = require("os");
const fs = require("fs");
const child_process = require("child_process");
const promises = require("fs/promises");
const crypto = require("crypto");
const http = require("http");
const net = require("net");
const url = require("url");
const https = require("https");
let win = null;
const setWindow = (w) => {
  win = w;
};
const getWindow = () => win;
const FLUSH_MS$1 = 40;
const alive = () => !!win && !win.isDestroyed() && !win.webContents.isDestroyed();
function raw(channel, payload) {
  if (alive()) win.webContents.send(channel, payload);
}
function timer() {
  let t = null;
  return {
    schedule(fn) {
      if (t) return;
      t = setTimeout(fn, FLUSH_MS$1);
      t.unref?.();
    },
    cancel() {
      if (!t) return;
      clearTimeout(t);
      t = null;
    }
  };
}
const deltaQ = [];
const deltaT = timer();
function flushDeltas() {
  deltaT.cancel();
  if (!deltaQ.length) return;
  const items = deltaQ.splice(0, deltaQ.length);
  const merged = [];
  for (const d of items) {
    const prev = merged[merged.length - 1];
    if (prev && prev.t === d.t && prev.sessionId === d.sessionId && prev.id === d.id) {
      prev.text += d.text;
    } else {
      merged.push({ ...d });
    }
  }
  for (const d of merged) raw("agent:event", d);
}
function dropPending(sessionId, t) {
  for (let i = deltaQ.length - 1; i >= 0; i--) if (deltaQ[i].sessionId === sessionId && deltaQ[i].t === t) deltaQ.splice(i, 1);
}
let previewState;
const previewT = timer();
function flushPreview() {
  previewT.cancel();
  if (previewState === void 0) return;
  raw("preview:state", previewState);
  previewState = void 0;
}
const termBuf = /* @__PURE__ */ new Map();
const termT = timer();
function flushTerm() {
  termT.cancel();
  if (!termBuf.size) return;
  for (const [id, chunks] of termBuf) raw("term:data", { id, data: chunks.join("") });
  termBuf.clear();
}
let seq = 0;
function send(channel, payload) {
  if (!alive()) return;
  switch (channel) {
    case "agent:event": {
      const e = payload;
      if (e.t === "text_delta" || e.t === "thinking_delta") {
        deltaQ.push(e);
        deltaT.schedule(flushDeltas);
        return;
      }
      if (e.t === "text_reset") dropPending(e.sessionId, "text_delta");
      if (e.t === "thinking_reset") dropPending(e.sessionId, "thinking_delta");
      flushDeltas();
      raw(channel, { ...e, __seq: ++seq });
      return;
    }
    case "preview:state":
      previewState = payload;
      previewT.schedule(flushPreview);
      return;
    case "term:data": {
      const m2 = payload;
      const list2 = termBuf.get(m2.id);
      if (list2) list2.push(m2.data);
      else termBuf.set(m2.id, [m2.data]);
      termT.schedule(flushTerm);
      return;
    }
    default:
      raw(channel, payload);
  }
}
function flushAll() {
  flushDeltas();
  flushPreview();
  flushTerm();
}
const secrets = /* @__PURE__ */ new Set();
const registerSecret = (s) => {
  if (s && s.length > 8) secrets.add(s);
};
function redact(text) {
  let out = text;
  for (const secret of secrets) out = out.split(secret).join("[redacted]");
  return out;
}
let dir = "";
let stdout = false;
const MAX = 2 * 1024 * 1024;
let writeCounter = 0;
function initLogger(userData, packaged) {
  dir = path.join(userData, "logs");
  stdout = !packaged;
  try {
    fs.mkdirSync(dir, { recursive: true });
  } catch {
  }
}
function file() {
  if (!dir) return null;
  const f = path.join(dir, "app.log");
  writeCounter++;
  if (writeCounter % 50 === 0) {
    try {
      if (fs.existsSync(f) && fs.statSync(f).size > MAX) {
        for (let i = 3; i >= 1; i--) {
          const from = i === 1 ? f : path.join(dir, `app.${i - 1}.log`);
          const to = path.join(dir, `app.${i}.log`);
          if (fs.existsSync(to) && i === 3) fs.unlinkSync(to);
          if (fs.existsSync(from)) fs.renameSync(from, to);
        }
      }
    } catch {
    }
  }
  return f;
}
function writeStdout(line) {
  try {
    process.stdout.write(line);
  } catch {
  }
}
function write(level, msg, extra) {
  const line = `${(/* @__PURE__ */ new Date()).toISOString()} [${level}] ${redact(msg)}${extra !== void 0 ? " " + redact(safeJson(extra)) : ""}
`;
  const f = file();
  if (f) {
    try {
      fs.appendFileSync(f, line);
    } catch {
    }
  }
  if (stdout) writeStdout(line);
}
const safeJson = (x) => {
  try {
    return typeof x === "string" ? x : JSON.stringify(x);
  } catch {
    return String(x);
  }
};
const log = {
  info: (m2, x) => write("info", m2, x),
  warn: (m2, x) => write("warn", m2, x),
  error: (m2, x) => write("error", m2, x)
};
class SqliteDb {
  kind = "sqlite";
  d;
  cache = /* @__PURE__ */ new Map();
  sequences = /* @__PURE__ */ new Map();
  constructor(file2, Database) {
    this.d = new Database(file2);
    try {
      this.d.pragma("journal_mode = WAL");
      this.d.pragma("synchronous = NORMAL");
      this.d.exec(`
        CREATE TABLE IF NOT EXISTS docs (coll TEXT NOT NULL, id TEXT NOT NULL, json TEXT NOT NULL, PRIMARY KEY (coll, id));
        CREATE TABLE IF NOT EXISTS messages (session_id TEXT NOT NULL, seq INTEGER NOT NULL, json TEXT NOT NULL, PRIMARY KEY (session_id, seq));
      `);
    } catch (e) {
      this.d.close();
      throw e;
    }
  }
  stmt(sql) {
    let s = this.cache.get(sql);
    if (!s) this.cache.set(sql, s = this.d.prepare(sql));
    return s;
  }
  get(coll, id) {
    const r = this.stmt("SELECT json FROM docs WHERE coll=? AND id=?").get(coll, id);
    if (!r) return void 0;
    try {
      return JSON.parse(r.json);
    } catch (e) {
      log.error(`سجل تالف في ${coll}/${id}`, String(e));
      return void 0;
    }
  }
  put(coll, id, val) {
    this.stmt("INSERT INTO docs(coll,id,json) VALUES(?,?,?) ON CONFLICT(coll,id) DO UPDATE SET json=excluded.json").run(coll, id, JSON.stringify(val));
  }
  del(coll, id) {
    this.stmt("DELETE FROM docs WHERE coll=? AND id=?").run(coll, id);
  }
  all(coll) {
    const out = [];
    for (const r of this.stmt("SELECT json FROM docs WHERE coll=? ORDER BY rowid").all(coll)) {
      try {
        out.push(JSON.parse(r.json));
      } catch (e) {
        log.error(`سجل تالف في ${coll}`, String(e));
      }
    }
    return out;
  }
  msgs(sid) {
    const out = [];
    for (const r of this.stmt("SELECT json FROM messages WHERE session_id=? ORDER BY seq").all(sid)) {
      try {
        out.push(JSON.parse(r.json));
      } catch (e) {
        log.error(`رسالة تالفة في الجلسة ${sid}`, String(e));
      }
    }
    return out;
  }
  msgAppend(sid, items) {
    if (!items.length) return;
    const max = this.sequences.get(sid) ?? this.stmt("SELECT COALESCE(MAX(seq),-1) AS m FROM messages WHERE session_id=?").get(sid).m;
    const ins = this.stmt("INSERT INTO messages(session_id,seq,json) VALUES(?,?,?)");
    this.d.transaction(() => items.forEach((m2, i) => ins.run(sid, max + 1 + i, JSON.stringify(m2))))();
    this.sequences.set(sid, max + items.length);
  }
  msgReplace(sid, items) {
    const ins = this.stmt("INSERT INTO messages(session_id,seq,json) VALUES(?,?,?)");
    this.d.transaction(() => {
      this.stmt("DELETE FROM messages WHERE session_id=?").run(sid);
      items.forEach((m2, i) => ins.run(sid, i, JSON.stringify(m2)));
    })();
    this.sequences.set(sid, items.length - 1);
  }
  msgDelete(sid) {
    this.stmt("DELETE FROM messages WHERE session_id=?").run(sid);
    this.sequences.delete(sid);
  }
  flushNow() {
  }
}
function parseStore(text) {
  const v = JSON.parse(text);
  if (!v || typeof v !== "object" || !v.docs || typeof v.docs !== "object" || !v.msgs || typeof v.msgs !== "object") {
    throw new Error("شكل ملف البيانات غير صالح");
  }
  return v;
}
function backupPath(file2) {
  const stamp = (/* @__PURE__ */ new Date()).toISOString().replace(/[:.]/g, "-");
  let candidate = `${file2}.corrupt-${stamp}`;
  for (let i = 1; fs.existsSync(candidate); i++) candidate = `${file2}.corrupt-${stamp}-${i}`;
  return candidate;
}
class JsonDb {
  kind = "json";
  data = { docs: {}, msgs: {} };
  timer = null;
  file;
  corrupt = false;
  constructor(file2) {
    this.file = file2;
    if (!fs.existsSync(file2)) return;
    try {
      this.data = parseStore(fs.readFileSync(file2, "utf8"));
    } catch (e) {
      this.corrupt = true;
      log.error("ملف البيانات تالف، سيُنقل إلى نسخة احتياطية قبل أول حفظ", String(e));
    }
  }
  flush() {
    if (this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.write();
    }, 250);
  }
  write() {
    try {
      if (this.corrupt) {
        if (fs.existsSync(this.file)) fs.renameSync(this.file, backupPath(this.file));
        this.corrupt = false;
      }
      const tmp = this.file + ".tmp";
      const fd = fs.openSync(tmp, "w");
      try {
        fs.writeFileSync(fd, JSON.stringify(this.data));
        fs.fsyncSync(fd);
      } finally {
        fs.closeSync(fd);
      }
      fs.renameSync(tmp, this.file);
    } catch (e) {
      log.error("فشل حفظ ملف البيانات", String(e));
    }
  }
  flushNow() {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.write();
  }
  get(c, id) {
    return this.data.docs[c]?.[id];
  }
  put(c, id, v) {
    (this.data.docs[c] ??= {})[id] = v;
    this.flush();
  }
  del(c, id) {
    delete this.data.docs[c]?.[id];
    this.flush();
  }
  all(c) {
    return Object.values(this.data.docs[c] ?? {});
  }
  msgs(sid) {
    return this.data.msgs[sid] ?? [];
  }
  msgAppend(sid, items) {
    (this.data.msgs[sid] ??= []).push(...items);
    this.flush();
  }
  msgReplace(sid, items) {
    this.data.msgs[sid] = [...items];
    this.flush();
  }
  msgDelete(sid) {
    delete this.data.msgs[sid];
    this.flush();
  }
}
const CORRUPT_SQLITE_CODES = /* @__PURE__ */ new Set(["SQLITE_CORRUPT", "SQLITE_NOTADB"]);
function isSqliteError(e) {
  return e instanceof Error && "code" in e && typeof e.code === "string" && e.code.startsWith("SQLITE_");
}
function sqliteUnavailable(e) {
  log.warn("better-sqlite3 غير متاح، سيُستخدم ملف JSON بدلاً منه", String(e));
  return null;
}
function isTransientLock(e) {
  return e instanceof Error && "code" in e && typeof e.code === "string" && ["SQLITE_BUSY", "SQLITE_LOCKED", "SQLITE_IOERR", "SQLITE_IOERR_LOCK"].includes(e.code);
}
function sleepSync(ms) {
  try {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, Math.max(0, Math.min(ms, 1e3)));
  } catch {
  }
}
function openSqlite(file2) {
  let Database;
  try {
    Database = require("better-sqlite3");
  } catch (e) {
    if (fs.existsSync(file2)) log.error("ملف قاعدة البيانات موجود لكن المحرك غير متاح — سيُفتح ملف JSON فارغ بدلاً منه", file2);
    return sqliteUnavailable(e);
  }
  for (let attempt = 1; ; attempt++) {
    try {
      return new SqliteDb(file2, Database);
    } catch (e) {
      if (isTransientLock(e) && attempt < 3) {
        sleepSync(250);
        continue;
      }
      if (!isSqliteError(e)) return sqliteUnavailable(e);
      if (!CORRUPT_SQLITE_CODES.has(e.code)) throw e;
      if (attempt >= 4) throw e;
      log.error("ملف قاعدة البيانات تالف أو غير قابل للفتح، سيُنقل إلى نسخة احتياطية", String(e));
      for (const path2 of [file2, `${file2}-wal`, `${file2}-shm`]) {
        if (fs.existsSync(path2)) fs.renameSync(path2, backupPath(path2));
      }
    }
  }
}
let instance = null;
function db() {
  if (instance) return instance;
  const dir2 = electron.app.getPath("userData");
  fs.mkdirSync(dir2, { recursive: true });
  instance = openSqlite(path.join(dir2, "nt-studio.db")) ?? new JsonDb(path.join(dir2, "nt-studio.json"));
  log.info(`قاعدة البيانات: ${instance.kind}`);
  return instance;
}
function flushOnQuit() {
  instance?.flushNow();
}
const sleep = (ms, signal) => new Promise((res, rej) => {
  if (signal?.aborted) return rej(abortError());
  const t = setTimeout(() => {
    signal?.removeEventListener("abort", onAbort);
    res();
  }, ms);
  const onAbort = () => {
    clearTimeout(t);
    rej(abortError());
  };
  signal?.addEventListener("abort", onAbort, { once: true });
});
function abortError() {
  const e = new Error("aborted");
  e.name = "AbortError";
  return e;
}
const isAbort = (e) => e?.name === "AbortError";
function abortable(p, signal) {
  if (signal.aborted) return Promise.reject(abortError());
  return new Promise((resolve2, reject) => {
    const onAbort = () => reject(abortError());
    signal.addEventListener("abort", onAbort, { once: true });
    p.then(
      (v) => {
        signal.removeEventListener("abort", onAbort);
        resolve2(v);
      },
      (e) => {
        signal.removeEventListener("abort", onAbort);
        reject(e);
      }
    );
  });
}
const ANSI = /\u001b\[[0-9;?]*[ -/]*[@-~]|\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)|\u001b[()][A-Z0-9]|\r(?!\n)/g;
const stripAnsi = (s) => s.replace(ANSI, "");
function clip$1(text, max = 24e3, headRatio = 0.4) {
  if (text.length <= max) return text;
  const head = Math.floor(max * headRatio);
  const tail = max - head;
  return `${text.slice(0, head)}

[... ${text.length - max} حرفاً مقتطعاً ...]

${text.slice(text.length - tail)}`;
}
function resolvePath(base, p) {
  const clean = p.replace(/^["']|["']$/g, "");
  return path.isAbsolute(clean) ? path.resolve(clean) : path.resolve(base, clean);
}
function underDir(dir2, cwd) {
  const norm = (s) => s.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
  const base = norm(dir2);
  const c = norm(cwd);
  return c === base || c.startsWith(`${base}/`);
}
function resolveWinCmd(cmd) {
  if (process.platform !== "win32") return cmd;
  if (/^[A-Za-z]:[\\/]/.test(cmd) || cmd.startsWith("\\\\")) return cmd;
  if (cmd === "git") return cmd;
  const candidates = {
    powershell: "C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe",
    "powershell.exe": "C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe",
    pwsh: "C:\\Program Files\\PowerShell\\7\\pwsh.exe",
    "pwsh.exe": "C:\\Program Files\\PowerShell\\7\\pwsh.exe",
    cmd: "C:\\Windows\\System32\\cmd.exe",
    "cmd.exe": "C:\\Windows\\System32\\cmd.exe",
    node: "node",
    npm: "npm",
    npx: "npx"
  };
  const low = cmd.toLowerCase();
  if (candidates[low]) {
    try {
      if (fs.existsSync(candidates[low])) return candidates[low];
    } catch {
    }
  }
  return cmd;
}
function exec(cmd, args, opts = {}) {
  return new Promise((res) => {
    const realCmd = resolveWinCmd(cmd);
    const useShell = cmd === "git" ? false : opts.shell;
    child_process.execFile(
      realCmd,
      args,
      {
        cwd: opts.cwd,
        timeout: opts.timeout ?? 3e4,
        shell: useShell,
        windowsHide: true,
        maxBuffer: 8 * 1024 * 1024,
        encoding: "utf8"
      },
      (err, stdout2, stderr) => {
        const code = err ? typeof err.code === "number" ? err.code : 1 : 0;
        res({ code, stdout: String(stdout2 ?? ""), stderr: String(stderr ?? "") || (err ? err.message : "") });
      }
    );
  });
}
const uid = (p = "") => p + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
function slugify(s) {
  const x = s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
  return x || "project";
}
function safeCommitMessage(s, max = 120) {
  const cleaned = s.trim().replace(/\s+/g, " ").replace(/[&|<>^"'`$;(){}[\]!*?~\\#%]/g, "").replace(/\s+/g, " ").trim();
  const out = [...cleaned].slice(0, max).join("");
  return out || "checkpoint";
}
function commitMessageArgs(s, max = 200) {
  const trimmed = [...s.trim()].slice(0, max).join("") || "checkpoint";
  try {
    const f = path.join(os.tmpdir(), `nt-commit-${process.pid}-${Date.now()}.txt`);
    fs.writeFileSync(f, trimmed, "utf8");
    return {
      args: ["-F", f],
      cleanup: () => {
        try {
          fs.unlinkSync(f);
        } catch {
        }
      }
    };
  } catch {
    return { args: ["-m", safeCommitMessage(trimmed, max)] };
  }
}
function errMsg(e) {
  return e instanceof Error ? e.message : String(e);
}
const PROBES = [
  ["node", "node", ["-v"]],
  ["npm", "npm", ["-v"]],
  ["pnpm", "pnpm", ["-v"]],
  ["yarn", "yarn", ["-v"]],
  ["bun", "bun", ["-v"]],
  ["python", "python", ["--version"]],
  ["py", "py", ["-V"]],
  ["pip", "pip", ["--version"]],
  ["git", "git", ["--version"]],
  ["winget", "winget", ["--version"]],
  ["go", "go", ["version"]],
  ["dotnet", "dotnet", ["--version"]],
  ["java", "java", ["-version"]],
  ["cargo", "cargo", ["--version"]]
];
async function buildFingerprint() {
  const sh = process.platform === "win32";
  const results = await Promise.all(
    PROBES.map(async ([key, cmd, args]) => {
      const r = await exec(cmd, args, { shell: sh, timeout: 8e3 });
      const out = (r.stdout + " " + r.stderr).trim().split("\n")[0]?.trim();
      return [key, r.code === 0 && out ? out.slice(0, 60) : null];
    })
  );
  const tools = Object.fromEntries(results);
  const fp = {
    ts: Date.now(),
    os: `${process.platform} ${os.release()}`,
    arch: os.arch(),
    cpu: `${os.cpus()[0]?.model ?? "cpu"} ×${os.cpus().length}`,
    ramGB: Math.round(os.totalmem() / 1024 ** 3),
    tools,
    packageManager: tools.pnpm ? "pnpm" : tools.npm ? "npm" : tools.yarn ? "yarn" : "none"
  };
  db().put("kv", "fingerprint", fp);
  return fp;
}
const cachedFingerprint = () => db().get("kv", "fingerprint");
async function ensureFingerprint(maxAgeMs = 12 * 36e5) {
  const c = cachedFingerprint();
  if (c && Date.now() - c.ts < maxAgeMs) return c;
  return buildFingerprint();
}
function fingerprintText(fp) {
  if (!fp) return "(لم تُفحص البيئة بعد)";
  const have = Object.entries(fp.tools).filter(([, v]) => v).map(([k, v]) => `${k} ${String(v).replace(/^[a-zA-Z .]*?(?=\d)/, "")}`);
  const miss = Object.entries(fp.tools).filter(([, v]) => !v).map(([k]) => k);
  return `${fp.os} ${fp.arch} | ${fp.cpu} | ${fp.ramGB}GB RAM
مثبّت: ${have.join(", ") || "لا شيء"}
غير مثبّت: ${miss.join(", ") || "لا شيء"}
مدير الحزم المفضّل: ${fp.packageManager}`;
}
const a = (ar, en) => ({ ar, en });
const CATEGORIES = [
  a("المتجر والمدفوعات", "Commerce & payments"),
  a("التسويق والتحليلات", "Marketing & analytics"),
  a("الإيميل والتقويم والملفات", "Email, calendar & files"),
  a("التصميم والمحتوى", "Design & content"),
  a("المعرفة والإنتاجية", "Knowledge & productivity"),
  a("العملاء والمبيعات", "CRM & sales"),
  a("البحث والمطورون", "Search & developer tools")
];
const CONNECTORS = [
  {
    id: "github",
    name: a("GitHub", "GitHub"),
    category: CATEGORIES[6],
    url: "https://api.githubcopilot.com/mcp/",
    description: a("المستودعات، الملفات، الفروع وطلبات السحب على حسابك في GitHub.", "Repositories, files, branches and pull requests on your GitHub account."),
    capabilities: [a("المستودعات", "Repositories"), a("الملفات", "Files"), a("الفروع", "Branches"), a("طلبات السحب", "Pull requests")],
    auth: a("تسجيل دخول رسمي عبر رمز الجهاز", "Official device-flow sign-in"),
    authDetail: a("تفويض OAuth device flow عبر المتصفح بنطاق repo وread:user.", "OAuth device flow in the browser with repo and read:user scopes."),
    authKind: "oauth-dcr",
    scopes: "repo read:user",
    docsUrl: "https://docs.github.com/en/copilot/how-tos/provide-context/use-mcp/set-up-the-github-mcp-server",
    exampleTools: ["get_file_contents", "create_pull_request", "list_branches"],
    accent: "#e6edf3"
  },
  {
    id: "supabase",
    name: a("Supabase", "Supabase"),
    category: CATEGORIES[6],
    url: "https://mcp.supabase.com/mcp?features=account,database,docs",
    description: a("المشاريع وقواعد البيانات والجداول واستعلامات SQL.", "Projects, databases, tables and SQL queries."),
    capabilities: [a("المشاريع", "Projects"), a("قواعد البيانات", "Databases"), a("الجداول", "Tables"), a("استعلامات SQL", "SQL queries")],
    auth: a("تفويض OAuth عبر متصفحك", "OAuth in your browser"),
    authDetail: a("تسجيل ديناميكي للعميل + PKCE بصلاحيات organizations:read وprojects:read/write وdatabase:read/write.", "Dynamic client registration + PKCE with organizations:read, projects:read/write and database:read/write."),
    authKind: "oauth-dcr",
    scopes: "organizations:read projects:read projects:write database:read database:write",
    docsUrl: "https://supabase.com/docs/guides/getting-started/mcp",
    exampleTools: ["list_projects", "list_tables", "execute_sql"],
    accent: "#3ecf8e"
  },
  {
    id: "gumroad",
    name: a("Gumroad", "Gumroad"),
    category: CATEGORIES[0],
    url: "https://api.gumroad.com/v2",
    description: a("المنتجات والمبيعات والطلبات والعملاء عبر خادم محلي.", "Products, sales, orders and customers through a local server."),
    capabilities: [a("المنتجات", "Products"), a("المبيعات", "Sales"), a("الطلبات", "Orders"), a("العملاء", "Customers")],
    auth: a("توكن تطبيق رسمي من إعدادات Gumroad", "Official application token from Gumroad settings"),
    authDetail: a("يُحفظ التوكن مشفرًا ويُمرَّر للخادم المحلي فقط.", "The token is stored encrypted and passed only to the local server."),
    authKind: "api-key",
    docsUrl: "https://gumroad.com/api",
    keyUrl: "https://gumroad.com/settings/advanced#application-form",
    exampleTools: ["list_products", "list_sales", "list_customers"],
    accent: "#ff90e8"
  },
  {
    id: "gumroad_mcp",
    name: a("Gumroad MCP", "Gumroad MCP"),
    category: CATEGORIES[0],
    url: "https://gumroad.com/claude/v1/mcp",
    description: a("خادم Gumroad الرسمي: المنتجات، المبيعات، الإيميلات وأكواد الخصم.", "Official Gumroad server: products, sales, emails and discount codes."),
    capabilities: [a("المنتجات", "Products"), a("المبيعات", "Sales"), a("أكواد الخصم", "Discounts"), a("إيميلات التسويق", "Marketing email")],
    auth: a("تفويض OAuth عبر متصفحك", "OAuth in your browser"),
    authDetail: a("تسجيل ديناميكي للعميل + PKCE، بالنطاقات: view_public view_profile view_sales edit_products edit_emails view_payouts view_library.", "Dynamic client registration + PKCE with scopes: view_public view_profile view_sales edit_products edit_emails view_payouts view_library."),
    authKind: "oauth-dcr",
    scopes: "view_public view_profile view_sales edit_products edit_emails view_payouts view_library",
    docsUrl: "https://gumroad.com/api",
    exampleTools: ["list_products", "get_sales_totals", "create_discount_code", "create_draft_email"],
    accent: "#ff90e8"
  },
  {
    id: "shopify",
    name: a("Shopify", "Shopify"),
    category: CATEGORIES[0],
    url: "https://setup.shopify.com/mcp",
    description: a("إعداد متجر Shopify واختيار كتالوج تجريبي ثم استيراده وبناء المتجر.", "Set up a Shopify store, pick a sample catalog and import it."),
    capabilities: [a("إعداد المتجر", "Store setup"), a("كتالوجات تجريبية", "Sample catalogs"), a("المنتجات", "Products")],
    auth: a("مفتوح للإعداد الأولي", "Open for initial setup"),
    authDetail: a("خادم الإعداد لا يتطلب تفويضًا للأدوات التمهيدية؛ إدارة متجر حقيقي قد تطلب ربط المتجر.", "The setup server needs no auth for preparatory tools; managing a real store may require store authorization."),
    authKind: "none",
    docsUrl: "https://shopify.dev/docs/apps/build/agentic",
    exampleTools: ["find-mock-shop-catalogs", "import-mock-shop-catalog"],
    accent: "#95bf47"
  },
  {
    id: "stripe",
    name: a("Stripe", "Stripe"),
    category: CATEGORIES[0],
    url: "https://mcp.stripe.com",
    description: a("المدفوعات والرصيد واستعلامات API والتوثيق داخل Stripe.", "Payments, balances, Stripe API calls and documentation."),
    capabilities: [a("الرصيد", "Balances"), a("المدفوعات", "Payments"), a("التوثيق", "Documentation"), a("API", "API")],
    auth: a("تفويض OAuth عبر متصفحك", "OAuth in your browser"),
    authDetail: a("اكتشاف الموارد من WWW-Authenticate ثم تسجيل عميل ديناميكي ونطاق mcp.", "Resource metadata discovery, dynamic client registration and the mcp scope."),
    authKind: "oauth-dcr",
    scopes: "mcp",
    docsUrl: "https://docs.stripe.com/mcp",
    exampleTools: ["get_balance_summary", "stripe_api_read", "stripe_api_write", "search_stripe_documentation"],
    accent: "#635bff"
  },
  {
    id: "supermetrics",
    name: a("Supermetrics", "Supermetrics"),
    category: CATEGORIES[1],
    url: "https://mcp.supermetrics.com/mcp",
    description: a("تحليل الإعلانات والسوشيال من Google وMeta وTikTok وLinkedIn وGA وSearch Console.", "Analytics for Google, Meta, TikTok, LinkedIn ads, GA and Search Console."),
    capabilities: [a("الحملات", "Campaigns"), a("السوشيال", "Social"), a("التقارير", "Reports"), a("لوحات البيانات", "Dashboards")],
    auth: a("تفويض OAuth عبر متصفحك", "OAuth in your browser"),
    authDetail: a("تسجيل ديناميكي للعميل مع نطاقات team_read وuser_read وds_queries_run وغيرها.", "Dynamic client registration with scopes such as team_read, user_read and ds_queries_run."),
    authKind: "oauth-dcr",
    scopes: "team_read user_read ds_logins_read ds_accounts_read ds_queries_run openid offline_access business_context_read",
    docsUrl: "https://supermetrics.com/docs",
    exampleTools: ["data_query", "manage_campaign", "manage_social_media", "manage_dashboards"],
    accent: "#ff5c39"
  },
  {
    id: "adspirer_ads",
    name: a("Adspirer Ads", "Adspirer Ads"),
    category: CATEGORIES[1],
    url: "https://mcp.adspirer.com/mcp",
    description: a("إدارة وتحسين الحملات الإعلانية ومراجعة تتبع التحويلات.", "Manage and optimize ad campaigns and audit conversion tracking."),
    capabilities: [a("الحملات", "Campaigns"), a("الأداء", "Performance"), a("التحويلات", "Conversions")],
    auth: a("تفويض OAuth عبر متصفحك", "OAuth in your browser"),
    authDetail: a("تسجيل ديناميكي للعميل مع نطاقات campaigns:read وcampaigns:write وperformance:read.", "Dynamic client registration with campaigns:read, campaigns:write and performance:read."),
    authKind: "oauth-dcr",
    scopes: "openid profile email mcp.full campaigns:read campaigns:write performance:read accounts:read",
    docsUrl: "https://mcp.adspirer.com",
    exampleTools: ["get_campaign_performance", "get_meta_campaign_performance", "audit_conversion_tracking"],
    accent: "#6c5ce7"
  },
  {
    id: "adspirer_analytics",
    name: a("Adspirer Analytics", "Adspirer Analytics"),
    category: CATEGORIES[1],
    url: "https://mcp.adspirer.com/analytics",
    description: a("تقارير ROAS والإسناد وتشخيص القمع وأبحاث إعلانات المنافسين — قراءة فقط.", "ROAS and attribution reports, funnel diagnosis and competitor ad research — read only."),
    capabilities: [a("ROAS", "ROAS"), a("الإسناد", "Attribution"), a("المنافسون", "Competitors")],
    auth: a("تفويض OAuth عبر متصفحك", "OAuth in your browser"),
    authDetail: a("تسجيل ديناميكي للعميل بنطاقات performance:read وaccounts:read فقط.", "Dynamic client registration with read-only performance and account scopes."),
    authKind: "oauth-dcr",
    scopes: "openid profile email mcp.full performance:read accounts:read",
    docsUrl: "https://mcp.adspirer.com",
    exampleTools: ["get_campaign_performance", "diagnose_funnel", "competitor_ads_research"],
    accent: "#00b894"
  },
  {
    id: "metricool",
    name: a("Metricool", "Metricool"),
    category: CATEGORIES[1],
    url: "https://ai.metricool.com/mcp",
    description: a("جدولة منشورات السوشيال وتحليلها وأفضل أوقات النشر.", "Schedule social posts, read analytics and find best posting times."),
    capabilities: [a("الجدولة", "Scheduling"), a("التحليلات", "Analytics"), a("أوقات النشر", "Best times")],
    auth: a("تفويض OAuth عبر متصفحك", "OAuth in your browser"),
    authDetail: a("تسجيل ديناميكي للعميل مع نطاقي mcp:read وmcp:write.", "Dynamic client registration with mcp:read and mcp:write."),
    authKind: "oauth-dcr",
    scopes: "mcp:read mcp:write",
    docsUrl: "https://help.metricool.com",
    exampleTools: ["createScheduledPost", "getScheduledPosts", "getBestTimeToPostByNetwork", "getAnalyticsDataByMetrics"],
    accent: "#ff5e5b"
  },
  {
    id: "windsor_social",
    name: a("Windsor.ai Social", "Windsor.ai Social"),
    category: CATEGORIES[1],
    url: "https://mcp.windsor.ai/social_media",
    description: a("نشر وتحليل منشورات Instagram وFacebook وTikTok وYouTube وLinkedIn وThreads والرد على التعليقات.", "Publish and analyze posts across major social networks and reply to comments."),
    capabilities: [a("النشر", "Publishing"), a("التحليلات", "Analytics"), a("التعليقات", "Comments")],
    auth: a("تفويض OAuth عبر متصفحك", "OAuth in your browser"),
    authDetail: a("تسجيل ديناميكي للعميل مع نطاقات create وdelete وoffline_access.", "Dynamic client registration with create, delete and offline_access."),
    authKind: "oauth-dcr",
    scopes: "create delete offline_access",
    docsUrl: "https://www.windsor.ai/docs",
    exampleTools: ["get_connectors", "execute_action", "get_connector_authorization_url"],
    accent: "#3b82f6"
  },
  {
    id: "polar_analytics",
    name: a("Polar Analytics", "Polar Analytics"),
    category: CATEGORIES[1],
    url: "https://api.polaranalytics.com/mcp",
    description: a("تجميع بيانات المتجر والمبيعات في مكان واحد وعرض لوحات البيانات.", "Unify store and sales data in one place and read dashboards."),
    capabilities: [a("المقاييس", "Metrics"), a("لوحات البيانات", "Dashboards"), a("المتجر", "Store")],
    auth: a("تفويض OAuth عبر متصفحك", "OAuth in your browser"),
    authDetail: a("تسجيل ديناميكي للعميل؛ النطاقات يعلنها الخادم وقت التفويض.", "Dynamic client registration; scopes are declared by the server at authorization time."),
    authKind: "oauth-dcr",
    docsUrl: "https://docs.polaranalytics.com",
    exampleTools: ["get_metrics", "list_dashboards", "get_dashboard_details"],
    accent: "#7c3aed"
  },
  {
    id: "gmail",
    name: a("Gmail", "Gmail"),
    category: CATEGORIES[2],
    url: "https://gmailmcp.googleapis.com/mcp/v1",
    description: a("قراءة الإيميلات والبحث فيها وإنشاء المسودات والرد والإرسال وإدارة التسميات.", "Read and search mail, create drafts, reply, send and manage labels."),
    capabilities: [a("الإيميلات", "Mail"), a("المسودات", "Drafts"), a("التسميات", "Labels"), a("المرشحات", "Filters")],
    auth: a("تفويض Google يدوي", "Manual Google authorization"),
    authDetail: a("الخادم يقبل initialize علنًا لكن أدواته تطلب access token من Google OAuth. أدخل Client ID وClient Secret من مشروع Google Cloud.", "initialize is public, but tools require a Google OAuth access token. Enter a Client ID and Secret from Google Cloud."),
    authKind: "oauth-manual",
    scopes: "https://www.googleapis.com/auth/gmail.modify",
    docsUrl: "https://developers.google.com/identity/protocols/oauth2",
    exampleTools: ["list_labels", "search_threads", "create_draft", "send_message"],
    accent: "#ea4335"
  },
  {
    id: "google_calendar",
    name: a("Google Calendar", "Google Calendar"),
    category: CATEGORIES[2],
    url: "https://calendarmcp.googleapis.com/mcp/v1",
    description: a("عرض المواعيد وإنشاؤها والبحث عن أوقات مناسبة.", "List, create and search events and suggest meeting times."),
    capabilities: [a("المواعيد", "Events"), a("البحث", "Search"), a("اقتراح الوقت", "Suggest time")],
    auth: a("تفويض Google يدوي", "Manual Google authorization"),
    authDetail: a("أدوات التقويم تطلب Google OAuth access token؛ أدخل Client ID وClient Secret.", "Calendar tools require a Google OAuth access token; enter a Client ID and Secret."),
    authKind: "oauth-manual",
    scopes: "https://www.googleapis.com/auth/calendar",
    docsUrl: "https://developers.google.com/calendar/api",
    exampleTools: ["create_event", "list_events", "search_events", "suggest_time"],
    accent: "#4285f4"
  },
  {
    id: "google_drive",
    name: a("Google Drive", "Google Drive"),
    category: CATEGORIES[2],
    url: "https://drivemcp.googleapis.com/mcp/v1",
    description: a("الملفات والمستندات والتعليقات على Google Drive.", "Files, documents and comments on Google Drive."),
    capabilities: [a("الملفات", "Files"), a("التعليقات", "Comments"), a("المستندات", "Documents")],
    auth: a("تفويض Google يدوي", "Manual Google authorization"),
    authDetail: a("أدوات Drive تطلب Google OAuth access token؛ أدخل Client ID وClient Secret.", "Drive tools require a Google OAuth access token; enter a Client ID and Secret."),
    authKind: "oauth-manual",
    scopes: "https://www.googleapis.com/auth/drive",
    docsUrl: "https://developers.google.com/drive/api",
    exampleTools: ["search_files", "read_file", "add_comment_reply"],
    accent: "#34a853"
  },
  {
    id: "moda",
    name: a("Moda", "Moda"),
    category: CATEGORIES[3],
    url: "https://agents.moda.app/mcp",
    description: a("عروض PowerPoint وإعلانات Meta وتصاميم السوشيال من قوالب جاهزة.", "PowerPoint decks, Meta ads and social designs from templates."),
    capabilities: [a("عروض", "Decks"), a("إعلانات", "Ads"), a("تصاميم", "Designs")],
    auth: a("تفويض OAuth عبر متصفحك", "OAuth in your browser"),
    authDetail: a("تسجيل ديناميكي للعميل مع openid وprofile وemail وoffline_access.", "Dynamic client registration with openid, profile, email and offline_access."),
    authKind: "oauth-dcr",
    scopes: "openid profile email offline_access",
    docsUrl: "https://agents.moda.app",
    exampleTools: ["brand_create", "canvas_create", "canvas_apply_markup"],
    accent: "#e84393"
  },
  {
    id: "figma",
    name: a("Figma", "Figma"),
    category: CATEGORIES[3],
    url: "https://mcp.figma.com/mcp",
    description: a("سياق التصميم ولقطات الشاشة وتوليد المخططات من ملفات Figma.", "Design context, screenshots and diagram generation from Figma files."),
    capabilities: [a("سياق التصميم", "Design context"), a("لقطات", "Screenshots"), a("مخططات", "Diagrams")],
    auth: a("تفويض OAuth عبر متصفحك", "OAuth in your browser"),
    authDetail: a("تسجيل ديناميكي للعميل عبر api.figma.com بنطاق mcp:connect.", "Dynamic client registration via api.figma.com with the mcp:connect scope."),
    authKind: "oauth-dcr",
    scopes: "mcp:connect",
    docsUrl: "https://www.figma.com/developers/mcp",
    exampleTools: ["generate_diagram", "get_design_context", "get_screenshot"],
    accent: "#f24e1e"
  },
  {
    id: "wonder",
    name: a("Wonder", "Wonder"),
    category: CATEGORIES[3],
    url: "https://mcp.wonder.so/mcp",
    description: a("تصاميم كانفاس مبنية ككود قابل للتحرير والتنفيذ.", "Code-native canvas designs that can be edited and executed."),
    capabilities: [a("كانفاس", "Canvas"), a("عناصر", "Elements"), a("أكشنز", "Actions")],
    auth: a("تفويض OAuth عبر متصفحك", "OAuth in your browser"),
    authDetail: a("تسجيل ديناميكي للعميل عبر oauth.wonder.so مع openid وemail وprofile.", "Dynamic client registration via oauth.wonder.so with openid, email and profile."),
    authKind: "oauth-dcr",
    scopes: "openid email profile offline_access",
    docsUrl: "https://mcp.wonder.so",
    exampleTools: ["create_artboard", "find_elements", "execute_action"],
    accent: "#00cec9"
  },
  {
    id: "we_inc",
    name: a("Copy Any Design", "Copy Any Design"),
    category: CATEGORIES[3],
    url: "https://my.we.inc/api/design/mcp",
    description: a("تحويل موقع يعجبك أو لقطة شاشة إلى موقع جاهز ونشره وربط نطاق.", "Turn a site you like or a screenshot into a ready site, publish it and connect a domain."),
    capabilities: [a("نسخ تصميم", "Copy design"), a("من صورة", "From screenshot"), a("نشر", "Publish")],
    auth: a("تفويض OAuth عبر متصفحك", "OAuth in your browser"),
    authDetail: a("تسجيل ديناميكي للعميل عبر my.we.inc بنطاق mcp.", "Dynamic client registration via my.we.inc with the mcp scope."),
    authKind: "oauth-dcr",
    scopes: "mcp",
    docsUrl: "https://my.we.inc",
    exampleTools: ["copy_design", "design_from_screenshot", "publish_website", "connect_domain"],
    accent: "#0984e3"
  },
  {
    id: "higgsfield",
    name: a("Higgsfield", "Higgsfield"),
    category: CATEGORIES[3],
    url: "https://mcp.higgsfield.ai/mcp",
    description: a("توليد الفيديو والصور بنماذج Higgsfield.", "Generate video and images with Higgsfield models."),
    capabilities: [a("فيديو", "Video"), a("صور", "Images"), a("توليد", "Generation")],
    auth: a("تفويض OAuth عبر متصفحك", "OAuth in your browser"),
    authDetail: a("تسجيل ديناميكي للعميل عبر Clerk مع openid وemail وoffline_access.", "Dynamic client registration via Clerk with openid, email and offline_access."),
    authKind: "oauth-dcr",
    scopes: "openid email offline_access",
    docsUrl: "https://higgsfield.ai/docs",
    exampleTools: ["generate_video", "generate_image"],
    accent: "#fdcb6e"
  },
  {
    id: "notion",
    name: a("Notion", "Notion"),
    category: CATEGORIES[4],
    url: "https://mcp.notion.com/mcp",
    description: a("بحث وتحديث مساحة عمل Notion وإنشاء الصفحات.", "Search and update your Notion workspace and create pages."),
    capabilities: [a("بحث", "Search"), a("صفحات", "Pages"), a("تحديث", "Update")],
    auth: a("تفويض OAuth عبر متصفحك", "OAuth in your browser"),
    authDetail: a("تسجيل ديناميكي للعميل عبر mcp.notion.com بنطاق default.", "Dynamic client registration via mcp.notion.com with the default scope."),
    authKind: "oauth-dcr",
    scopes: "default",
    docsUrl: "https://developers.notion.com/docs/mcp",
    exampleTools: ["notion-search", "notion-fetch", "notion-create-pages", "notion-update-page"],
    accent: "#f0f0f0"
  },
  {
    id: "slack",
    name: a("Slack", "Slack"),
    category: CATEGORIES[4],
    url: "https://mcp.slack.com/mcp",
    description: a("رسائل وقنوات Slack والكانفاس والبحث.", "Slack messages, channels, canvases and search."),
    capabilities: [a("رسائل", "Messages"), a("قنوات", "Channels"), a("كانفاس", "Canvases"), a("بحث", "Search")],
    auth: a("تفويض Slack يدوي", "Manual Slack authorization"),
    authDetail: a("الخادم لا يوفّر تسجيلًا ديناميكيًا؛ أدخل Client ID وClient Secret من تطبيق Slack، ثم أكمل التفويض في المتصفح.", "The server has no dynamic registration; enter Client ID and Secret from a Slack app, then complete browser authorization."),
    authKind: "oauth-manual",
    scopes: "chat:write channels:read search:read.files users:read",
    docsUrl: "https://api.slack.com/authentication/mcp",
    exampleTools: ["slack_send_message", "slack_search_channels", "slack_read_channel", "slack_create_canvas"],
    accent: "#4a154b"
  },
  {
    id: "evernote",
    name: a("Evernote", "Evernote"),
    category: CATEGORIES[4],
    url: "https://mcp.evernote.com/mcp",
    description: a("الملاحظات والمهام والدفاتر في Evernote.", "Notes, tasks and notebooks in Evernote."),
    capabilities: [a("ملاحظات", "Notes"), a("مهام", "Tasks"), a("دفاتر", "Notebooks")],
    auth: a("تفويض OAuth عبر متصفحك", "OAuth in your browser"),
    authDetail: a("تسجيل ديناميكي للعميل عبر accounts.evernote.com بنطاقات read وcreate وwrite وdelete.", "Dynamic client registration via accounts.evernote.com with read, create, write and delete."),
    authKind: "oauth-dcr",
    scopes: "read create write delete",
    docsUrl: "https://dev.evernote.com",
    exampleTools: ["create_note", "edit_note", "create_task", "create_notebook"],
    accent: "#00a82d"
  },
  {
    id: "meistertask",
    name: a("MeisterTask", "MeisterTask"),
    category: CATEGORIES[4],
    url: "https://mcp.meistertask.com/mcp",
    description: a("المهام والمشاريع والقوائم والتسميات في MeisterTask.", "Tasks, projects, checklists and labels in MeisterTask."),
    capabilities: [a("مهام", "Tasks"), a("مشاريع", "Projects"), a("قوائم", "Checklists")],
    auth: a("تفويض MeisterTask يدوي", "Manual MeisterTask authorization"),
    authDetail: a("الخادم لا يوفّر تسجيلًا ديناميكيًا؛ أدخل Client ID وClient Secret من Meister Accounts.", "The server has no dynamic registration; enter Client ID and Secret from Meister Accounts."),
    authKind: "oauth-manual",
    scopes: "meistertask openid",
    docsUrl: "https://developers.meistertask.com",
    exampleTools: ["mt_checklists_create", "mt_labels_create", "mt_batch_execute"],
    accent: "#00b4d8"
  },
  {
    id: "read_ai",
    name: a("Read AI", "Read AI"),
    category: CATEGORIES[4],
    url: "https://api.read.ai/mcp",
    description: a("محاضر الاجتماعات والتفريغ وتقاريرها.", "Meeting transcripts, notes and shared reports."),
    capabilities: [a("اجتماعات", "Meetings"), a("تفريغ", "Transcripts"), a("تقارير", "Reports")],
    auth: a("تفويض OAuth عبر متصفحك", "OAuth in your browser"),
    authDetail: a("تسجيل ديناميكي للعميل مع نطاقي mcp:execute وmeeting:read.", "Dynamic client registration with mcp:execute and meeting:read."),
    authKind: "oauth-dcr",
    scopes: "openid profile email offline_access mcp:execute meeting:read",
    docsUrl: "https://www.read.ai/help",
    exampleTools: ["list_meetings", "get_meeting_by_id", "share_meeting_report"],
    accent: "#6c63ff"
  },
  {
    id: "supersei_crm",
    name: a("Supersei CRM", "Supersei CRM"),
    category: CATEGORIES[5],
    url: "https://api.supersei.com/mcp",
    description: a("عملاء محتملون وواتساب وحملات وأتمتة مبيعات بأكثر من 190 أداة.", "Leads, WhatsApp, campaigns and sales automation with 190+ tools."),
    capabilities: [a("عملاء", "Leads"), a("واتساب", "WhatsApp"), a("حملات", "Campaigns")],
    auth: a("تفويض OAuth أو مفتاح API", "OAuth or API key"),
    authDetail: a("الخادم يقبل Bearer ilcrm_... أو تفويض OAuth بتسجيل ديناميكي. أدخل مفتاح API لبدء سريع.", "The server accepts a Bearer ilcrm_... key or OAuth with dynamic registration. Paste an API key for a quick start."),
    authKind: "api-key",
    docsUrl: "https://api.supersei.com",
    exampleTools: ["add_note", "assign_lead", "bulk_enroll_in_sequence"],
    accent: "#00d2a8"
  },
  {
    id: "nutshell_crm",
    name: a("Nutshell CRM", "Nutshell CRM"),
    category: CATEGORIES[5],
    url: "https://app.nutshell.com/mcp",
    description: a("العملاء والصفقات والتقارير والأحداث في Nutshell.", "Leads, deals, reports and events in Nutshell."),
    capabilities: [a("عملاء", "Leads"), a("صفقات", "Deals"), a("تقارير", "Reports")],
    auth: a("تفويض Nutshell يدوي", "Manual Nutshell authorization"),
    authDetail: a("الخادم يعلن OAuth بنطاقي read وwrite لكن بيانات خادم التفويض غير متاحة آليًا؛ أدخل Client ID وClient Secret من Nutshell.", "The server declares OAuth with read and write but its authorization metadata is not machine-readable; enter a Client ID and Secret from Nutshell."),
    authKind: "oauth-manual",
    scopes: "read write",
    docsUrl: "https://www.nutshell.com/api",
    exampleTools: ["nutshell_leads_report", "nutshell_list_entity", "nutshell_events"],
    accent: "#f39c12"
  },
  {
    id: "mychatbot",
    name: a("MyChatBot", "MyChatBot"),
    category: CATEGORIES[5],
    url: "https://connector.mychatbot.app/mcp",
    description: a("بناء مساعد مبيعات وقاعدة معرفة وويدجت للموقع وقبول الطلبات.", "Build a sales assistant, knowledge base and website widget with order taking."),
    capabilities: [a("مساعد", "Assistant"), a("ويدجت", "Widget"), a("طلبات", "Orders")],
    auth: a("تفويض OAuth عبر متصفحك", "OAuth in your browser"),
    authDetail: a("تسجيل ديناميكي للعميل بنطاق sales-management.", "Dynamic client registration with the sales-management scope."),
    authKind: "oauth-dcr",
    scopes: "sales-management",
    docsUrl: "https://mychatbot.app",
    exampleTools: ["build_assistant", "create_website_widget", "create_faq_knowledge_base", "enable_order_taking"],
    accent: "#9b59b6"
  },
  {
    id: "codewords",
    name: a("CodeWords", "CodeWords"),
    category: CATEGORIES[6],
    url: "https://runtime.codewords.ai/run/devx_mcp/mcp",
    description: a("بناء ونشر وكلاء وأتمتة وتشغيل كود وسجلات سير العمل.", "Build and deploy agents and automations, run code and read workflow logs."),
    capabilities: [a("وكلاء", "Agents"), a("أتمتة", "Automation"), a("سجلات", "Logs")],
    auth: a("تفويض OAuth عبر متصفحك", "OAuth in your browser"),
    authDetail: a("تسجيل ديناميكي للعميل عبر codewords.agemo.ai بنطاقي api:read وapi:write.", "Dynamic client registration via codewords.agemo.ai with api:read and api:write."),
    authKind: "oauth-dcr",
    scopes: "api:read api:write",
    docsUrl: "https://codewords.ai/docs",
    exampleTools: ["deploy_service", "run_code", "search_templates", "get_workflow_logs"],
    accent: "#2d3436"
  },
  {
    id: "exa",
    name: a("Exa", "Exa"),
    category: CATEGORIES[6],
    url: "https://mcp.exa.ai/mcp",
    description: a("بحث ويب وسياق توثيق الكود وبحث متعدد الخطوات.", "Web search, code documentation context and multi-step research."),
    capabilities: [a("بحث ويب", "Web search"), a("توثيق الكود", "Code docs"), a("بحث عميق", "Deep research")],
    auth: a("مفتاح API اختياري", "Optional API key"),
    authDetail: a("الخادم يستجيب بدون توثيق؛ أضف مفتاح Exa لتوسيع الحدود.", "The server responds without auth; add an Exa key for higher limits."),
    authKind: "api-key",
    optionalToken: true,
    docsUrl: "https://docs.exa.ai",
    exampleTools: ["web_search_exa", "get_code_context_exa"],
    accent: "#e17055"
  },
  {
    id: "cloudflare",
    name: a("Cloudflare", "Cloudflare"),
    category: CATEGORIES[6],
    url: "https://bindings.mcp.cloudflare.com/mcp",
    description: a("Workers وKV والتخزين وحسابات Cloudflare.", "Workers, KV, storage and Cloudflare accounts."),
    capabilities: [a("Workers", "Workers"), a("KV", "KV"), a("الحسابات", "Accounts")],
    auth: a("تفويض OAuth عبر متصفحك", "OAuth in your browser"),
    authDetail: a("تسجيل ديناميكي للعميل عبر bindings.mcp.cloudflare.com.", "Dynamic client registration via bindings.mcp.cloudflare.com."),
    authKind: "oauth-dcr",
    docsUrl: "https://developers.cloudflare.com/agents",
    exampleTools: ["workers_list", "kv_namespace_create", "accounts_list"],
    accent: "#f6821f"
  },
  {
    id: "huggingface",
    name: a("Hugging Face", "Hugging Face"),
    category: CATEGORIES[6],
    url: "https://huggingface.co/mcp",
    description: a("النماذج والبيانات والمساحات على Hugging Face.", "Models, datasets and Spaces on Hugging Face."),
    capabilities: [a("نماذج", "Models"), a("بيانات", "Datasets"), a("Spaces", "Spaces")],
    auth: a("توكن اختياري", "Optional token"),
    authDetail: a("الخادم يعمل للقراءة العامة؛ أضف توكن Hugging Face للعمليات الخاصة.", "The server works for public reads; add a Hugging Face token for private operations."),
    authKind: "api-key",
    optionalToken: true,
    docsUrl: "https://huggingface.co/docs/hub/mcp",
    exampleTools: ["hf_fs", "hf_whoami"],
    accent: "#ffd21e"
  },
  {
    id: "fiverr",
    name: a("Fiverr", "Fiverr"),
    category: CATEGORIES[6],
    url: "https://mcp.fiverr.com/mcp",
    description: a("البحث عن مستقلين وخدمات Fiverr وتقييمهم وتحديد نطاق العمل.", "Find, vet and scope Fiverr freelancers and services."),
    capabilities: [a("مستقلون", "Freelancers"), a("خدمات", "Services"), a("تقييم", "Vetting")],
    auth: a("مفتوح للبحث", "Open for search"),
    authDetail: a("الخادم يسمح initialize وtools/list بدون توثيق للبحث والتقييم.", "The server allows initialize and tools/list without auth for search and vetting."),
    authKind: "none",
    docsUrl: "https://www.fiverr.com/mcp",
    exampleTools: ["search_freelancers", "get_gig_details"],
    accent: "#1dbf73"
  }
];
new Map(CONNECTORS.map((c) => [c.id, c]));
const PLATFORM_IDS = CONNECTORS.map((c) => c.id);
const PLATFORMS = Object.fromEntries(
  CONNECTORS.map((c) => [c.id, c])
);
const isIntegrationId = (v) => typeof v === "string" && PLATFORM_IDS.includes(v);
const namespacedToolName = (platform, tool) => `${platform}_${tool}`.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 64);
[...PLATFORM_IDS].sort((a2, b) => b.length - a2.length);
const READ_VERBS = /^(list|get|read|search|find|fetch|view|show|query|describe|inspect|check|count|download|preview|status|whoami|me)/;
const READ_SUFFIX = /_(read|list|get|search|status|details|tree)$/;
const DESTRUCTIVE = /(delete|remove|destroy|drop|truncate|revoke|refund|force|reset|overwrite|disable|merge|close)/;
function classifyTool(facts) {
  const readOnly = typeof facts.readOnly === "boolean" ? facts.readOnly : READ_VERBS.test(facts.name) || READ_SUFFIX.test(facts.name);
  const destructive = typeof facts.destructive === "boolean" ? facts.destructive : !readOnly && DESTRUCTIVE.test(facts.name);
  return { readOnly, destructive };
}
const VERBS = {
  create: { ar: "إنشاء", en: "Create" },
  add: { ar: "إضافة", en: "Add" },
  update: { ar: "تحديث", en: "Update" },
  edit: { ar: "تعديل", en: "Edit" },
  set: { ar: "تعيين", en: "Set" },
  write: { ar: "كتابة", en: "Write" },
  delete: { ar: "حذف", en: "Delete" },
  remove: { ar: "إزالة", en: "Remove" },
  list: { ar: "عرض قائمة", en: "List" },
  get: { ar: "عرض", en: "Get" },
  read: { ar: "قراءة", en: "Read" },
  search: { ar: "البحث في", en: "Search" },
  find: { ar: "البحث عن", en: "Find" },
  fetch: { ar: "جلب", en: "Fetch" },
  push: { ar: "رفع", en: "Push" },
  merge: { ar: "دمج", en: "Merge" },
  execute: { ar: "تنفيذ", en: "Run" },
  apply: { ar: "تطبيق", en: "Apply" },
  run: { ar: "تشغيل", en: "Run" },
  deploy: { ar: "نشر", en: "Deploy" },
  enable: { ar: "تفعيل", en: "Enable" },
  disable: { ar: "تعطيل", en: "Disable" },
  trigger: { ar: "تشغيل", en: "Trigger" },
  assign: { ar: "إسناد", en: "Assign" },
  request: { ar: "طلب", en: "Request" },
  submit: { ar: "إرسال", en: "Submit" },
  close: { ar: "إغلاق", en: "Close" },
  reopen: { ar: "إعادة فتح", en: "Reopen" },
  fork: { ar: "نسخ", en: "Fork" },
  rename: { ar: "إعادة تسمية", en: "Rename" },
  move: { ar: "نقل", en: "Move" },
  copy: { ar: "نسخ", en: "Copy" },
  restore: { ar: "استعادة", en: "Restore" },
  pause: { ar: "إيقاف مؤقت", en: "Pause" },
  resume: { ar: "استئناف", en: "Resume" },
  cancel: { ar: "إلغاء", en: "Cancel" },
  refund: { ar: "استرداد", en: "Refund" },
  revoke: { ar: "سحب صلاحية", en: "Revoke" },
  upload: { ar: "رفع", en: "Upload" },
  download: { ar: "تنزيل", en: "Download" },
  import: { ar: "استيراد", en: "Import" },
  export: { ar: "تصدير", en: "Export" },
  insert: { ar: "إدراج", en: "Insert" },
  alter: { ar: "تعديل", en: "Alter" },
  drop: { ar: "حذف", en: "Drop" },
  truncate: { ar: "تفريغ", en: "Truncate" },
  manage: { ar: "إدارة", en: "Manage" },
  mark: { ar: "تعليم", en: "Mark" },
  dismiss: { ar: "تجاهل", en: "Dismiss" },
  resolve: { ar: "حل", en: "Resolve" },
  query: { ar: "استعلام", en: "Query" },
  inspect: { ar: "فحص", en: "Inspect" },
  check: { ar: "التحقق من", en: "Check" }
};
const OBJECTS = {
  repository: { ar: "المستودعات", en: "repositories" },
  repositories: { ar: "المستودعات", en: "repositories" },
  repo: { ar: "المستودع", en: "the repository" },
  repos: { ar: "المستودعات", en: "repositories" },
  file: { ar: "الملفات", en: "files" },
  files: { ar: "الملفات", en: "files" },
  content: { ar: "محتوى الملف", en: "file content" },
  contents: { ar: "محتويات الملف", en: "file contents" },
  tree: { ar: "شجرة الملفات", en: "the file tree" },
  branch: { ar: "الفروع", en: "branches" },
  branches: { ar: "الفروع", en: "branches" },
  pull_request: { ar: "طلبات السحب", en: "pull requests" },
  pull_requests: { ar: "طلبات السحب", en: "pull requests" },
  issue: { ar: "المشكلات", en: "issues" },
  issues: { ar: "المشكلات", en: "issues" },
  comment: { ar: "التعليقات", en: "comments" },
  comments: { ar: "التعليقات", en: "comments" },
  commit: { ar: "الإيداعات", en: "commits" },
  commits: { ar: "الإيداعات", en: "commits" },
  release: { ar: "الإصدارات", en: "releases" },
  releases: { ar: "الإصدارات", en: "releases" },
  tag: { ar: "الوسوم", en: "tags" },
  tags: { ar: "الوسوم", en: "tags" },
  label: { ar: "التسميات", en: "labels" },
  labels: { ar: "التسميات", en: "labels" },
  review: { ar: "المراجعات", en: "reviews" },
  reviews: { ar: "المراجعات", en: "reviews" },
  workflow: { ar: "سير العمل", en: "workflows" },
  workflows: { ar: "سير العمل", en: "workflows" },
  project: { ar: "المشاريع", en: "projects" },
  projects: { ar: "المشاريع", en: "projects" },
  organization: { ar: "المنظمات", en: "organizations" },
  organizations: { ar: "المنظمات", en: "organizations" },
  org: { ar: "المنظمة", en: "the organization" },
  orgs: { ar: "المنظمات", en: "organizations" },
  table: { ar: "الجداول", en: "tables" },
  tables: { ar: "الجداول", en: "tables" },
  database: { ar: "قواعد البيانات", en: "databases" },
  databases: { ar: "قواعد البيانات", en: "databases" },
  sql: { ar: "استعلام SQL", en: "an SQL query" },
  query: { ar: "الاستعلام", en: "the query" },
  queries: { ar: "الاستعلامات", en: "queries" },
  migration: { ar: "الترحيلات", en: "migrations" },
  migrations: { ar: "الترحيلات", en: "migrations" },
  function: { ar: "الدوال", en: "functions" },
  functions: { ar: "الدوال", en: "functions" },
  extension: { ar: "الإضافات", en: "extensions" },
  extensions: { ar: "الإضافات", en: "extensions" },
  advisor: { ar: "التوصيات الأمنية", en: "advisors" },
  advisors: { ar: "التوصيات الأمنية", en: "advisors" },
  log: { ar: "السجلات", en: "logs" },
  logs: { ar: "السجلات", en: "logs" },
  secret: { ar: "الأسرار", en: "secrets" },
  secrets: { ar: "الأسرار", en: "secrets" },
  key: { ar: "المفاتيح", en: "keys" },
  keys: { ar: "المفاتيح", en: "keys" },
  product: { ar: "المنتجات", en: "products" },
  products: { ar: "المنتجات", en: "products" },
  sale: { ar: "المبيعات", en: "sales" },
  sales: { ar: "المبيعات", en: "sales" },
  order: { ar: "الطلبات", en: "orders" },
  orders: { ar: "الطلبات", en: "orders" },
  customer: { ar: "العملاء", en: "customers" },
  customers: { ar: "العملاء", en: "customers" },
  account: { ar: "الحساب", en: "the account" },
  user: { ar: "المستخدمين", en: "users" },
  users: { ar: "المستخدمين", en: "users" },
  me: { ar: "حسابي", en: "my account" },
  team: { ar: "الفرق", en: "teams" },
  teams: { ar: "الفرق", en: "teams" },
  member: { ar: "الأعضاء", en: "members" },
  members: { ar: "الأعضاء", en: "members" },
  notification: { ar: "الإشعارات", en: "notifications" },
  notifications: { ar: "الإشعارات", en: "notifications" },
  discussion: { ar: "النقاشات", en: "discussions" },
  discussions: { ar: "النقاشات", en: "discussions" },
  gist: { ar: "المقتطفات", en: "gists" },
  gists: { ar: "المقتطفات", en: "gists" },
  alert: { ar: "التنبيهات", en: "alerts" },
  alerts: { ar: "التنبيهات", en: "alerts" },
  artifact: { ar: "المخرجات", en: "artifacts" },
  artifacts: { ar: "المخرجات", en: "artifacts" },
  docs: { ar: "التوثيق", en: "documentation" },
  documentation: { ar: "التوثيق", en: "documentation" }
};
const ARG_LABELS = {
  owner: { ar: "المالك", en: "Owner" },
  repo: { ar: "المستودع", en: "Repository" },
  repository: { ar: "المستودع", en: "Repository" },
  path: { ar: "المسار", en: "Path" },
  file_path: { ar: "المسار", en: "Path" },
  branch: { ar: "الفرع", en: "Branch" },
  base: { ar: "الفرع الأساس", en: "Base branch" },
  head: { ar: "فرع المصدر", en: "Head branch" },
  ref: { ar: "المرجع", en: "Ref" },
  project_id: { ar: "المشروع", en: "Project" },
  project_ref: { ar: "المشروع", en: "Project" },
  query: { ar: "الاستعلام", en: "Query" },
  sql: { ar: "استعلام SQL", en: "SQL query" },
  table: { ar: "الجدول", en: "Table" },
  schema: { ar: "المخطط", en: "Schema" },
  name: { ar: "الاسم", en: "Name" },
  title: { ar: "العنوان", en: "Title" },
  body: { ar: "المحتوى", en: "Body" },
  message: { ar: "الرسالة", en: "Message" },
  content: { ar: "المحتوى", en: "Content" },
  email: { ar: "البريد الإلكتروني", en: "Email" },
  product_id: { ar: "المنتج", en: "Product" },
  sale_id: { ar: "عملية البيع", en: "Sale" },
  order_id: { ar: "الطلب", en: "Order" },
  after: { ar: "من تاريخ", en: "From date" },
  before: { ar: "إلى تاريخ", en: "To date" },
  state: { ar: "الحالة", en: "State" },
  limit: { ar: "الحد", en: "Limit" },
  page_key: { ar: "مفتاح الصفحة", en: "Page key" },
  price: { ar: "السعر", en: "Price" },
  published: { ar: "منشور", en: "Published" },
  description: { ar: "الوصف", en: "Description" },
  issue_number: { ar: "رقم المشكلة", en: "Issue number" },
  pull_number: { ar: "رقم طلب السحب", en: "Pull request number" },
  number: { ar: "الرقم", en: "Number" },
  labels: { ar: "التسميات", en: "Labels" },
  assignees: { ar: "المكلّفون", en: "Assignees" },
  files: { ar: "الملفات", en: "Files" },
  url: { ar: "الرابط", en: "URL" },
  visibility: { ar: "الظهور", en: "Visibility" },
  private: { ar: "خاص", en: "Private" }
};
const MAX_DETAILS = 6;
const MAX_VALUE = 160;
function clipValue(v) {
  if (v === null || v === void 0) return "";
  if (typeof v === "string") return v.length > MAX_VALUE ? `${v.slice(0, MAX_VALUE)}…` : v;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  const text = Array.isArray(v) ? v.map((x) => typeof x === "object" ? "…" : String(x)).join("، ") : JSON.stringify(v);
  return text.length > MAX_VALUE ? `${text.slice(0, MAX_VALUE)}…` : text;
}
function humanizeKey(key) {
  return key.replace(/[_-]+/g, " ").trim();
}
function composePhrase(name) {
  const tokens = name.split("_").filter(Boolean);
  if (!tokens.length) return null;
  let verb = null;
  let rest;
  if (VERBS[tokens[0]]) {
    verb = tokens[0];
    rest = tokens.slice(1);
  } else if (tokens.length > 1 && VERBS[tokens[tokens.length - 1]]) {
    verb = tokens[tokens.length - 1];
    rest = tokens.slice(0, -1);
  } else return null;
  if (!rest.length) return null;
  const object = OBJECTS[rest.join("_")] ?? OBJECTS[rest[rest.length - 1]] ?? OBJECTS[rest[0]];
  if (!object) return null;
  const v = VERBS[verb];
  return { ar: `${v.ar} ${object.ar}`, en: `${v.en} ${object.en}` };
}
function operationTitle(facts) {
  const phrase = composePhrase(facts.name);
  const fallback = facts.title?.trim() || facts.name.replace(/_/g, " ");
  return { ar: phrase?.ar ?? `تنفيذ العملية «${fallback}»`, en: phrase?.en ?? fallback };
}
function describeOperation(platform, facts, args) {
  const title = operationTitle(facts);
  const brand = PLATFORMS[platform].name;
  const details = [];
  if (args && typeof args === "object" && !Array.isArray(args)) {
    for (const [key, raw2] of Object.entries(args)) {
      if (details.length >= MAX_DETAILS) break;
      const value = clipValue(raw2);
      if (!value) continue;
      const label = ARG_LABELS[key] ?? { ar: humanizeKey(key), en: humanizeKey(key) };
      details.push({ label, value });
    }
  }
  return {
    title,
    summary: {
      ar: `سيقوم الذكاء الاصطناعي بـ${title.ar} على حسابك في ${brand.ar}.`,
      en: `The AI agent will ${title.en.charAt(0).toLowerCase()}${title.en.slice(1)} on your ${brand.en} account.`
    },
    details,
    destructive: classifyTool(facts).destructive
  };
}
const MAX_IMAGES = 6;
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];
function base64Bytes(b64) {
  if (!b64) return 0;
  const padding = b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor(b64.length * 3 / 4) - padding);
}
function isBase64(s) {
  return /^[A-Za-z0-9+/]*={0,2}$/.test(s) && s.length % 4 === 0;
}
function validateImages(list2) {
  if (!list2.length) return { ok: [] };
  if (list2.length > MAX_IMAGES) return { ok: [], error: `الحد الأقصى ${MAX_IMAGES} صور في الرسالة الواحدة.` };
  const out = [];
  for (const a2 of list2) {
    if (!ALLOWED_IMAGE_TYPES.includes(a2.mediaType))
      return { ok: [], error: `نوع غير مدعوم: ${a2.mediaType}. المدعوم: PNG و JPEG و WebP و GIF.` };
    if (!a2.data || !isBase64(a2.data)) return { ok: [], error: "بيانات الصورة تالفة (base64 غير صالح)." };
    const bytes = base64Bytes(a2.data);
    if (bytes > MAX_IMAGE_BYTES) return { ok: [], error: `صورة أضخ من الحد (${(bytes / 1048576).toFixed(1)}MB > 4MB).` };
    out.push({ mediaType: a2.mediaType, data: a2.data });
  }
  return { ok: out };
}
const LOOPBACK = /^(localhost|127(?:\.\d{1,3}){3}|0\.0\.0\.0|::1)$/i;
const PRIVATE = /^(10(?:\.\d{1,3}){3}|192\.168(?:\.\d{1,3}){2}|172\.(?:1[6-9]|2\d|3[01])(?:\.\d{1,3}){2}|169\.254(?:\.\d{1,3}){2})$/i;
const LOCAL_SUFFIX = /\.(localhost|local)$/i;
function isLocalHost(raw2) {
  const host = String(raw2 ?? "").replace(/^\[|\]$/g, "");
  return LOOPBACK.test(host) || PRIVATE.test(host) || LOCAL_SUFFIX.test(host);
}
function isLocalBaseUrl(raw2) {
  try {
    const u = new URL(String(raw2 ?? "").trim());
    if (u.protocol !== "http:" && u.protocol !== "https:") return false;
    return isLocalHost(u.hostname);
  } catch {
    return false;
  }
}
function isLocalUrl(raw2) {
  let u;
  try {
    u = new URL(raw2);
  } catch {
    return false;
  }
  if (u.protocol === "file:") return true;
  if (u.protocol !== "http:" && u.protocol !== "https:") return false;
  return isLocalHost(u.hostname);
}
const DEFAULT_MAX_STEPS = 2e3;
const DEFAULT_COMMAND_TIMEOUT_SEC = 900;
const DEFAULT_MAX_OUTPUT_TOKENS = 64e3;
const DEFAULT_COMPACT_AT_PERCENT = 85;
const DEFAULT_MAX_RUN_MS = 144e5;
const DEFAULT_MAX_TOTAL_STEPS = 5e3;
function defaultWorkspaceRoot() {
  return path.join(os.homedir(), "nt");
}
const DEFAULT_SETTINGS = () => ({
  language: "ar",
  workspaceRoot: defaultWorkspaceRoot(),
  maxSteps: DEFAULT_MAX_STEPS,
  commandTimeoutSec: DEFAULT_COMMAND_TIMEOUT_SEC,
  maxOutputTokens: DEFAULT_MAX_OUTPUT_TOKENS,
  compactAtPercent: DEFAULT_COMPACT_AT_PERCENT,
  defaultModel: null,
  fallbackModel: null,
  permissionMode: "ask",
  persona: "",
  studioPrompt: "",
  agentPrompt: "",
  maxRunMs: DEFAULT_MAX_RUN_MS,
  maxTotalStepsAcrossResumes: DEFAULT_MAX_TOTAL_STEPS
});
const bounded = (value, fallback, min, max) => typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
function normalizeSettings(s) {
  const d = DEFAULT_SETTINGS();
  const text = (value, fallback) => typeof value === "string" ? value.trim() : fallback;
  const ref = (value) => {
    if (!value || typeof value !== "object") return null;
    const r = value;
    return typeof r.providerId === "string" && typeof r.modelId === "string" ? { providerId: r.providerId, modelId: r.modelId } : null;
  };
  return {
    language: s.language === "en" ? "en" : "ar",
    workspaceRoot: text(s.workspaceRoot, d.workspaceRoot) || d.workspaceRoot,
    maxSteps: Math.floor(bounded(s.maxSteps, d.maxSteps, 1, 1e5)),
    commandTimeoutSec: Math.floor(bounded(s.commandTimeoutSec, d.commandTimeoutSec, 1, 86400)),
    maxOutputTokens: Math.floor(bounded(s.maxOutputTokens, d.maxOutputTokens, 256, 2e6)),
    compactAtPercent: Math.floor(bounded(s.compactAtPercent, d.compactAtPercent, 10, 99)),
    maxRunMs: Math.floor(bounded(s.maxRunMs, d.maxRunMs, 6e4, 864e5)),
    maxTotalStepsAcrossResumes: Math.floor(bounded(s.maxTotalStepsAcrossResumes, d.maxTotalStepsAcrossResumes, 1, 1e6)),
    defaultModel: ref(s.defaultModel),
    fallbackModel: ref(s.fallbackModel),
    permissionMode: s.permissionMode === "full" ? "full" : "ask",
    persona: text(s.persona, ""),
    studioPrompt: text(s.studioPrompt, ""),
    agentPrompt: text(s.agentPrompt, "")
  };
}
const LIMITS = {
  toolOutputChars: 12e4,
  uiOutputChars: 16e3,
  llmConnectMs: 75e3,
  llmIdleMs: 18e4,
  thinkingChars: 1e5,
  retryAttempts: 10
};
const PRIMARY_ATTEMPTS = 10;
const FALLBACK_ATTEMPTS = 5;
const SUMMARIZER_ATTEMPTS = 4;
const IDLE_MS_FIRST_ATTEMPTS = 9e4;
const IDLE_MS_PATIENT = 18e4;
function idleMsForAttempt(attempt) {
  return attempt <= 2 ? IDLE_MS_FIRST_ATTEMPTS : IDLE_MS_PATIENT;
}
function compactAtThreshold(contextWindow, basePercent) {
  if (contextWindow < 64e3) return Math.min(basePercent, 75);
  if (contextWindow < 128e3) return Math.min(basePercent, 80);
  return basePercent;
}
const OPENCODE_USER_AGENT = "NT-Studio/1.0";
const OPENCODE_GO_BASE_URL = "https://opencode.ai/inference/go/v1";
const CODECRAFT_BASE_URL = "https://codecraftapi.com/v1";
const O$1 = "openai";
const A$1 = "anthropic";
const R = "responses";
const m$1 = (id, contextWindow, maxOutput, opts = {}) => ({
  id,
  tools: opts.tools ?? true,
  vision: opts.vision ?? false,
  contextWindow,
  apiStyle: opts.apiStyle ?? O$1,
  maxOutput,
  cost: opts.cost
});
const OPENCODE_GO = {
  name: "OpenCode Go",
  baseUrl: OPENCODE_GO_BASE_URL,
  apiStyle: "openai",
  opencode: true,
  models: [
    m$1("beam-free", 1048576, 131072, { cost: { input: 0, output: 0, cacheRead: 0 } }),
    m$1("deepseek-v4.1-flash", 1e6, 384e3, { vision: true, cost: { input: 0.15, output: 0.6, cacheRead: 3e-3 } }),
    m$1("deepseek-v4-pro", 1e6, 384e3, { cost: { input: 0.66, output: 1.98, cacheRead: 0.022 } }),
    m$1("gemini-4-argon", 1048576, 65536, { vision: true, cost: { input: 2, output: 10, cacheRead: 0.1 } }),
    m$1("glm-5.2", 1e6, 131072, { cost: { input: 1.4, output: 4.4, cacheRead: 0.26 } }),
    m$1("glm-5.3", 1e6, 131072, { cost: { input: 1.4, output: 4.4, cacheRead: 0.26 } }),
    m$1("glm-5.3-flash", 1e6, 131072, { vision: true, cost: { input: 0.15, output: 0.5, cacheRead: 0.03 } }),
    m$1("gpt-5.6-luna", 105e4, 128e3, { vision: true, apiStyle: R, cost: { input: 0.2, output: 1.2, cacheRead: 0.02, cacheWrite: 0.25 } }),
    m$1("gpt-6-luna", 105e4, 128e3, { vision: true, apiStyle: R, cost: { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 } }),
    m$1("claude-haiku-5-5", 1e6, 128e3, { vision: true, apiStyle: A$1, cost: { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 } }),
    m$1("hy3", 256e3, 128e3, { cost: { input: 0.14, output: 0.58, cacheRead: 0.035 } }),
    m$1("hy4-preview", 1024e3, 64e3, { cost: { input: 0.834, output: 2.501, cacheRead: 0.042 } }),
    m$1("kimi-k2.7-code", 262144, 262144, { vision: true, cost: { input: 0.95, output: 4, cacheRead: 0.19 } }),
    m$1("kimi-k3", 1048576, 131072, { vision: true, cost: { input: 3, output: 15, cacheRead: 0.3, cacheWrite: 3 } }),
    m$1("kimi-k3.1-pro", 1048576, 131072, { vision: true, cost: { input: 2, output: 10, cacheRead: 0.2, cacheWrite: 2 } }),
    m$1("longcat-2.0", 1e6, 131072, { cost: { input: 0.3, output: 1.2, cacheRead: 6e-3 } }),
    m$1("mimo-v2.5", 1e6, 128e3, { vision: true, cost: { input: 0.14, output: 0.28, cacheRead: 28e-4 } }),
    m$1("mimo-v2.5-pro", 1048576, 128e3, { cost: { input: 0.435, output: 0.87, cacheRead: 3625e-6 } }),
    m$1("mimo-v2.6-flash", 1048576, 131072, { vision: true, cost: { input: 0.14, output: 0.28, cacheRead: 28e-4 } }),
    m$1("mimo-v2.6-pro", 1048576, 131072, { vision: true, cost: { input: 0.435, output: 0.87, cacheRead: 3625e-6 } }),
    m$1("minimax-m3", 1e6, 131072, { vision: true, apiStyle: A$1, cost: { input: 0.3, output: 1.2, cacheRead: 0.06 } }),
    m$1("minimax-m3.1-flash", 1e6, 512e3, { vision: true, cost: { input: 0.15, output: 0.6, cacheRead: 0.015 } }),
    m$1("muse-spark-1.2-contributor", 1048576, 131072, { vision: true, apiStyle: R, cost: { input: 0.1, output: 0.2, cacheRead: 2e-3 } }),
    m$1("muse-spark-1.3-contributor", 1048576, 131072, { vision: true, apiStyle: R, cost: { input: 0.1, output: 0.2, cacheRead: 2e-3 } }),
    m$1("qwen3.7-plus", 1e6, 65536, { vision: true, apiStyle: A$1, cost: { input: 0.4, output: 1.6, cacheRead: 0.04, cacheWrite: 0.5 } }),
    m$1("qwen3.8-flash", 1e6, 131072, { vision: true, apiStyle: A$1, cost: { input: 0.15, output: 0.47, cacheRead: 0.016, cacheWrite: 0.2 } }),
    m$1("qwen3.8-max", 1e6, 131072, { vision: true, apiStyle: A$1, cost: { input: 2, output: 6, cacheRead: 0.25, cacheWrite: 2.5 } }),
    m$1("grok-4.7", 5e5, 5e5, { vision: true, apiStyle: R, cost: { input: 2, output: 6, cacheRead: 0.5 } }),
    m$1("step-5-preview", 1e6, 65536, { vision: true, cost: { input: 1, output: 2.7, cacheRead: 0.1 } })
  ]
};
const CODECRAFT = {
  name: "CodeCraft API",
  baseUrl: CODECRAFT_BASE_URL,
  apiStyle: "openai",
  models: [
    m$1("claude-opus-5.5", 1e6, 128e3, { vision: true }),
    m$1("claude-opus-5", 262144, 64e3, { vision: true }),
    m$1("claude-opus-4.8", 2e5, 64e3, { vision: true }),
    m$1("claude-opus-4.7", 2e5, 32e3, { vision: true }),
    m$1("claude-opus-4.6", 128e3, 64e3, { vision: true }),
    m$1("claude-sonnet-5", 1e6, 128e3, { vision: true }),
    m$1("claude-fable-5.1", 262144, 128e3, { vision: true }),
    m$1("claude-fable-5", 1e6, 128e3, { vision: true }),
    m$1("claude-mythos-preview", 128e3, 64e3, { vision: true }),
    m$1("gpt-5.5-pro", 105e4, 128e3, { vision: true }),
    m$1("gpt-5.5", 4e5, 128e3, { vision: true }),
    m$1("gpt-5.6-terra", 372e3, 128e3, { vision: true }),
    m$1("gpt-5.6-sol", 262144, 128e3, { vision: true }),
    m$1("gpt-5.6-luna", 262144, 128e3, { vision: true }),
    m$1("gemini-3.1-pro", 1e6, 64e3, { vision: true }),
    m$1("gemini-3.6-flash", 1e6, 64e3, { vision: true }),
    m$1("gemini-3.7-flash", 1e6, 64e3, { vision: true }),
    m$1("deepseek-v4-pro-max", 128e3, 64e3),
    m$1("deepseek-v4-pro-0813", 1e6, 32768),
    m$1("deepseek-v4-flash-0731", 256e3, 32768),
    m$1("qwen3.8-max", 1e6, 131072, { vision: true }),
    m$1("qwen3.7-max", 991e3, 64e3),
    m$1("qwen3.8-27b", 12e4, 32768, { vision: true }),
    m$1("glm-5.3", 1e6, 131072),
    m$1("glm-5.2", 2e5, 16384),
    m$1("kimi-k3", 1e6, 131072, { vision: true }),
    m$1("kimi-k2.6", 2e5, 16384, { vision: true }),
    m$1("grok-4.6", 5e5, 32768, { vision: true }),
    m$1("grok-4.5", 5e5, 32768, { vision: true }),
    m$1("seed-2.1-pro", 128e3, 64e3),
    m$1("seed-2.1-turbo", 128e3, 64e3),
    m$1("muse-spark-1.1", 1e6, 32e3, { vision: true }),
    m$1("gemma-2-2b", 8192, 8192, { tools: false })
  ]
};
function catalogFor(baseUrl) {
  const base = baseUrl.trim().replace(/\/+$/, "").toLowerCase();
  return [OPENCODE_GO, CODECRAFT].find((c) => c.baseUrl.replace(/\/+$/, "").toLowerCase() === base);
}
const OPERATION_SUFFIXES = ["/chat/completions", "/completions", "/messages", "/responses", "/models"];
const VERSION_SEGMENT = /\/v\d+(?:[a-z0-9.]*)?$/i;
const AZURE_API_VERSION = "2024-10-21";
function normalizeBase(baseUrl) {
  const raw2 = String(baseUrl ?? "").trim();
  if (!raw2) return "";
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw2) ? raw2 : `https://${raw2}`;
  let u;
  try {
    u = new URL(withScheme);
  } catch {
    return raw2.replace(/\/+$/, "");
  }
  let path2 = u.pathname.replace(/\/+$/, "");
  const lower = path2.toLowerCase();
  for (const suffix of OPERATION_SUFFIXES) {
    if (lower.endsWith(suffix)) {
      path2 = path2.slice(0, -suffix.length);
      break;
    }
  }
  u.pathname = path2 || "/";
  u.hash = "";
  return u.toString().replace(/\/+$/, "");
}
function isAzureOpenAi(baseUrl) {
  try {
    return /\.openai\.azure\.com$/i.test(new URL(normalizeBase(baseUrl)).hostname);
  } catch {
    return false;
  }
}
function operationSuffix(op) {
  if (op === "models") return "/models";
  if (op === "responses") return "/responses";
  if (op === "messages") return "/messages";
  return "/chat/completions";
}
function endpointUrl(baseUrl, style, op) {
  const normalized = normalizeBase(baseUrl);
  if (!normalized) return "";
  let u;
  try {
    u = new URL(normalized);
  } catch {
    return normalized;
  }
  const path2 = u.pathname === "/" ? "" : u.pathname.replace(/\/+$/, "");
  const suffix = operationSuffix(op);
  if (!path2) u.pathname = `/v1${suffix}`;
  else if (style === "anthropic" && !VERSION_SEGMENT.test(path2)) u.pathname = `${path2}/v1${suffix}`;
  else u.pathname = `${path2}${suffix}`;
  if (isAzureOpenAi(normalized) && op !== "models" && !u.searchParams.has("api-version")) u.searchParams.set("api-version", AZURE_API_VERSION);
  return u.toString();
}
function authHeaders(style, baseUrl, apiKey) {
  if (!apiKey) return {};
  if (isAzureOpenAi(baseUrl)) return { "api-key": apiKey };
  if (style === "anthropic") return { "x-api-key": apiKey, authorization: `Bearer ${apiKey}` };
  return { authorization: `Bearer ${apiKey}` };
}
function inferModel(id) {
  const s = id.toLowerCase();
  if (/^subq-savant/.test(s)) return { id, tools: true, vision: true, contextWindow: 4e6, maxOutput: 2e6 };
  const vision = /vision|-vl|vl-|gpt-4o|gpt-4\.1|gpt-5|claude|gemini|pixtral|llava|omni|gemma-3|llama-4|grok-4/.test(s);
  let contextWindow = 128e3;
  if (/claude/.test(s)) contextWindow = 2e5;
  else if (/gemini|gpt-4\.1|llama-4/.test(s)) contextWindow = 1e6;
  else if (/gpt-4-turbo|gpt-4o|gpt-5|deepseek|qwen|kimi|glm|mistral|grok/.test(s)) contextWindow = 128e3;
  else if (/gpt-3\.5/.test(s)) contextWindow = 16e3;
  return { id, tools: !/instruct-v0|base$|embed|whisper|tts|dall/.test(s), vision, contextWindow, maxOutput: 64e3 };
}
const O = "openai";
const A = "anthropic";
const m = (id, contextWindow, maxOutput, opts = {}) => ({
  id,
  tools: opts.tools ?? true,
  vision: opts.vision ?? false,
  contextWindow,
  apiStyle: opts.apiStyle ?? O,
  maxOutput,
  cost: opts.cost
});
const DEEPSEEK_MODELS = [
  m("deepseek-flash", 1e6, 384e3, { vision: true, cost: { input: 0.3, output: 1.2, cacheRead: 6e-3 } }),
  m("deepseek-v4-pro", 1e6, 384e3, { cost: { input: 1.32, output: 3.96, cacheRead: 0.044 } })
];
const DEEPSEEK_ANTHROPIC_MODELS = DEEPSEEK_MODELS.map((model) => ({ ...model, apiStyle: "anthropic" }));
[
  {
    name: "SubQ Savant",
    nameAr: "SubQ سافانت",
    baseUrl: "https://api.subq.ai/v1",
    apiStyle: "openai",
    keyUrl: "https://console.subq.ai",
    docsUrl: "https://docs.subq.ai/using-the-api/generate-text/",
    summary: {
      ar: "نافذة سياق 4M وتفكير دائم — مصمّم لتحليل المستودعات والوثائق الطويلة.",
      en: "4M context with always-on reasoning — built for repositories and long documents."
    },
    models: [m("subq-savant-1.4", 4e6, 2e6, { vision: true, cost: { input: 0.1, output: 0.5, cacheRead: 0.01 } })]
  },
  {
    name: "OpenAI",
    baseUrl: "https://api.openai.com/v1",
    apiStyle: "openai",
    keyUrl: "https://platform.openai.com/api-keys",
    docsUrl: "https://platform.openai.com/docs/models",
    summary: { ar: "نماذج OpenAI الرسمية للتفكير والبرمجة واستخدام الأدوات.", en: "Official OpenAI models for reasoning, coding and tool use." },
    models: [
      m("gpt-6.2-astra", 105e4, 128e3, { vision: true, cost: { input: 8, output: 40 } }),
      m("gpt-6.2-sol", 105e4, 128e3, { vision: true, cost: { input: 2, output: 10 } }),
      m("gpt-6.1-terra", 105e4, 128e3, { vision: true, cost: { input: 1, output: 5 } }),
      m("gpt-6-luna", 105e4, 128e3, { vision: true, cost: { input: 0.1, output: 0.5 } })
    ]
  },
  {
    name: "Anthropic",
    baseUrl: "https://api.anthropic.com",
    apiStyle: "anthropic",
    keyUrl: "https://console.anthropic.com/settings/keys",
    docsUrl: "https://docs.anthropic.com/en/about-claude/models/overview",
    summary: { ar: "عائلة Claude للعمل الوكيل الطويل والبرمجة والتحليل.", en: "Claude models for long agentic work, coding and analysis." },
    models: [
      m("claude-fable-5-2", 1e6, 128e3, { apiStyle: A, vision: true, cost: { input: 8, output: 40 } }),
      m("claude-opus-5-5", 1e6, 128e3, { apiStyle: A, vision: true, cost: { input: 4, output: 20 } }),
      m("claude-sonnet-5-5", 1e6, 128e3, { apiStyle: A, vision: true, cost: { input: 2, output: 10 } }),
      m("claude-haiku-5-5", 1e6, 128e3, { apiStyle: A, vision: true, cost: { input: 0.1, output: 0.5 } })
    ]
  },
  {
    name: "DeepSeek",
    baseUrl: "https://api.deepseek.com",
    apiStyle: "openai",
    keyUrl: "https://platform.deepseek.com/api_keys",
    docsUrl: "https://api-docs.deepseek.com/quick_start/pricing",
    summary: { ar: "نماذج DeepSeek الاقتصادية مع تفكير ورؤية في Flash.", en: "Cost-efficient DeepSeek models with reasoning; Flash adds vision." },
    models: DEEPSEEK_MODELS
  },
  {
    name: "DeepSeek (Anthropic)",
    baseUrl: "https://api.deepseek.com/anthropic",
    apiStyle: "anthropic",
    keyUrl: "https://platform.deepseek.com/api_keys",
    docsUrl: "https://api-docs.deepseek.com/guides/anthropic_api/",
    summary: { ar: "نفس نماذج DeepSeek بواجهة Anthropic المتوافقة.", en: "The same DeepSeek models through the Anthropic-compatible API." },
    models: DEEPSEEK_ANTHROPIC_MODELS
  },
  {
    name: "Google Gemini",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    apiStyle: "openai",
    keyUrl: "https://aistudio.google.com/apikey",
    docsUrl: "https://ai.google.dev/gemini-api/docs/models",
    summary: { ar: "نماذج Gemini متعددة الوسائط بسياق million token.", en: "Multimodal Gemini models with million-token context." },
    models: [
      m("gemini-4-carbon", 1e6, 65536, { vision: true }),
      m("gemini-4-neon", 1e6, 65536, { vision: true }),
      m("gemini-4-hydrogen", 1e6, 65536, { vision: true })
    ]
  },
  {
    name: "Grok",
    nameAr: "غروك",
    baseUrl: "https://api.x.ai/v1",
    apiStyle: "responses",
    keyUrl: "https://console.x.ai/team/default/api-keys",
    docsUrl: "https://docs.grok.com/developers/models",
    summary: { ar: "نموذج Grok 4.7 للبرمجة والوسائط واستدعاء الأدوات.", en: "Grok 4.7 for coding, multimodal work and tool calling." },
    models: [m("grok-4.7", 5e5, 128e3, { vision: true, cost: { input: 2, output: 6, cacheRead: 0.5 } })]
  },
  {
    name: "Groq",
    baseUrl: "https://api.groq.com/openai/v1",
    apiStyle: "openai",
    keyUrl: "https://console.groq.com/keys",
    docsUrl: "https://console.groq.com/docs/models",
    summary: { ar: "استدلال سريع جداً على نماذج مفتوحة ومتخصصة.", en: "Very fast inference across open and specialized models." },
    models: [
      m("openai/gpt-oss-120b", 131072, 65536, { cost: { input: 0.33, output: 0.71 } }),
      m("openai/gpt-oss-20b", 131072, 65536, { cost: { input: 0.17, output: 0.36 } }),
      m("llama-3.1-8b-instant", 131072, 131072),
      m("llama-3.3-70b-versatile", 131072, 32768),
      m("qwen/qwen3.8-27b", 131072, 16384, { vision: true, cost: { input: 0.8, output: 4 } })
    ]
  },
  {
    name: "Mistral",
    baseUrl: "https://api.mistral.ai/v1",
    apiStyle: "openai",
    keyUrl: "https://console.mistral.ai/api-keys/",
    docsUrl: "https://docs.mistral.ai/models",
    summary: { ar: "نماذج Mistral مفتوحة متعددة الوسائط مع استدعاء أدوات.", en: "Open multimodal Mistral models with function calling." },
    models: [
      m("mistral-large-4-0", 1e6, 65536, { vision: true, cost: { input: 0.7, output: 2.1, cacheRead: 0.07 } }),
      m("mistral-small-4-0-26-03", 256e3, 65536, { vision: true, cost: { input: 0.15, output: 0.6 } })
    ]
  },
  {
    name: "OpenRouter",
    baseUrl: "https://openrouter.ai/api/v1",
    apiStyle: "openai",
    keyUrl: "https://openrouter.ai/keys",
    docsUrl: "https://openrouter.ai/docs/api-reference/overview",
    summary: { ar: "بوابة واحدة لمئات النماذج من مزوّدين متعددين.", en: "One gateway for hundreds of models from many providers." },
    models: [
      m("openai/gpt-4o", 128e3, 65536, { vision: true }),
      m("anthropic/claude-sonnet-4.5", 1e6, 65536, { vision: true })
    ]
  },
  { name: "OpenCode Go", baseUrl: OPENCODE_GO.baseUrl, apiStyle: OPENCODE_GO.apiStyle, opencode: true, models: OPENCODE_GO.models },
  { name: "CodeCraft API", baseUrl: CODECRAFT.baseUrl, apiStyle: CODECRAFT.apiStyle, models: CODECRAFT.models },
  { name: "محلي (Ollama)", baseUrl: "http://localhost:11434/v1", apiStyle: "openai" },
  { name: "Ollama Cloud", baseUrl: "https://ollama.com/v1", apiStyle: "openai" }
];
const rec = (v) => v && typeof v === "object" && !Array.isArray(v) ? v : {};
const num$1 = (v) => {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) && n > 0 ? n : void 0;
};
const money = (v) => {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : void 0;
};
const list = (v) => Array.isArray(v) ? v : [];
const hasImage = (v) => list(v).some((x) => typeof x === "string" && /image/i.test(x));
const hasCap = (v, name) => list(v).some((x) => typeof x === "string" && x.toLowerCase() === name);
function styleFromEndpoint(endpoint) {
  const s = endpoint.toLowerCase();
  if (/anthropic|\/messages/.test(s)) return "anthropic";
  if (/responses/.test(s)) return "responses";
  if (/openai|google|gemini|compatible/.test(s)) return "openai";
  return void 0;
}
function modelId(raw2) {
  if (typeof raw2 === "string") return raw2.replace(/^models\//, "").trim();
  const r = rec(raw2);
  const id = r.id ?? r.name ?? r.model ?? r.slug;
  return typeof id === "string" ? id.replace(/^models\//, "").trim() : "";
}
function metaFromItem(raw2) {
  const r = rec(raw2);
  const limit = rec(r.limit);
  const top = rec(r.top_provider);
  const arch = rec(r.architecture);
  const mods = rec(r.modalities);
  const owner = rec(r.provider);
  const price = rec(r.cost);
  const contextWindow = num$1(r.context_window) ?? num$1(r.context_length) ?? num$1(limit.context) ?? num$1(r.max_context_length) ?? num$1(r.max_input_tokens);
  const maxOutput = num$1(r.max_output_tokens) ?? num$1(r.max_completion_tokens) ?? num$1(limit.output) ?? num$1(top.max_completion_tokens) ?? num$1(r.max_output);
  const seenImage = hasImage(arch.input_modalities) || hasImage(mods.input) || r.attachment === true;
  const vision = hasCap(r.capabilities, "vision") ? true : seenImage ? true : typeof r.supports_vision === "boolean" ? r.supports_vision : void 0;
  const tools = typeof r.tool_call === "boolean" ? r.tool_call : hasCap(r.capabilities, "tools") ? true : typeof r.supports_tools === "boolean" ? r.supports_tools : void 0;
  const endpoint = typeof owner.api === "string" ? owner.api : typeof r.api === "string" ? r.api : typeof r.npm === "string" ? r.npm : "";
  const apiStyle = endpoint ? styleFromEndpoint(endpoint) : void 0;
  const inp = money(price.input);
  const outp = money(price.output);
  const cr = money(price.cache_read);
  const cw = money(price.cache_write);
  const out = {};
  if (contextWindow) out.contextWindow = contextWindow;
  if (maxOutput) out.maxOutput = maxOutput;
  if (vision !== void 0) out.vision = vision;
  if (tools !== void 0) out.tools = tools;
  if (apiStyle) out.apiStyle = apiStyle;
  if (inp !== void 0 && outp !== void 0)
    out.cost = { input: inp, output: outp, ...cr !== void 0 ? { cacheRead: cr } : {}, ...cw !== void 0 ? { cacheWrite: cw } : {} };
  return out;
}
function enrichModel(id, sources = {}) {
  const out = { ...inferModel(id), id };
  for (const layer of [sources.provider, sources.catalog, sources.dev, sources.live]) {
    if (!layer) continue;
    for (const key of Object.keys(layer)) {
      if (key === "id") continue;
      if (key === "apiStyle" && layer === sources.dev) continue;
      const value = layer[key];
      if (value === void 0 || value === null) continue;
      out[key] = value;
    }
  }
  return out;
}
function mergeModelLists(current, incoming) {
  const live2 = new Set(incoming.map((m2) => m2.id));
  const manual = current.filter((m2) => m2.origin === "manual" && !live2.has(m2.id));
  return [...incoming.map((m2) => ({ ...m2, origin: "catalog" })), ...manual];
}
class LlmError extends Error {
  status;
  retryable;
  retryAfterMs;
  kind;
  constructor(message, status, retryable = false, retryAfterMs, kind = "other") {
    super(message);
    this.name = "LlmError";
    this.status = status;
    this.retryable = retryable;
    this.retryAfterMs = retryAfterMs;
    this.kind = kind;
  }
}
const RETRY_WAIT_CAP_MS = 12e4;
const BASE_MS = 2e3;
const MAX_BASE_MS = 3e4;
function retryDelayMs(attempt, retryAfterMs, rand = Math.random) {
  const base = Math.min(BASE_MS * attempt, MAX_BASE_MS);
  const jittered = base * (0.8 + rand() * 0.2);
  return Math.min(Math.max(jittered, retryAfterMs ?? 0), RETRY_WAIT_CAP_MS);
}
function isHopelessWait(retryAfterMs) {
  return retryAfterMs !== void 0 && retryAfterMs > RETRY_WAIT_CAP_MS;
}
const PERSISTENT_FAIL_CAP = 10;
async function withRetry(fn, opts) {
  const max = opts.maxAttempts ?? LIMITS.retryAttempts;
  for (let attempt = 1; ; attempt++) {
    if (opts.signal.aborted) throw abortError();
    try {
      return await fn(attempt);
    } catch (e) {
      if (opts.signal.aborted) throw abortError();
      if (!(e instanceof LlmError) || !e.retryable || attempt >= max || attempt >= PERSISTENT_FAIL_CAP) throw e;
      if (isHopelessWait(e.retryAfterMs)) throw e;
      const delayMs = retryDelayMs(attempt, e.retryAfterMs);
      opts.onRetry({ attempt, delayMs, error: e });
      await sleep(delayMs, opts.signal);
    }
  }
}
function classifyStatus(status) {
  return { retryable: [408, 409, 425, 429, 500, 502, 503, 504, 520, 521, 522, 523, 524, 529].includes(status) };
}
function parseRetryAfter(h) {
  const ms = h.get("retry-after-ms");
  if (ms && !isNaN(+ms)) return +ms;
  const ra = h.get("retry-after");
  if (!ra) return void 0;
  if (!isNaN(+ra)) return +ra * 1e3;
  const d = Date.parse(ra);
  return isNaN(d) ? void 0 : Math.max(0, d - Date.now());
}
const NON_SSE_SNIFF_CHARS = 8192;
async function readSome(res, max = NON_SSE_SNIFF_CHARS) {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let out = "";
  try {
    for (; ; ) {
      const { done, value } = await reader.read();
      if (done) break;
      out += dec.decode(value, { stream: true });
      if (out.length >= max) return out.slice(0, max);
    }
  } catch {
  } finally {
    try {
      await reader.cancel();
    } catch {
    }
  }
  return out;
}
function bestEffortMessage(text) {
  const raw2 = (text ?? "").trim();
  try {
    const j = JSON.parse(raw2);
    const m2 = j?.error?.message ?? j?.error ?? j?.message;
    if (typeof m2 === "string" && m2.trim()) return m2.slice(0, 600);
    if (m2 !== void 0 && m2 !== null) return JSON.stringify(m2).slice(0, 600);
  } catch {
  }
  return raw2 ? raw2.slice(0, 600) : "بلا محتوى";
}
function httpError(res, text) {
  let msg = text.slice(0, 600);
  try {
    const j = JSON.parse(text);
    msg = j?.error?.message ?? j?.message ?? j?.error ?? msg;
    if (typeof msg !== "string") msg = JSON.stringify(msg);
  } catch {
  }
  const CTX_WORDS = /context|too long|too large|maximum.*(token|length)|exceed|window|السياق|上下文|トークン/i;
  const ctx = [400, 413, 422, 429].includes(res.status) && CTX_WORDS.test(msg);
  const kind = res.status === 401 || res.status === 403 ? "auth" : ctx ? "context" : "other";
  return new LlmError(`HTTP ${res.status}: ${msg}`, res.status, classifyStatus(res.status).retryable, parseRetryAfter(res.headers), kind);
}
async function postSse(url2, headers, body, signal, onData, idleMs, connectMs) {
  if (signal.aborted) throw abortError();
  const ctl = new AbortController();
  let phase = "connect";
  let idleTimer;
  let connectTimer;
  const effIdleMs = idleMs ?? LIMITS.llmIdleMs;
  const effConnectMs = connectMs ?? LIMITS.llmConnectMs;
  const armIdle = () => {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      phase = "stream";
      ctl.abort();
    }, effIdleMs);
  };
  const onAbort = () => ctl.abort();
  signal.addEventListener("abort", onAbort, { once: true });
  const fail2 = (e) => {
    if (signal.aborted) throw abortError();
    if (e instanceof LlmError) throw e;
    const why = phase === "connect" ? `لم تصل ترويسات الرد خلال ${effConnectMs / 1e3} ثانية` : `انقطع البث: لا بيانات منذ ${effIdleMs / 1e3} ثانية`;
    throw new LlmError(`${why} (${e?.message ?? e})`, void 0, true);
  };
  try {
    connectTimer = setTimeout(() => ctl.abort(), effConnectMs);
    const res = await fetch(url2, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "text/event-stream", ...headers },
      body: JSON.stringify(body),
      signal: ctl.signal
    }).catch(fail2);
    clearTimeout(connectTimer);
    if (!res.ok) throw httpError(res, await res.text().catch(() => ""));
    const ct = res.headers.get("content-type");
    if (ct && !ct.includes("text/event-stream")) {
      const raw2 = await readSome(res);
      if (signal.aborted) throw abortError();
      const msg = bestEffortMessage(raw2);
      const transient = classifyStatus(res.status).retryable || /overload|rate|busy|timeout|temporar|unavailable|try again|bad gateway|502|503|504/i.test(msg);
      throw new LlmError(
        `المزوّد أجاب بـ ${ct.slice(0, 80)} بدل بثّ SSE: ${msg}`,
        res.status,
        transient,
        parseRetryAfter(res.headers)
      );
    }
    if (!res.body) throw new LlmError("استجابة بلا محتوى", res.status, true);
    phase = "stream";
    armIdle();
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = "";
    for (; ; ) {
      const chunk = await reader.read().catch(fail2);
      if (chunk.done) break;
      armIdle();
      buf += dec.decode(chunk.value, { stream: true });
      let nl;
      while ((nl = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, nl).replace(/\r$/, "");
        buf = buf.slice(nl + 1);
        if (line.startsWith("data:")) {
          const d = line.slice(5).trim();
          if (d) onData(d);
        }
      }
    }
    const rest = buf.trim();
    if (rest.startsWith("data:")) onData(rest.slice(5).trim());
  } finally {
    clearTimeout(idleTimer);
    clearTimeout(connectTimer);
    signal.removeEventListener("abort", onAbort);
  }
}
function parseArgs(raw2) {
  const s = raw2.trim();
  if (!s) return {};
  try {
    let v = JSON.parse(s);
    if (typeof v === "string") v = JSON.parse(v);
    if (v && typeof v === "object" && !Array.isArray(v)) return v;
    return { __parse_error: "يجب أن تكون المعطيات كائن JSON" };
  } catch (e) {
    return {
      __parse_error: `JSON غير صالح (${e.message}) بطول ${s.length} حرفاً. السبب المرجّح: الرد قُطع عند حد الإخراج قبل إغلاق الكائن. قسّم الملف على أجزاء (append=true) أو وزّعه على عدة ملفات.`,
      __raw_head: s.slice(0, 200)
    };
  }
}
function newAnthropicState() {
  return { blocks: /* @__PURE__ */ new Map(), stopReason: "", done: false, usage: { input: 0, output: 0 } };
}
function reduceAnthropic(st, j, onText, onThinking, onToolStart) {
  switch (j.type) {
    case "message_start": {
      const u = j.message?.usage ?? {};
      st.usage = { input: u.input_tokens ?? 0, output: 0, cachedRead: u.cache_read_input_tokens ?? 0, cacheWrite: u.cache_creation_input_tokens ?? 0 };
      break;
    }
    case "content_block_start": {
      const cb = j.content_block;
      if (cb?.type === "tool_use") {
        st.blocks.set(j.index, { kind: "tool", text: "", id: cb.id, name: cb.name, json: "" });
        if (cb.id && cb.name) onToolStart?.(cb.id, cb.name);
      } else if (cb?.type === "thinking") {
        st.blocks.set(j.index, { kind: "thinking", text: cb.thinking ?? "", id: "", name: "", json: "" });
        if (cb.thinking) onThinking?.(cb.thinking);
      } else if (cb?.type === "text") {
        st.blocks.set(j.index, { kind: "text", text: cb.text ?? "", id: "", name: "", json: "" });
        if (cb.text) onText(cb.text);
      }
      break;
    }
    case "content_block_delta": {
      const b = st.blocks.get(j.index);
      if (!b) break;
      if (j.delta?.type === "text_delta") {
        b.text += j.delta.text;
        onText(j.delta.text);
      } else if (j.delta?.type === "thinking_delta" && typeof j.delta.thinking === "string" && j.delta.thinking) {
        b.text += j.delta.thinking;
        onThinking?.(j.delta.thinking);
      } else if (j.delta?.type === "signature_delta" && typeof j.delta.signature === "string") {
        b.signature = j.delta.signature;
      } else if (j.delta?.type === "input_json_delta") b.json += j.delta.partial_json;
      break;
    }
    case "message_delta":
      st.stopReason = j.delta?.stop_reason ?? st.stopReason;
      st.usage.output = j.usage?.output_tokens ?? st.usage.output;
      if (typeof j.usage?.cache_read_input_tokens === "number") st.usage.cachedRead = j.usage.cache_read_input_tokens;
      if (typeof j.usage?.cache_creation_input_tokens === "number") st.usage.cacheWrite = j.usage.cache_creation_input_tokens;
      break;
    case "message_stop":
      st.done = true;
      break;
    case "error": {
      const t = j.error?.type ?? "";
      throw new LlmError(`خطأ من المزود: ${j.error?.message ?? t}`, void 0, /overloaded|api_error|rate_limit|timeout/.test(t));
    }
  }
}
function anthropicBlocks(st) {
  const content = [];
  for (const [, b] of [...st.blocks.entries()].sort((a2, b2) => a2[0] - b2[0])) {
    if (b.kind === "thinking" && b.text.trim()) content.push({ type: "thinking", text: b.text, ...b.signature ? { signature: b.signature } : {} });
    if (b.kind === "text" && b.text) content.push({ type: "text", text: b.text });
    if (b.kind === "tool") content.push({ type: "tool_use", id: b.id || uid("call_"), name: b.name, input: parseArgs(b.json) });
  }
  return content;
}
const DEV_URL = "https://models.dev/api.json";
const TTL = 10 * 6e4;
const normBase = (baseUrl) => baseUrl.trim().replace(/\/+$/, "").toLowerCase();
let cache$2 = null;
async function devItems() {
  if (cache$2 && Date.now() - cache$2.at < TTL) return cache$2.items;
  const res = await fetch(DEV_URL, { headers: { "user-agent": "NT-Studio/1.0" }, signal: AbortSignal.timeout(3e4) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const j = await res.json();
  const top = j && typeof j === "object" && !Array.isArray(j) ? j : null;
  if (!top) throw new Error("بنية غير متوقعة من models.dev");
  const items = /* @__PURE__ */ new Map();
  for (const [pid, pv] of Object.entries(top)) {
    const prov = pv && typeof pv === "object" && !Array.isArray(pv) ? pv : null;
    if (!prov) continue;
    const list2 = prov["models"] && typeof prov["models"] === "object" && !Array.isArray(prov["models"]) ? prov["models"] : null;
    if (!list2) continue;
    const byId = /* @__PURE__ */ new Map();
    for (const [mid, item] of Object.entries(list2)) if (item && typeof item === "object") byId.set(mid, item);
    if (byId.size) items.set(pid, byId);
  }
  cache$2 = { at: Date.now(), items };
  return items;
}
async function devPatches(baseUrl) {
  const key = normBase(baseUrl) === OPENCODE_GO_BASE_URL ? "opencode-go" : void 0;
  const out = /* @__PURE__ */ new Map();
  if (!key) return out;
  let byId;
  try {
    byId = (await devItems()).get(key);
  } catch {
    return out;
  }
  if (!byId) return out;
  for (const [id, item] of byId) {
    const patch = metaFromItem(item);
    if (Object.keys(patch).length) out.set(id, patch);
  }
  return out;
}
function opencodeSessionKey(providerId, projectId) {
  const pid = (providerId || "unknown").replace(/[^A-Za-z0-9_-]/g, "") || "unknown";
  const jid = projectId ? projectId.replace(/[^A-Za-z0-9_-]/g, "") : "";
  return jid ? `nt-${pid}-${jid}` : `nt-${pid}-app`;
}
function opencodeHeaders(opencode, sessionKey) {
  if (!opencode) return {};
  return {
    "user-agent": OPENCODE_USER_AGENT,
    "x-opencode-session": sessionKey?.trim() || opencodeSessionKey("")
  };
}
const RETRYABLE = /overload|rate|busy|timeout|temporar|unavailable/i;
function newResponsesState() {
  return { text: "", calls: /* @__PURE__ */ new Map(), usage: { input: 0, output: 0 }, done: false, maxTokens: false, thinking: "" };
}
function setError(st, msg) {
  const s = typeof msg === "string" ? msg : JSON.stringify(msg);
  st.error = `خطأ من المزود: ${s}`;
  st.retryable = RETRYABLE.test(s);
}
function reduceResponses(st, j, onText, onThinking, onToolStart) {
  const type = j?.type;
  if (type === "error") {
    setError(st, j.message ?? j.error?.message ?? j.error ?? "خطأ غير معروف");
    return;
  }
  if (type === "response.output_text.delta") {
    if (typeof j.delta === "string" && j.delta) {
      st.text += j.delta;
      onText(j.delta);
    }
    return;
  }
  if (type === "response.reasoning_summary_text.delta" || type === "response.reasoning_text.delta") {
    if (typeof j.delta === "string" && j.delta) {
      st.thinking += j.delta;
      onThinking?.(j.delta);
    }
    return;
  }
  if (type === "response.output_item.added") {
    if (j.item?.type === "function_call") {
      const idx = j.output_index ?? st.calls.size;
      const id = j.item.call_id || j.item.id || "";
      st.calls.set(idx, { id, name: j.item.name || "", args: j.item.arguments || "" });
      if (id && j.item.name) onToolStart?.(id, j.item.name);
    }
    return;
  }
  if (type === "response.function_call_arguments.delta") {
    const idx = j.output_index ?? 0;
    const cur = st.calls.get(idx) ?? { id: "", name: "", args: "" };
    if (typeof j.delta === "string") cur.args += j.delta;
    st.calls.set(idx, cur);
    return;
  }
  if (type === "response.output_item.done") {
    if (j.item?.type === "function_call") {
      const idx = j.output_index ?? 0;
      const cur = st.calls.get(idx) ?? { id: "", name: "", args: "" };
      const args = typeof j.item.arguments === "string" && j.item.arguments.length ? j.item.arguments : cur.args;
      st.calls.set(idx, { id: j.item.call_id || j.item.id || cur.id, name: j.item.name || cur.name, args });
    }
    return;
  }
  if (type === "response.completed" || type === "response.incomplete" || type === "response.failed") {
    const r = j.response ?? {};
    if (r.usage) {
      const cached = r.usage.input_tokens_details?.cached_tokens;
      st.usage.input = r.usage.input_tokens ?? st.usage.input;
      st.usage.output = r.usage.output_tokens ?? st.usage.output;
      if (typeof cached === "number" && cached > 0) {
        st.usage.cachedRead = cached;
        st.usage.input = Math.max(0, st.usage.input - cached);
      }
    }
    if (type === "response.failed") {
      setError(st, r.error?.message ?? r.error ?? "فشل الرد");
      return;
    }
    if (type === "response.incomplete" && r.incomplete_details?.reason === "max_output_tokens") st.maxTokens = true;
    if (Array.isArray(r.output)) {
      if (!st.text) {
        for (const it of r.output)
          if (it?.type === "message" && Array.isArray(it.content)) {
            for (const p of it.content)
              if (p?.type === "output_text" && typeof p.text === "string") {
                st.text += p.text;
                onText(p.text);
              }
          }
      }
      if (!st.thinking) {
        for (const it of r.output)
          if (it?.type === "reasoning" && Array.isArray(it.summary)) {
            for (const s of it.summary)
              if (s?.type === "summary_text" && typeof s.text === "string") {
                st.thinking += s.text;
                onThinking?.(s.text);
              }
          }
      }
      let k = 0;
      for (const it of r.output) {
        if (it?.type === "function_call") {
          const id = it.call_id || it.id || "";
          if (![...st.calls.values()].some((c) => c.id && c.id === id)) st.calls.set(1e3 + k, { id, name: it.name || "", args: it.arguments || "" });
        }
        k++;
      }
    }
    st.done = true;
  }
}
const CHARS_PER_TOKEN = 3.2;
function estimateOutputTokens(reported, chars) {
  return reported > 0 ? reported : Math.ceil(chars / CHARS_PER_TOKEN);
}
function truncationVerdict({
  finish,
  usageOutput,
  estimatedChars,
  maxTokens,
  toolArgs
}) {
  const outTokens = estimateOutputTokens(usageOutput, estimatedChars);
  const nearBudget = maxTokens > 0 && outTokens >= Math.floor(maxTokens * 0.9);
  return finish === "length" || finish === "max_tokens" || !finish && (nearBudget || toolArgs);
}
function imageUrl(im) {
  return `data:${im.mediaType};base64,${im.data}`;
}
function toResponsesInput(msgs, vision) {
  const out = [];
  for (const m2 of msgs) {
    if (m2.role === "assistant") {
      for (const b of m2.content) {
        if (b.type === "text" && b.text.trim()) out.push({ role: "assistant", content: [{ type: "output_text", text: b.text }] });
        else if (b.type === "tool_use") out.push({ type: "function_call", call_id: b.id, name: b.name, arguments: JSON.stringify(b.input ?? {}) });
      }
      continue;
    }
    for (const b of m2.content) {
      if (b.type === "tool_result") {
        out.push({ type: "function_call_output", call_id: b.tool_use_id, output: b.content || "(لا مخرجات)" });
        if (vision && b.images?.length) out.push({ role: "user", content: b.images.map((im) => ({ type: "input_image", image_url: imageUrl(im) })) });
      } else if (b.type === "text" && b.text.trim()) {
        out.push({ role: "user", content: [{ type: "input_text", text: b.text }] });
      } else if (b.type === "image" && vision) {
        out.push({ role: "user", content: [{ type: "input_image", image_url: imageUrl(b) }] });
      }
    }
  }
  return out;
}
async function responses(req, onText, onThinking, onToolStart, vision, native) {
  const { provider, model } = req.target;
  const url2 = endpointUrl(provider.baseUrl, "responses", "responses");
  const headers = {
    ...authHeaders("responses", provider.baseUrl, provider.apiKey),
    ...opencodeHeaders(provider.opencode, req.sessionId)
  };
  const body = {
    model: model.id,
    instructions: req.system,
    input: toResponsesInput(req.messages, vision),
    stream: true,
    max_output_tokens: req.maxTokens
  };
  if (native) body.tools = req.tools.map((t) => ({ type: "function", name: t.name, description: t.description, parameters: t.input_schema }));
  const st = newResponsesState();
  await postSse(url2, headers, body, req.signal, (data) => {
    let j;
    try {
      j = JSON.parse(data);
    } catch {
      return;
    }
    reduceResponses(st, j, onText, onThinking, onToolStart);
    if (st.error) throw new LlmError(st.error, void 0, !!st.retryable);
  }, req.idleMs, req.connectMs);
  if (!st.done) throw new LlmError("انقطع البث قبل اكتمال الرد", void 0, true);
  const content = [];
  if (st.thinking.trim()) content.push({ type: "thinking", text: st.thinking });
  if (st.text) content.push({ type: "text", text: st.text });
  for (const [, c] of [...st.calls.entries()].sort((a2, b) => a2[0] - b[0])) {
    if (!c.name) continue;
    content.push({ type: "tool_use", id: c.id || uid("call_"), name: c.name, input: parseArgs(c.args) });
  }
  const hasCalls = content.some((b) => b.type === "tool_use");
  const brokenArgs = content.some((b) => b.type === "tool_use" && b.input?.__parse_error);
  const truncated = truncationVerdict({ finish: st.maxTokens ? "max_tokens" : "", usageOutput: st.usage.output ?? 0, estimatedChars: st.text.length, maxTokens: req.maxTokens, toolArgs: brokenArgs });
  return { content, stop: truncated ? "max_tokens" : hasCalls ? "tool_use" : "end", truncated, usage: st.usage };
}
function xmlToolsPrompt(tools) {
  const lines = tools.map((t) => {
    const props = t.input_schema.properties ?? {};
    const req = new Set(t.input_schema.required ?? []);
    const sig = Object.entries(props).map(([k, v]) => `${k}${req.has(k) ? "" : "?"}: ${Array.isArray(v.type) ? v.type.join("|") : v.type ?? "any"}`).join(", ");
    return `- ${t.name}(${sig}) — ${t.description.split("\n")[0]}`;
  });
  return `

## TOOL CALLING PROTOCOL (text mode)
This model has no native tool API. To use a tool, write one or more blocks EXACTLY like this at the END of your message, then stop:
<tool_call>{"name":"tool_name","arguments":{"param":"value"}}</tool_call>
Rules: valid JSON only (escape newlines as \\n inside strings); several independent blocks per message are allowed and run in parallel; after your message the app runs them and replies with <tool_result name="..." id="...">...</tool_result> blocks. Never invent results. When the task is fully done and verified, answer in plain text with NO tool_call block.

Available tools:
${lines.join("\n")}`;
}
function encodeMessagesXml(msgs) {
  const names = /* @__PURE__ */ new Map();
  return msgs.map((m2) => {
    const parts = [];
    const images = [];
    for (const b of m2.content) {
      if (b.type === "text") parts.push(b.text);
      else if (b.type === "tool_use") {
        names.set(b.id, b.name);
        parts.push(`<tool_call>${JSON.stringify({ name: b.name, arguments: b.input })}</tool_call>`);
      } else if (b.type === "tool_result") {
        parts.push(`<tool_result name="${names.get(b.tool_use_id) ?? "tool"}" id="${b.tool_use_id}"${b.is_error ? ' error="true"' : ""}>
${b.content}
</tool_result>`);
        for (const im of b.images ?? []) images.push({ type: "image", mediaType: im.mediaType, data: im.data });
      } else images.push(b);
    }
    return { role: m2.role, content: [{ type: "text", text: parts.join("\n") || "(فارغ)" }, ...images] };
  });
}
function parseXmlCalls(raw2) {
  const calls = [];
  const errors = [];
  const re = /<tool_call>\s*([\s\S]*?)\s*(?:<\/tool_call>|$)/g;
  let m2;
  while (m2 = re.exec(raw2)) {
    const body = m2[1].replace(/^```(?:json)?\s*|\s*```$/g, "").trim();
    try {
      const j = JSON.parse(body);
      const name = j.name ?? j.tool;
      if (!name) throw new Error("missing name");
      calls.push({ name, input: j.arguments ?? j.input ?? j.args ?? {} });
    } catch (e) {
      errors.push(`tool_call غير صالح (${e.message}): ${body.slice(0, 160)}`);
    }
    if (m2[0] === "" || re.lastIndex >= raw2.length) break;
  }
  const text = raw2.replace(/<tool_call>[\s\S]*?(?:<\/tool_call>|$)/g, "").trim();
  return { text, calls, errors };
}
const completionTokenProviders = /* @__PURE__ */ new Set();
async function callLlm(req, h) {
  const native = req.target.model.tools && req.tools.length > 0;
  const onThinking = h.onThinking ?? (() => {
  });
  const onToolStart = h.onToolStart ?? (() => {
  });
  const vision = req.target.model.vision;
  if (!native) {
    if (!req.tools.length) return dispatchStyle(req, h.onText, onThinking, onToolStart, vision, false);
    return runXml(req, h);
  }
  try {
    return await dispatchStyle(req, h.onText, onThinking, onToolStart, vision, true);
  } catch (e) {
    if (!isNativeToolRejection400(e)) throw e;
    return await runXml(req, h);
  }
}
const NATIVE_TOOL_400_RE = /unknown function|no such function|function[^.]{0,60}not (found|supported|available)|does? not support[^.]{0,80}tool|tools?[^.]{0,60}not supported|unsupported[^.]{0,60}tool|invalid[^.]{0,60}tool|schema|additional ?propert|function call/i;
function isNativeToolRejection400(e) {
  return e instanceof LlmError && e.status === 400 && NATIVE_TOOL_400_RE.test(e.message ?? "");
}
function dispatchStyle(req, onText, onThinking, onToolStart, vision, native) {
  const style = req.target.model.apiStyle ?? req.target.provider.apiStyle;
  return style === "anthropic" ? anthropic(req, onText, onThinking, onToolStart, vision, native) : style === "responses" ? responses(req, onText, onThinking, onToolStart, vision, native) : openai(req, onText, onThinking, onToolStart, vision, native);
}
async function runXml(req, h) {
  const r = { ...req };
  r.system = req.system + xmlToolsPrompt(req.tools);
  r.messages = encodeMessagesXml(req.messages);
  const filter = xmlStreamFilter(h.onText);
  const res = await dispatchStyle(r, filter.push, h.onThinking ?? (() => {
  }), () => {
  }, req.target.model.vision, false);
  filter.end();
  const text = res.content.map((b) => b.type === "text" ? b.text : "").join("");
  const p = parseXmlCalls(text);
  const content = [];
  const thinking = res.content.find((b) => b.type === "thinking");
  if (thinking && thinking.type === "thinking" && thinking.text.trim()) content.push(thinking);
  if (p.text) content.push({ type: "text", text: p.text });
  for (const c of p.calls) content.push({ type: "tool_use", id: uid("call_"), name: c.name, input: c.input });
  for (const e of p.errors) content.push({ type: "tool_use", id: uid("call_"), name: "__invalid_call", input: { __parse_error: e } });
  const hasCalls = content.some((b) => b.type === "tool_use");
  return {
    content,
    stop: res.truncated ? "max_tokens" : hasCalls ? "tool_use" : res.stop === "tool_use" ? "end" : res.stop,
    truncated: res.truncated,
    usage: res.usage
  };
}
function xmlStreamFilter(out) {
  const TAG = "<tool_call>";
  let buf = "";
  let seenCall = false;
  let callIdx = -1;
  let emitted = 0;
  return {
    push(d) {
      buf += d;
      if (seenCall) return;
      const i = buf.indexOf("<tool_call");
      if (i >= 0) {
        seenCall = true;
        callIdx = i;
        if (i > emitted) {
          out(buf.slice(emitted, i));
          emitted = i;
        }
        return;
      }
      let hold = 0;
      for (let k = Math.min(TAG.length - 1, buf.length); k > 0; k--) {
        if (TAG.startsWith(buf.slice(-k))) {
          hold = k;
          break;
        }
      }
      const emit2 = buf.slice(emitted, buf.length - hold);
      if (emit2) out(emit2);
      emitted = buf.length - hold;
    },
    end() {
      if (!seenCall) {
        if (emitted < buf.length) out(buf.slice(emitted));
      } else {
        const trailing = parseXmlCalls(buf.slice(callIdx)).text;
        if (trailing) out(trailing);
      }
      buf = "";
    }
  };
}
function imagePart(im) {
  return { type: "image_url", image_url: { url: `data:${im.mediaType};base64,${im.data}` } };
}
function toOpenAi(system, msgs, vision) {
  const out = [{ role: "system", content: system }];
  for (const m2 of msgs) {
    if (m2.role === "assistant") {
      const text = m2.content.map((b) => b.type === "text" ? b.text : "").join("");
      const reasoning = m2.content.map((b) => b.type === "thinking" ? b.text : "").join("");
      const calls = m2.content.filter((b) => b.type === "tool_use");
      const msg = { role: "assistant", content: text || (calls.length ? null : "") };
      if (calls.length) {
        msg.tool_calls = calls.map((c) => ({ id: c.id, type: "function", function: { name: c.name, arguments: JSON.stringify(c.input ?? {}) } }));
        if (reasoning) msg.reasoning_content = reasoning;
      }
      out.push(msg);
      continue;
    }
    const parts = [];
    const imgs = [];
    for (const b of m2.content) {
      if (b.type === "tool_result") {
        out.push({ role: "tool", tool_call_id: b.tool_use_id, content: b.content || "(لا مخرجات)" });
        if (vision) for (const im of b.images ?? []) imgs.push(imagePart(im));
      } else if (b.type === "text") parts.push({ type: "text", text: b.text });
      else if (b.type === "image" && vision) imgs.push(imagePart(b));
    }
    if (imgs.length && !parts.length) parts.push({ type: "text", text: "(صورة مرفقة من نتيجة الأداة)" });
    const all = [...parts, ...imgs];
    if (all.length) out.push({ role: "user", content: all.length === 1 && all[0].type === "text" ? all[0].text : all });
  }
  return out;
}
async function openai(req, onText, onThinking, onToolStart, vision, native) {
  const { provider, model } = req.target;
  const url2 = endpointUrl(provider.baseUrl, "openai", "chat");
  const headers = {
    ...authHeaders("openai", provider.baseUrl, provider.apiKey),
    ...opencodeHeaders(provider.opencode, req.sessionId)
  };
  const build = (useCompletion2) => {
    const body = { model: model.id, messages: toOpenAi(req.system, req.messages, vision), stream: true };
    body[useCompletion2 ? "max_completion_tokens" : "max_tokens"] = req.maxTokens;
    if (native)
      body.tools = req.tools.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.input_schema } }));
    return body;
  };
  const completionKey = `${provider.id}::${provider.baseUrl}`;
  let useCompletion = completionTokenProviders.has(completionKey);
  for (let pass = 0; ; pass++) {
    try {
      return await runOpenai(url2, headers, build(useCompletion), req.signal, onText, onThinking, onToolStart, req.idleMs, req.connectMs);
    } catch (e) {
      if (pass === 0 && !useCompletion && e instanceof LlmError && e.status === 400 && /max_completion_tokens/.test(e.message)) {
        useCompletion = true;
        completionTokenProviders.add(completionKey);
        continue;
      }
      throw e;
    }
  }
}
async function runOpenai(url2, headers, body, signal, onText, onThinking, onToolStart, idleMs, connectMs) {
  let text = "";
  let reasoning = "";
  const calls = /* @__PURE__ */ new Map();
  let finish = "";
  let completed = false;
  const usage = { input: 0, output: 0 };
  await postSse(url2, headers, body, signal, (data) => {
    if (data === "[DONE]") {
      completed = true;
      return;
    }
    let j;
    try {
      j = JSON.parse(data);
    } catch {
      return;
    }
    if (j.error) {
      const msg = typeof j.error === "string" ? j.error : j.error.message ?? JSON.stringify(j.error);
      throw new LlmError(`خطأ من المزود: ${msg}`, void 0, /overload|rate|busy|timeout|temporar|unavailable/i.test(msg));
    }
    if (j.usage) {
      usage.input = j.usage.prompt_tokens ?? usage.input;
      usage.output = j.usage.completion_tokens ?? usage.output;
      const cached = j.usage.prompt_tokens_details?.cached_tokens;
      if (typeof cached === "number" && cached > 0) usage.cachedRead = Math.max(usage.cachedRead ?? 0, cached);
    }
    const ch = j.choices?.[0];
    if (!ch) return;
    const d = ch.delta ?? {};
    if (typeof d.content === "string" && d.content) {
      text += d.content;
      onText(d.content);
    }
    const think = d.reasoning ?? d.reasoning_content;
    if (typeof think === "string" && think) {
      reasoning += think;
      onThinking(think);
    }
    for (const tc of d.tool_calls ?? []) {
      const idx = tc.index ?? 0;
      const cur = calls.get(idx) ?? { id: "", name: "", args: "" };
      const wasNamed = !!cur.name;
      if (tc.id) cur.id = tc.id;
      const fn = tc.function ?? {};
      if (fn.name) {
        if (!cur.name) cur.name = fn.name;
        else if (fn.name.startsWith(cur.name)) cur.name = fn.name;
        else if (!cur.name.startsWith(fn.name)) cur.name += fn.name;
      }
      if (fn.arguments) cur.args += fn.arguments;
      calls.set(idx, cur);
      if (!wasNamed && cur.name && cur.id) onToolStart(cur.id, cur.name);
    }
    if (ch.finish_reason) {
      finish = ch.finish_reason;
      completed = true;
    }
  }, idleMs, connectMs);
  if (!completed) throw new LlmError("انقطع البث قبل اكتمال الرد", void 0, true);
  if (usage.cachedRead) usage.input = Math.max(0, usage.input - usage.cachedRead);
  const content = [];
  if (reasoning.trim()) content.push({ type: "thinking", text: reasoning });
  if (text) content.push({ type: "text", text });
  for (const [, c] of [...calls.entries()].sort((a2, b) => a2[0] - b[0])) {
    if (!c.name) continue;
    const input = parseArgs(c.args);
    content.push({ type: "tool_use", id: c.id || uid("call_"), name: c.name, input });
  }
  const hasCalls = content.some((b) => b.type === "tool_use");
  const brokenArgs = content.some((b) => b.type === "tool_use" && b.input?.__parse_error);
  const bodyBudget = body;
  const truncated = truncationVerdict({
    finish,
    usageOutput: usage.output,
    estimatedChars: text.length + reasoning.length,
    maxTokens: bodyBudget?.max_completion_tokens ?? bodyBudget?.max_tokens ?? 0,
    toolArgs: brokenArgs
  });
  return { content, stop: truncated ? "max_tokens" : hasCalls ? "tool_use" : "end", truncated, usage };
}
function anthropicSystemWithCache(system) {
  const splitIdx = system.indexOf("\n\n# ENVIRONMENT");
  if (splitIdx <= 0) return system;
  return [
    { type: "text", text: system.slice(0, splitIdx), cache_control: { type: "ephemeral" } },
    { type: "text", text: system.slice(splitIdx) }
  ];
}
function toAnthropic(msgs, vision) {
  const mapped = msgs.map((m2) => {
    const blocks = m2.content.map((b) => {
      if (b.type === "text") return b.text.trim() ? { type: "text", text: b.text } : null;
      if (b.type === "tool_use") return { type: "tool_use", id: b.id, name: b.name, input: b.input ?? {} };
      if (b.type === "tool_result") {
        const txt = b.content || "(لا مخرجات)";
        const imgs = vision ? (b.images ?? []).map((im) => ({ type: "image", source: { type: "base64", media_type: im.mediaType, data: im.data } })) : [];
        return { type: "tool_result", tool_use_id: b.tool_use_id, content: imgs.length ? [{ type: "text", text: txt }, ...imgs] : txt, is_error: !!b.is_error };
      }
      if (b.type === "thinking") return b.signature ? { type: "thinking", thinking: b.text, signature: b.signature } : null;
      if (b.type === "image") return vision ? { type: "image", source: { type: "base64", media_type: b.mediaType, data: b.data } } : null;
      return null;
    }).filter(Boolean);
    blocks.sort((a2, b) => (a2.type === "tool_result" ? 0 : 1) - (b.type === "tool_result" ? 0 : 1));
    return { role: m2.role, content: blocks.length ? blocks : [{ type: "text", text: "(فارغ)" }] };
  });
  const merged = [];
  for (const m2 of mapped) {
    const prev = merged[merged.length - 1];
    if (prev && prev.role === m2.role) {
      prev.content = [...prev.content, ...m2.content];
      prev.content.sort((a2, b) => (a2.type === "tool_result" ? 0 : 1) - (b.type === "tool_result" ? 0 : 1));
    } else {
      merged.push(m2);
    }
  }
  return merged;
}
async function anthropic(req, onText, onThinking, onToolStart, vision, native) {
  const { provider, model } = req.target;
  const url2 = endpointUrl(provider.baseUrl, "anthropic", "messages");
  const headers = { "anthropic-version": "2023-06-01", ...authHeaders("anthropic", provider.baseUrl, provider.apiKey) };
  Object.assign(headers, opencodeHeaders(provider.opencode, req.sessionId));
  const body = { model: model.id, system: anthropicSystemWithCache(req.system), messages: toAnthropic(req.messages, vision), max_tokens: req.maxTokens, stream: true };
  if (native) body.tools = req.tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.input_schema }));
  const st = newAnthropicState();
  await postSse(url2, headers, body, req.signal, (data) => {
    let j;
    try {
      j = JSON.parse(data);
    } catch {
      return;
    }
    reduceAnthropic(st, j, onText, onThinking, onToolStart);
  }, req.idleMs, req.connectMs);
  if (!st.done) throw new LlmError("انقطع البث قبل اكتمال الرد", void 0, true);
  const content = anthropicBlocks(st);
  const hasCalls = content.some((b) => b.type === "tool_use");
  const brokenArgs = content.some((b) => b.type === "tool_use" && b.input?.__parse_error);
  const textLen = content.reduce((n, b) => n + (b.type === "text" ? b.text.length : 0), 0);
  const truncated = truncationVerdict({ finish: st.stopReason ?? "", usageOutput: st.usage.output ?? 0, estimatedChars: textLen, maxTokens: req.maxTokens, toolArgs: brokenArgs });
  return { content, stop: truncated ? "max_tokens" : hasCalls ? "tool_use" : "end", truncated, usage: st.usage };
}
async function fetchModelList(baseUrl, apiKey, style) {
  if (isAzureOpenAi(baseUrl))
    throw new Error("Azure OpenAI لا يعرض /models عبر واجهة الاستدلال؛ أضف أسماء النشر (deployment) يدويًا في حقل النموذج.");
  const u = new URL(endpointUrl(baseUrl, style, "models"));
  if (style === "anthropic") u.searchParams.set("limit", "100");
  const url2 = u.toString();
  const headers = {
    "user-agent": "NT-Studio/1.0",
    ...style === "anthropic" ? { "anthropic-version": "2023-06-01" } : {},
    ...authHeaders(style, baseUrl, apiKey)
  };
  let res;
  try {
    res = await fetch(url2, { headers, signal: AbortSignal.timeout(15e3) });
  } catch (e) {
    let host = url2;
    try {
      host = new URL(url2).host;
    } catch {
    }
    throw new Error(`تعذّر جلب قائمة النماذج من ${host} خلال 15 ثانية: ${errMsg(e)}`);
  }
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const j = await res.json();
  const items = j.data ?? j.models ?? [];
  const catalog = catalogFor(baseUrl);
  const patches = await devPatches(baseUrl);
  return items.map((item) => {
    const id = modelId(item);
    return enrichModel(id, {
      provider: style === "openai" ? void 0 : { apiStyle: style },
      catalog: catalog?.models.find((m2) => m2.id === id),
      dev: patches.get(id),
      live: metaFromItem(item)
    });
  }).filter((m2) => m2.id);
}
let settingsCache = null;
let providersCache = null;
const keyCache = /* @__PURE__ */ new Map();
function getSettings() {
  if (!settingsCache) {
    const raw2 = db().get("kv", "settings");
    settingsCache = Object.freeze(normalizeSettings({ ...DEFAULT_SETTINGS(), ...raw2 ?? {} }));
  }
  return settingsCache;
}
function setSettings(patch) {
  const next = normalizeSettings({ ...getSettings(), ...patch });
  settingsCache = Object.freeze(next);
  db().put("kv", "settings", next);
  return next;
}
const OPENCODE_CATALOG_VERSION = "2026-10-26";
function syncOpencodeCatalog() {
  if (db().get("kv", "opencodeCatalogVersion")?.v === OPENCODE_CATALOG_VERSION) return;
  let changed2 = false;
  for (const p of db().all("providers")) {
    if (!p.opencode) continue;
    db().put("providers", p.id, { ...p, models: mergeModelLists(Array.isArray(p.models) ? p.models : [], OPENCODE_GO.models) });
    changed2 = true;
  }
  db().put("kv", "opencodeCatalogVersion", { v: OPENCODE_CATALOG_VERSION });
  if (changed2) providersCache = null;
}
function applyLiveCatalog(id, models) {
  const p = getProvider(id);
  if (!p || !models.length) return false;
  const next = mergeModelLists(p.models, models);
  if (JSON.stringify(next) === JSON.stringify(p.models)) return false;
  db().put("providers", id, { id: p.id, name: p.name, baseUrl: p.baseUrl, apiStyle: p.apiStyle, models: next, opencode: p.opencode });
  providersCache = null;
  return true;
}
async function refreshProviderCatalogs() {
  let changed2 = false;
  for (const p of listProviders()) {
    if (!p.opencode && !catalogFor(p.baseUrl)) continue;
    const key = getKey(p.id);
    if (!key) continue;
    try {
      const models = await fetchModelList(p.baseUrl, key, p.apiStyle);
      if (applyLiveCatalog(p.id, models)) changed2 = true;
    } catch (e) {
      log.warn(`تعذّر تحديث كتالوج المزوّد ${p.name}`, String(e));
    }
  }
  return changed2;
}
function listProviders() {
  if (!providersCache)
    providersCache = db().all("providers").map((p) => ({ ...p, models: Array.isArray(p.models) ? p.models : [], hasKey: !!db().get("secrets", `prov:${p.id}`) }));
  return providersCache;
}
function getProvider(id) {
  return listProviders().find((p) => p.id === id);
}
function saveProvider(input) {
  const id = typeof input.id === "string" && input.id ? input.id : uid("prv_");
  const baseUrl = String(input.baseUrl ?? "").trim();
  if (!/^https?:\/\/[^/\s]+/i.test(baseUrl)) throw new Error("رابط غير صالح — مثال: https://api.example.com/v1");
  const apiStyle = input.apiStyle;
  if (apiStyle !== "openai" && apiStyle !== "anthropic" && apiStyle !== "responses") throw new Error("نوع الواجهة غير معروف");
  const apiKey = input.apiKey?.trim() ?? "";
  if (apiKey && !electron.safeStorage.isEncryptionAvailable()) throw new Error("التشفير غير متاح على هذا الجهاز؛ لن يُحفظ المفتاح كنص صريح.");
  const encryptedKey = apiKey ? electron.safeStorage.encryptString(apiKey).toString("base64") : "";
  const stored = {
    id,
    name: String(input.name ?? "").trim() || "مزود",
    baseUrl: baseUrl.replace(/\/+$/, ""),
    apiStyle,
    models: Array.isArray(input.models) ? input.models.filter((m2) => m2 && typeof m2.id === "string") : [],
    opencode: input.opencode
  };
  db().put("providers", id, stored);
  if (apiKey) {
    db().put("secrets", `prov:${id}`, { enc: encryptedKey });
    keyCache.set(id, apiKey);
    registerSecret(apiKey);
  }
  const s = getSettings();
  const first = stored.models[0] ? { providerId: id, modelId: stored.models[0].id } : null;
  const missing = (ref) => !!ref && ref.providerId === id && !stored.models.some((m2) => m2.id === ref.modelId);
  const patch = {};
  if (!s.defaultModel || missing(s.defaultModel)) patch.defaultModel = first;
  if (missing(s.fallbackModel)) patch.fallbackModel = null;
  if (Object.keys(patch).length) setSettings(patch);
  providersCache = null;
  return { ...stored, hasKey: !!db().get("secrets", `prov:${id}`) };
}
function removeProvider(id) {
  db().del("providers", id);
  db().del("secrets", `prov:${id}`);
  db().del("secrets", id);
  keyCache.delete(id);
  providersCache = null;
  const s = getSettings();
  const patch = {};
  if (s.defaultModel?.providerId === id) patch.defaultModel = null;
  if (s.fallbackModel?.providerId === id) patch.fallbackModel = null;
  if (Object.keys(patch).length) setSettings(patch);
}
function getKey(id) {
  const hit = keyCache.get(id);
  if (hit !== void 0) return hit;
  const legacy = db().get("secrets", id);
  const rec2 = db().get("secrets", `prov:${id}`) ?? legacy;
  if (!rec2) return "";
  try {
    const key = electron.safeStorage.decryptString(Buffer.from(rec2.enc, "base64"));
    registerSecret(key);
    keyCache.set(id, key);
    if (legacy) {
      try {
        db().put("secrets", `prov:${id}`, legacy);
        db().del("secrets", id);
      } catch {
      }
    }
    return key;
  } catch {
    return "";
  }
}
function resolveModel(ref) {
  if (!ref) return null;
  const p = getProvider(ref.providerId);
  if (!p) return null;
  const found = p.models.find((m2) => m2.id === ref.modelId);
  const model = found ?? inferModel(ref.modelId);
  if (!found) model.id = ref.modelId;
  return { provider: { id: p.id, name: p.name, baseUrl: p.baseUrl, apiStyle: p.apiStyle, apiKey: getKey(p.id), opencode: p.opencode }, model };
}
function listVisionModel() {
  for (const p of listProviders()) {
    const key = getKey(p.id);
    if (!key && !isLocalBaseUrl(p.baseUrl)) continue;
    const m2 = p.models.find((x) => x.vision);
    if (m2) return { provider: { id: p.id, name: p.name, baseUrl: p.baseUrl, apiStyle: p.apiStyle, apiKey: key, opencode: p.opencode }, model: m2 };
  }
  return null;
}
function warmSecrets() {
  for (const p of listProviders()) getKey(p.id);
}
const ok = (content, images, diff) => ({ content, images, diff });
const fail$1 = (content) => ({ content, isError: true });
const gitResult = (r) => r.code === 0 ? ok(r.text) : fail$1(r.text);
function schema(props, required = []) {
  return { type: "object", properties: props, required, additionalProperties: false };
}
const kindOf = (v) => v === null ? "null" : Array.isArray(v) ? "array" : typeof v;
const isObject = (v) => kindOf(v) === "object";
const rootOf = (path2) => path2.split(/[.[]/, 1)[0];
const NUMERIC_STRING = (v) => typeof v === "string" && v.trim() !== "" && !isNaN(Number(v));
const typeMatches = (v, t) => t === "number" ? typeof v === "number" || NUMERIC_STRING(v) : kindOf(v) === t;
const propType = (p) => {
  const t = p?.type;
  return Array.isArray(t) ? t.join("|") : t ?? "any";
};
function exampleValue(p, depth = 0) {
  if (depth > 3) return "…";
  const sp = p ?? {};
  const t = Array.isArray(sp.type) ? sp.type[0] : sp.type;
  if (t === "array") {
    const el = sp.items ? exampleValue(sp.items, depth + 1) : "";
    return el === "" ? [] : [el];
  }
  if (t === "object" || sp.properties && !t) {
    const props = sp.properties ?? {};
    return Object.fromEntries(Object.entries(props).map(([k, v]) => [k, exampleValue(v, depth + 1)]));
  }
  if (t === "number" || t === "integer") return 0;
  if (t === "boolean") return false;
  if (Array.isArray(sp.enum) && sp.enum.length) return sp.enum[0];
  return "<نص>";
}
function valueIssues(path2, v, p) {
  const at = (text) => [{ path: path2, line: `- ${path2}: ${text}` }];
  const types = p.type === void 0 ? [] : Array.isArray(p.type) ? p.type : [p.type];
  if (types.length && !types.some((t) => typeMatches(v, t)))
    return at(`يجب أن يكون ${types.join("|")} لا ${kindOf(v)}، مثال: ${JSON.stringify(exampleValue(p))}`);
  if (p.enum && !p.enum.includes(v))
    return at(`القيمة ${JSON.stringify(v)} غير مسموحة، المسموح: ${p.enum.map((e) => JSON.stringify(e)).join(" | ")}`);
  const items = p.items;
  if (Array.isArray(v) && items) return v.flatMap((el, k) => valueIssues(`${path2}[${k}]`, el, items));
  if (isObject(v)) return objectIssues(path2, v, p);
  return [];
}
function objectIssues(prefix, src, s) {
  const props = s.properties ?? {};
  const known = Object.keys(props);
  const at = (k) => prefix ? `${prefix}.${k}` : k;
  const issues = [];
  for (const k of s.required ?? []) {
    if (src[k] !== void 0 && src[k] !== null) continue;
    const p = props[k];
    const desc = p?.description ? ` — ${p.description.split("\n")[0]}` : "";
    issues.push({ path: at(k), line: `- ${at(k)}: ${propType(p)}${desc}` });
  }
  for (const k of known) {
    const v = src[k];
    if (v !== void 0 && v !== null) issues.push(...valueIssues(at(k), v, props[k]));
  }
  if (s.additionalProperties === false) {
    for (const k of Object.keys(src))
      if (!known.includes(k)) issues.push({ path: at(k), line: `- ${at(k)}: حقل غير معروف، المسموح: ${known.join(", ")}` });
  }
  return issues;
}
function toolValidationError(tool, input) {
  const s = tool.schema;
  const props = s.properties ?? {};
  const src = input ?? {};
  const issues = isObject(src) ? objectIssues("", src, s) : [{ path: "", line: `- المعطيات: يجب أن تكون كائن JSON لا ${kindOf(src)}` }];
  if (!issues.length) return null;
  const known = Object.keys(props);
  const roots = isObject(src) ? issues.map((i) => rootOf(i.path)) : s.required ?? [];
  const keys = [.../* @__PURE__ */ new Set([...roots, ...s.required ?? []])].filter((k) => known.includes(k));
  const example = Object.fromEntries(keys.map((k) => [k, exampleValue(props[k])]));
  return [
    `نداء ناقص أو غير صالح: الأداة «${tool.name}» تتطلّب معطيات صحيحة:`,
    ...issues.map((i) => i.line),
    `الشكل الصحيح: {"name":"${tool.name}","arguments":${JSON.stringify(example)}}`,
    "النداء نفسه بلا تصحيح هذه المشكلات لن يُنفَّذ."
  ].join("\n");
}
function available() {
  if (electron.safeStorage.isEncryptionAvailable()) return true;
  log.error("التشفير غير متاح على هذا الجهاز؛ لن تُحفظ الأسرار");
  return false;
}
function saveSecret(key, value) {
  if (!value) return;
  if (!available()) throw new Error("التشفير غير متاح على هذا الجهاز");
  registerSecret(value);
  db().put("secrets", key, { enc: electron.safeStorage.encryptString(value).toString("base64") });
}
function readSecret(key) {
  const rec2 = db().get("secrets", key);
  if (!rec2 || !electron.safeStorage.isEncryptionAvailable()) return null;
  try {
    const value = electron.safeStorage.decryptString(Buffer.from(rec2.enc, "base64"));
    if (!value) return null;
    registerSecret(value);
    return value;
  } catch {
    try {
      db().del("secrets", key);
    } catch {
    }
    return null;
  }
}
function deleteSecret(key) {
  db().del("secrets", key);
}
const MS_PROTOCOL = /^ms-[a-z0-9-]+:$/;
function externalUrlVerdict(raw2) {
  let parsed;
  try {
    parsed = new URL(raw2);
  } catch {
    return { ok: false, reason: "رابط غير صالح" };
  }
  const { protocol } = parsed;
  if (protocol === "https:" || protocol === "http:" || MS_PROTOCOL.test(protocol)) return { ok: true, url: parsed.href };
  return { ok: false, reason: `بروتوكول غير مسموح (${protocol})` };
}
async function openExternalUrl(raw2) {
  const verdict = externalUrlVerdict(raw2);
  if (!verdict.ok) {
    log.warn("رُفض فتح رابط خارجي", `${verdict.reason}: ${raw2}`);
    return `${verdict.reason}: ${raw2}`;
  }
  try {
    await electron.shell.openExternal(verdict.url);
    return null;
  } catch (e) {
    log.warn("تعذّر فتح رابط خارجي", `${verdict.url}: ${String(e)}`);
    return `تعذّر فتح الرابط: ${String(e)}`;
  }
}
function appPorts() {
  const out = [];
  const url2 = process.env["ELECTRON_RENDERER_URL"];
  if (url2) {
    try {
      const p = Number(new URL(url2).port);
      if (Number.isFinite(p) && p > 0) out.push(p);
    } catch {
    }
  }
  return out;
}
function isAppPort(p) {
  return appPorts().includes(p);
}
function freeOn(host, port) {
  return new Promise((res) => {
    const s = net.createServer();
    s.once("error", () => res(false));
    s.once("listening", () => s.close(() => res(true)));
    try {
      s.listen(port, host);
    } catch {
      res(false);
    }
  });
}
async function isPortFree(port) {
  return await freeOn("127.0.0.1", port) && await freeOn("::1", port);
}
async function findFreePort(start = 3e3, alsoAvoid = []) {
  const avoid = /* @__PURE__ */ new Set([...appPorts(), ...alsoAvoid]);
  for (let p = Math.max(1024, start | 0); p < Math.max(1024, start | 0) + 300; p++) {
    if (avoid.has(p)) continue;
    if (await isPortFree(p)) return p;
  }
  throw new Error(`لم يُعثر على منفذ حرّ ابتداءً من ${start}.`);
}
const SKIP_DIRS$1 = /* @__PURE__ */ new Set(["node_modules", ".git"]);
const MAX_FILES = 500;
const MAX_BYTES = 25 * 1024 * 1024;
const pagesUrl = (login, repo) => `https://${login.toLowerCase()}.github.io/${repo}/`;
function validateRepoName(name) {
  if (!/^[A-Za-z0-9._-]{1,100}$/.test(name) || /^\.+$/.test(name)) throw new Error("اسم المستودع يقبل الأحرف الإنجليزية والأرقام و . _ - فقط، ولا يكون نقاطاً فقط");
  return name;
}
function listSiteFiles(root) {
  const files = [];
  let total = 0;
  const walk = (dir2) => {
    for (const entry of fs.readdirSync(dir2, { withFileTypes: true })) {
      if (SKIP_DIRS$1.has(entry.name)) continue;
      const full = path.join(dir2, entry.name);
      if (entry.isDirectory()) {
        walk(full);
        continue;
      }
      if (!entry.isFile()) continue;
      total += fs.statSync(full).size;
      if (files.length >= MAX_FILES || total > MAX_BYTES) throw new Error("الموقع أكبر من الحد المسموح به للنشر");
      files.push({ path: path.relative(root, full).split(path.sep).join("/"), bytes: fs.readFileSync(full) });
    }
  };
  walk(root);
  if (!files.some((f) => f.path === "index.html")) throw new Error("المجلد لا يحتوي index.html في جذره");
  return files;
}
const GITHUB_CLIENT_ID = "Ov23li0pRMHMX1nfZMbG";
const API = "https://api.github.com";
const DEVICE_GRANT = "urn:ietf:params:oauth:grant-type:device_code";
async function postForm(url2, body) {
  const res = await fetch(url2, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: GITHUB_CLIENT_ID, ...body })
  });
  return await res.json();
}
async function requestDeviceCode(scope = "public_repo") {
  const r = await postForm("https://github.com/login/device/code", { scope });
  if (!r.device_code) throw new Error(String(r.error_description ?? r.error ?? "تعذر بدء تسجيل الدخول بـ GitHub"));
  return r;
}
async function pollToken(dev, signal) {
  const deadline = Date.now() + dev.expires_in * 1e3;
  let intervalMs = dev.interval * 1e3;
  while (Date.now() < deadline) {
    try {
      await sleep(intervalMs, signal);
    } catch {
      throw new Error("أُلغي تسجيل الدخول");
    }
    const r = await postForm("https://github.com/login/oauth/access_token", {
      device_code: dev.device_code,
      grant_type: DEVICE_GRANT
    });
    if (typeof r.access_token === "string") return r.access_token;
    if (r.error === "slow_down") intervalMs += 5e3;
    else if (r.error !== "authorization_pending") throw new Error(String(r.error_description ?? r.error));
  }
  throw new Error("انتهت مهلة تسجيل الدخول، أعد المحاولة");
}
function savedToken() {
  return readSecret("github");
}
function saveToken(token) {
  saveSecret("github", token);
}
async function api(token, method, path2, body, allow = []) {
  const res = await fetch(API + path2, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "Content-Type": "application/json"
    },
    body: body === void 0 ? void 0 : JSON.stringify(body)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok && !allow.includes(res.status)) throw new Error(`GitHub ${res.status}: ${data.message ?? ""}`.trim());
  return { status: res.status, data };
}
async function publishSite(token, files, repoName) {
  const repo = validateRepoName(repoName);
  const { data: user } = await api(token, "GET", "/user");
  const owner = user.login;
  const existing = await api(token, "GET", `/repos/${owner}/${repo}`, void 0, [404]);
  if (existing.status === 404) {
    await api(token, "POST", "/user/repos", { name: repo, auto_init: true, public: true, description: "NT Studio site" });
  }
  const branch = existing.status === 200 ? existing.data.default_branch : "main";
  for (const f of files) {
    const path2 = `/repos/${owner}/${repo}/contents/${encodeURI(f.path)}`;
    const current = await api(token, "GET", `${path2}?ref=${branch}`, void 0, [404]);
    await api(token, "PUT", path2, {
      message: `Publish ${f.path}`,
      content: f.bytes.toString("base64"),
      branch,
      sha: current.data.sha
    });
  }
  const pages = { source: { branch, path: "/" } };
  const created = await api(token, "POST", `/repos/${owner}/${repo}/pages`, pages, [409]);
  if (created.status === 409) await api(token, "PUT", `/repos/${owner}/${repo}/pages`, pages);
  return pagesUrl(owner, repo);
}
const GITHUB_API = "https://api.github.com";
const SUPABASE_AS = "https://api.supabase.com";
const SUPABASE_RESOURCE = "https://mcp.supabase.com/mcp";
const SUPABASE_SCOPES = "organizations:read projects:read projects:write database:read database:write";
const GUMROAD_API = "https://api.gumroad.com/v2";
const CALLBACK_TIMEOUT_MS = 3e5;
const githubDeviceStart = () => requestDeviceCode("repo read:user");
const githubDevicePoll = (device, signal) => pollToken(device, signal);
async function githubAccount(token) {
  const res = await fetch(`${GITHUB_API}/user`, {
    headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28" }
  });
  if (!res.ok) return null;
  const data = await res.json();
  return data.login ?? null;
}
const randomUrl = (bytes = 32) => crypto.randomBytes(bytes).toString("base64url");
const pkceChallenge = (verifier) => crypto.createHash("sha256").update(verifier).digest("base64url");
async function supabaseRedirectUri() {
  const port = await findFreePort(48e3);
  return { uri: `http://127.0.0.1:${port}/callback`, port };
}
async function registerSupabaseClient(redirectUri) {
  const res = await fetch(`${SUPABASE_AS}/platform/oauth/apps/register`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      client_name: "NT Studio",
      redirect_uris: [redirectUri],
      token_endpoint_auth_method: "client_secret_post",
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"]
    })
  });
  if (!res.ok) throw new Error(`تعذّر تسجيل عميل التفويض (${res.status})`);
  const data = await res.json();
  if (!data.client_id || !data.client_secret) throw new Error("استجابة تسجيل عميل التفويض غير مكتملة");
  return { clientId: data.client_id, clientSecret: data.client_secret, redirectUri };
}
function supabaseAuthorizeUrl(client, state, challenge) {
  const url2 = new URL(`${SUPABASE_AS}/v1/oauth/authorize`);
  url2.searchParams.set("response_type", "code");
  url2.searchParams.set("client_id", client.clientId);
  url2.searchParams.set("redirect_uri", client.redirectUri);
  url2.searchParams.set("scope", SUPABASE_SCOPES);
  url2.searchParams.set("code_challenge", challenge);
  url2.searchParams.set("code_challenge_method", "S256");
  url2.searchParams.set("state", state);
  url2.searchParams.set("resource", SUPABASE_RESOURCE);
  return url2.href;
}
async function tokenRequest(body) {
  const res = await fetch(`${SUPABASE_AS}/v1/oauth/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: new URLSearchParams(body)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) throw new Error(data.error_description ?? data.error ?? `فشل تبادل الرمز (${res.status})`);
  return { accessToken: data.access_token, refreshToken: data.refresh_token ?? null, expiresAt: Date.now() + (Number(data.expires_in) || 3600) * 1e3 };
}
const exchangeSupabaseCode = (client, code, verifier) => tokenRequest({
  grant_type: "authorization_code",
  code,
  redirect_uri: client.redirectUri,
  client_id: client.clientId,
  client_secret: client.clientSecret,
  code_verifier: verifier,
  resource: SUPABASE_RESOURCE
});
const refreshSupabaseToken = (client, refreshToken) => tokenRequest({
  grant_type: "refresh_token",
  refresh_token: refreshToken,
  client_id: client.clientId,
  client_secret: client.clientSecret,
  resource: SUPABASE_RESOURCE
});
async function supabaseAccount(token) {
  const res = await fetch(`${SUPABASE_AS}/v1/organizations`, { headers: { authorization: `Bearer ${token}`, accept: "application/json" } });
  if (!res.ok) return null;
  const data = await res.json().catch(() => null);
  return Array.isArray(data) ? data[0]?.name ?? null : null;
}
function waitForAuthCode(port, state, signal) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (fn) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer2);
      signal.removeEventListener("abort", onAbort);
      server.close();
      fn();
    };
    const server = http.createServer((req, res) => {
      const url2 = new URL(req.url ?? "/", `http://127.0.0.1:${port}`);
      if (url2.pathname !== "/callback") {
        res.writeHead(404).end();
        return;
      }
      const code = url2.searchParams.get("code");
      const error = url2.searchParams.get("error");
      const gotState = url2.searchParams.get("state");
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end('<!doctype html><meta charset="utf-8"><title>NT Studio</title><body style="margin:0;height:100vh;display:grid;place-items:center;background:#1d1d1d;color:#f0f0f0;font-family:sans-serif"><p>تم التفويض. أغلق هذه الصفحة وعُد إلى NT Studio.</p></body>');
      finish(() => {
        if (error) reject(new Error(`رُفض التفويض: ${error}`));
        else if (!code || gotState !== state) reject(new Error("استجابة التفويض غير صالحة"));
        else resolve(code);
      });
    });
    const onAbort = () => finish(() => reject(new Error("أُلغي الربط")));
    const timer2 = setTimeout(() => finish(() => reject(new Error("انتهت مهلة انتظار التفويض في المتصفح"))), CALLBACK_TIMEOUT_MS);
    signal.addEventListener("abort", onAbort, { once: true });
    server.on("error", (e) => finish(() => reject(new Error(`تعذّر فتح منفذ الاستقبال المحلي: ${errMsg(e)}`))));
    server.listen(port, "127.0.0.1");
  });
}
async function gumroadAccount(token) {
  const res = await fetch(`${GUMROAD_API}/user`, { headers: { authorization: `Bearer ${token}`, accept: "application/json" } });
  if (res.status === 401) throw new Error("التوكن غير صالح أو منتهي الصلاحية");
  if (!res.ok) throw new Error(`Gumroad ${res.status}`);
  const data = await res.json().catch(() => ({}));
  return data.user?.name || data.user?.email || null;
}
const PROTOCOL = "2025-06-18";
class McpError extends Error {
  auth;
  status;
  constructor(message, auth = false, status = 0) {
    super(message);
    this.name = "McpError";
    this.auth = auth;
    this.status = status;
  }
}
function fromEventStream(text, id) {
  let fallback = null;
  for (const block of text.split(/\r?\n\r?\n/)) {
    const data = block.split(/\r?\n/).filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trim()).join("\n");
    if (!data) continue;
    let msg;
    try {
      msg = JSON.parse(data);
    } catch {
      continue;
    }
    if (typeof id === "number" && msg.id === id) return msg;
    if (msg.result !== void 0 || msg.error) fallback = msg;
  }
  return fallback;
}
class HttpTransport {
  sessionId = "";
  ready = false;
  nextId = 0;
  url;
  headers;
  constructor(url2, headers) {
    this.url = url2;
    this.headers = headers;
  }
  async start() {
  }
  async post(body, signal) {
    const headers = {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      ...this.headers
    };
    if (this.sessionId) headers["mcp-session-id"] = this.sessionId;
    if (this.ready) headers["mcp-protocol-version"] = PROTOCOL;
    const res = await fetch(this.url, { method: "POST", headers, body: JSON.stringify(body), signal });
    const sid = res.headers.get("mcp-session-id");
    if (sid) this.sessionId = sid;
    if (res.status === 401 || res.status === 403) throw new McpError("انتهت صلاحية التفويض أو رُفض الوصول إلى خادم MCP", true, res.status);
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      throw new McpError(`خادم MCP أعاد ${res.status}: ${detail.slice(0, 300)}`, false, res.status);
    }
    if (res.status === 202) return null;
    const text = await res.text();
    if ((res.headers.get("content-type") ?? "").includes("text/event-stream")) return fromEventStream(text, body.id);
    try {
      return JSON.parse(text);
    } catch {
      throw new McpError("رد غير صالح من خادم MCP");
    }
  }
  async request(method, params, signal) {
    const id = ++this.nextId;
    const msg = await this.post({ jsonrpc: "2.0", id, method, params }, signal);
    this.ready = true;
    if (!msg) throw new McpError("خادم MCP لم يُرجع ردًا");
    if (msg.error) throw new McpError(msg.error.message ?? "خطأ من خادم MCP");
    return msg.result;
  }
  async notify(method, params) {
    await this.post({ jsonrpc: "2.0", method, params });
  }
  close() {
  }
}
class StdioTransport {
  child = null;
  buffer = "";
  nextId = 0;
  command;
  args;
  env;
  pending = /* @__PURE__ */ new Map();
  constructor(command, args, env) {
    this.command = command;
    this.args = args;
    this.env = env;
  }
  async start() {
    const child = child_process.spawn(this.command, this.args, {
      env: { ...process.env, ...this.env },
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true
    });
    this.child = child;
    child.stdout?.setEncoding("utf8");
    child.stdout?.on("data", (chunk) => this.consume(chunk));
    child.on("error", (e) => this.failAll(new McpError(`تعذّر تشغيل خادم MCP: ${e.message}`)));
    child.on("exit", (code) => this.failAll(new McpError(`توقف خادم MCP (رمز ${code ?? 0})`)));
  }
  consume(chunk) {
    this.buffer += chunk;
    for (let nl = this.buffer.indexOf("\n"); nl >= 0; nl = this.buffer.indexOf("\n")) {
      const line = this.buffer.slice(0, nl).trim();
      this.buffer = this.buffer.slice(nl + 1);
      if (line) this.dispatch(line);
    }
  }
  dispatch(line) {
    let msg;
    try {
      msg = JSON.parse(line);
    } catch {
      return;
    }
    if (typeof msg.id !== "number") return;
    const waiter = this.pending.get(msg.id);
    if (!waiter) return;
    this.pending.delete(msg.id);
    if (msg.error) waiter.reject(new McpError(msg.error.message ?? "خطأ من خادم MCP"));
    else waiter.resolve(msg.result);
  }
  failAll(e) {
    for (const waiter of this.pending.values()) waiter.reject(e);
    this.pending.clear();
  }
  send(msg) {
    this.child?.stdin?.write(`${JSON.stringify(msg)}
`);
  }
  request(method, params, signal) {
    const id = ++this.nextId;
    return new Promise((resolve, reject) => {
      if (signal?.aborted) return reject(new McpError("أُلغيت العملية"));
      this.pending.set(id, { resolve, reject });
      signal?.addEventListener(
        "abort",
        () => {
          if (this.pending.delete(id)) reject(new McpError("أُلغيت العملية"));
        },
        { once: true }
      );
      this.send({ jsonrpc: "2.0", id, method, params });
    });
  }
  async notify(method, params) {
    this.send({ jsonrpc: "2.0", method, params });
  }
  close() {
    try {
      this.child?.stdin?.end();
    } catch {
    }
    this.child?.kill();
    this.child = null;
    this.failAll(new McpError("أُغلق خادم MCP"));
  }
}
class McpClient {
  transport;
  constructor(transport) {
    this.transport = transport;
  }
  static async connect(transport, signal) {
    await transport.start();
    await transport.request(
      "initialize",
      { protocolVersion: PROTOCOL, capabilities: {}, clientInfo: { name: "NT Studio", version: "1.0.0" } },
      signal
    );
    await transport.notify("notifications/initialized", {});
    return new McpClient(transport);
  }
  async listTools(signal) {
    const out = [];
    let cursor;
    for (let page = 0; page < 10; page++) {
      const res = await this.transport.request("tools/list", cursor ? { cursor } : {}, signal);
      out.push(...res?.tools ?? []);
      if (!res?.nextCursor) break;
      cursor = res.nextCursor;
    }
    return out;
  }
  async callTool(name, args, signal) {
    const res = await this.transport.request("tools/call", { name, arguments: args ?? {} }, signal);
    const text = (res?.content ?? []).filter((part) => part?.type === "text" && typeof part.text === "string").map((part) => part.text).join("\n").trim();
    return { text: text || "(لا نتيجة نصية من الخادم)", isError: res?.isError === true };
  }
  close() {
    this.transport.close();
  }
}
const httpTransport = (url2, headers) => new HttpTransport(url2, headers);
const stdioTransport = (command, args, env) => new StdioTransport(command, args, env);
const index = /* @__PURE__ */ new Map();
let version = 0;
function uniqueName(platform, tool) {
  const base = namespacedToolName(platform, tool);
  if (!index.has(base)) return base;
  for (let n = 2; ; n++) {
    const candidate = `${base.slice(0, 60)}_${n}`;
    if (!index.has(candidate)) return candidate;
  }
}
function setPlatformTools(platform, seeds) {
  for (const [key, entry] of index) if (entry.platform === platform) index.delete(key);
  for (const seed of seeds) {
    const fullName = uniqueName(platform, seed.tool);
    index.set(fullName, { ...seed, fullName, platform });
  }
  version++;
}
function clearPlatformTools(platform) {
  let changed2 = false;
  for (const [key, entry] of index) {
    if (entry.platform !== platform) continue;
    index.delete(key);
    changed2 = true;
  }
  if (changed2) version++;
}
const integrationToolEntry = (name) => index.get(name);
const allIntegrationToolEntries = () => [...index.values()];
const toolIndexVersion = () => version;
const json = async (url2, init, signal) => {
  const res = await fetch(url2, { ...init, signal });
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(`استجابة غير صالحة من ${new URL(url2).host}: ${text.slice(0, 160)}`);
  }
  if (!res.ok) {
    const d = data;
    throw new Error(d?.error_description ?? d?.error ?? d?.message ?? `HTTP ${res.status}`);
  }
  return data;
};
function challengeHeader(raw2) {
  const resource = /resource_metadata="([^"]+)"/i.exec(raw2)?.[1];
  const scope = /(?:^|[\s,])scope="([^"]+)"/i.exec(raw2)?.[1];
  const authorizationUri = /authorization_uri="([^"]+)"/i.exec(raw2)?.[1];
  return { resource, scope, authorizationUri };
}
async function probe$1(serverUrl, signal) {
  const res = await fetch(serverUrl, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "NT Studio", version: "1.0.0" } } }),
    signal
  });
  if (res.ok) {
    await res.body?.cancel().catch(() => {
    });
    return { challenge: {}, needsAuth: false };
  }
  return { challenge: challengeHeader(res.headers.get("www-authenticate") ?? ""), needsAuth: true };
}
async function protectedResource(metadataUrl, signal) {
  const d = await json(metadataUrl, void 0, signal);
  const servers = Array.isArray(d.authorization_servers) ? d.authorization_servers.filter((x) => typeof x === "string") : [];
  return {
    authorizationServers: servers,
    scopesSupported: Array.isArray(d.scopes_supported) ? d.scopes_supported.filter((x) => typeof x === "string") : void 0,
    resource: typeof d.resource === "string" ? d.resource : void 0
  };
}
function metadataCandidates(as, serverUrl, explicit) {
  const out = [];
  if (explicit) out.push(explicit);
  const normalized = as.replace(/\/+$/, "");
  out.push(`${normalized}/.well-known/oauth-authorization-server`);
  try {
    const u = new URL(normalized);
    out.push(`${u.origin}/.well-known/oauth-authorization-server`);
  } catch {
  }
  try {
    out.push(`${new URL(serverUrl).origin}/.well-known/oauth-authorization-server`);
  } catch {
  }
  return [...new Set(out)];
}
async function authServer(as, serverUrl, explicit, signal) {
  for (const url2 of metadataCandidates(as, serverUrl, explicit)) {
    try {
      const d = await json(url2, void 0, signal);
      if (typeof d.authorization_endpoint !== "string" || typeof d.token_endpoint !== "string") continue;
      return {
        authorizationEndpoint: d.authorization_endpoint,
        tokenEndpoint: d.token_endpoint,
        registrationEndpoint: typeof d.registration_endpoint === "string" ? d.registration_endpoint : void 0
      };
    } catch {
    }
  }
  throw new Error(`لم يُعثر على بيانات خادم التفويض لـ ${as}`);
}
async function discover(id, signal) {
  const connector = PLATFORMS[id];
  const { challenge, needsAuth } = await probe$1(connector.url, signal);
  if (!needsAuth) return { needsAuth: false };
  const metadataUrl = challenge.resource ?? new URL("/.well-known/oauth-protected-resource" + new URL(connector.url).pathname, connector.url).href;
  let resource = null;
  try {
    resource = await protectedResource(metadataUrl, signal);
  } catch {
  }
  const as = resource?.authorizationServers?.[0] ?? new URL(connector.url).origin;
  const server = await authServer(as, connector.url, challenge.authorizationUri, signal);
  const scope = challenge.scope ?? connector.scopes ?? resource?.scopesSupported?.join(" ");
  return { needsAuth: true, server, scope, resource: resource?.resource };
}
async function registerClient(server, redirectUri, signal) {
  if (!server.registrationEndpoint) throw new Error("هذا الموصل لا يدعم تسجيل العملاء التلقائي — أدخل Client ID وClient Secret");
  const body = {
    client_name: "NT Studio",
    redirect_uris: [redirectUri],
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    token_endpoint_auth_method: "client_secret_post",
    scope: ""
  };
  const d = await json(server.registrationEndpoint, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body)
  }, signal);
  if (!d.client_id) throw new Error("استجابة تسجيل العميل غير مكتملة");
  return { clientId: d.client_id, clientSecret: d.client_secret };
}
async function authorizeUrl(session) {
  const url2 = new URL(session.server.authorizationEndpoint);
  url2.searchParams.set("response_type", "code");
  url2.searchParams.set("client_id", session.clientId);
  url2.searchParams.set("redirect_uri", session.redirectUri);
  url2.searchParams.set("code_challenge", session.challenge);
  url2.searchParams.set("code_challenge_method", "S256");
  url2.searchParams.set("state", session.state);
  if (session.scope) url2.searchParams.set("scope", session.scope);
  if (session.resource) url2.searchParams.set("resource", session.resource);
  return url2.href;
}
const form = (values) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(values)) if (v) p.set(k, v);
  return p;
};
async function exchangeCode(session, code, signal) {
  const d = await json(session.server.tokenEndpoint, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: form({
      grant_type: "authorization_code",
      code,
      redirect_uri: session.redirectUri,
      client_id: session.clientId,
      client_secret: session.clientSecret,
      code_verifier: session.verifier,
      resource: session.resource
    })
  }, signal);
  if (!d.access_token) throw new Error(d.error_description ?? d.error ?? "لم يُرجع خادم التفويض توكنًا");
  return {
    accessToken: d.access_token,
    refreshToken: d.refresh_token,
    expiresAt: d.expires_in ? Date.now() + d.expires_in * 1e3 : void 0,
    clientId: session.clientId,
    clientSecret: session.clientSecret,
    resource: session.resource,
    tokenType: d.token_type
  };
}
async function refreshCredential(session, refreshToken, signal) {
  const d = await json(session.server.tokenEndpoint, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: form({
      grant_type: "refresh_token",
      refresh_token: refreshToken,
      client_id: session.clientId,
      client_secret: session.clientSecret,
      resource: session.resource
    })
  }, signal);
  if (!d.access_token) throw new Error(d.error_description ?? d.error ?? "فشل تحديث التوكن");
  return {
    accessToken: d.access_token,
    refreshToken: d.refresh_token ?? refreshToken,
    expiresAt: d.expires_in ? Date.now() + d.expires_in * 1e3 : void 0,
    clientId: session.clientId,
    clientSecret: session.clientSecret,
    resource: session.resource,
    tokenType: d.token_type
  };
}
async function makeSession(id, manual, signal) {
  const found = await discover(id, signal);
  if (!found.server) throw new Error("هذا الموصل لا يتطلب تفويضًا");
  const port = await findFreePort(48200);
  const redirectUri = `http://127.0.0.1:${port}/callback`;
  const client = manual?.clientId ? { clientId: manual.clientId, clientSecret: manual.clientSecret } : await registerClient(found.server, redirectUri, signal);
  const verifier = crypto.randomBytes(48).toString("base64url");
  return {
    clientId: client.clientId,
    clientSecret: client.clientSecret,
    redirectUri,
    state: crypto.randomBytes(18).toString("base64url"),
    verifier,
    challenge: crypto.createHash("sha256").update(verifier).digest("base64url"),
    server: found.server,
    scope: found.scope,
    resource: found.resource
  };
}
const GITHUB_MCP_URL = "https://api.githubcopilot.com/mcp/";
const GITHUB_TOOLSETS = "context,repos,pull_requests,users";
const SUPABASE_MCP_URL = "https://mcp.supabase.com/mcp?features=account,database,docs";
const gumroadServerPath = () => path.join(__dirname, "gumroad-mcp.js");
const MAX_OPERATIONS = 40;
const runtimes = /* @__PURE__ */ new Map();
function rt(id) {
  let r = runtimes.get(id);
  if (!r) {
    r = { status: "disconnected", account: null, detail: null, pending: null, needsToken: false, needsClient: false, session: null, connectedAt: null, tools: [], ops: [], client: null, flow: null };
    runtimes.set(id, r);
  }
  return r;
}
const factsOf = (tool) => ({
  name: tool.name,
  title: tool.annotations?.title ?? tool.title,
  description: tool.description,
  readOnly: tool.annotations?.readOnlyHint,
  destructive: tool.annotations?.destructiveHint
});
function snapshot(id) {
  const r = rt(id);
  return {
    id,
    status: r.status,
    account: r.account,
    detail: r.detail,
    pending: r.pending,
    needsToken: r.needsToken,
    needsClient: r.needsClient,
    authKind: PLATFORMS[id].authKind,
    url: PLATFORMS[id].url,
    connectedAt: r.connectedAt,
    tools: r.tools.map((tool) => {
      const facts = factsOf(tool);
      const kind = classifyTool(facts);
      return { name: namespacedToolName(id, tool.name), tool: tool.name, title: operationTitle(facts).en, readOnly: kind.readOnly, destructive: kind.destructive };
    }),
    operations: r.ops
  };
}
function listIntegrations() {
  return PLATFORM_IDS.map(snapshot);
}
function broadcast() {
  send("integrations:changed", listIntegrations());
}
function publishTools$1(id, tools) {
  setPlatformTools(
    id,
    tools.map((tool) => {
      const facts = factsOf(tool);
      const kind = classifyTool(facts);
      return {
        tool: tool.name,
        title: operationTitle(facts).en,
        description: tool.description ?? "",
        schema: tool.inputSchema ?? { type: "object", properties: {} },
        readOnly: kind.readOnly,
        destructive: kind.destructive
      };
    })
  );
}
function transportFor(id, token) {
  if (id === "github") return httpTransport(GITHUB_MCP_URL, { authorization: `Bearer ${token}`, "x-mcp-toolsets": GITHUB_TOOLSETS });
  if (id === "supabase") return httpTransport(SUPABASE_MCP_URL, { authorization: `Bearer ${token}` });
  if (id === "gumroad") return stdioTransport(process.execPath, [gumroadServerPath()], { ELECTRON_RUN_AS_NODE: "1", GUMROAD_ACCESS_TOKEN: token });
  const headers = {};
  if (token) headers.authorization = `Bearer ${token}`;
  return httpTransport(PLATFORMS[id].url, headers);
}
async function accountFor(id, token) {
  try {
    if (id === "github") return await githubAccount(token);
    if (id === "supabase") return await supabaseAccount(token);
    if (id === "gumroad") return await gumroadAccount(token);
    return null;
  } catch {
    return null;
  }
}
function fail(id, message) {
  const r = rt(id);
  r.client?.close();
  r.client = null;
  r.tools = [];
  r.ops = [];
  clearPlatformTools(id);
  r.status = "error";
  r.detail = message;
  r.pending = null;
  r.needsToken = false;
  r.needsClient = false;
  r.flow = null;
  log.warn(`تكامل ${id}: ${message}`);
  broadcast();
}
async function establish(id, token) {
  try {
    const client = await McpClient.connect(transportFor(id, token));
    const tools = await client.listTools();
    const account = await accountFor(id, token);
    const r = rt(id);
    r.client?.close();
    r.client = client;
    r.tools = tools;
    r.status = "connected";
    r.detail = null;
    r.pending = null;
    r.needsToken = false;
    r.needsClient = false;
    r.account = account;
    r.connectedAt = Date.now();
    r.flow = null;
    publishTools$1(id, tools);
    db().put("integrations", id, { account, connectedAt: r.connectedAt });
    log.info(`تكامل ${id}: متصل — ${tools.length} أداة`);
    broadcast();
    return true;
  } catch (e) {
    fail(id, errMsg(e));
    return false;
  }
}
async function supabaseToken(force = false) {
  const raw2 = readSecret("int:supabase");
  if (!raw2) return null;
  try {
    const tokens = JSON.parse(raw2);
    if (!force && tokens.expiresAt > Date.now() + 6e4) return tokens.accessToken;
    const clientRaw = readSecret("int:supabase:client");
    if (!tokens.refreshToken || !clientRaw) return tokens.accessToken;
    const next = await refreshSupabaseToken(JSON.parse(clientRaw), tokens.refreshToken);
    saveSecret("int:supabase", JSON.stringify(next));
    return next.accessToken;
  } catch (e) {
    log.warn("تعذّر تحديث تفويض Supabase", errMsg(e));
    return null;
  }
}
async function tokenFor(id) {
  if (id === "supabase") return supabaseToken();
  if (PLATFORMS[id].authKind === "oauth-dcr" || PLATFORMS[id].authKind === "oauth-manual") {
    const raw2 = readSecret(`int:${id}`);
    if (!raw2) return null;
    try {
      const cred = JSON.parse(raw2);
      return cred.accessToken ?? null;
    } catch {
      return readSecret(`int:${id}`);
    }
  }
  return readSecret(`int:${id}`);
}
function credentialFor(id) {
  const raw2 = readSecret(`int:${id}`);
  if (!raw2) return null;
  try {
    const parsed = JSON.parse(raw2);
    if (typeof parsed.accessToken === "string") return parsed;
  } catch {
  }
  return null;
}
async function freshCredential(id, force = false) {
  const cred = credentialFor(id);
  if (!cred) return null;
  if (!force && cred.expiresAt && cred.expiresAt > Date.now() + 6e4) return cred;
  if (!cred.refreshToken || !cred.clientId) return cred;
  try {
    const r = rt(id);
    const session = r.session ?? {
      clientId: cred.clientId,
      clientSecret: cred.clientSecret,
      redirectUri: "",
      state: "",
      verifier: "",
      challenge: "",
      server: { authorizationEndpoint: "", tokenEndpoint: "" },
      scope: PLATFORMS[id].scopes,
      resource: cred.resource
    };
    const next = await refreshCredential(session, cred.refreshToken);
    saveSecret(`int:${id}`, JSON.stringify(next));
    return next;
  } catch (e) {
    log.warn(`تعذّر تحديث تفويض ${id}`, errMsg(e));
    return null;
  }
}
async function startGeneric(id, flow, manual) {
  const kind = PLATFORMS[id].authKind;
  const existing = await freshCredential(id);
  if (existing && await establish(id, existing.accessToken)) return;
  if (kind === "none") {
    await establish(id, "");
    return;
  }
  if (kind === "api-key") {
    const saved = await tokenFor(id);
    if (saved && await establish(id, saved)) return;
    if (!saved && PLATFORMS[id].optionalToken && await establish(id, "")) return;
    const r2 = rt(id);
    r2.needsToken = true;
    broadcast();
    const opened2 = await openExternalUrl(PLATFORMS[id].keyUrl ?? PLATFORMS[id].docsUrl ?? PLATFORMS[id].url);
    if (opened2) throw new Error(opened2);
    return;
  }
  const found = await discover(id, flow.signal);
  if (!found.server) throw new Error("هذا الموصل لا يتطلب تفويضًا");
  if (!found.server.registrationEndpoint && !manual?.clientId) {
    rt(id).needsClient = true;
    broadcast();
    return;
  }
  const session = await makeSession(id, manual, flow.signal);
  const r = rt(id);
  r.session = session;
  const codePromise = waitForAuthCode(Number(new URL(session.redirectUri).port), session.state, flow.signal);
  const opened = await openExternalUrl(await authorizeUrl(session));
  if (opened) throw new Error(opened);
  const cred = await exchangeCode(session, await codePromise, flow.signal);
  saveSecret(`int:${id}`, JSON.stringify(cred));
  await establish(id, cred.accessToken);
}
function begin(id) {
  const r = rt(id);
  r.flow?.abort();
  const flow = new AbortController();
  r.flow = flow;
  r.status = "connecting";
  r.detail = null;
  r.pending = null;
  r.needsToken = false;
  r.needsClient = false;
  r.session = null;
  broadcast();
  return flow;
}
async function startGitHub(flow) {
  const existing = readSecret("int:github");
  if (existing && await establish("github", existing)) return;
  const device = await githubDeviceStart();
  const r = rt("github");
  r.pending = { userCode: device.user_code, verificationUri: device.verification_uri };
  broadcast();
  const opened = await openExternalUrl(device.verification_uri);
  if (opened) throw new Error(opened);
  const token = await githubDevicePoll(device, flow.signal);
  saveSecret("int:github", token);
  await establish("github", token);
}
async function startSupabase(flow) {
  const existing = await supabaseToken();
  if (existing && await establish("supabase", existing)) return;
  const { uri, port } = await supabaseRedirectUri();
  const client = await registerSupabaseClient(uri);
  saveSecret("int:supabase:client", JSON.stringify(client));
  const verifier = randomUrl(48);
  const state = randomUrl(16);
  const codePromise = waitForAuthCode(port, state, flow.signal);
  const opened = await openExternalUrl(supabaseAuthorizeUrl(client, state, pkceChallenge(verifier)));
  if (opened) throw new Error(opened);
  const tokens = await exchangeSupabaseCode(client, await codePromise, verifier);
  saveSecret("int:supabase", JSON.stringify(tokens));
  await establish("supabase", tokens.accessToken);
}
function connectIntegration(id) {
  const flow = begin(id);
  void (async () => {
    try {
      if (id === "github") await startGitHub(flow);
      else if (id === "supabase") await startSupabase(flow);
      else await startGeneric(id, flow);
    } catch (e) {
      if (!flow.signal.aborted) fail(id, errMsg(e));
    }
  })();
  return listIntegrations();
}
async function submitIntegrationToken(id, token) {
  const clean = token.trim();
  if (!clean) throw new Error("التوكن مطلوب");
  const r = rt(id);
  r.flow?.abort();
  r.flow = null;
  r.needsToken = false;
  r.status = "connecting";
  r.detail = null;
  broadcast();
  try {
    saveSecret(`int:${id}`, clean);
    await establish(id, clean);
  } catch (e) {
    fail(id, errMsg(e));
  }
  return listIntegrations();
}
function submitIntegrationClient(id, clientId, clientSecret) {
  const flow = begin(id);
  void (async () => {
    try {
      await startGeneric(id, flow, { clientId: clientId.trim(), clientSecret: clientSecret.trim() });
    } catch (e) {
      if (!flow.signal.aborted) fail(id, errMsg(e));
    }
  })();
  return listIntegrations();
}
function cancelIntegration(id) {
  const r = rt(id);
  r.flow?.abort();
  r.flow = null;
  if (r.status === "connecting") {
    r.status = "disconnected";
    r.pending = null;
    r.needsToken = false;
    r.needsClient = false;
    r.detail = null;
  }
  broadcast();
  return listIntegrations();
}
function disconnectIntegration(id) {
  const r = rt(id);
  r.flow?.abort();
  r.client?.close();
  r.client = null;
  r.tools = [];
  r.ops = [];
  clearPlatformTools(id);
  deleteSecret(`int:${id}`);
  deleteSecret(`int:${id}:client`);
  db().del("integrations", id);
  r.status = "disconnected";
  r.account = null;
  r.detail = null;
  r.pending = null;
  r.needsToken = false;
  r.needsClient = false;
  r.connectedAt = null;
  r.flow = null;
  log.info(`تكامل ${id}: مفصول`);
  broadcast();
  return listIntegrations();
}
async function refreshIntegration(id) {
  const r = rt(id);
  r.flow?.abort();
  r.flow = null;
  r.status = "connecting";
  r.detail = null;
  broadcast();
  const token = await tokenFor(id);
  if (token === null && PLATFORMS[id].authKind !== "none") fail(id, "لا يوجد تفويض محفوظ — أعد الربط من مركز التكاملات");
  else await establish(id, token ?? "");
  return listIntegrations();
}
function record(platform, tool, title, ok2, ms) {
  const r = rt(platform);
  r.ops = [{ id: uid("op_"), platform, tool, title, ok: ok2, ms, at: Date.now() }, ...r.ops].slice(0, MAX_OPERATIONS);
  log.info(`تكامل ${platform}: ${tool} ${ok2 ? "نجحت" : "فشلت"} (${ms}ms)`);
}
async function callIntegrationTool(name, args, signal) {
  const entry = integrationToolEntry(name);
  if (!entry) throw new Error(`أداة تكامل غير معروفة: ${name}`);
  const r = rt(entry.platform);
  if (!r.client) throw new Error(`منصة ${PLATFORMS[entry.platform].name.en} غير متصلة`);
  const started = Date.now();
  try {
    const res = await r.client.callTool(entry.tool, args, signal);
    record(entry.platform, entry.tool, entry.title, !res.isError, Date.now() - started);
    broadcast();
    return res;
  } catch (e) {
    if (e instanceof McpError && e.auth) {
      const fresh = entry.platform === "supabase" ? await supabaseToken(true) : null;
      if (fresh && await establish("supabase", fresh) && rt("supabase").client) {
        const retry = await rt("supabase").client.callTool(entry.tool, args, signal);
        record(entry.platform, entry.tool, entry.title, !retry.isError, Date.now() - started);
        broadcast();
        return retry;
      }
      fail(entry.platform, "انتهت صلاحية التفويض — أعد الربط من مركز التكاملات");
      throw new Error("انتهت صلاحية التفويض — أعد الربط من مركز التكاملات");
    }
    record(entry.platform, entry.tool, entry.title, false, Date.now() - started);
    broadcast();
    throw e;
  }
}
function integrationsPromptSection() {
  const lines = PLATFORM_IDS.filter((id) => rt(id).status === "connected" && rt(id).tools.length).map((id) => {
    const r = rt(id);
    const account = r.account ? ` (account: ${r.account})` : "";
    return `- ${PLATFORMS[id].name.en}${account}: ${r.tools.length} tools exposed with the \`${id}_\` prefix; each tool's schema describes its parameters and results.`;
  });
  return lines.length ? `# CONNECTED PLATFORMS
${lines.join("\n")}` : "";
}
function initIntegrations() {
  for (const id of PLATFORM_IDS) {
    const meta = db().get("integrations", id);
    const r = rt(id);
    if (meta) {
      r.account = meta.account;
      r.connectedAt = meta.connectedAt;
    }
    void (async () => {
      const token = await tokenFor(id);
      if (token) await establish(id, token);
      else if (meta && (PLATFORMS[id].authKind === "none" || PLATFORMS[id].optionalToken)) await establish(id, "");
      else if (meta) db().del("integrations", id);
    })();
  }
}
function shutdownIntegrations() {
  for (const id of PLATFORM_IDS) {
    const r = rt(id);
    r.flow?.abort();
    r.client?.close();
    r.client = null;
  }
}
let cache$1 = null;
function integrationTools() {
  const version2 = toolIndexVersion();
  if (cache$1?.version === version2) return cache$1.tools;
  const tools = allIntegrationToolEntries().map((entry) => ({
    name: entry.fullName,
    description: `[${PLATFORMS[entry.platform].name.en}] ${entry.description || entry.title}`,
    schema: entry.schema,
    phase: "acting",
    async run(input, ctx) {
      try {
        const res = await callIntegrationTool(entry.fullName, input, ctx.signal);
        return res.isError ? fail$1(res.text) : ok(res.text);
      } catch (e) {
        return fail$1(`تعذّر تنفيذ العملية عبر ${PLATFORMS[entry.platform].name.en}: ${errMsg(e)}`);
      }
    }
  }));
  cache$1 = { version: version2, tools };
  return tools;
}
const gitFailure = (prefix, r) => ({
  code: r.code,
  text: `${prefix}: ${redact((r.stderr || r.stdout).trim()).slice(0, 300)}`
});
const GIT_ID = ["-c", "user.name=NT Studio", "-c", "user.email=agent@nt.local"];
const AGENT_CACHE_TTL_MS = 3e3;
const agentFileCache = /* @__PURE__ */ new Map();
function ensureRoot() {
  const root = getSettings().workspaceRoot;
  fs.mkdirSync(root, { recursive: true });
  return root;
}
const listProjects = () => db().all("projects").sort((a2, b) => b.updatedAt - a2.updatedAt);
let projectListCache = null;
const invalidateProjectList = () => {
  projectListCache = null;
};
function cachedProjectList() {
  const now = Date.now();
  if (projectListCache && now - projectListCache.at < AGENT_CACHE_TTL_MS) return projectListCache.list;
  const list2 = listProjects();
  projectListCache = { list: list2, at: now };
  return list2;
}
const getProject = (id) => db().get("projects", id);
const findBySlug = (slug) => listProjects().find((p) => p.slug === slug || p.name === slug);
function touchProject(id) {
  const p = getProject(id);
  if (p) db().put("projects", id, { ...p, updatedAt: Date.now() });
  invalidateProjectList();
}
function deleteProject(id) {
  if (!getProject(id)) return { removed: false };
  db().del("projects", id);
  invalidateProjectList();
  return { removed: true };
}
function importProject(dir2) {
  const known = listProjects().find((p) => p.dir === dir2);
  if (known) return known;
  const name = path.basename(dir2) || dir2;
  fs.mkdirSync(path.join(dir2, ".agent"), { recursive: true });
  const now = Date.now();
  const project = { id: uid("prj_"), slug: slugify(name), name, description: "", stack: "", dir: dir2, createdAt: now, updatedAt: now };
  db().put("projects", project.id, project);
  invalidateProjectList();
  return project;
}
async function hasGit() {
  return (await exec("git", ["--version"], { shell: process.platform === "win32" })).code === 0;
}
async function createProject(input) {
  const root = ensureRoot();
  const base = slugify(input.slug || input.name);
  let slug = base;
  for (let i = 2; fs.existsSync(path.join(root, slug)); i++) slug = `${base}-${i}`;
  const dir2 = path.join(root, slug);
  fs.mkdirSync(path.join(dir2, ".agent"), { recursive: true });
  const now = Date.now();
  const project = { id: uid("prj_"), slug, name: input.name, description: input.description, stack: input.stack, dir: dir2, createdAt: now, updatedAt: now };
  fs.writeFileSync(
    path.join(dir2, ".agent", "PROJECT.md"),
    `# ${input.name}

## الوصف
${input.description}

## المكدس التقني
${input.stack}

## هوية التصميم
(تُملأ قبل كتابة الواجهة: الألوان، الخطوط، فكرة التخطيط)

## القرارات
- ${(/* @__PURE__ */ new Date()).toISOString().slice(0, 10)}: بدء المشروع.

## طريقة التشغيل
(تُملأ بعد أول تشغيل ناجح)
`
  );
  fs.writeFileSync(path.join(dir2, ".agent", "TODO.md"), "# المهام\n\n(لا مهام بعد)\n");
  fs.writeFileSync(path.join(dir2, ".agent", "memory.json"), JSON.stringify({ facts: {} }, null, 2));
  fs.writeFileSync(path.join(dir2, ".agent", "log.jsonl"), "");
  fs.writeFileSync(path.join(dir2, ".gitignore"), "node_modules\ndist\nbuild\n.next\n__pycache__\n.venv\n.env\n.agent/log.jsonl\n");
  let git = false;
  if (await hasGit()) {
    const sh = process.platform === "win32";
    const a2 = await exec("git", ["init", "-q"], { cwd: dir2, shell: sh });
    if (a2.code === 0) {
      await exec("git", ["add", "-A"], { cwd: dir2, shell: sh });
      await exec("git", [...GIT_ID, "commit", "-q", "-m", safeCommitMessage("بداية المشروع")], { cwd: dir2, shell: sh });
      git = true;
    }
  }
  db().put("projects", project.id, project);
  invalidateProjectList();
  return { project, git };
}
async function checkpoint(dir2, message) {
  if (!await hasGit()) return { code: 1, text: "Git غير مثبّت؛ لم تُنشأ نقطة استرجاع (ثبّته بـ winget install Git.Git)" };
  const sh = process.platform === "win32";
  if (!fs.existsSync(path.join(dir2, ".git"))) {
    const init = await exec("git", ["init", "-q"], { cwd: dir2, shell: sh });
    if (init.code !== 0) return gitFailure("تعذّر تهيئة Git", init);
  }
  if (!fs.existsSync(path.join(dir2, ".gitignore"))) {
    try {
      fs.writeFileSync(path.join(dir2, ".gitignore"), "node_modules\ndist\nbuild\n.next\n__pycache__\n.venv\n.env\n.agent/log.jsonl\n");
    } catch {
    }
  }
  const add = await exec("git", ["add", "-A"], { cwd: dir2, shell: sh });
  if (add.code !== 0) return gitFailure("تعذّر إضافة الملفات", add);
  const st = await exec("git", ["status", "--porcelain"], { cwd: dir2, shell: sh });
  if (st.code !== 0) return gitFailure("تعذّر قراءة الحالة", st);
  if (!st.stdout.trim()) return { code: 0, text: "لا تغييرات جديدة منذ آخر نقطة." };
  const msg = commitMessageArgs(message);
  const r = await exec("git", [...GIT_ID, "commit", "-q", ...msg.args], { cwd: dir2, shell: sh });
  msg.cleanup?.();
  return r.code === 0 ? { code: 0, text: `✓ نقطة استرجاع: ${message}` } : gitFailure("تعذّر إنشاء نقطة", r);
}
async function createWorktree(projectDir, branch) {
  const sh = process.platform === "win32";
  if (!fs.existsSync(path.join(projectDir, ".git"))) return { code: 1, text: "المشروع ليس مستودع git — لا يمكن إنشاء worktree." };
  const slug = slugify(branch).slice(0, 30);
  const wtDir = path.join(projectDir, "..", `${slug}-wt`);
  if (fs.existsSync(wtDir)) return { code: 1, text: `المجلد موجود بالفعل: ${wtDir}` };
  const r = await exec("git", ["worktree", "add", "-b", slug, wtDir, "HEAD"], { cwd: projectDir, shell: sh });
  if (r.code !== 0) return gitFailure("فشل إنشاء worktree", r);
  return { code: 0, text: `✓ worktree: ${wtDir} (branch: ${slug})` };
}
async function listWorktrees(projectDir) {
  const sh = process.platform === "win32";
  const r = await exec("git", ["worktree", "list", "--porcelain"], { cwd: projectDir, shell: sh });
  if (r.code !== 0) return gitFailure("لا worktrees أو ليس مستودع git", r);
  return { code: 0, text: r.stdout.trim() || "لا worktrees." };
}
async function removeWorktree(projectDir, wtDir) {
  const sh = process.platform === "win32";
  const r = await exec("git", ["worktree", "remove", wtDir, "--force"], { cwd: projectDir, shell: sh });
  return r.code === 0 ? { code: 0, text: `✓ أُزيل worktree: ${wtDir}` } : gitFailure("فشل", r);
}
async function backupWorkingTree(dir2, sh) {
  const add = await exec("git", ["add", "-A"], { cwd: dir2, shell: sh });
  if (add.code !== 0) return { error: gitFailure("تعذّر تجهيز نسخة الأمان قبل التراجع", add) };
  const tree2 = await exec("git", ["write-tree"], { cwd: dir2, shell: sh });
  if (tree2.code !== 0) return { error: gitFailure("تعذّر تجهيز نسخة الأمان قبل التراجع", tree2) };
  const branch = `nt-backup-${Date.now().toString(36)}`;
  const commit = await exec("git", [...GIT_ID, "commit-tree", tree2.stdout.trim(), "-p", "HEAD", "-m", `NT Studio backup before undo: ${branch}`], { cwd: dir2, shell: sh });
  if (commit.code !== 0) return { error: gitFailure("تعذّر إنشاء نسخة الأمان قبل التراجع", commit) };
  const br = await exec("git", ["branch", branch, commit.stdout.trim()], { cwd: dir2, shell: sh });
  if (br.code !== 0) return { error: gitFailure("تعذّر تثبيت نسخة الأمان قبل التراجع", br) };
  return { branch };
}
async function undoLast(dir2) {
  const sh = process.platform === "win32";
  if (!fs.existsSync(path.join(dir2, ".git"))) return { code: 1, text: "لا يوجد Git في هذا المشروع." };
  const head = await exec("git", ["rev-parse", "--verify", "HEAD"], { cwd: dir2, shell: sh });
  if (head.code !== 0) return { code: 1, text: "لا توجد نقطة استرجاع بعد (المستودع بلا أي commit)." };
  const st = await exec("git", ["status", "--porcelain"], { cwd: dir2, shell: sh });
  if (st.code !== 0) return gitFailure("تعذّر قراءة الحالة", st);
  if (st.stdout.trim()) {
    const backup2 = await backupWorkingTree(dir2, sh);
    if ("error" in backup2) return backup2.error;
    const reset = await exec("git", ["reset", "--hard", "HEAD"], { cwd: dir2, shell: sh });
    if (reset.code !== 0) return gitFailure("تعذّر الرجوع إلى نقطة الاسترجاع", reset);
    const clean = await exec("git", ["clean", "-fd", "-e", ".agent"], { cwd: dir2, shell: sh });
    if (clean.code !== 0) return gitFailure("تعذّر تنظيف الملفات غير المتتبعة", clean);
    return { code: 0, text: `أُعيد المشروع إلى آخر نقطة استرجاع. (نسخة أمان كاملة: ${backup2.branch})` };
  }
  const cnt = await exec("git", ["rev-list", "--count", "HEAD"], { cwd: dir2, shell: sh });
  if (cnt.code !== 0) return gitFailure("تعذّر عدّ النقاط", cnt);
  if (parseInt(cnt.stdout) <= 1) return { code: 1, text: "لا توجد نقطة أقدم للرجوع إليها." };
  const backup = `nt-backup-${Date.now().toString(36)}`;
  const bb = await exec("git", ["branch", backup], { cwd: dir2, shell: sh });
  if (bb.code !== 0) return gitFailure("تعذّر إنشاء نسخة أمان قبل التراجع", bb);
  const back = await exec("git", ["reset", "--hard", "HEAD~1"], { cwd: dir2, shell: sh });
  if (back.code !== 0) return gitFailure("تعذّر الرجوع إلى النقطة السابقة", back);
  return { code: 0, text: `رُجع إلى النقطة السابقة. (نسخة أمان: ${backup})` };
}
function readAgentFile(dir2, name, max = 6e3) {
  const key = `${dir2}|${name}|${max}`;
  const hit = agentFileCache.get(key);
  const now = Date.now();
  if (hit && now - hit.at < AGENT_CACHE_TTL_MS) {
    try {
      if (fs.statSync(path.join(dir2, ".agent", name)).mtimeMs === hit.mtimeMs) return hit.text;
    } catch {
    }
  }
  try {
    const f = path.join(dir2, ".agent", name);
    const mtimeMs = fs.statSync(f).mtimeMs;
    const t = fs.readFileSync(f, "utf8");
    const text = t.length > max ? t.slice(0, max) + "\n[... مقتطع ...]" : t;
    agentFileCache.set(key, { text, mtimeMs, at: now });
    return text;
  } catch {
    return "";
  }
}
function logToolCall(dir2, entry) {
  try {
    fs.appendFileSync(path.join(dir2, ".agent", "log.jsonl"), redact(JSON.stringify({ ts: (/* @__PURE__ */ new Date()).toISOString(), ...entry })) + "\n");
  } catch {
  }
}
function logToolCallTrimmed(dir2, entry) {
  logToolCall(dir2, entry);
  try {
    const f = path.join(dir2, ".agent", "log.jsonl");
    const st = fs.statSync(f);
    if (st.size > 2e6) {
      const keep = fs.readFileSync(f, "utf8").split("\n").slice(-2e3).join("\n");
      fs.writeFileSync(f, keep);
    }
  } catch {
  }
}
function writeTodoFile(dir2, items) {
  const mark = (s) => s === "done" ? "[x]" : s === "doing" ? "[~]" : s === "blocked" ? "[!]" : "[ ]";
  try {
    fs.writeFileSync(path.join(dir2, ".agent", "TODO.md"), "# المهام\n\n" + items.map((i) => `- ${mark(i.status)} ${i.text}`).join("\n") + "\n");
    for (const k of [...agentFileCache.keys()]) if (k.startsWith(`${dir2}|TODO.md|`)) agentFileCache.delete(k);
    return true;
  } catch {
    return false;
  }
}
const SKIP_DIRS = /* @__PURE__ */ new Set(["node_modules", ".git", "dist", "build", ".next", "out", "__pycache__", ".venv", "venv", ".cache", "coverage", ".turbo", ".agent", "target", ".idea", ".vscode"]);
async function* walkAsync(dir2, max = 5e3, signal) {
  let n = 0;
  const queue = [dir2];
  while (queue.length) {
    if (signal?.aborted) return;
    const d = queue.shift();
    let ents;
    try {
      ents = await promises.readdir(d, { withFileTypes: true });
    } catch {
      continue;
    }
    ents.sort((a2, b) => a2.name.localeCompare(b.name));
    for (const e of ents) {
      if (e.isDirectory()) {
        if (!SKIP_DIRS.has(e.name)) queue.push(path.join(d, e.name));
      } else if (++n <= max) yield path.join(d, e.name);
      else return;
    }
  }
}
const CODE_EXT = /\.(tsx?|jsx?|mjs|cjs|py|vue|svelte|go|rs|css|html)$/i;
const SYMBOL_RE = /^(?:export\s+)?(?:default\s+)?(?:async\s+)?(?:function\*?|class|interface|type|enum|def)\s+([A-Za-z_$][\w$]*)|^export\s+(?:const|let)\s+([A-Za-z_$][\w$]*)/gm;
const SYMBOL_CAP = 4e3;
const symbolCache = /* @__PURE__ */ new Map();
async function symbolsOf(f, mtimeMs, size) {
  const hit = symbolCache.get(f);
  if (hit && hit.mtimeMs === mtimeMs && hit.size === size) return hit.syms;
  const src = await promises.readFile(f, "utf8");
  const syms = [];
  let m2;
  SYMBOL_RE.lastIndex = 0;
  while ((m2 = SYMBOL_RE.exec(src)) && syms.length < 12) syms.push(m2[1] || m2[2]);
  if (symbolCache.size >= SYMBOL_CAP) symbolCache.clear();
  symbolCache.set(f, { mtimeMs, size, syms });
  return syms;
}
let repoCache = null;
let repoDirty = true;
const invalidateRepoMap = () => {
  repoDirty = true;
  agentFileCache.clear();
  projectListCache = null;
};
async function repoMapAsync(dir2, budget = 5e3) {
  if (!fs.existsSync(dir2)) return "";
  const now = Date.now();
  if (!repoDirty && repoCache && repoCache.dir === dir2 && repoCache.budget === budget && now - repoCache.at < AGENT_CACHE_TTL_MS) {
    try {
      if (fs.statSync(dir2).mtimeMs === repoCache.rootMtimeMs) return repoCache.map;
    } catch {
    }
  }
  const map = await buildRepoMapAsync(dir2, budget);
  let rootMtimeMs = 0;
  try {
    rootMtimeMs = fs.statSync(dir2).mtimeMs;
  } catch {
  }
  repoCache = { dir: dir2, budget, map, at: now, rootMtimeMs };
  repoDirty = false;
  return map;
}
async function buildRepoMapAsync(dir2, budget) {
  const lines = [];
  let used = 0;
  for await (const f of walkAsync(dir2, 400)) {
    const rel2 = path.relative(dir2, f).replace(/\\/g, "/");
    let line = rel2;
    try {
      const st = await promises.stat(f);
      if (CODE_EXT.test(f) && st.size < 2e5 && !/\.(css|html)$/i.test(f)) {
        const syms = await symbolsOf(f, st.mtimeMs, st.size);
        if (syms.length) line += `  ‹${syms.join(", ")}›`;
      }
    } catch {
    }
    if (used + line.length > budget) {
      lines.push("… (باقي الملفات مقتطع، استخدم glob/list_dir)");
      break;
    }
    lines.push(line);
    used += line.length + 1;
  }
  return lines.join("\n");
}
const MEMORY_FILES_CAP = 20;
const GOAL_CAP = 2e3;
const PREVIOUS_GOALS_CAP = 12;
const ACTIONS_CAP = 30;
const clip = (s, n) => {
  const t = String(s ?? "").replace(/\s+/g, " ").trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};
function createAgentMemory(goal, now = Date.now()) {
  return {
    goal: clip(goal, GOAL_CAP),
    previousGoals: [],
    files: [],
    actions: [],
    updatedAt: now
  };
}
function normalizeMemory(raw2, now = Date.now()) {
  if (!raw2 || typeof raw2 !== "object") return null;
  const r = raw2;
  const m2 = createAgentMemory(String(r.goal ?? ""), now);
  if (Array.isArray(r.files)) m2.files = r.files.filter((f) => f && typeof f.path === "string").slice(-MEMORY_FILES_CAP);
  if (Array.isArray(r.previousGoals)) m2.previousGoals = r.previousGoals.map((g) => clip(g, 300)).filter(Boolean).slice(-PREVIOUS_GOALS_CAP);
  if (Array.isArray(r.actions)) {
    m2.actions = r.actions.filter((a2) => a2 && typeof a2.label === "string").map((a2) => ({ step: Number(a2.step) || 0, label: clip(a2.label, 120), result: clip(a2.result, 140), ok: a2.ok !== false })).slice(-ACTIONS_CAP);
  }
  m2.updatedAt = Number(r.updatedAt) || now;
  return m2;
}
function setAgentGoal(mem, goal, now = Date.now()) {
  const next = clip(goal, GOAL_CAP);
  if (mem.goal && mem.goal !== next) {
    mem.previousGoals.push(clip(mem.goal, 300));
    if (mem.previousGoals.length > PREVIOUS_GOALS_CAP) mem.previousGoals.splice(0, mem.previousGoals.length - PREVIOUS_GOALS_CAP);
  }
  mem.goal = next;
  mem.updatedAt = now;
}
function recordAgentFile(mem, path2, action, step, now = Date.now()) {
  const p = String(path2 ?? "").trim();
  if (!p) return;
  const idx = mem.files.findIndex((f) => f.path === p);
  if (idx >= 0) {
    mem.files[idx] = { path: p, action, step };
    mem.files.push(mem.files.splice(idx, 1)[0]);
  } else {
    mem.files.push({ path: p, action, step });
    if (mem.files.length > MEMORY_FILES_CAP) mem.files.splice(0, mem.files.length - MEMORY_FILES_CAP);
  }
  mem.updatedAt = now;
}
function agentMemorySection(mem) {
  const lines = [`الهدف الحالي: ${mem.goal || "(غير محدد)"}`];
  if (mem.previousGoals.length) {
    lines.push("طلبات سابقة في هذه الجلسة (قد يكون بعضها غير مكتمل):");
    for (const g of mem.previousGoals.slice(-5)) lines.push(`- ${g}`);
  }
  if (mem.files.length) {
    lines.push("ملفات مسجّلة في هذه المهمة:");
    for (const f of mem.files) lines.push(`- ${f.path} (${f.action === "write" ? "كتابة/إنشاء" : "تعديل"}، خطوة ${f.step})`);
  } else {
    lines.push("لا ملفات مسجّلة بعد في هذه المهمة.");
  }
  return `# STATE MEMORY (ذاكرة الحالة الحية)
${lines.join("\n")}`;
}
function recordAction(mem, step, label, result, ok2 = true, now = Date.now()) {
  const l = clip(label, 120);
  if (!l) return;
  mem.actions.push({ step, label: l, result: clip(result, 140), ok: ok2 });
  if (mem.actions.length > ACTIONS_CAP) mem.actions.splice(0, mem.actions.length - ACTIONS_CAP);
  mem.updatedAt = now;
}
function actionsDigest(mem, max = ACTIONS_CAP) {
  if (!mem.actions.length) return "";
  const rows = mem.actions.slice(-max).map((a2) => `#${a2.step} ${a2.ok ? "" : "✗ "}${a2.label} → ${a2.result || "—"}`);
  return `[ذاكرة العمل — آخر ${rows.length} حركة نُفّذت (الأحدث آخراً)]
${rows.join("\n")}`;
}
const NOTE_KINDS = ["user", "machine", "lesson"];
const NOTE_TEXT_CAP = 500;
const NOTES_CAP = 300;
const JOURNAL_CAP = 100;
const APPS_CAP = 60;
const LONG_TERM_BUDGET = 3500;
const emptyStore = () => ({ v: 1, seq: 0, notes: [], journal: [], apps: {} });
function normalizeStore(raw2) {
  const s = emptyStore();
  if (!raw2 || typeof raw2 !== "object") return s;
  const r = raw2;
  s.seq = Number(r.seq) || 0;
  if (Array.isArray(r.notes)) {
    s.notes = r.notes.filter((n) => n && typeof n.text === "string" && n.text.trim() && NOTE_KINDS.includes(n.kind)).map((n) => ({ id: String(n.id), kind: n.kind, text: clip(n.text, NOTE_TEXT_CAP), pinned: !!n.pinned, ts: Number(n.ts) || 0, uses: Number(n.uses) || 0 })).slice(-NOTES_CAP);
  }
  if (Array.isArray(r.journal)) {
    s.journal = r.journal.filter((j) => j && typeof j.goal === "string").map((j) => ({ ts: Number(j.ts) || 0, goal: clip(j.goal, 200), result: clip(j.result, 300), files: Array.isArray(j.files) ? j.files.map(String).slice(0, 8) : [] })).slice(-JOURNAL_CAP);
  }
  if (r.apps && typeof r.apps === "object") {
    for (const [k, v] of Object.entries(r.apps)) if (k && typeof v === "string" && v) s.apps[k] = v;
  }
  return s;
}
function noteKey(text) {
  return text.toLowerCase().replace(/[\u064B-\u065F\u0670]/g, "").replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
}
function similarity(a2, b) {
  const A2 = new Set(a2.split(" ").filter((w) => w.length > 1));
  const B = new Set(b.split(" ").filter((w) => w.length > 1));
  if (!A2.size || !B.size) return 0;
  let inter = 0;
  for (const w of A2) if (B.has(w)) inter++;
  return inter / (A2.size + B.size - inter);
}
function addNote(store, input, now = Date.now()) {
  const text = clip(input.text, NOTE_TEXT_CAP);
  if (!text) return null;
  const kind = NOTE_KINDS.includes(input.kind) ? input.kind : "lesson";
  const key = noteKey(text);
  const dup = store.notes.find((n) => {
    const nk = noteKey(n.text);
    return nk === key || n.kind === kind && similarity(nk, key) >= 0.8;
  });
  if (dup) {
    dup.text = text;
    dup.kind = kind;
    dup.pinned = dup.pinned || !!input.pinned;
    dup.ts = now;
    return { note: dup, status: "updated" };
  }
  const note = { id: `n${++store.seq}`, kind, text, pinned: !!input.pinned, ts: now, uses: 0 };
  store.notes.push(note);
  if (store.notes.length > NOTES_CAP) {
    const victims = store.notes.filter((n) => !n.pinned && n.id !== note.id).sort((a2, b) => a2.uses - b.uses || a2.ts - b.ts).slice(0, store.notes.length - NOTES_CAP);
    const gone = new Set(victims.map((v) => v.id));
    store.notes = store.notes.filter((n) => !gone.has(n.id));
  }
  return { note, status: "added" };
}
function forgetNotes(store, query) {
  const q = String(query ?? "").trim();
  if (!q) return 0;
  const byId = store.notes.filter((n) => n.id === q);
  if (byId.length) {
    store.notes = store.notes.filter((n) => n.id !== q);
    return byId.length;
  }
  const k = noteKey(q);
  if (k.length < 2) return 0;
  const hit = store.notes.filter((n) => noteKey(n.text).includes(k));
  if (!hit.length) return 0;
  const gone = new Set(hit.map((n) => n.id));
  store.notes = store.notes.filter((n) => !gone.has(n.id));
  return hit.length;
}
function searchNotes(store, query, limit = 15) {
  const words = noteKey(String(query ?? "")).split(" ").filter(Boolean);
  const scored = store.notes.map((n) => {
    const k = noteKey(n.text);
    const score = words.length ? words.reduce((a2, w) => a2 + (k.includes(w) ? 1 : 0), 0) : 1;
    return { n, score };
  }).filter((x) => x.score > 0).sort((a2, b) => b.score - a2.score || b.n.ts - a2.n.ts).slice(0, limit).map((x) => x.n);
  for (const n of scored) n.uses++;
  return scored;
}
function addJournal(store, goal, result, files = [], now = Date.now()) {
  const g = clip(goal, 200);
  if (!g) return;
  store.journal.push({ ts: now, goal: g, result: clip(result, 300), files: files.map(String).slice(0, 8) });
  if (store.journal.length > JOURNAL_CAP) store.journal.splice(0, store.journal.length - JOURNAL_CAP);
}
function setApp(store, name, target) {
  const k = String(name ?? "").trim().toLowerCase();
  const t = String(target ?? "").trim();
  if (!k || !t || k.length > 60) return;
  store.apps[k] = t;
  const keys = Object.keys(store.apps);
  if (keys.length > APPS_CAP) for (const old of keys.slice(0, keys.length - APPS_CAP)) delete store.apps[old];
}
const day = (ts) => new Date(ts).toISOString().slice(0, 10);
function renderLongTerm(store, budget = LONG_TERM_BUDGET) {
  const head = "# LONG-TERM MEMORY (ذاكرة دائمة تبقى بعد إغلاق البرنامج؛ تُدار بأداة memory)";
  if (!store.notes.length && !store.journal.length && !Object.keys(store.apps).length) {
    return `${head}
(فارغة بعد)`;
  }
  const out = [head];
  let used = head.length;
  const push = (line) => {
    if (used + line.length + 1 > budget) return false;
    out.push(line);
    used += line.length + 1;
    return true;
  };
  const label = { user: "المستخدم", machine: "الجهاز", lesson: "درس" };
  const pinned = store.notes.filter((n) => n.pinned).sort((a2, b) => b.ts - a2.ts);
  const recent = store.notes.filter((n) => !n.pinned).sort((a2, b) => b.ts - a2.ts);
  if (pinned.length) {
    push("## ثوابت (لا تُنسى)");
    for (const n of pinned) if (!push(`- [${n.id}|${label[n.kind]}] ${n.text}`)) break;
  }
  if (recent.length) {
    push("## ملاحظات");
    for (const n of recent) if (!push(`- [${n.id}|${label[n.kind]}] ${n.text}`)) break;
  }
  const apps = Object.entries(store.apps).slice(-15);
  if (apps.length) {
    push("## تطبيقات تعرف مساراتها");
    for (const [k, v] of apps) if (!push(`- ${k} → ${v}`)) break;
  }
  if (store.journal.length) {
    push("## آخر المهام المنجزة (الأحدث آخراً)");
    for (const j of store.journal.slice(-6)) if (!push(`- ${day(j.ts)}: ${j.goal} → ${j.result || "تم"}`)) break;
  }
  return out.join("\n");
}
class Session {
  running = false;
  abort = null;
  pending = [];
  asks = /* @__PURE__ */ new Map();
  children = /* @__PURE__ */ new Set();
  childAbortHandlers = /* @__PURE__ */ new Map();
  project = null;
  id;
  projectId;
  title;
  messages;
  plan;
  model;
  resumable;
  updatedAt;
  cumulativeSteps;
  mode;
  memory;
  cost;
  constructor(id, projectId, title, messages = [], plan = [], model = null, resumable = false, updatedAt = Date.now(), cumulativeSteps = 0, mode = "studio", memory = null, cost = 0) {
    this.id = id;
    this.projectId = projectId;
    this.title = title;
    this.messages = messages;
    this.plan = plan;
    this.model = model;
    this.resumable = resumable;
    this.updatedAt = updatedAt;
    this.cumulativeSteps = cumulativeSteps;
    this.mode = mode;
    this.memory = memory;
    this.cost = cost;
    if (projectId) this.project = getProject(projectId) ?? null;
  }
  meta() {
    return { id: this.id, projectId: this.projectId, title: this.title, updatedAt: this.updatedAt, resumable: this.resumable, plan: this.plan, model: this.model, cumulativeSteps: this.cumulativeSteps, mode: this.mode, memory: this.memory, cost: this.cost };
  }
  info() {
    return { id: this.id, projectId: this.projectId, title: this.title, updatedAt: this.updatedAt, running: this.running, mode: this.mode };
  }
  save() {
    this.updatedAt = Date.now();
    db().put("sessions", this.id, this.meta());
  }
  linkChild() {
    const c = new AbortController();
    const onAbort = () => c.abort();
    if (this.abort?.signal.aborted) c.abort();
    else if (this.abort) {
      this.abort.signal.addEventListener("abort", onAbort, { once: true });
      this.childAbortHandlers.set(c, onAbort);
    }
    this.children.add(c);
    return c;
  }
  unlinkChild(c) {
    const onAbort = this.childAbortHandlers.get(c);
    if (onAbort) this.abort?.signal.removeEventListener("abort", onAbort);
    this.childAbortHandlers.delete(c);
    this.children.delete(c);
  }
  abortAll() {
    for (const c of [...this.children]) {
      try {
        c.abort();
      } catch {
      }
    }
    this.children.clear();
    this.childAbortHandlers.clear();
    this.abort?.abort();
  }
}
const live = /* @__PURE__ */ new Map();
const LIVE_CAP = 8;
function remember(s) {
  live.set(s.id, s);
  if (live.size <= LIVE_CAP) return;
  for (const [id, x] of [...live].sort((a2, b) => a2[1].updatedAt - b[1].updatedAt)) {
    if (id === s.id || x.running) continue;
    live.delete(id);
    break;
  }
}
const DEFAULT_TITLES = /* @__PURE__ */ new Set(["محادثة جديدة", "إيجنت الكمبيوتر", "وكيل المتصفح"]);
function isDefaultSessionTitle(title) {
  return DEFAULT_TITLES.has(title);
}
function createSession(mode = "studio") {
  const s = new Session(uid("ses_"), null, mode === "agent" ? "إيجنت الكمبيوتر" : "محادثة جديدة");
  s.mode = mode;
  remember(s);
  s.save();
  return s;
}
function getSession(id) {
  const hit = live.get(id);
  if (hit) return hit;
  const m2 = db().get("sessions", id);
  if (!m2) return void 0;
  const s = new Session(m2.id, m2.projectId, m2.title, db().msgs(id), Array.isArray(m2.plan) ? m2.plan : [], m2.model ?? null, m2.resumable, m2.updatedAt, m2.cumulativeSteps ?? 0, m2.mode ?? "studio", normalizeMemory(m2.memory), m2.cost ?? 0);
  remember(s);
  return s;
}
function openOrCreate(mode = "studio") {
  const all = listSessions();
  const m2 = mode === "agent" ? all.find((x) => x.mode === "agent") : all.find((x) => x.mode !== "agent" && (x.projectId || !isDefaultSessionTitle(x.title)));
  if (m2) {
    const s = getSession(m2.id);
    if (s) return s;
  }
  return createSession(mode);
}
function pruneEmptySessions(keepRecent = 5) {
  const metas = db().all("sessions").sort((a2, b) => b.updatedAt - a2.updatedAt);
  let removed = 0;
  for (const m2 of metas.slice(keepRecent)) {
    if (m2.projectId || !isDefaultSessionTitle(m2.title) || live.has(m2.id)) continue;
    db().msgDelete(m2.id);
    db().del("sessions", m2.id);
    removed++;
  }
  return removed;
}
function deleteAllSessions() {
  let removed = 0;
  for (const m2 of db().all("sessions")) {
    const s = live.get(m2.id);
    if (s?.running) continue;
    db().msgDelete(m2.id);
    db().del("sessions", m2.id);
    if (s) live.delete(m2.id);
    removed++;
  }
  return removed;
}
function deleteSessionsForProject(projectId) {
  let removed = 0;
  for (const m2 of db().all("sessions")) {
    if (m2.projectId !== projectId) continue;
    const s = live.get(m2.id);
    if (s?.running) continue;
    db().msgDelete(m2.id);
    db().del("sessions", m2.id);
    if (s) live.delete(m2.id);
    removed++;
  }
  return removed;
}
const listSessions = () => db().all("sessions").sort((a2, b) => b.updatedAt - a2.updatedAt).map((m2) => ({ id: m2.id, projectId: m2.projectId, title: m2.title, updatedAt: m2.updatedAt, running: live.get(m2.id)?.running ?? false, mode: m2.mode ?? "studio" }));
function latestSessionForProject(projectId) {
  const m2 = db().all("sessions").filter((x) => x.projectId === projectId).sort((a2, b) => b.updatedAt - a2.updatedAt)[0];
  return m2 ? getSession(m2.id) : void 0;
}
const allLive = () => [...live.values()];
const MIN_SIZE = 20;
const num = (n) => typeof n === "number" && Number.isFinite(n);
function isBounds(b) {
  if (!b || typeof b !== "object") return false;
  const r = b;
  return num(r.x) && num(r.y) && num(r.width) && num(r.height);
}
function clampToContent(raw2, contentW, contentH) {
  if (!isBounds(raw2)) return { bounds: null, reason: "invalid" };
  if (!num(contentW) || !num(contentH) || contentW <= 0 || contentH <= 0) return { bounds: null, reason: "offscreen" };
  const x = Math.max(0, Math.min(Math.round(raw2.x), contentW));
  const y = Math.max(0, Math.min(Math.round(raw2.y), contentH));
  const width = Math.max(0, Math.min(Math.round(raw2.width), contentW - x));
  const height = Math.max(0, Math.min(Math.round(raw2.height), contentH - y));
  if (width < MIN_SIZE || height < MIN_SIZE) return { bounds: null, reason: "degenerate" };
  return { bounds: { x, y, width, height }, reason: "ok" };
}
function sameBounds(a2, b) {
  if (a2 === b) return true;
  if (!a2 || !b) return false;
  return a2.x === b.x && a2.y === b.y && a2.width === b.width && a2.height === b.height;
}
class BoundsSync {
  seq = -1;
  epoch = 0;
  area = { x: 0, y: 0, width: 0, height: 0 };
  accept(raw2, seq2, epoch) {
    if (epoch !== void 0 && epoch !== this.epoch) return null;
    if (num(seq2)) {
      if (seq2 <= this.seq) return null;
      this.seq = seq2;
    }
    if (!isBounds(raw2)) return null;
    this.area = { x: raw2.x, y: raw2.y, width: raw2.width, height: raw2.height };
    return this.area;
  }
  current() {
    return this.area;
  }
  reset(epoch = this.epoch) {
    this.epoch = epoch;
    this.seq = -1;
    this.area = { x: 0, y: 0, width: 0, height: 0 };
  }
}
const LOGIN_PARTITION = "persist:nt-preview";
const LOGIN_KEEP_SEC = 31536e3;
const FLUSH_MS = 15e3;
function shouldHardenCookie(c, removed) {
  if (c.expirationDate && !c.session) return false;
  return true;
}
function hardenedCookieDetails(c, nowSec = Date.now() / 1e3) {
  const bare = c.domain.replace(/^\./, "");
  return {
    url: `${c.secure ? "https" : "http"}://${bare}${c.path}`,
    name: c.name,
    value: c.value,
    domain: c.hostOnly ? void 0 : c.domain,
    path: c.path,
    secure: !!c.secure,
    httpOnly: !!c.httpOnly,
    sameSite: c.sameSite ?? "lax",
    expirationDate: nowSec + LOGIN_KEEP_SEC
  };
}
const bound = /* @__PURE__ */ new WeakMap();
async function hardenOne(ses, cookie, removed) {
  try {
    if (removed || !cookie.domain || !cookie.name) return;
    const c = {
      name: cookie.name,
      value: cookie.value ?? "",
      domain: cookie.domain,
      path: cookie.path || "/",
      secure: cookie.secure,
      httpOnly: cookie.httpOnly,
      hostOnly: cookie.hostOnly,
      sameSite: cookie.sameSite,
      session: cookie.session,
      expirationDate: cookie.expirationDate
    };
    if (!shouldHardenCookie(c, false)) return;
    const d = hardenedCookieDetails(c);
    await ses.cookies.set({
      url: d.url,
      name: d.name,
      value: d.value,
      domain: d.domain,
      path: d.path,
      secure: d.secure,
      httpOnly: d.httpOnly,
      sameSite: d.sameSite,
      expirationDate: d.expirationDate
    });
  } catch {
  }
}
function hardenPreviewLogins(wc) {
  try {
    const ses = wc.session;
    if (bound.has(ses)) return;
    try {
      const ua = ses.getUserAgent();
      const clean = ua.replace(/\s(Electron|agent-desktop)\/\S+/g, "");
      if (clean !== ua) ses.setUserAgent(clean);
    } catch (e) {
      log.warn("تعذّر تنظيف UA للمعاينة", String(e));
    }
    const handler = (_e, c, _cause, removed) => {
      void hardenOne(ses, c, removed);
    };
    ses.cookies.on("changed", handler);
    const timer2 = setInterval(() => {
      void ses.cookies.flushStore().catch(() => {
      });
    }, FLUSH_MS);
    timer2.unref?.();
    bound.set(ses, { handler, timer: timer2 });
  } catch (e) {
    log.warn("تعذّر تثبيت دخول المعاينة", String(e));
  }
}
function releasePreviewLogins() {
  try {
    const ses = electron.session.fromPartition(LOGIN_PARTITION);
    const b = bound.get(ses);
    if (!b) return;
    try {
      ses.cookies.removeListener("changed", b.handler);
    } catch {
    }
    clearInterval(b.timer);
    bound.delete(ses);
  } catch {
  }
}
async function flushPreviewCookies() {
  try {
    await electron.session.fromPartition(LOGIN_PARTITION).cookies.flushStore();
  } catch {
  }
}
const DEVICE_W = { mobile: 390, tablet: 820, desktop: 1e5 };
const LEVELS = ["debug", "info", "warn", "error"];
const deadLogged = /* @__PURE__ */ new WeakSet();
const SETTLE_QUIET_MS = 90;
const SETTLE_MAX_MS = 4e3;
const KEYMAP = {
  ArrowUp: "Up",
  ArrowDown: "Down",
  ArrowLeft: "Left",
  ArrowRight: "Right",
  Esc: "Escape",
  Return: "Enter",
  " ": "Space",
  Space: "Space"
};
function watchWinResize(win2, fn) {
  const bind = () => {
    win2.on("resize", fn);
    win2.on("maximize", fn);
    win2.on("unmaximize", fn);
    win2.on("restore", fn);
    win2.on("enter-full-screen", fn);
    win2.on("leave-full-screen", fn);
  };
  const unbind = () => {
    if (win2.isDestroyed()) return;
    win2.removeListener("resize", fn);
    win2.removeListener("maximize", fn);
    win2.removeListener("unmaximize", fn);
    win2.removeListener("restore", fn);
    win2.removeListener("enter-full-screen", fn);
    win2.removeListener("leave-full-screen", fn);
  };
  bind();
  return unbind;
}
class PreviewManager {
  win = null;
  view = null;
  popup = null;
  bounds = new BoundsSync();
  applied = null;
  shown = false;
  suppressed = false;
  logs = [];
  net = [];
  lastActivity = 0;
  ownerSessionId = null;
  state = { url: "", title: "", loading: false, device: "desktop", open: false, errors: 0, boundsEpoch: 0 };
  onWinResize = () => this.layout();
  unwatch = null;
  unwatchNavigation = null;
  attach(win2) {
    if (this.win === win2) return;
    this.detach();
    this.win = win2;
    this.unwatch = watchWinResize(win2, this.onWinResize);
    const onNavigation = (details) => {
      if (!details.isMainFrame || details.isSameDocument) return;
      this.state.boundsEpoch++;
      this.bounds.reset(this.state.boundsEpoch);
      this.layout();
      this.push();
    };
    win2.webContents.on("did-start-navigation", onNavigation);
    this.unwatchNavigation = () => {
      if (!win2.isDestroyed() && !win2.webContents.isDestroyed()) {
        win2.webContents.removeListener("did-start-navigation", onNavigation);
      }
    };
  }
  detach() {
    this.unwatch?.();
    this.unwatch = null;
    this.unwatchNavigation?.();
    this.unwatchNavigation = null;
    this.destroyView();
    this.win = null;
    this.bounds.reset();
    this.ownerSessionId = null;
    this.state = { ...this.state, open: false, url: "", title: "", loading: false, errors: 0 };
  }
  conflictFor(sessionId) {
    const owner = this.ownerSessionId;
    if (!owner || owner === sessionId || getSession(owner)?.running !== true) return null;
    return "المعاينة تعمل الآن لجلسة أخرى؛ انتظر انتهاءها قبل استخدامها.";
  }
  claim(sessionId) {
    const conflict = this.conflictFor(sessionId);
    if (conflict) return conflict;
    this.ownerSessionId = sessionId;
    return null;
  }
  get sessionId() {
    return this.ownerSessionId;
  }
  hosts(wc) {
    try {
      const v = this.view;
      return !!v && !v.webContents.isDestroyed() && v.webContents === wc;
    } catch {
      return false;
    }
  }
  destroyView() {
    const v = this.view;
    if (!v) {
      this.closePopup();
      return;
    }
    releasePreviewLogins();
    this.view = null;
    this.applied = null;
    this.shown = false;
    this.closePopup();
    try {
      if (this.win && !this.win.isDestroyed()) this.win.contentView.removeChildView(v);
      if (!v.webContents.isDestroyed()) v.webContents.close();
    } catch (e) {
      log.warn("تعذّر إغلاق طبقة المعاينة", String(e));
    }
  }
  mainWc() {
    try {
      const v = this.view;
      if (!v) return null;
      const wc = v.webContents;
      if (!wc || wc.isDestroyed()) {
        if (!deadLogged.has(v)) {
          deadLogged.add(v);
          log.warn(`طبقة معاينة بلا WebContents حي (view موجود، webContents=${wc ? "مدمّر" : "معدوم"}) — ستُعاد الإنشاء عند الحاجة`);
        }
        return null;
      }
      return wc;
    } catch {
      return null;
    }
  }
  activeWc() {
    try {
      const p = this.popup;
      if (p && !p.isDestroyed() && p.webContents && !p.webContents.isDestroyed()) return p.webContents;
      if (p && p.isDestroyed()) this.popup = null;
    } catch {
      this.popup = null;
    }
    return this.mainWc();
  }
  hasPopup() {
    try {
      return !!this.popup && !this.popup.isDestroyed();
    } catch {
      return false;
    }
  }
  closePopup() {
    try {
      const p = this.popup;
      this.popup = null;
      if (p && !p.isDestroyed()) p.close();
    } catch {
      this.popup = null;
    }
  }
  trackPopup(child) {
    try {
      if (this.popup && !this.popup.isDestroyed() && this.popup !== child) {
        try {
          this.popup.close();
        } catch {
        }
      }
      this.popup = child;
      this.touch();
      child.setMenuBarVisibility(false);
      try {
        child.setAlwaysOnTop(false);
      } catch {
      }
      try {
        child.webContents.setWindowOpenHandler(({ url: url2 }) => {
          try {
            if (url2 && url2 !== "about:blank" && /^https?:\/\//i.test(url2)) void child.webContents.loadURL(url2);
          } catch {
          }
          return { action: "deny" };
        });
      } catch {
      }
      child.on("closed", () => {
        if (this.popup === child) this.popup = null;
        this.touch();
        try {
          if (this.win && !this.win.isDestroyed()) this.win.focus();
        } catch {
        }
        this.push();
      });
      child.webContents.on("did-start-loading", () => this.touch());
      child.webContents.on("did-stop-loading", () => this.touch());
    } catch (e) {
      log.warn("تعذّر تتبّع نافذة الدخول", String(e));
    }
  }
  popupOptions(features) {
    let w = 500, h = 650;
    try {
      const mW = /width=(\d+)/i.exec(features);
      const mH = /height=(\d+)/i.exec(features);
      if (mW) w = Math.min(Math.max(parseInt(mW[1], 10), 360), 900);
      if (mH) h = Math.min(Math.max(parseInt(mH[1], 10), 400), 1e3);
    } catch {
    }
    let x;
    let y;
    try {
      if (this.win && !this.win.isDestroyed()) {
        const [wx, wy] = this.win.getPosition();
        const [ww, wh] = this.win.getSize();
        x = Math.round(wx + Math.max(0, (ww - w) / 2));
        y = Math.round(wy + Math.max(0, (wh - h) / 2));
      }
    } catch {
    }
    const opts = {
      width: w,
      height: h,
      show: true,
      autoHideMenuBar: true,
      resizable: true,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      alwaysOnTop: false,
      backgroundColor: "#ffffff",
      title: "تسجيل الدخول",
      webPreferences: { partition: LOGIN_PARTITION, sandbox: true, contextIsolation: true, nodeIntegration: false }
    };
    if (x !== void 0 && y !== void 0) {
      opts.x = x;
      opts.y = y;
    }
    try {
      if (this.win && !this.win.isDestroyed()) opts.parent = this.win;
    } catch {
    }
    return opts;
  }
  isOpen() {
    try {
      return !!this.view && !this.view.webContents.isDestroyed() && this.state.open;
    } catch {
      return false;
    }
  }
  push() {
    const payload = { ...this.state, ownerSessionId: this.ownerSessionId };
    send("preview:state", payload);
    const wc = this.mainWc();
    if (!wc) return;
    try {
      wc.send("preview:state", payload);
    } catch {
    }
  }
  touch() {
    this.lastActivity = Date.now();
  }
  ensureView() {
    try {
      if (this.view && !this.view.webContents.isDestroyed()) return this.view;
    } catch {
    }
    try {
      const old = this.view;
      this.view = null;
      if (old && this.win && !this.win.isDestroyed()) {
        try {
          this.win.contentView.removeChildView(old);
        } catch {
        }
      }
    } catch {
    }
    if (!this.win || this.win.isDestroyed()) throw new Error("النافذة غير جاهزة");
    const v = new electron.WebContentsView({
      webPreferences: {
        preload: path.join(__dirname, "../preload/index.js"),
        partition: "persist:nt-preview",
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        backgroundThrottling: false
      }
    });
    v.setBackgroundColor("#ffffff");
    this.win.contentView.addChildView(v);
    this.touch();
    const wc = v.webContents;
    wc.setWindowOpenHandler(({ url: url2, features }) => {
      try {
        const allowed = url2 === "about:blank" || /^https?:\/\//i.test(url2);
        if (!allowed) return { action: "deny" };
        return { action: "allow", overrideBrowserWindowOptions: this.popupOptions(features ?? "") };
      } catch {
        return { action: "deny" };
      }
    });
    try {
      wc.on("did-create-window", (child) => {
        try {
          if (child && !child.isDestroyed()) this.trackPopup(child);
        } catch {
        }
      });
    } catch {
    }
    wc.on("console-message", (...args) => {
      const d = args[0];
      let level, text, source;
      if (d && typeof d === "object" && "message" in d) {
        level = d.level;
        text = d.message;
        source = `${d.sourceId ?? ""}:${d.lineNumber ?? ""}`;
      } else {
        level = LEVELS[Math.max(0, Math.min(3, Number(args[1])))] ?? "log";
        text = String(args[2]);
        source = `${args[4] ?? ""}:${args[3] ?? ""}`;
      }
      const lv = level === "warning" ? "warn" : level;
      this.logs.push({ level: lv, text: String(text).slice(0, 600), source });
      if (this.logs.length > 300) this.logs.shift();
      if (lv === "error") {
        this.state.errors++;
        this.push();
      }
    });
    wc.on("did-start-navigation", (_e, _url, _isInPlace, isMain) => {
      this.touch();
      if (isMain) {
        this.logs = [];
        this.net = [];
        this.state.errors = 0;
      }
    });
    wc.on("did-start-loading", () => {
      this.touch();
      this.state.loading = true;
      this.push();
    });
    wc.on("did-stop-loading", () => {
      this.touch();
      this.state.loading = false;
      try {
        if (!wc.isDestroyed()) {
          this.state.url = wc.getURL();
          this.state.title = wc.getTitle();
        }
      } catch {
      }
      this.push();
    });
    wc.on("did-navigate-in-page", () => {
      this.touch();
      try {
        if (!wc.isDestroyed()) this.state.url = wc.getURL();
      } catch {
      }
      this.push();
    });
    wc.on("page-title-updated", (_e, t) => (this.state.title = t, this.push()));
    wc.on("render-process-gone", (_e, d) => {
      this.destroyView();
      log.warn("انهارت عملية المعاينة", d.reason);
    });
    const ses = wc.session;
    ses.webRequest.onCompleted((d) => {
      this.touch();
      if (d.webContentsId === wc.id && d.statusCode >= 400) this.pushNet(`${d.statusCode} ${d.method} ${d.url}`);
    });
    ses.webRequest.onErrorOccurred((d) => {
      this.touch();
      if (d.webContentsId === wc.id && d.error !== "net::ERR_ABORTED") this.pushNet(`${d.error} ${d.method} ${d.url}`);
    });
    hardenPreviewLogins(wc);
    this.view = v;
    this.layout();
    return v;
  }
  pushNet(s) {
    this.net.push(s);
    if (this.net.length > 100) this.net.shift();
    this.state.errors++;
    this.push();
  }
  get wc() {
    return this.activeWc();
  }
  setBounds(b) {
    if (b?.boundsEpoch !== this.state.boundsEpoch) return;
    const f = this.zoomFactor();
    const scaled = f === 1 ? b : { ...b, x: b.x * f, y: b.y * f, width: b.width * f, height: b.height * f };
    if (!this.bounds.accept(scaled, b.seq, b.boundsEpoch)) return;
    this.layout();
  }
  zoomFactor() {
    try {
      const wc = this.win && !this.win.isDestroyed() ? this.win.webContents : null;
      return wc && !wc.isDestroyed() ? wc.getZoomFactor() : 1;
    } catch {
      return 1;
    }
  }
  setSuppressed(v) {
    this.suppressed = v;
    this.layout();
  }
  setDevice(d) {
    this.state.device = d;
    this.layout();
    this.push();
  }
  layout() {
    let v = null;
    try {
      v = this.view;
      if (!v || v.webContents.isDestroyed()) return;
    } catch {
      return;
    }
    let win2 = null;
    try {
      win2 = this.win;
      if (!win2 || win2.isDestroyed()) return v.setVisible(false);
    } catch {
      return;
    }
    let cw = 0, ch = 0;
    try {
      ;
      [cw, ch] = win2.getContentSize();
    } catch {
      return;
    }
    const r = clampToContent(this.bounds.current(), cw, ch);
    const show = this.state.open && !this.suppressed && r.bounds !== null;
    if (!show) {
      if (this.shown) {
        this.shown = false;
        this.applied = null;
        try {
          v.setVisible(false);
        } catch {
        }
      }
      return;
    }
    const width = Math.round(Math.min(DEVICE_W[this.state.device], r.bounds.width));
    const next = {
      x: Math.round(r.bounds.x + (r.bounds.width - width) / 2),
      y: r.bounds.y,
      width,
      height: r.bounds.height
    };
    if (sameBounds(this.applied, next)) {
      if (!this.shown) {
        this.shown = true;
        try {
          v.setVisible(true);
        } catch {
        }
      }
      return;
    }
    this.applied = next;
    this.shown = true;
    try {
      v.setVisible(true);
      v.setBounds(next);
    } catch {
    }
  }
  async load(url2, timeoutMs = 25e3, signal) {
    if (signal?.aborted) return { ok: false, message: "أُلغي فتح المعاينة: أوقفتَ العملية قبل أن يبدأ التحميل." };
    this.closePopup();
    const v = this.ensureView();
    this.state.open = true;
    this.layout();
    send("ui:focus", "preview");
    const wc = v.webContents;
    this.touch();
    const r = await new Promise((resolve) => {
      let done = false;
      const onAbort = () => {
        try {
          if (!wc.isDestroyed()) wc.stop();
        } catch {
        }
        fin({ ok: false, message: "أُلغي تحميل المعاينة: أوقفتَ العملية أثناء التحميل." });
      };
      const fin = (r2) => {
        if (done) return;
        done = true;
        clearTimeout(timer2);
        try {
          wc.removeListener("did-finish-load", onFinish);
          wc.removeListener("did-fail-load", onFail);
        } catch {
        }
        signal?.removeEventListener("abort", onAbort);
        resolve(r2);
      };
      const onFinish = () => fin({ ok: true, message: "تم التحميل" });
      const onFail = (_e, code, desc, _u, isMain) => {
        if (isMain && code !== -3) fin({ ok: false, message: `${desc} (${code})` });
      };
      const timer2 = setTimeout(() => {
        let loading = false;
        try {
          loading = !wc.isDestroyed() && wc.isLoading();
        } catch {
          loading = false;
        }
        fin({ ok: !loading, message: "انتهت مهلة التحميل" });
      }, timeoutMs);
      wc.on("did-finish-load", onFinish);
      wc.on("did-fail-load", onFail);
      signal?.addEventListener("abort", onAbort, { once: true });
      wc.loadURL(url2).catch(() => {
      });
    });
    if (r.ok && !signal?.aborted) await this.settle(signal);
    return r;
  }
  async settle(signal, maxMs = SETTLE_MAX_MS) {
    const end = Date.now() + Math.min(Math.max(maxMs, 500), SETTLE_MAX_MS);
    while (Date.now() < end) {
      if (signal?.aborted) {
        try {
          this.activeWc()?.stop();
        } catch {
        }
        return;
      }
      const wc = this.activeWc();
      if (!wc) return;
      let loading = false;
      try {
        loading = wc.isLoading();
      } catch {
        return;
      }
      const quiet = Date.now() - this.lastActivity >= SETTLE_QUIET_MS;
      if (quiet && !loading) {
        const drawn = await wc.executeJavaScript(
          "new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))",
          true
        ).catch(() => false);
        if (drawn) return;
      }
      await sleep(40, signal).catch(() => void 0);
    }
  }
  async reloadAndSettle(signal) {
    const wc = this.activeWc();
    if (!wc) return;
    try {
      if (wc.isDestroyed()) return;
    } catch {
      return;
    }
    this.touch();
    try {
      wc.reloadIgnoringCache();
    } catch {
      return;
    }
    await this.settle(signal);
  }
  reload() {
    this.touch();
    try {
      const wc = this.activeWc();
      if (wc && !wc.isDestroyed()) wc.reload();
    } catch {
    }
  }
  close() {
    this.destroyView();
    this.ownerSessionId = null;
    this.state = { ...this.state, open: false, url: "", title: "", loading: false, errors: 0 };
    this.push();
  }
  external() {
    if (this.state.url) return openExternalUrl(this.state.url);
    return Promise.resolve("لا توجد صفحة معاينة مفتوحة");
  }
  getLogs(clear = false) {
    const r = { console: [...this.logs], network: [...this.net] };
    if (clear) {
      this.logs = [];
      this.net = [];
      this.state.errors = 0;
      this.push();
    }
    return r;
  }
  exec(code) {
    const wc = this.activeWc();
    if (!wc) {
      throw new Error(
        this.hasPopup() ? "نافذة الدخول مفتوحة لكنها غير جاهزة بعد — انتظر لحظة ثم أعد المحاولة." : "المعاينة غير مفتوحة"
      );
    }
    try {
      if (wc.isDestroyed()) throw new Error("المعاينة غير مفتوحة");
    } catch (e) {
      if (e.message === "المعاينة غير مفتوحة") throw e;
      throw new Error("المعاينة غير مفتوحة");
    }
    return wc.executeJavaScript(code, true);
  }
  async screenshot() {
    const wc = this.activeWc();
    if (!wc) throw new Error("المعاينة غير مفتوحة");
    try {
      if (wc.isDestroyed()) throw new Error("المعاينة غير مفتوحة");
    } catch {
      throw new Error("المعاينة غير مفتوحة");
    }
    let img = await wc.capturePage();
    let { width, height } = img.getSize();
    if (!width || !height) {
      const win2 = this.win;
      const cw = win2 && !win2.isDestroyed() ? win2.getContentSize() : [0, 0];
      throw new Error(
        `اللقطة فارغة: المعاينة غير مرئية${this.suppressed ? " (نافذة حوار مفتوحة)" : ""}. مساحة العرض ${Math.round(cw[0])}×${Math.round(cw[1])} والحاوية المطلوبة ${this.bounds.current().width}×${this.bounds.current().height}.`
      );
    }
    if (width > 1280) {
      img = img.resize({ width: 1280 });
      ({ width, height } = img.getSize());
    }
    return { mediaType: "image/jpeg", data: img.toJPEG(72).toString("base64"), width, height };
  }
  click(x, y, double = false) {
    const wc = this.activeWc();
    if (!wc) throw new Error("المعاينة غير مفتوحة");
    try {
      if (wc.isDestroyed()) throw new Error("المعاينة غير مفتوحة");
      wc.sendInputEvent({ type: "mouseMove", x, y });
      for (let n = 1; n <= (double ? 2 : 1); n++) {
        wc.sendInputEvent({ type: "mouseDown", x, y, button: "left", clickCount: n });
        wc.sendInputEvent({ type: "mouseUp", x, y, button: "left", clickCount: n });
      }
    } catch (e) {
      if (e.message === "المعاينة غير مفتوحة") throw e;
      throw new Error("المعاينة غير مفتوحة");
    }
  }
  async key(key, holdMs = 0) {
    const wc = this.activeWc();
    if (!wc) throw new Error("المعاينة غير مفتوحة");
    try {
      if (wc.isDestroyed()) throw new Error("المعاينة غير مفتوحة");
      const code = KEYMAP[key] ?? key;
      wc.sendInputEvent({ type: "keyDown", keyCode: code });
      if (key.length === 1 || key === "Space") wc.sendInputEvent({ type: "char", keyCode: key === "Space" ? " " : key });
      if (holdMs > 0) await sleep(Math.min(holdMs, 5e3));
      if (!wc.isDestroyed()) wc.sendInputEvent({ type: "keyUp", keyCode: code });
    } catch (e) {
      if (e.message === "المعاينة غير مفتوحة") throw e;
      throw new Error("المعاينة غير مفتوحة");
    }
  }
  async insertText(text) {
    try {
      const wc = this.activeWc();
      if (wc && !wc.isDestroyed()) await wc.insertText(text);
    } catch {
    }
  }
}
const preview = new PreviewManager();
function probe(port, host) {
  return new Promise((res) => {
    const done = (ok2) => {
      if (ok2) return res(true);
      const s = https.request({ host, port, path: "/", method: "GET", timeout: 1500, rejectUnauthorized: false }, (resp) => {
        resp.resume();
        res(true);
      });
      s.on("error", () => res(false));
      s.on("timeout", () => {
        s.destroy();
        res(false);
      });
      s.end();
    };
    const r = http.request({ host, port, path: "/", method: "GET", timeout: 1500 }, (resp) => {
      resp.resume();
      done(true);
    });
    r.on("error", () => done(false));
    r.on("timeout", () => {
      r.destroy();
      done(false);
    });
    r.end();
  });
}
async function waitForPort(port, timeoutMs, signal) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (signal.aborted) throw abortError();
    if (await probe(port, "127.0.0.1") || await probe(port, "::1")) return true;
    await sleep(500, signal);
  }
  return false;
}
const SNAPSHOT_JS = `(() => {
  const vis = (e) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; };
  const sel = 'a[href],button,input,select,textarea,summary,[role=button],[role=link],[role=tab],[role=checkbox],[onclick],[tabindex]:not([tabindex="-1"]),canvas,[contenteditable=true]';
  document.querySelectorAll('[data-nt-ref]').forEach((e) => e.removeAttribute('data-nt-ref'));
  const items = []; let n = 0;
  for (const e of document.querySelectorAll(sel)) {
    if (items.length >= 80) break; if (!vis(e)) continue;
    const ref = ++n; e.setAttribute('data-nt-ref', String(ref));
    const r = e.getBoundingClientRect(); const tag = e.tagName.toLowerCase();
    const label = String(e.getAttribute('aria-label') || e.innerText || e.value || e.placeholder || e.alt || e.title || '').trim().replace(/\\s+/g, ' ').slice(0, 60);
    const x = [];
    if (tag === 'input') x.push('type=' + (e.type || 'text'));
    if (e.name) x.push('name=' + e.name); if (e.id) x.push('#' + e.id);
    if (e.getAttribute('href')) x.push('→' + e.getAttribute('href').slice(0, 60));
    if (e.disabled) x.push('معطّل'); if (e.checked) x.push('محدد');
    if (tag === 'input' || tag === 'textarea') x.push('قيمة="' + String(e.value).slice(0, 30) + '"');
    items.push('[' + ref + '] ' + tag + ' «' + label + '» ' + x.join(' ') + ' @' + Math.round(r.left) + ',' + Math.round(r.top) + ' ' + Math.round(r.width) + '×' + Math.round(r.height));
  }
  const heads = [...document.querySelectorAll('h1,h2,h3')].filter(vis).slice(0, 25).map((h) => h.tagName.toLowerCase() + ': ' + h.innerText.trim().slice(0, 80));
  const text = (document.body ? document.body.innerText : '').replace(/\\n{3,}/g, '\\n\\n').trim().slice(0, 1800);
  return 'العنوان: ' + document.title + '\\nالرابط: ' + location.href + '\\nالنافذة: ' + innerWidth + '×' + innerHeight + ' | التمرير: ' + Math.round(scrollY) + '/' + Math.max(0, document.documentElement.scrollHeight - innerHeight) +
    '\\n\\nالعناوين:\\n' + (heads.join('\\n') || '(لا شيء)') + '\\n\\nالعناصر التفاعلية (ref):\\n' + (items.join('\\n') || '(لا شيء)') + '\\n\\nالنص المرئي:\\n' + text;
})()`;
const AUDIT_JS = `(async () => {
  const out = [];
  const broken = [...document.images].filter((i) => i.complete && i.naturalWidth === 0).map((i) => i.currentSrc || i.src);
  if (broken.length) out.push('✗ صور مفقودة (' + broken.length + '): ' + broken.slice(0, 6).join(' , '));
  const noAlt = [...document.images].filter((i) => !i.hasAttribute('alt')).length; if (noAlt) out.push('△ صور بلا alt: ' + noAlt);
  const ox = document.documentElement.scrollWidth - innerWidth; if (ox > 2) out.push('✗ تمرير أفقي غير مقصود: المحتوى أعرض من النافذة بـ ' + ox + 'px (' + [...document.querySelectorAll('body *')].filter((e) => e.getBoundingClientRect().right > innerWidth + 2).slice(0, 4).map((e) => e.tagName.toLowerCase() + (e.className && typeof e.className === 'string' ? '.' + e.className.split(' ')[0] : '')).join(', ') + ')');
  if (!document.title) out.push('△ الصفحة بلا عنوان <title>');
  if (!document.querySelector('meta[name=viewport]')) out.push('△ لا يوجد meta viewport');
  try { await document.fonts.ready; const bad = [...document.fonts].filter((f) => f.status === 'error').map((f) => f.family); if (bad.length) out.push('✗ خطوط فشل تحميلها: ' + bad.join(', ')); } catch (e) {}
  const empty = [...document.querySelectorAll('a')].filter((a) => !(a.innerText || a.getAttribute('aria-label') || '').trim() && !a.querySelector('img,svg')).length; if (empty) out.push('△ روابط بلا نص: ' + empty);
  const hrefs = [...new Set([...document.querySelectorAll('a[href]')].map((a) => a.href).filter((h) => h.startsWith(location.origin) && !h.includes('#')))].slice(0, 10);
  const dead = [];
  const checkOne = async (h) => {
    try {
      let r = await fetch(h, { method: 'HEAD', signal: AbortSignal.timeout(4000) });
      if (r.status === 405 || r.status === 501) r = await fetch(h, { method: 'GET', headers: { Range: 'bytes=0-0' }, signal: AbortSignal.timeout(4000) });
      if (r.status >= 400) dead.push(r.status + ' ' + h);
    } catch (e) { dead.push('ERR ' + h); }
  };
  for (let k = 0; k < hrefs.length; k += 6) await Promise.all(hrefs.slice(k, k + 6).map(checkOne));
  if (dead.length) out.push('✗ روابط مكسورة: ' + dead.join(' , '));
  const small = [...document.querySelectorAll('button,a,input,select')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.width < 24 || r.height < 24); }).length; if (small && innerWidth < 600) out.push('△ عناصر لمس صغيرة (<24px): ' + small);
  const bodyBg = getComputedStyle(document.body).backgroundColor; const fg = getComputedStyle(document.body).color; out.push('ℹ لون الخلفية ' + bodyBg + ' | لون النص ' + fg + ' | خط الجسم: ' + getComputedStyle(document.body).fontFamily.slice(0, 60));
  return out.join('\\n');
})()`;
function resolverJs(spec) {
  return `(() => {
  const s = ${JSON.stringify(spec)};
  const vis = (e) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; };
  let el = null;
  if (s.ref != null) el = document.querySelector('[data-nt-ref="' + s.ref + '"]');
  else if (s.selector) { try { el = document.querySelector(s.selector); } catch (e) { return { ok: false, error: 'محدد CSS غير صالح: "' + s.selector + '". صححه (مثال: "#login-btn" أو "input[type=file]") أو استخدم ref من أحدث browser_snapshot.' }; } }
  else if (s.text) {
    const t = String(s.text).trim().toLowerCase();
    const get = (e) => String(e.getAttribute('aria-label') || e.innerText || e.value || e.placeholder || '').trim().toLowerCase().replace(/\\s+/g, ' ');
    const c = [...document.querySelectorAll('a,button,input,select,textarea,[role=button],[onclick],summary,label,li,h1,h2,h3,p,span,div')].filter(vis);
    el = c.find((e) => get(e) === t) || c.filter((e) => get(e).includes(t)).sort((a, b) => get(a).length - get(b).length)[0] || null;
  }
  if (!el) return { ok: false, error: 'لم يُعثر على العنصر. خذ browser_snapshot جديدة.' };
  const vr = el.getBoundingClientRect(); const vcs = getComputedStyle(el);
  if (!(vr.width > 0 && vr.height > 0 && vcs.visibility !== 'hidden' && vcs.display !== 'none'))
    return { ok: false, error: 'العنصر اختفى أو أصبح مخفياً بعد آخر لقطة. خذ browser_snapshot جديدة ولا تستخدم أرقاماً قديمة.' };
  el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
  const r = el.getBoundingClientRect();
  if (s.focus) { el.focus(); if (s.clear) { if (el.select) el.select(); else if (el.isContentEditable) document.execCommand('selectAll'); } }
  return { ok: true, x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), tag: el.tagName.toLowerCase(), text: String(el.innerText || el.value || '').trim().slice(0, 50), disabled: !!el.disabled };
})()`;
}
function need$1(ctx) {
  if (!preview.isOpen()) return "المعاينة غير مفتوحة. افتح صفحة أولاً عبر web_open (للويب العام) أو preview_open (لمنفذ/مسار محلي)، ثم أعد المحاولة.";
  const conflict = preview.conflictFor(ctx.sessionId);
  if (conflict) return conflict;
  send("ui:focus", "preview");
  return null;
}
const nextFrame = () => preview.exec("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(1))))").catch(() => null);
async function dismissOverlays() {
  const busy = await preview.exec(
    `!!(document.querySelector('dialog[open],[aria-expanded="true"],[role="dialog"],.modal.open,.dropdown.open,.menu.open')||(document.activeElement&&document.activeElement!==document.body))`
  ).catch(() => true);
  if (!busy) {
    await nextFrame();
    return;
  }
  await preview.key("Escape").catch(() => null);
  await nextFrame();
  await preview.key("Escape").catch(() => null);
  await nextFrame();
  await preview.exec("try{const a=document.activeElement;a&&a.blur&&a.blur()}catch(e){}").catch(() => null);
  await nextFrame();
}
const targetProps = {
  ref: { type: "number", description: "رقم العنصر من browser_snapshot" },
  selector: { type: "string", description: "CSS selector" },
  text: { type: "string", description: "نص ظاهر على العنصر" }
};
async function errorsSince(before) {
  const l = preview.getLogs().console.filter((c) => c.level === "error").slice(before);
  return l.length ? `
⚠ أخطاء Console جديدة:
${l.slice(0, 5).map((c) => "  " + c.text).join("\n")}` : "";
}
const errCount$1 = () => preview.getLogs().console.filter((c) => c.level === "error").length;
const browserTools = [
  {
    name: "preview_open",
    phase: "acting",
    description: "Open the live preview pane on this machine for a local TCP port, URL, or local HTML file/folder path; the page is rendered in the studio pane. A port or URL page exists only while its server runs; a local file is read from disk directly.",
    schema: schema({
      port: { type: "number", description: "Local TCP port to wait for and load" },
      url: { type: "string", description: "HTTP/HTTPS URL or localhost:PORT" },
      path: { type: "string", description: "Path to a local HTML file or directory containing index.html" },
      wait_sec: { type: "number", description: "Max seconds to wait for port readiness (5–300, default 60)" }
    }),
    async run(i, ctx) {
      let url$1 = "";
      let hint = "";
      if (i.port != null && i.port !== "") {
        const port = Number(i.port);
        if (!Number.isInteger(port) || port < 1 || port > 65535)
          return fail$1(`منفذ غير صالح: ${JSON.stringify(i.port)}. أرسل رقماً صحيحاً بين 1 و65535.`);
        if (isAppPort(port))
          return fail$1(`المنفذ ${port} هو منفذ NT Studio نفسه (خادم الواجهة أثناء التطوير). استخدم free_port للحصول على منفذ آخر ثم شغّل خادمك عليه.`);
        const waitSec = Math.min(Math.max(Number(i.wait_sec) || 60, 5), 300);
        const up = await waitForPort(port, waitSec * 1e3, ctx.signal);
        if (!up) return fail$1(`المنفذ ${port} لم يستجب خلال ${waitSec} ثانية. تحقق من مخرجات الخادم عبر read_process_output ومن أن الأمر يعمل فعلاً.`);
        url$1 = `http://localhost:${port}`;
      } else if (i.url) {
        const raw2 = String(i.url).trim();
        const withScheme = /^https?:\/\//i.test(raw2) ? raw2 : /^[A-Za-z0-9.-]+:\d{1,5}(?:\/|$)/.test(raw2) ? `http://${raw2}` : "";
        if (!withScheme)
          return fail$1(`رابط غير صالح: ${raw2}. الصيغ المقبولة: localhost:PORT أو http(s)://… أو مسار ملف مطلق.`);
        let u;
        try {
          u = new URL(withScheme);
        } catch {
          return fail$1(`رابط غير قابل للتحليل: ${raw2}. الصيغ المقبولة: localhost:PORT أو http(s)://… أو مسار ملف مطلق.`);
        }
        if (u.protocol !== "http:" && u.protocol !== "https:")
          return fail$1(`بروتوكول غير مدعوم: ${u.protocol}. الصيغ المقبولة: localhost:PORT أو http(s)://… أو مسار ملف مطلق.`);
        url$1 = u.href;
        if (isAppPort(Number(u.port || 0))) hint = "\n⚠ هذا هو خادم NT Studio نفسه.";
      } else if (i.path) {
        const raw2 = String(i.path).trim();
        if (!raw2) return fail$1("مسار فارغ. أعطِ ملف HTML بمسار مطلق أو مجلداً يحتوي index.html.");
        const p = resolvePath(ctx.cwd(), raw2);
        let st = null;
        try {
          st = fs.existsSync(p) ? fs.statSync(p) : null;
        } catch {
          st = null;
        }
        if (!st) return fail$1(`المسار غير موجود: ${p}`);
        if (st.isDirectory()) {
          const idx = path.join(p, "index.html");
          if (!fs.existsSync(idx)) return fail$1(`المجلد لا يحتوي index.html: ${p}. شغّل خادماً ثم أعطِ رقم المنفذ بدلاً من ذلك.`);
          url$1 = url.pathToFileURL(idx).href;
        } else {
          url$1 = url.pathToFileURL(p).href;
        }
      } else return fail$1("حدّد port أو url أو path.");
      const conflict = preview.claim(ctx.sessionId);
      if (conflict) return fail$1(conflict);
      const r = await preview.load(url$1, 25e3, ctx.signal);
      const logs = preview.getLogs();
      const errs = logs.console.filter((c) => c.level === "error");
      return r.ok ? ok(`فُتحت المعاينة: ${preview.state.url} — «${preview.state.title || "بلا عنوان"}»${hint}${errs.length ? `
⚠ أخطاء Console (${errs.length}):
${errs.slice(0, 5).map((e) => "  " + e.text).join("\n")}` : "\n✓ لا أخطاء Console"}${logs.network.length ? `
⚠ أخطاء شبكة:
  ${logs.network.slice(0, 5).join("\n  ")}` : ""}`) : fail$1(`فشل التحميل: ${r.message}. إن كان هذا خادمك فقد فشل الإقلاع — اقرأ read_process_output.`);
    }
  },
  {
    name: "preview_reload",
    phase: "testing",
    description: "Hard-reload the preview ignoring the browser cache.",
    schema: schema({}),
    async run(_i, ctx) {
      const n = need$1(ctx);
      if (n) return fail$1(n);
      await preview.reloadAndSettle(ctx.signal);
      return ok("أُعيد التحميل." + await errorsSince(0));
    }
  },
  {
    name: "preview_close",
    description: "Close the preview panel.",
    schema: schema({}),
    async run(_i, ctx) {
      const conflict = preview.conflictFor(ctx.sessionId);
      if (conflict) return fail$1(conflict);
      preview.close();
      return ok("أُغلقت المعاينة.");
    }
  },
  {
    name: "browser_screenshot",
    phase: "testing",
    description: "Capture a screenshot of the open live preview. Open menus and dialogs are dismissed (Escape) before the capture unless keep_open=true.",
    schema: schema({ keep_open: { type: "boolean", description: "Keep open menus/overlays instead of dismissing them before capture" } }),
    async run(i, ctx) {
      const n = need$1(ctx);
      if (n) return fail$1(n);
      if (!i.keep_open) await dismissOverlays();
      try {
        const s = await preview.screenshot();
        return ok(`لقطة ${s.width}×${s.height} (${preview.state.device})${ctx.vision ? "" : " — نموذجك لا يدعم الصور؛ استخدم browser_snapshot للفحص النصي."}`, [{ mediaType: s.mediaType, data: s.data }]);
      } catch (e) {
        return fail$1(`تعذّر التقاط اللقطة (${e.message}). إن كانت المعاينة مخفية خلف حوار فأغلقه، أو أعد فتح الصفحة ثم خذ browser_snapshot نصية بديلاً.`);
      }
    }
  },
  {
    name: "browser_snapshot",
    phase: "testing",
    description: "Read a structured text snapshot of the preview page: title, headings, visible text, and interactive elements numbered as [ref]. Open menus and dialogs are dismissed (Escape) before the snapshot unless keep_open=true.",
    schema: schema({ keep_open: { type: "boolean", description: "Keep open menus/overlays instead of dismissing them" } }),
    async run(i, ctx) {
      const n = need$1(ctx);
      if (n) return fail$1(n);
      if (!i.keep_open) await dismissOverlays();
      try {
        return ok(clip$1(await preview.exec(SNAPSHOT_JS), 9e3));
      } catch (e) {
        return fail$1(`تعذّر أخذ اللقطة (${e.message}). أعد تحميل المعاينة عبر preview_reload ثم خذ لقطة جديدة؛ إن تكرر فاقرأ browser_console.`);
      }
    }
  },
  {
    name: "browser_click",
    phase: "testing",
    description: "Real mouse click on an element (by ref, selector or visible text) or at page coordinates x,y (for canvas/games). Returns new console errors, if any.",
    schema: schema({ ...targetProps, x: { type: "number" }, y: { type: "number" }, double: { type: "boolean" } }),
    async run(i, ctx) {
      const n = need$1(ctx);
      if (n) return fail$1(n);
      const before = errCount$1();
      let x = Number(i.x), y = Number(i.y), desc = `(${i.x},${i.y})`;
      if (i.ref == null && !i.selector && !i.text) {
        if (isNaN(x) || isNaN(y)) return fail$1("حدّد ref أو selector أو text أو x/y.");
      } else {
        const r = await preview.exec(resolverJs({ ref: i.ref, selector: i.selector, text: i.text }));
        if (!r.ok) return fail$1(r.error);
        if (r.disabled) return fail$1(`العنصر <${r.tag}> «${r.text}» معطّل (disabled). خذ browser_snapshot جديدة واختر عنصراً مفعّلاً بديلاً، ولا تعِد النقر نفسه.`);
        ({ x, y } = r);
        desc = `<${r.tag}> «${r.text}»`;
      }
      const url0 = preview.state.url;
      preview.click(x, y, !!i.double);
      await preview.settle(ctx.signal);
      return ok(`نُقر على ${desc}${preview.state.url !== url0 ? ` → انتقلت الصفحة إلى ${preview.state.url}` : ""}${await errorsSince(before)}`);
    }
  },
  {
    name: "browser_type",
    phase: "testing",
    description: "Type text into an input/textarea (focus + real text insertion, works with React-controlled inputs). clear=true replaces existing text. submit=true presses Enter afterwards.",
    schema: schema({ ...targetProps, value: { type: "string" }, clear: { type: "boolean" }, submit: { type: "boolean" } }, ["value"]),
    async run(i, ctx) {
      const n = need$1(ctx);
      if (n) return fail$1(n);
      if (i.ref == null && !i.selector && !i.text) return fail$1("حدّد الحقل عبر ref من أحدث browser_snapshot (أو selector/text). خذ لقطة جديدة أولاً ولا تستخدم أرقام لقطة قديمة.");
      const before = errCount$1();
      const r = await preview.exec(resolverJs({ ref: i.ref, selector: i.selector, text: i.text, focus: true, clear: i.clear !== false }));
      if (!r.ok) return fail$1(r.error);
      await preview.insertText(String(i.value));
      await nextFrame();
      if (i.submit) {
        await preview.key("Enter");
        await preview.settle(ctx.signal);
      }
      return ok(`كُتب في <${r.tag}>${i.submit ? " + Enter" : ""}${await errorsSince(before)}`);
    }
  },
  {
    name: "browser_press",
    phase: "testing",
    description: "Press a keyboard key on the page: Enter, Escape, Tab, Space, ArrowUp/Down/Left/Right, or a single character (w a s d). hold_ms keeps the key down (for game controls); repeat presses it several times.",
    schema: schema({ key: { type: "string" }, hold_ms: { type: "number" }, repeat: { type: "number" } }, ["key"]),
    async run(i, ctx) {
      const n = need$1(ctx);
      if (n) return fail$1(n);
      const k = String(i.key);
      const known = ["Enter", "Escape", "Tab", "Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"];
      if (!known.includes(k) && k.length !== 1)
        return fail$1(`مفتاح غير مدعوم: "${k}". المدعوم: ${known.join("/")} أو حرف واحد.`);
      const rep = Number(i.repeat) || 1;
      if (!Number.isInteger(rep) || rep < 1 || rep > 50)
        return fail$1(`repeat يجب أن يكون عدداً صحيحاً بين 1 و50 (استلمت ${JSON.stringify(i.repeat)}).`);
      const before = errCount$1();
      for (let idx = 0; idx < rep; idx++) {
        await preview.key(String(i.key), Number(i.hold_ms) || 0);
      }
      await preview.settle(ctx.signal, 1500);
      return ok(`ضُغط ${i.key}${rep > 1 ? ` ×${rep}` : ""}${await errorsSince(before)}`);
    }
  },
  {
    name: "browser_scroll",
    phase: "testing",
    description: 'Scroll the page. dy>0 scrolls down (px). to="top"|"bottom" jumps.',
    schema: schema({ dy: { type: "number" }, to: { type: "string", enum: ["top", "bottom"] } }),
    async run(i, ctx) {
      const n = need$1(ctx);
      if (n) return fail$1(n);
      const js = i.to === "top" ? "window.scrollTo(0,0)" : i.to === "bottom" ? "window.scrollTo(0,document.documentElement.scrollHeight)" : `window.scrollBy(0,${Number(i.dy) || 600})`;
      const pos = await preview.exec(js + ';Math.round(scrollY)+"/"+Math.max(0,document.documentElement.scrollHeight-innerHeight)');
      await nextFrame();
      return ok("مرّر. " + pos);
    }
  },
  {
    name: "browser_wait",
    phase: "testing",
    description: "Wait for a CSS selector or visible text to appear (timeout_ms default 8000), or just sleep for ms.",
    schema: schema({ selector: { type: "string" }, text: { type: "string" }, ms: { type: "number" }, timeout_ms: { type: "number" } }),
    async run(i, ctx) {
      const n = need$1(ctx);
      if (n) return fail$1(n);
      if (!i.selector && !i.text && !i.ms)
        return fail$1('حدّد ما تنتظره: selector أو text يظهران (أو ms للنوم الثابت). مثال: {"selector":"#results"} أو {"text":"تم النشر"}.');
      if (i.ms) {
        await sleep(Math.min(Number(i.ms), 2e4), ctx.signal);
        return ok("انتظر.");
      }
      const timeout = Number(i.timeout_ms) || 8e3;
      const end = Date.now() + timeout;
      const js = i.selector ? `!!document.querySelector(${JSON.stringify(i.selector)})` : `document.body.innerText.includes(${JSON.stringify(String(i.text ?? ""))})`;
      const t0 = Date.now();
      while (Date.now() < end) {
        if (await preview.exec(js)) return ok("ظهر.");
        await sleep(Date.now() - t0 < 2e3 ? 250 : 500, ctx.signal);
      }
      const what = i.selector ? `المحدد "${i.selector}"` : `النص "${i.text}"`;
      return fail$1(`لم يظهر ${what} خلال ${timeout}ms. تحقق من الإملاء، أو خذ browser_snapshot للتحقق من وجوده، أو زد timeout_ms وأعد المحاولة.`);
    }
  },
  {
    name: "browser_console",
    description: "Read Console messages (errors/warnings/logs) and failed network requests for the current page. clear=true empties the buffers afterwards.",
    schema: schema({ clear: { type: "boolean" }, level: { type: "string", enum: ["all", "error", "warn"] } }),
    async run(i, ctx) {
      const conflict = preview.conflictFor(ctx.sessionId);
      if (conflict) return fail$1(conflict);
      const l = preview.getLogs(!!i.clear);
      const f = l.console.filter((c) => i.level === "error" ? c.level === "error" : i.level === "warn" ? c.level === "error" || c.level === "warn" : true);
      const txt = f.slice(-40).map((c) => `[${c.level}] ${c.text}  (${c.source})`).join("\n");
      return ok(`Console (${f.length}):
${txt || "✓ نظيف"}

الشبكة (${l.network.length}):
${l.network.join("\n") || "✓ لا إخفاقات"}`);
    }
  },
  {
    name: "browser_resize",
    phase: "testing",
    description: "Switch the preview viewport: mobile (390px), tablet (820px) or desktop (full width).",
    schema: schema({ device: { type: "string", enum: ["mobile", "tablet", "desktop"] } }, ["device"]),
    async run(i, ctx) {
      const n = need$1(ctx);
      if (n) return fail$1(n);
      preview.setDevice(i.device);
      await preview.settle(ctx.signal, 1500);
      const sz = await preview.exec('innerWidth+"×"+innerHeight');
      return ok(`الحجم الآن ${i.device} (${sz})`);
    }
  },
  {
    name: "browser_eval",
    phase: "testing",
    description: "Evaluate a JavaScript expression in the page and return the JSON result (read game state, computed styles, DOM facts). Wrap statements in an IIFE.",
    schema: schema({ js: { type: "string" } }, ["js"]),
    async run(i, ctx) {
      const n = need$1(ctx);
      if (n) return fail$1(n);
      try {
        const r = await preview.exec(String(i.js));
        return ok(clip$1(typeof r === "string" ? r : JSON.stringify(r, null, 1) ?? "undefined", 8e3));
      } catch (e) {
        return fail$1(`خطأ في تنفيذ JS (${e.message}). غلّف العبارات في IIFE تُرجع JSON — مثال: (()=>document.title)() — وصحح بناء الجملة ثم أعد المحاولة.`);
      }
    }
  },
  {
    name: "browser_audit",
    phase: "testing",
    description: "Run an automated DOM/layout/asset health audit on the open preview page (broken images/links/fonts, horizontal overflow, console/network errors).",
    schema: schema({}),
    async run(_i, ctx) {
      const n = need$1(ctx);
      if (n) return fail$1(n);
      await dismissOverlays();
      try {
        const r = await preview.exec(AUDIT_JS);
        const logs = preview.getLogs();
        const e = logs.console.filter((c) => c.level === "error").length;
        const summary = `${r}
${e ? `✗ أخطاء Console: ${e}` : "✓ لا أخطاء Console"}${logs.network.length ? `
✗ إخفاقات شبكة: ${logs.network.length}` : ""}`;
        return ok(summary);
      } catch (e) {
        return fail$1(`فشل الفحص (${e.message}). أعد تحميل الصفحة عبر preview_reload وحاول مجدداً، أو افحص browser_console للأخطاء الحية.`);
      }
    }
  },
  {
    name: "visual_check",
    phase: "testing",
    description: "Capture a screenshot and run browser_audit together in a single call.",
    schema: schema({}),
    async run(_i, ctx) {
      const n = need$1(ctx);
      if (n) return fail$1(n);
      await dismissOverlays();
      await nextFrame();
      let shot = null;
      let audit = "";
      try {
        const [s, a2] = await Promise.all([
          preview.screenshot().catch((e) => {
            throw e;
          }),
          preview.exec(AUDIT_JS).catch(() => "(audit failed)")
        ]);
        shot = s;
        audit = a2;
      } catch (e) {
        return fail$1(`تعذّر الفحص البصري (${e.message}). استخدم browser_snapshot + browser_audit بديلاً نصياً، أو أعد فتح الصفحة وحاول مجدداً.`);
      }
      const logs = preview.getLogs();
      const errs = logs.console.filter((c) => c.level === "error").length;
      const summary = `لقطة ${shot.width}×${shot.height} (${preview.state.device})
${audit}
${errs ? `✗ أخطاء Console: ${errs}` : "✓ لا أخطاء Console"}${logs.network.length ? `
✗ إخفاقات شبكة: ${logs.network.length}` : ""}`;
      if (!ctx.vision) return ok(summary + "\n— نموذجك لا يدعم الصور؛ استخدم browser_snapshot + browser_audit للفحص النصي.");
      return ok(summary, [{ mediaType: shot.mediaType, data: shot.data }]);
    }
  }
];
const KEY = "agentLongTerm";
let cache = null;
function load() {
  if (!cache) {
    let raw2;
    try {
      raw2 = db().get("kv", KEY);
    } catch (e) {
      log.warn("تعذّرت قراءة الذاكرة الدائمة", errMsg(e));
      raw2 = null;
    }
    cache = normalizeStore(raw2);
  }
  return cache;
}
function persist() {
  try {
    db().put("kv", KEY, load());
  } catch (e) {
    log.warn("تعذّر حفظ الذاكرة الدائمة", errMsg(e));
  }
}
function rememberNote(kind, text, pinned = false) {
  const r = addNote(load(), { kind, text, pinned });
  if (r) persist();
  return r;
}
function forgetNote(query) {
  const n = forgetNotes(load(), query);
  if (n) persist();
  return n;
}
function recallNotes(query, limit = 15) {
  const r = searchNotes(load(), query, limit);
  if (r.length) persist();
  return r;
}
function longTermSection() {
  return renderLongTerm(load());
}
function recordTaskOutcome(goal, result, files = []) {
  addJournal(load(), goal, result, files);
  persist();
}
function learnApp(name, target) {
  const s = load();
  const k = String(name ?? "").trim().toLowerCase();
  if (!k || s.apps[k] === target) return;
  setApp(s, name, target);
  persist();
}
function learnedApp(name) {
  return load().apps[String(name ?? "").trim().toLowerCase()] ?? null;
}
const APP_ALIASES = {
  paint: "mspaint.exe",
  mspaint: "mspaint.exe",
  "الرسام": "mspaint.exe",
  "برنامج الرسام": "mspaint.exe",
  "تطبيق الرسام": "mspaint.exe",
  notepad: "notepad.exe",
  "المفكرة": "notepad.exe",
  "مفكرة": "notepad.exe",
  calc: "calc.exe",
  calculator: "calc.exe",
  "الحاسبة": "calc.exe",
  "حاسبة": "calc.exe",
  explorer: "explorer.exe",
  "مستكشف الملفات": "explorer.exe",
  "الملفات": "explorer.exe",
  cmd: "cmd.exe",
  powershell: "powershell.exe",
  chrome: "chrome.exe",
  "google chrome": "chrome.exe",
  "كروم": "chrome.exe",
  "متصفح كروم": "chrome.exe",
  "جوجل كروم": "chrome.exe",
  edge: "msedge.exe",
  msedge: "msedge.exe",
  "ايدج": "msedge.exe",
  "متصفح ايدج": "msedge.exe",
  firefox: "firefox.exe",
  "فايرفوكس": "firefox.exe",
  code: "code",
  vscode: "code",
  "فيجوال ستوديو كود": "code",
  snippingtool: "SnippingTool.exe",
  word: "winword.exe",
  "وورد": "winword.exe",
  excel: "excel.exe",
  "اكسل": "excel.exe",
  powerpoint: "powerpnt.exe",
  "بوربوينت": "powerpnt.exe",
  terminal: "wt.exe",
  "الطرفية": "wt.exe",
  taskmgr: "taskmgr.exe",
  "مدير المهام": "taskmgr.exe",
  photoshop: "photoshop.exe",
  "فوتوشوب": "photoshop.exe",
  illustrator: "illustrator.exe",
  "اليستريتور": "illustrator.exe",
  indesign: "indesign.exe",
  "انديزاين": "indesign.exe",
  premiere: "adobe premiere pro.exe",
  "بريمير": "adobe premiere pro.exe",
  figma: "figma.exe",
  "فيجما": "figma.exe",
  blender: "blender.exe",
  "بلندر": "blender.exe",
  vlc: "vlc.exe",
  obs: "obs64.exe",
  discord: "discord.exe",
  "ديسكورد": "discord.exe",
  telegram: "telegram.exe",
  "تيليجرام": "telegram.exe",
  whatsapp: "whatsapp.exe",
  "واتساب": "whatsapp.exe",
  spotify: "spotify.exe",
  "سبوتيفاي": "spotify.exe",
  zoom: "zoom.exe",
  "زوم": "zoom.exe",
  wordpad: "write.exe",
  "الدفتر": "write.exe",
  winrar: "winrar.exe",
  "وينرار": "winrar.exe",
  settings: "ms-settings:",
  "الاعدادات": "ms-settings:",
  "الإعدادات": "ms-settings:"
};
function findStartMenuShortcut(query) {
  const q = query.trim().toLowerCase();
  if (!q) return null;
  const roots = [
    process.env["ProgramData"] ? path.join(process.env["ProgramData"], "Microsoft", "Windows", "Start Menu", "Programs") : "",
    process.env["APPDATA"] ? path.join(process.env["APPDATA"], "Microsoft", "Windows", "Start Menu", "Programs") : "",
    process.env["LOCALAPPDATA"] ? path.join(process.env["LOCALAPPDATA"], "Programs") : ""
  ].filter((p) => p && fs.existsSync(p));
  const matches = [];
  const walk = (dir2, depth) => {
    if (depth > 3 || matches.length > 25) return;
    let entries = [];
    try {
      entries = fs.readdirSync(dir2);
    } catch {
      return;
    }
    for (const name of entries) {
      const full = path.join(dir2, name);
      let st;
      try {
        st = fs.statSync(full);
      } catch {
        continue;
      }
      if (st.isDirectory()) {
        walk(full, depth + 1);
      } else if (/\.(lnk|exe)$/i.test(name)) {
        const base = name.replace(/\.(lnk|exe)$/i, "").toLowerCase();
        if (base === q) matches.push({ path: full, score: 100 });
        else if (base.startsWith(q)) matches.push({ path: full, score: 80 });
        else if (base.includes(q)) matches.push({ path: full, score: 60 });
      }
    }
  };
  for (const r of roots) walk(r, 0);
  matches.sort((a2, b) => b.score - a2.score || a2.path.localeCompare(b.path));
  return matches[0]?.path ?? null;
}
function appQueryHint(appName) {
  const raw2 = appName.trim();
  const mapped = APP_ALIASES[raw2.toLowerCase()];
  return mapped ?? raw2;
}
function quoteArg(arg) {
  return /[\s"]/.test(arg) ? `"${arg.replace(/"/g, '\\"')}"` : arg;
}
function startWithPowerShell(target, args) {
  const script = args.length ? "Start-Process -FilePath $env:NT_LAUNCH_TARGET -ArgumentList $env:NT_LAUNCH_ARGS" : "Start-Process -FilePath $env:NT_LAUNCH_TARGET";
  return new Promise((resolve) => {
    child_process.execFile(
      "powershell.exe",
      ["-NoProfile", "-Command", script],
      {
        windowsHide: true,
        env: { ...process.env, NT_LAUNCH_TARGET: target, NT_LAUNCH_ARGS: args.map(quoteArg).join(" ") }
      },
      (err, _stdout, stderr) => resolve(err ? String(stderr).trim() || err.message : null)
    );
  });
}
async function startTarget(target, args) {
  if (args.length === 0) {
    const err = await electron.shell.openPath(target);
    if (!err) return null;
  }
  return startWithPowerShell(target, args);
}
async function launchApplication(appNameOrPath, args = [], minimizeStudioFirst = true, minimizeStudio = () => {
}) {
  const raw2 = appNameOrPath.trim();
  if (!raw2) return { ok: false, message: "اسم التطبيق فارغ." };
  if (minimizeStudioFirst) {
    minimizeStudio();
    await sleep(80);
  }
  const lower = raw2.toLowerCase();
  const mapped = APP_ALIASES[lower] ?? raw2;
  const learned = learnedApp(raw2);
  if (learned && fs.existsSync(learned) && !await startTarget(learned, args)) {
    return { ok: true, message: `أُرسل أمر تشغيل التطبيق من مساره المحفوظ في الذاكرة: ${learned}` };
  }
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(mapped) || /^ms-[a-z0-9-]+:/i.test(mapped)) {
    const verdict = externalUrlVerdict(mapped);
    if (!verdict.ok) return { ok: false, message: `${verdict.reason}: ${mapped}` };
    await electron.shell.openExternal(verdict.url);
    return { ok: true, message: `فُتح البروتوكول/الرابط: ${mapped}` };
  }
  if (fs.existsSync(mapped) && !await startTarget(mapped, args)) {
    learnApp(raw2, mapped);
    return { ok: true, message: `أُرسل أمر تشغيل البرنامج من المسار: ${mapped}` };
  }
  const shortcut = findStartMenuShortcut(raw2) || (mapped !== raw2 ? findStartMenuShortcut(mapped) : null);
  if (shortcut && !await startTarget(shortcut, args)) {
    learnApp(raw2, shortcut);
    return { ok: true, message: `أُرسل أمر تشغيل التطبيق من قائمة ابدأ: ${shortcut}` };
  }
  const err = await startWithPowerShell(mapped, args);
  if (err) {
    return { ok: false, message: `تعذّر تشغيل "${raw2}": ${err}. جرّب البحث عن مساره أو التحقق من اسمه.` };
  }
  return { ok: true, message: `أُرسل أمر تشغيل التطبيق: ${mapped}. لم يتحقق النظام من ظهور نافذته بعد` };
}
const HUD_CMD_PREFIX = "__NT_HUD_CMD__:";
function buildHudHtml(lang) {
  const L = (ar, en) => lang === "ar" ? ar : en;
  return `<!DOCTYPE html>
<html lang="${lang}" dir="${lang === "ar" ? "rtl" : "ltr"}">
<head>
<meta charset="utf-8" />
<style>
  @property --ai-angle { syntax: '<angle>'; initial-value: 0deg; inherits: false; }
  @keyframes ai-spin { to { --ai-angle: 360deg; } }
  @keyframes pulse {
    0%, 100% { transform: scale(1); opacity: 1; }
    50% { transform: scale(1.3); opacity: 0.65; }
  }
  @keyframes hud-breathe {
    0%, 100% { box-shadow: 0 10px 28px rgba(0, 0, 0, 0.55), 0 0 18px -6px rgba(99, 191, 201, 0.4); }
    50% { box-shadow: 0 10px 28px rgba(0, 0, 0, 0.55), 0 0 30px -4px rgba(177, 155, 224, 0.5); }
  }
  * { box-sizing: border-box; margin: 0; padding: 0; user-select: none; -webkit-user-select: none; }
  html, body {
    width: 100%;
    height: 100%;
    background: transparent;
    overflow: hidden;
    font-family: 'Segoe UI', Tahoma, system-ui, sans-serif;
    color: #f3f4f8;
  }
  .pill {
    position: relative;
    isolation: isolate;
    -webkit-app-region: drag;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    width: calc(100% - 6px);
    height: calc(100% - 6px);
    margin: 3px;
    padding: 5px 10px;
    border-radius: 13px;
    background:
      radial-gradient(ellipse at center, transparent 0%, #161616 75%),
      linear-gradient(rgba(80, 80, 80, 0.45) 1px, transparent 1px) 0 0 / 16px 16px,
      linear-gradient(90deg, rgba(80, 80, 80, 0.45) 1px, transparent 1px) 0 0 / 16px 16px,
      linear-gradient(rgba(80, 80, 80, 0.18) 1px, transparent 1px) 0 0 / 4px 4px,
      linear-gradient(90deg, rgba(80, 80, 80, 0.18) 1px, transparent 1px) 0 0 / 4px 4px,
      #161616;
    animation: hud-breathe 2.4s ease-in-out infinite;
  }
  .pill::before {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: inherit;
    padding: 1.2px;
    background: conic-gradient(from var(--ai-angle), #63bfc9, #b19be0, #63bfc9, #b19be0, #63bfc9);
    -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
    -webkit-mask-composite: xor;
    mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
    mask-composite: exclude;
    animation: ai-spin 3.2s linear infinite;
    pointer-events: none;
  }
  @media (prefers-reduced-motion: reduce) {
    .pill, .pill::before { animation: none; }
  }
  .dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: #22d3ee;
    box-shadow: 0 0 10px #22d3ee;
    animation: pulse 1.5s infinite ease-in-out;
    flex-shrink: 0;
  }
  .pill[data-status="acting"] .dot { background: #34d399; box-shadow: 0 0 10px #34d399; }
  .pill[data-status="paused"] .dot, .pill[data-status="takeover"] .dot { background: #fbbf24; box-shadow: 0 0 10px #fbbf24; }
  .pill[data-status="done"] .dot { background: #34d399; animation: none; }
  .pill[data-status="error"] .dot { background: #f87171; animation: none; }
  .pill[data-status="idle"] .dot { background: #64748b; box-shadow: none; animation: none; }
  .msg {
    flex: 1;
    min-width: 0;
    padding: 3px 8px;
    border-radius: 7px;
    border: 1px solid rgba(148, 163, 184, 0.22);
    background: transparent;
    font-size: 11px;
    color: #e2e8f0;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .actions {
    -webkit-app-region: no-drag;
    display: flex;
    align-items: center;
    gap: 4px;
    flex-shrink: 0;
  }
  button {
    -webkit-app-region: no-drag;
    cursor: pointer;
    border: 1px solid rgba(255, 255, 255, 0.12);
    background: rgba(255, 255, 255, 0.06);
    color: #f1f5f9;
    font-family: inherit;
    font-size: 10.5px;
    font-weight: 600;
    padding: 4px 8px;
    border-radius: 7px;
    display: inline-flex;
    align-items: center;
    gap: 3px;
    transition: all 0.14s ease;
    white-space: nowrap;
  }
  button:hover {
    background: rgba(255, 255, 255, 0.14);
    border-color: rgba(99, 191, 201, 0.5);
  }
  button.takeover {
    background: rgba(99, 191, 201, 0.14);
    border-color: rgba(99, 191, 201, 0.45);
    color: #a5e3ea;
  }
  button.return-agent {
    background: rgba(52, 211, 153, 0.2);
    border-color: rgba(52, 211, 153, 0.55);
    color: #6ee7b7;
  }
  button.stop {
    background: rgba(248, 113, 113, 0.2);
    border-color: rgba(248, 113, 113, 0.5);
    color: #fca5a5;
  }
  button.stop:hover {
    background: rgba(248, 113, 113, 0.32);
  }
</style>
</head>
<body>
  <div id="pill" class="pill" data-status="thinking">
    <span class="dot"></span>
    <div id="thoughtText" class="msg">${L("الآن: جاهز للعمل المباشر على سطح المكتب…", "Now: ready to work on the desktop…")}</div>
    <div class="actions">
      <button id="btnTakeover" class="takeover" onclick="sendCmd('takeover')" title="${L("استلم التحكم بالماوس والكيبورد", "Take over mouse and keyboard")}">✋ ${L("استلم", "Take over")}</button>
      <button id="btnPause" onclick="togglePause()" title="${L("إيقاف مؤقت / استئناف", "Pause / resume")}">⏸</button>
      <button id="btnStop" class="stop" onclick="sendCmd('stop')" title="${L("إيقاف فوري", "Stop now")}">⏹ ${L("إيقاف", "Stop")}</button>
      <button id="btnRestore" onclick="sendCmd('restore_studio')" title="${L("إظهار نافذة NT Studio", "Show NT Studio")}">🗖</button>
    </div>
  </div>
  <script>
    let currentStatus = 'idle';
    function sendCmd(cmd) {
      console.log('${HUD_CMD_PREFIX}' + cmd);
    }
    function togglePause() {
      if (currentStatus === 'paused' || currentStatus === 'takeover') sendCmd('resume');
      else sendCmd('pause');
    }
    window.__updateHud = function(st) {
      if (!st) return;
      currentStatus = st.status || 'idle';
      const pill = document.getElementById('pill');
      pill.setAttribute('data-status', currentStatus);
      const stepTxt = st.stats && st.stats.steps ? ' [#' + st.stats.steps + '] ' : '';
      document.getElementById('thoughtText').textContent = ${JSON.stringify(L("الآن:", "Now:"))} + stepTxt + (st.thought || ${JSON.stringify(L("يتحكم بسطح المكتب…", "Controlling the desktop…"))});
      const btnTakeover = document.getElementById('btnTakeover');
      if (currentStatus === 'takeover') {
        btnTakeover.textContent = ${JSON.stringify(L("🤖 أعد الإيجنت", "🤖 Return agent"))};
        btnTakeover.className = 'return-agent';
        btnTakeover.onclick = function() { sendCmd('return'); };
      } else {
        btnTakeover.textContent = ${JSON.stringify(L("✋ استلم", "✋ Take over"))};
        btnTakeover.className = 'takeover';
        btnTakeover.onclick = function() { sendCmd('takeover'); };
      }
      const btnPause = document.getElementById('btnPause');
      btnPause.textContent = (currentStatus === 'paused') ? '▶' : '⏸';
    };
  <\/script>
</body>
</html>`;
}
class FloatingHudManager {
  win = null;
  ready = false;
  onCommand = null;
  lastState = null;
  lang = "ar";
  setCommandHandler(fn) {
    this.onCommand = fn;
  }
  setLanguage(lang) {
    if (this.lang === lang) return;
    this.lang = lang;
    if (!this.win || this.win.isDestroyed()) return;
    this.ready = false;
    void this.win.loadURL("data:text/html;charset=utf-8," + encodeURIComponent(buildHudHtml(this.lang))).then(() => {
      this.ready = true;
      if (this.lastState) this.pushState(this.lastState);
    }).catch((e) => log.warn("تعذّر تحديث لغة الشريط العائم", String(e)));
  }
  ensureWindow() {
    if (this.win && !this.win.isDestroyed()) return this.win;
    const disp = electron.screen.getPrimaryDisplay();
    const w = 480;
    const h = 48;
    const x = Math.round(disp.bounds.x + (disp.bounds.width - w) / 2);
    const y = disp.bounds.y + 10;
    const win2 = new electron.BrowserWindow({
      width: w,
      height: h,
      x,
      y,
      frame: false,
      transparent: true,
      resizable: false,
      movable: true,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      focusable: false,
      show: false,
      hasShadow: false,
      webPreferences: {
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false
      }
    });
    try {
      win2.setContentProtection(true);
      win2.setAlwaysOnTop(true, "screen-saver");
      win2.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    } catch {
    }
    win2.webContents.on("console-message", (...args) => {
      const first = args[0];
      const msg = typeof first === "object" && first && "message" in first ? String(first.message) : String(args[2] ?? "");
      if (msg.startsWith(HUD_CMD_PREFIX)) {
        const cmd = msg.slice(HUD_CMD_PREFIX.length).trim();
        this.onCommand?.(cmd);
      }
    });
    win2.on("closed", () => {
      this.win = null;
      this.ready = false;
    });
    this.ready = false;
    const htmlUrl = "data:text/html;charset=utf-8," + encodeURIComponent(buildHudHtml(this.lang));
    void win2.loadURL(htmlUrl).then(() => {
      this.ready = true;
      if (this.lastState) this.pushState(this.lastState);
    }).catch((e) => log.warn("تعذّر تحميل الشريط العائم", String(e)));
    this.win = win2;
    return win2;
  }
  show(state) {
    try {
      if (state) this.lastState = state;
      const w = this.ensureWindow();
      if (!w.isVisible()) w.showInactive();
      if (this.ready && this.lastState) this.pushState(this.lastState);
    } catch (e) {
      log.warn("تعذّر إظهار الشريط العائم", String(e));
    }
  }
  hide() {
    try {
      if (this.win && !this.win.isDestroyed() && this.win.isVisible()) {
        this.win.hide();
      }
    } catch {
    }
  }
  destroy() {
    try {
      if (this.win && !this.win.isDestroyed()) this.win.close();
    } catch {
    }
    this.win = null;
    this.ready = false;
  }
  pushState(state) {
    this.lastState = state;
    try {
      if (!this.win || this.win.isDestroyed() || !this.ready) return;
      void this.win.webContents.executeJavaScript(`window.__updateHud && window.__updateHud(${JSON.stringify(state)})`).catch(() => {
      });
    } catch {
    }
  }
}
const floatingHud = new FloatingHudManager();
const MAX_LONG_EDGE = 1280;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
function fitLogical(screenW, screenH, maxEdge = MAX_LONG_EDGE) {
  const sw = Math.max(1, Math.round(Number(screenW) || 1));
  const sh = Math.max(1, Math.round(Number(screenH) || 1));
  const k = Math.min(1, maxEdge / Math.max(sw, sh));
  return { w: Math.max(2, Math.round(sw * k)), h: Math.max(2, Math.round(sh * k)) };
}
function toPhysicalPoint(x, y, logical, screen) {
  let rawX = Number(x) || 0;
  let rawY = Number(y) || 0;
  if (rawX > 0 && rawX < 1 && rawY > 0 && rawY < 1) {
    rawX = rawX * logical.w;
    rawY = rawY * logical.h;
  }
  const clampedX = clamp(Math.round(rawX), 0, logical.w);
  const clampedY = clamp(Math.round(rawY), 0, logical.h);
  if (logical.w === screen.w && logical.h === screen.h) {
    const physX2 = clamp(clampedX, 0, screen.w - 1);
    const physY2 = clamp(clampedY, 0, screen.h - 1);
    return { physX: physX2, physY: physY2, nx: clampedX / logical.w, ny: clampedY / logical.h, clampedX, clampedY };
  }
  const physX = clamp(Math.floor((clampedX + 0.5) / logical.w * screen.w), 0, screen.w - 1);
  const physY = clamp(Math.floor((clampedY + 0.5) / logical.h * screen.h), 0, screen.h - 1);
  return { physX, physY, nx: clampedX / logical.w, ny: clampedY / logical.h, clampedX, clampedY };
}
function toLogicalPoint(physX, physY, logical, screen) {
  if (logical.w === screen.w && logical.h === screen.h) {
    const x = clamp(Math.round(physX), 0, logical.w);
    const y = clamp(Math.round(physY), 0, logical.h);
    return { x, y, nx: clamp(x / Math.max(1, logical.w), 0, 1), ny: clamp(y / Math.max(1, logical.h), 0, 1) };
  }
  const nx = clamp(physX / Math.max(1, screen.w), 0, 1);
  const ny = clamp(physY / Math.max(1, screen.h), 0, 1);
  return { x: Math.round(nx * logical.w), y: Math.round(ny * logical.h), nx, ny };
}
function planZoom(region, logical, screen, maxEdge = MAX_LONG_EDGE, maxUpscale = 2) {
  const v = (i, hi) => clamp(Math.round(Number(region[i]) || 0), 0, hi);
  let x1 = v(0, logical.w);
  let y1 = v(1, logical.h);
  let x2 = v(2, logical.w);
  let y2 = v(3, logical.h);
  if (x1 > x2) [x1, x2] = [x2, x1];
  if (y1 > y2) [y1, y2] = [y2, y1];
  const MIN = 24;
  if (x2 - x1 < MIN) {
    const c = (x1 + x2) / 2;
    x1 = clamp(Math.round(c - MIN / 2), 0, Math.max(0, logical.w - MIN));
    x2 = Math.min(logical.w, x1 + MIN);
  }
  if (y2 - y1 < MIN) {
    const c = (y1 + y2) / 2;
    y1 = clamp(Math.round(c - MIN / 2), 0, Math.max(0, logical.h - MIN));
    y2 = Math.min(logical.h, y1 + MIN);
  }
  const cx = clamp(Math.floor(x1 / logical.w * screen.w), 0, screen.w - 1);
  const cy = clamp(Math.floor(y1 / logical.h * screen.h), 0, screen.h - 1);
  const cw = clamp(Math.round((x2 - x1) / logical.w * screen.w), 1, screen.w - cx);
  const ch = clamp(Math.round((y2 - y1) / logical.h * screen.h), 1, screen.h - cy);
  const scale = Math.min(maxEdge / Math.max(cw, ch), maxUpscale);
  return {
    region: [x1, y1, x2, y2],
    crop: { x: cx, y: cy, width: cw, height: ch },
    out: { w: Math.max(2, Math.round(cw * scale)), h: Math.max(2, Math.round(ch * scale)) }
  };
}
function mapZoomPointToLogical(zx, zy, plan) {
  const [x1, y1, x2, y2] = plan.region;
  const rx = clamp(zx / Math.max(1, plan.out.w), 0, 1);
  const ry = clamp(zy / Math.max(1, plan.out.h), 0, 1);
  return {
    x: Math.round(x1 + rx * (x2 - x1)),
    y: Math.round(y1 + ry * (y2 - y1))
  };
}
function drawCursorAndRulerOnBgra(bgra, width, height, cursorX, cursorY) {
  if (width <= 0 || height <= 0 || bgra.length < width * height * 4) return;
  const setPx = (x, y, r, g, b) => {
    if (x < 0 || x >= width || y < 0 || y >= height) return;
    const i = (y * width + x) * 4;
    bgra[i] = b;
    bgra[i + 1] = g;
    bgra[i + 2] = r;
    bgra[i + 3] = 255;
  };
  for (let x = 100; x < width; x += 100) {
    const major = x % 200 === 0;
    const len = major ? 7 : 4;
    for (let y = 0; y < len; y++) {
      setPx(x, y, major ? 34 : 180, major ? 211 : 180, major ? 238 : 180);
      setPx(x - 1, y, 15, 23, 42);
    }
  }
  for (let y = 100; y < height; y += 100) {
    const major = y % 200 === 0;
    const len = major ? 7 : 4;
    for (let x = 0; x < len; x++) {
      setPx(x, y, major ? 34 : 180, major ? 211 : 180, major ? 238 : 180);
      setPx(x, y - 1, 15, 23, 42);
    }
  }
  const cx = clamp(Math.round(cursorX), 0, width - 1);
  const cy = clamp(Math.round(cursorY), 0, height - 1);
  for (let d = -10; d <= 10; d++) {
    if (Math.abs(d) >= 3) {
      setPx(cx + d, cy - 1, 10, 14, 24);
      setPx(cx + d, cy + 1, 10, 14, 24);
      setPx(cx + d, cy, 255, 56, 92);
      setPx(cx - 1, cy + d, 10, 14, 24);
      setPx(cx + 1, cy + d, 10, 14, 24);
      setPx(cx, cy + d, 255, 56, 92);
    }
  }
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      setPx(cx + dx, cy + dy, 34, 211, 238);
    }
  }
  setPx(cx, cy, 255, 255, 255);
}
const FP_COLS = 32;
const FP_ROWS = 24;
const MAD_MIN = 2.5;
const CELLS_MIN = 8;
const CELL_DELTA = 24;
const UNCHANGED_REPEATS_BEFORE_BLOCK = 2;
function fingerprintBitmap(pixels, width, height) {
  const fp = new Uint8Array(FP_COLS * FP_ROWS);
  if (width <= 0 || height <= 0 || pixels.length < width * height * 4) return fp;
  const acc = new Uint32Array(fp.length);
  const hits = new Uint32Array(fp.length);
  const cellW = width / FP_COLS;
  const cellH = height / FP_ROWS;
  const stepX = Math.max(1, Math.floor(cellW / 8));
  const stepY = Math.max(1, Math.floor(cellH / 8));
  for (let y = 0; y < height; y += stepY) {
    const row = Math.min(FP_ROWS - 1, Math.floor(y / cellH)) * FP_COLS;
    for (let x = 0; x < width; x += stepX) {
      const i = (y * width + x) * 4;
      const luma = pixels[i + 2] * 77 + pixels[i + 1] * 150 + pixels[i] * 29 >> 8;
      const cell = row + Math.min(FP_COLS - 1, Math.floor(x / cellW));
      acc[cell] += luma;
      hits[cell]++;
    }
  }
  for (let i = 0; i < fp.length; i++) fp[i] = hits[i] ? Math.round(acc[i] / hits[i]) : 0;
  return fp;
}
function compareFingerprints(prev, next) {
  if (!prev || !next || prev.length !== next.length) return { changed: true, mad: 255, changedCells: FP_COLS * FP_ROWS };
  let sum = 0;
  let cells = 0;
  for (let i = 0; i < prev.length; i++) {
    const d = Math.abs(prev[i] - next[i]);
    sum += d;
    if (d >= CELL_DELTA) cells++;
  }
  const mad = sum / prev.length;
  return { changed: mad >= MAD_MIN || cells >= CELLS_MIN, mad, changedCells: cells };
}
const POINTER_ACTIONS = /* @__PURE__ */ new Set([
  "left_click",
  "click",
  "double_click",
  "triple_click",
  "right_click",
  "middle_click",
  "left_click_drag",
  "drag"
]);
function describeAction(kind, x, y, text) {
  const pos = x != null && y != null ? ` عند (${Math.round(x)}, ${Math.round(y)})` : "";
  return `${kind}${pos}`;
}
function actionSignature(kind, input) {
  const num2 = (v) => v == null || isNaN(Number(v)) ? null : Math.round(Number(v));
  const cx = num2(input.coordinate?.[0]) ?? num2(input.x);
  const cy = num2(input.coordinate?.[1]) ?? num2(input.y);
  const sx = num2(input.start_coordinate?.[0]) ?? num2(input.start_x);
  const sy = num2(input.start_coordinate?.[1]) ?? num2(input.start_y);
  const parts = [kind];
  if (cx != null && cy != null) parts.push(`${cx},${cy}`);
  if (sx != null && sy != null) parts.push(`from ${sx},${sy}`);
  if (input.text != null && String(input.text).trim()) parts.push(`text:${String(input.text).trim().slice(0, 60)}`);
  if (input.key != null && String(input.key).trim()) parts.push(`key:${String(input.key).trim().slice(0, 40)}`);
  if (input.direction != null) parts.push(`dir:${String(input.direction)}`);
  if (input.amount != null) parts.push(`amount:${String(input.amount)}`);
  return parts.join("|");
}
function stuckAlternatives(kind, x, y) {
  const where = describeAction(kind, x, y);
  return `ملاحظة بصرية: ${where} تكرر ولم تتغيّر الشاشة.
بدائل متاحة عند الحاجة:
1) في المتصفح: key "ctrl+l" يبرز شريط العنوان، ثم type بنص الرابط/الاستعلام (+ Enter).
2) key "Tab" أو "shift+Tab" للتنقل بين العناصر، أو scroll إن كان العنصر خارج الشاشة.
3) screenshot جديدة أو desktop_app action="list_windows" للتحقق من النافذة النشطة.
4) إن كان الموقع بطيئاً: wait ثانيتان ثم فحص جديد.`;
}
function stuckWarning(kind, x, y) {
  return `ملاحظة: لم تتغيّر الشاشة بعد ${describeAction(kind, x, y)}. من البدائل المتاحة: ctrl+l ثم كتابة الرابط مباشرة، أو Tab للتنقل، أو scroll/فحص النوافذ.`;
}
class ActionCycleGuard {
  sig = null;
  lastKind = "";
  lastX;
  lastY;
  repeats = 0;
  unchanged = 0;
  get current() {
    return { sig: this.sig, kind: this.lastKind, x: this.lastX, y: this.lastY, repeats: this.repeats, unchangedRepeats: this.unchanged };
  }
  preflight(kind, x, y, sig) {
    const same = this.sig !== null && (sig ?? this.sig) === this.sig;
    if (!same) return { blocked: false, repeats: this.repeats, unchangedRepeats: 0, hint: null };
    if (this.unchanged >= UNCHANGED_REPEATS_BEFORE_BLOCK) {
      return { blocked: true, repeats: this.repeats, unchangedRepeats: this.unchanged, hint: stuckAlternatives(kind, x, y) };
    }
    if (this.unchanged === UNCHANGED_REPEATS_BEFORE_BLOCK - 1) {
      return { blocked: false, repeats: this.repeats, unchangedRepeats: this.unchanged, hint: stuckWarning(kind, x, y) };
    }
    return { blocked: false, repeats: this.repeats, unchangedRepeats: this.unchanged, hint: null };
  }
  observe(kind, changed2, input = {}) {
    const sig = input.sig ?? this.sig;
    const x = input.x ?? this.lastX;
    const y = input.y ?? this.lastY;
    if (sig != null && sig === this.sig) {
      this.repeats++;
      this.unchanged = changed2 ? 0 : this.unchanged + 1;
    } else {
      this.sig = sig ?? null;
      this.repeats = 1;
      this.unchanged = changed2 ? 0 : 1;
    }
    this.lastKind = kind;
    this.lastX = x;
    this.lastY = y;
    const verdict = {
      blocked: false,
      repeats: this.repeats,
      unchangedRepeats: this.unchanged,
      hint: null
    };
    if (!changed2 && this.unchanged >= UNCHANGED_REPEATS_BEFORE_BLOCK) {
      verdict.blocked = true;
      verdict.hint = stuckAlternatives(kind, x, y);
    } else if (!changed2 && this.unchanged >= 1 && POINTER_ACTIONS.has(kind)) {
      verdict.hint = stuckWarning(kind, x, y);
    }
    return verdict;
  }
  reset() {
    this.sig = null;
    this.lastKind = "";
    this.lastX = void 0;
    this.lastY = void 0;
    this.repeats = 0;
    this.unchanged = 0;
  }
}
const PS_WORKER_SCRIPT = `
[Console]::InputEncoding = [System.Text.Encoding]::UTF8
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8

$csharp = @'
using System;
using System.Text;
using System.Threading;
using System.Diagnostics;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Automation;

public class NtDesktopWin32 {
    [DllImport("user32.dll")]
    public static extern bool SetProcessDPIAware();

    [DllImport("user32.dll")]
    public static extern bool SetProcessDpiAwarenessContext(IntPtr value);

    [DllImport("winmm.dll")]
    public static extern uint timeBeginPeriod(uint uPeriod);

    [DllImport("user32.dll")]
    public static extern bool SetCursorPos(int X, int Y);

    [DllImport("user32.dll")]
    public static extern IntPtr WindowFromPoint(POINT point);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    public static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);

    [DllImport("user32.dll")]
    public static extern bool GetCursorPos(out POINT lpPoint);

    [DllImport("user32.dll")]
    public static extern void mouse_event(uint dwFlags, int dx, int dy, int dwData, UIntPtr dwExtraInfo);

    [DllImport("user32.dll")]
    public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);

    [DllImport("user32.dll", SetLastError = true)]
    public static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);

    [DllImport("user32.dll")]
    public static extern int GetSystemMetrics(int nIndex);

    [DllImport("user32.dll")]
    public static extern IntPtr GetForegroundWindow();

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);

    [DllImport("user32.dll")]
    public static extern bool PostMessage(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);

    [DllImport("user32.dll")]
    public static extern bool IsWindowVisible(IntPtr hWnd);

    [DllImport("user32.dll")]
    public static extern bool IsIconic(IntPtr hWnd);

    [DllImport("user32.dll")]
    public static extern bool IsZoomed(IntPtr hWnd);

    [DllImport("user32.dll")]
    public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);

    [DllImport("user32.dll")]
    public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

    [DllImport("user32.dll")]
    public static extern bool SetForegroundWindow(IntPtr hWnd);

    [DllImport("user32.dll")]
    public static extern bool BringWindowToTop(IntPtr hWnd);

    [DllImport("user32.dll")]
    public static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);

    [DllImport("user32.dll")]
    public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

    [DllImport("user32.dll")]
    public static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);

    [DllImport("kernel32.dll")]
    public static extern uint GetCurrentThreadId();

    public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

    [DllImport("user32.dll")]
    public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);

    [StructLayout(LayoutKind.Sequential)]
    public struct POINT { public int X; public int Y; }

    [StructLayout(LayoutKind.Sequential)]
    public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }

    [StructLayout(LayoutKind.Sequential)]
    public struct INPUT {
        public uint type;
        public INPUTUNION U;
    }

    [StructLayout(LayoutKind.Explicit)]
    public struct INPUTUNION {
        [FieldOffset(0)] public MOUSEINPUT mi;
        [FieldOffset(0)] public KEYBDINPUT ki;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct MOUSEINPUT {
        public int dx;
        public int dy;
        public uint mouseData;
        public uint dwFlags;
        public uint time;
        public IntPtr dwExtraInfo;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct KEYBDINPUT {
        public ushort wVk;
        public ushort wScan;
        public uint dwFlags;
        public uint time;
        public IntPtr dwExtraInfo;
    }

    public const uint MOUSEEVENTF_LEFTDOWN = 0x0002;
    public const uint MOUSEEVENTF_LEFTUP = 0x0004;
    public const uint MOUSEEVENTF_RIGHTDOWN = 0x0008;
    public const uint MOUSEEVENTF_RIGHTUP = 0x0010;
    public const uint MOUSEEVENTF_MIDDLEDOWN = 0x0020;
    public const uint MOUSEEVENTF_MIDDLEUP = 0x0040;
    public const uint MOUSEEVENTF_WHEEL = 0x0800;
    public const uint MOUSEEVENTF_HWHEEL = 0x01000;

    public const uint INPUT_KEYBOARD = 1;
    public const uint KEYEVENTF_KEYUP = 0x0002;
    public const uint KEYEVENTF_UNICODE = 0x0004;

    public static readonly IntPtr HWND_TOPMOST = new IntPtr(-1);
    public static readonly IntPtr HWND_NOTOPMOST = new IntPtr(-2);
    public const uint SWP_NOSIZE = 0x0001;
    public const uint SWP_NOMOVE = 0x0002;
    public const uint SWP_SHOWWINDOW = 0x0040;

    private static readonly Random rng = new Random();

    static NtDesktopWin32() {
        try { SetProcessDpiAwarenessContext(new IntPtr(-4)); }
        catch { try { SetProcessDPIAware(); } catch {} }
        try { timeBeginPeriod(1); } catch {}
    }

    public static int ScreenWidth() { return GetSystemMetrics(0); }
    public static int ScreenHeight() { return GetSystemMetrics(1); }

    public static string ActiveWindowTitle() {
        IntPtr h = GetForegroundWindow();
        if (h == IntPtr.Zero) return "";
        StringBuilder sb = new StringBuilder(512);
        GetWindowText(h, sb, 512);
        return sb.ToString();
    }

    public static string ActiveWindowProcess() {
        IntPtr h = GetForegroundWindow();
        if (h == IntPtr.Zero) return "";
        uint pid = 0;
        GetWindowThreadProcessId(h, out pid);
        try { return Process.GetProcessById((int)pid).ProcessName; } catch { return ""; }
    }

    public static int AutoDuration(double dist) {
        double d = 52 + 28 * Math.Log(1 + dist / 80.0, 2);
        d += rng.Next(-6, 10);
        return (int)Math.Max(50, Math.Min(185, d));
    }

    private static double Smoother(double t) { return t * t * t * (t * (t * 6 - 15) + 10); }

    public static bool SettleAt(int x, int y) {
        for (int k = 0; k < 4; k++) {
            SetCursorPos(x, y);
            POINT p;
            if (GetCursorPos(out p) && Math.Abs(p.X - x) <= 1 && Math.Abs(p.Y - y) <= 1) return true;
            Thread.Sleep(5);
        }
        return false;
    }

    public static void SmoothMove(int targetX, int targetY, int durationMs) {
        POINT start;
        if (!GetCursorPos(out start)) { SettleAt(targetX, targetY); return; }
        double dx = targetX - start.X;
        double dy = targetY - start.Y;
        double dist = Math.Sqrt(dx * dx + dy * dy);
        if (dist < 3) { SettleAt(targetX, targetY); return; }
        if (durationMs < 0) durationMs = AutoDuration(dist);
        if (durationMs <= 8) { SettleAt(targetX, targetY); return; }

        double nx = -dy / dist;
        double ny = dx / dist;
        double bend = Math.Min(28.0, dist * 0.045) * (rng.Next(0, 2) == 0 ? 1 : -1) * (0.5 + rng.NextDouble() * 0.5);
        double c1x = start.X + dx * 0.30 + nx * bend, c1y = start.Y + dy * 0.30 + ny * bend;
        double c2x = start.X + dx * 0.72 + nx * bend * 0.5, c2y = start.Y + dy * 0.72 + ny * bend * 0.5;

        int steps = Math.Max(8, Math.Min(45, durationMs / 6));
        Stopwatch sw = Stopwatch.StartNew();
        for (int i = 1; i <= steps; i++) {
            double t = Smoother((double)i / steps);
            double u = 1.0 - t;
            double px = u * u * u * start.X + 3 * u * u * t * c1x + 3 * u * t * t * c2x + t * t * t * targetX;
            double py = u * u * u * start.Y + 3 * u * u * t * c1y + 3 * u * t * t * c2y + t * t * t * targetY;
            SetCursorPos((int)Math.Round(px), (int)Math.Round(py));
            int due = (int)((long)durationMs * i / steps);
            int wait = due - (int)sw.ElapsedMilliseconds;
            if (wait > 0) Thread.Sleep(wait);
        }
        SettleAt(targetX, targetY);
    }

    public static void Click(string button, int x, int y, int count, int moveMs) {
        if (x >= 0 && y >= 0) {
            SmoothMove(x, y, moveMs);
            Thread.Sleep(rng.Next(18, 32));
        }
        uint down = MOUSEEVENTF_LEFTDOWN;
        uint up = MOUSEEVENTF_LEFTUP;
        if (button == "right") { down = MOUSEEVENTF_RIGHTDOWN; up = MOUSEEVENTF_RIGHTUP; }
        else if (button == "middle") { down = MOUSEEVENTF_MIDDLEDOWN; up = MOUSEEVENTF_MIDDLEUP; }

        int n = Math.Max(1, Math.Min(3, count));
        for (int i = 0; i < n; i++) {
            mouse_event(down, 0, 0, 0, UIntPtr.Zero);
            Thread.Sleep(rng.Next(20, 38));
            mouse_event(up, 0, 0, 0, UIntPtr.Zero);
            if (i + 1 < n) Thread.Sleep(rng.Next(32, 52));
        }
    }

    public static void MouseButton(string button, bool isDown, int x, int y) {
        if (x >= 0 && y >= 0) {
            SmoothMove(x, y, -1);
            Thread.Sleep(rng.Next(18, 35));
        }
        uint flag = isDown ? MOUSEEVENTF_LEFTDOWN : MOUSEEVENTF_LEFTUP;
        if (button == "right") flag = isDown ? MOUSEEVENTF_RIGHTDOWN : MOUSEEVENTF_RIGHTUP;
        else if (button == "middle") flag = isDown ? MOUSEEVENTF_MIDDLEDOWN : MOUSEEVENTF_MIDDLEUP;
        mouse_event(flag, 0, 0, 0, UIntPtr.Zero);
    }

    public static void Drag(int startX, int startY, int endX, int endY) {
        if (startX >= 0 && startY >= 0) {
            SmoothMove(startX, startY, -1);
            Thread.Sleep(rng.Next(35, 60));
        }
        mouse_event(MOUSEEVENTF_LEFTDOWN, 0, 0, 0, UIntPtr.Zero);
        Thread.Sleep(rng.Next(45, 75));
        POINT cur;
        double dist = 0;
        if (GetCursorPos(out cur)) {
            double ddx = endX - cur.X;
            double ddy = endY - cur.Y;
            dist = Math.Sqrt(ddx * ddx + ddy * ddy);
        }
        SmoothMove(endX, endY, Math.Max(160, AutoDuration(dist) + 45));
        Thread.Sleep(rng.Next(35, 65));
        mouse_event(MOUSEEVENTF_LEFTUP, 0, 0, 0, UIntPtr.Zero);
    }

    public static void Scroll(string dir, int amount, int x, int y) {
        if (x >= 0 && y >= 0) {
            SmoothMove(x, y, -1);
            Thread.Sleep(rng.Next(20, 40));
        }
        int clicks = Math.Max(1, Math.Min(60, amount));
        bool horizontal = (dir == "left" || dir == "right");
        int sign = (dir == "up" || dir == "right") ? 1 : -1;
        for (int i = 0; i < clicks; i++) {
            mouse_event(horizontal ? MOUSEEVENTF_HWHEEL : MOUSEEVENTF_WHEEL, 0, 0, 120 * sign, UIntPtr.Zero);
            if (i + 1 < clicks) Thread.Sleep(rng.Next(10, 20));
        }
    }

    private static void FlushUnicode(List<ushort> buf) {
        if (buf.Count == 0) return;
        INPUT[] inputs = new INPUT[buf.Count * 2];
        for (int i = 0; i < buf.Count; i++) {
            inputs[2 * i].type = INPUT_KEYBOARD;
            inputs[2 * i].U.ki.wVk = 0;
            inputs[2 * i].U.ki.wScan = buf[i];
            inputs[2 * i].U.ki.dwFlags = KEYEVENTF_UNICODE;
            inputs[2 * i + 1].type = INPUT_KEYBOARD;
            inputs[2 * i + 1].U.ki.wVk = 0;
            inputs[2 * i + 1].U.ki.wScan = buf[i];
            inputs[2 * i + 1].U.ki.dwFlags = KEYEVENTF_UNICODE | KEYEVENTF_KEYUP;
        }
        SendInput((uint)inputs.Length, inputs, Marshal.SizeOf(typeof(INPUT)));
        buf.Clear();
    }

    public static void TypeUnicode(string text, int delayMs) {
        if (string.IsNullOrEmpty(text)) return;
        bool burst = delayMs <= 0 || text.Length > 70;
        int baseD = delayMs > 0 ? Math.Min(40, delayMs) : 6;
        List<ushort> buf = new List<ushort>();
        for (int idx = 0; idx < text.Length; idx++) {
            char ch = text[idx];
            if (ch == (char)13) continue;
            if (ch == (char)10 || ch == (char)9) {
                FlushUnicode(buf);
                byte vk = ch == (char)10 ? (byte)0x0D : (byte)0x09;
                keybd_event(vk, 0, 0, UIntPtr.Zero);
                Thread.Sleep(10);
                keybd_event(vk, 0, KEYEVENTF_KEYUP, UIntPtr.Zero);
                Thread.Sleep(burst ? 2 : 12);
                continue;
            }
            buf.Add((ushort)ch);
            if (burst) {
                if (buf.Count >= 64 && !(char.IsHighSurrogate(ch) && idx + 1 < text.Length)) { FlushUnicode(buf); Thread.Sleep(1); }
                continue;
            }
            if (buf.Count >= 2) {
                FlushUnicode(buf);
                Thread.Sleep(Math.Max(3, baseD));
            }
        }
        FlushUnicode(buf);
    }

    public static void PressVk(byte[] modifiers, byte mainKey, int holdMs) {
        foreach (byte m in modifiers) {
            keybd_event(m, 0, 0, UIntPtr.Zero);
            Thread.Sleep(12);
        }
        if (mainKey != 0) {
            keybd_event(mainKey, 0, 0, UIntPtr.Zero);
            Thread.Sleep(Math.Max(25, Math.Min(5000, holdMs)));
            keybd_event(mainKey, 0, KEYEVENTF_KEYUP, UIntPtr.Zero);
        } else if (holdMs > 0) {
            Thread.Sleep(Math.Min(5000, holdMs));
        }
        for (int i = modifiers.Length - 1; i >= 0; i--) {
            Thread.Sleep(10);
            keybd_event(modifiers[i], 0, KEYEVENTF_KEYUP, UIntPtr.Zero);
        }
    }

    public static bool IsForeground(IntPtr hWnd) {
        return hWnd != IntPtr.Zero && GetForegroundWindow() == hWnd;
    }

    private static bool ForceForeground(IntPtr hWnd) {
        IntPtr fg = GetForegroundWindow();
        uint dummy = 0;
        uint fgThread = fg != IntPtr.Zero ? GetWindowThreadProcessId(fg, out dummy) : 0;
        uint targetThread = GetWindowThreadProcessId(hWnd, out dummy);
        uint curThread = GetCurrentThreadId();
        bool attachedFg = false, attachedTarget = false;
        try {
            if (fgThread != 0 && fgThread != curThread) attachedFg = AttachThreadInput(curThread, fgThread, true);
            if (targetThread != 0 && targetThread != curThread) attachedTarget = AttachThreadInput(curThread, targetThread, true);
            BringWindowToTop(hWnd);
            SetWindowPos(hWnd, HWND_TOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_SHOWWINDOW);
            SetWindowPos(hWnd, HWND_NOTOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_SHOWWINDOW);
            SetForegroundWindow(hWnd);
        } finally {
            if (attachedTarget) AttachThreadInput(curThread, targetThread, false);
            if (attachedFg) AttachThreadInput(curThread, fgThread, false);
        }
        Thread.Sleep(90);
        return IsForeground(hWnd);
    }

    private static bool ForceForegroundWithAltUnlock(IntPtr hWnd) {
        keybd_event(0x12, 0, 0, UIntPtr.Zero);
        Thread.Sleep(30);
        keybd_event(0x12, 0, KEYEVENTF_KEYUP, UIntPtr.Zero);
        Thread.Sleep(70);
        return ForceForeground(hWnd);
    }

    public static int FocusWindowByQuery(string query, bool maximize) {
        string q = (query ?? "").Trim().ToLowerInvariant();
        if (string.IsNullOrEmpty(q)) return 0;
        if (q.EndsWith(".exe")) q = q.Substring(0, q.Length - 4);
        IntPtr found = IntPtr.Zero;
        int bestScore = 0;
        EnumWindows((hWnd, lParam) => {
            if (!IsWindowVisible(hWnd)) return true;
            StringBuilder sb = new StringBuilder(512);
            GetWindowText(hWnd, sb, 512);
            string title = sb.ToString();
            if (string.IsNullOrWhiteSpace(title)) return true;
            uint pid;
            GetWindowThreadProcessId(hWnd, out pid);
            string procName = "";
            try { procName = Process.GetProcessById((int)pid).ProcessName; } catch { }
            string p = procName.ToLowerInvariant();
            string t = title.ToLowerInvariant();
            int score = 0;
            if (p == q) score = 100;
            else if (p.Contains(q)) score = 80;
            else if (t.StartsWith(q)) score = 70;
            else if (t.Contains(q)) score = 60;
            if (score > bestScore) {
                bestScore = score;
                found = hWnd;
            }
            return score < 100;
        }, IntPtr.Zero);

        if (found == IntPtr.Zero) return 0;
        if (IsIconic(found)) ShowWindow(found, 9);
        if (maximize) ShowWindow(found, 3);
        if (IsForeground(found)) return 1;
        if (ForceForeground(found)) return 1;
        if (ForceForegroundWithAltUnlock(found)) return 1;
        return IsForeground(found) ? 1 : 2;
    }

    public static string EscJson(string s) {
        if (string.IsNullOrEmpty(s)) return "";
        return s.Replace("\\\\", "\\\\\\\\").Replace("\\"", "\\\\\\"").Replace("\\r", " ").Replace("\\n", " ").Replace("\\t", " ");
    }

    public static string ListWindowsJson() {
        List<string> items = new List<string>();
        EnumWindows((hWnd, lParam) => {
            if (!IsWindowVisible(hWnd)) return true;
            StringBuilder sb = new StringBuilder(512);
            GetWindowText(hWnd, sb, 512);
            string title = sb.ToString().Trim();
            if (string.IsNullOrEmpty(title)) return true;
            RECT r;
            GetWindowRect(hWnd, out r);
            int w = Math.Max(0, r.Right - r.Left);
            int h = Math.Max(0, r.Bottom - r.Top);
            if (w < 40 && h < 40 && !IsIconic(hWnd)) return true;
            uint pid = 0;
            GetWindowThreadProcessId(hWnd, out pid);
            string procName = "";
            try { procName = Process.GetProcessById((int)pid).ProcessName; } catch {}
            string item = "{"
                + "\\"hwnd\\":" + hWnd.ToInt64() + ","
                + "\\"title\\":\\"" + EscJson(title) + "\\","
                + "\\"process\\":\\"" + EscJson(procName) + "\\","
                + "\\"pid\\":" + pid + ","
                + "\\"x\\":" + r.Left + ","
                + "\\"y\\":" + r.Top + ","
                + "\\"width\\":" + w + ","
                + "\\"height\\":" + h + ","
                + "\\"minimized\\":" + (IsIconic(hWnd) ? "true" : "false") + ","
                + "\\"maximized\\":" + (IsZoomed(hWnd) ? "true" : "false")
                + "}";
            items.Add(item);
            return items.Count < 40;
        }, IntPtr.Zero);
        return "[" + string.Join(",", items.ToArray()) + "]";
    }

    private static string CleanRole(ControlType ct) {
        if (ct == null) return "Control";
        string p = ct.ProgrammaticName ?? "Control";
        int dot = p.IndexOf('.');
        return dot >= 0 ? p.Substring(dot + 1) : p;
    }

    public static string Bounded(Func<string> fn, int timeoutMs) {
        string result = null;
        System.Threading.Thread th = new System.Threading.Thread(() => {
            try { result = fn(); } catch { }
        });
        th.IsBackground = true;
        th.Start();
        if (!th.Join(timeoutMs)) return null;
        return result;
    }

    public static string FastHitTestJson(int x, int y) {
        IntPtr hwnd = WindowFromPoint(new POINT { X = x, Y = y });
        if (hwnd == IntPtr.Zero) return "null";
        StringBuilder cls = new StringBuilder(256);
        StringBuilder txt = new StringBuilder(512);
        GetClassName(hwnd, cls, cls.Capacity);
        GetWindowText(hwnd, txt, txt.Capacity);
        RECT r;
        GetWindowRect(hwnd, out r);
        string name = txt.ToString().Trim();
        if (name.Length > 240) name = name.Substring(0, 240);
        return "{\\"role\\":\\"" + EscJson(cls.ToString()) + "\\",\\"name\\":\\"" + EscJson(name) + "\\",\\"cx\\":" + x + ",\\"cy\\":" + y + ",\\"x\\":" + r.Left + ",\\"y\\":" + r.Top + ",\\"width\\":" + (r.Right-r.Left) + ",\\"height\\":" + (r.Bottom-r.Top) + "}";
    }

    public static string HitTestJson(int x, int y) {
        try {
            AutomationElement el = AutomationElement.FromPoint(new System.Windows.Point(x, y));
            if (el == null) return "null";
            string name = (el.Current.Name ?? "").Trim();
            string role = CleanRole(el.Current.ControlType);
            Rect r = el.Current.BoundingRectangle;
            if (r.IsEmpty || double.IsInfinity(r.Left) || double.IsInfinity(r.Top) || r.Width <= 0 || r.Height <= 0) {
                return "null";
            }
            int rx = (int)Math.Round(r.Left);
            int ry = (int)Math.Round(r.Top);
            int rw = (int)Math.Round(r.Width);
            int rh = (int)Math.Round(r.Height);
            int cx = rx + rw / 2;
            int cy = ry + rh / 2;
            return "{"
                + "\\"role\\":\\"" + EscJson(role) + "\\","
                + "\\"name\\":\\"" + EscJson(name) + "\\","
                + "\\"cx\\":" + cx + ","
                + "\\"cy\\":" + cy + ","
                + "\\"x\\":" + rx + ","
                + "\\"y\\":" + ry + ","
                + "\\"width\\":" + rw + ","
                + "\\"height\\":" + rh
                + "}";
        } catch {
            return "null";
        }
    }

    public static string HitTestBounded(int x, int y, int timeoutMs) {
        return Bounded(() => HitTestJson(x, y), timeoutMs) ?? "null";
    }

    public static string InspectUiJson(int maxItems) {
        try {
            IntPtr fg = GetForegroundWindow();
            if (fg == IntPtr.Zero) return "[]";
            AutomationElement win = AutomationElement.FromHandle(fg);
            if (win == null) return "[]";

            CacheRequest cache = new CacheRequest();
            cache.Add(AutomationElement.NameProperty);
            cache.Add(AutomationElement.ControlTypeProperty);
            cache.Add(AutomationElement.BoundingRectangleProperty);
            cache.Add(AutomationElement.IsOffscreenProperty);
            cache.Add(AutomationElement.IsEnabledProperty);
            cache.TreeScope = TreeScope.Element | TreeScope.Descendants;

            Condition cond = new OrCondition(
                new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Button),
                new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Edit),
                new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Hyperlink),
                new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.TabItem),
                new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.MenuItem),
                new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.ComboBox),
                new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.CheckBox),
                new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.ListItem),
                new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.RadioButton)
            );

            int sw = ScreenWidth();
            int sh = ScreenHeight();
            List<string> items = new List<string>();
            HashSet<string> seen = new HashSet<string>();
            int seq = 0;

            using (cache.Activate()) {
                AutomationElementCollection els = win.FindAll(TreeScope.Descendants, cond);
                if (els == null) return "[]";
                foreach (AutomationElement el in els) {
                    if (items.Count >= maxItems) break;
                    try {
                        if (el.Cached.IsOffscreen || !el.Cached.IsEnabled) continue;
                        Rect r = el.Cached.BoundingRectangle;
                        if (r.IsEmpty || double.IsInfinity(r.Left) || r.Width < 8 || r.Height < 8) continue;
                        int rx = (int)Math.Round(r.Left);
                        int ry = (int)Math.Round(r.Top);
                        int rw = (int)Math.Round(r.Width);
                        int rh = (int)Math.Round(r.Height);
                        int cx = rx + rw / 2;
                        int cy = ry + rh / 2;
                        if (cx < 0 || cy < 0 || cx >= sw || cy >= sh) continue;
                        string name = (el.Cached.Name ?? "").Trim();
                        string role = CleanRole(el.Cached.ControlType);
                        if (string.IsNullOrEmpty(name) && role != "Edit") continue;
                        if (name.Length > 80) name = name.Substring(0, 80);
                        string dedup = role + "|" + name + "|" + (cx / 8) + "," + (cy / 8);
                        if (seen.Contains(dedup)) continue;
                        seen.Add(dedup);
                        seq++;
                        items.Add("{"
                            + "\\"id\\":" + seq + ","
                            + "\\"role\\":\\"" + EscJson(role) + "\\","
                            + "\\"name\\":\\"" + EscJson(name) + "\\","
                            + "\\"cx\\":" + cx + ","
                            + "\\"cy\\":" + cy + ","
                            + "\\"x\\":" + rx + ","
                            + "\\"y\\":" + ry + ","
                            + "\\"width\\":" + rw + ","
                            + "\\"height\\":" + rh
                            + "}");
                    } catch { continue; }
                }
            }
            return "[" + string.Join(",", items.ToArray()) + "]";
        } catch {
            return "[]";
        }
    }

    public static string InspectUiBounded(int maxItems, int timeoutMs) {
        return Bounded(() => InspectUiJson(maxItems), timeoutMs) ?? "[]";
    }

    public static string FindTargetJson(string query) {
        string q = (query ?? "").Trim().ToLowerInvariant();
        if (string.IsNullOrEmpty(q)) return "null";
        try {
            IntPtr fg = GetForegroundWindow();
            if (fg == IntPtr.Zero) return "null";
            AutomationElement win = AutomationElement.FromHandle(fg);
            if (win == null) return "null";

            CacheRequest cache = new CacheRequest();
            cache.Add(AutomationElement.NameProperty);
            cache.Add(AutomationElement.ControlTypeProperty);
            cache.Add(AutomationElement.BoundingRectangleProperty);
            cache.Add(AutomationElement.IsOffscreenProperty);
            cache.Add(AutomationElement.IsEnabledProperty);
            cache.TreeScope = TreeScope.Element | TreeScope.Descendants;

            Condition cond = new OrCondition(
                new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Button),
                new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Edit),
                new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Hyperlink),
                new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.TabItem),
                new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.MenuItem),
                new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.ComboBox),
                new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.CheckBox),
                new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.ListItem),
                new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.RadioButton),
                new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Text)
            );

            int sw = ScreenWidth();
            int sh = ScreenHeight();
            int bestScore = 0;
            string bestJson = "null";

            using (cache.Activate()) {
                AutomationElementCollection els = win.FindAll(TreeScope.Descendants, cond);
                if (els == null) return "null";
                foreach (AutomationElement el in els) {
                    try {
                        if (el.Cached.IsOffscreen || !el.Cached.IsEnabled) continue;
                        string name = (el.Cached.Name ?? "").Trim();
                        if (string.IsNullOrEmpty(name)) continue;
                        Rect r = el.Cached.BoundingRectangle;
                        if (r.IsEmpty || double.IsInfinity(r.Left) || r.Width < 6 || r.Height < 6) continue;
                        int rx = (int)Math.Round(r.Left);
                        int ry = (int)Math.Round(r.Top);
                        int rw = (int)Math.Round(r.Width);
                        int rh = (int)Math.Round(r.Height);
                        int cx = rx + rw / 2;
                        int cy = ry + rh / 2;
                        if (cx < 0 || cy < 0 || cx >= sw || cy >= sh) continue;

                        string nl = name.ToLowerInvariant();
                        int score = 0;
                        if (nl == q) score = 100;
                        else if (nl.StartsWith(q)) score = 85;
                        else if (nl.Contains(q)) score = 70;
                        else if (q.Contains(nl) && nl.Length >= 3) score = 55;
                        if (score == 0) continue;

                        string role = CleanRole(el.Cached.ControlType);
                        if (role != "Text") score += 5;

                        if (score > bestScore) {
                            bestScore = score;
                            bestJson = "{"
                                + "\\"role\\":\\"" + EscJson(role) + "\\","
                                + "\\"name\\":\\"" + EscJson(name.Length > 80 ? name.Substring(0, 80) : name) + "\\","
                                + "\\"cx\\":" + cx + ","
                                + "\\"cy\\":" + cy + ","
                                + "\\"x\\":" + rx + ","
                                + "\\"y\\":" + ry + ","
                                + "\\"width\\":" + rw + ","
                                + "\\"height\\":" + rh
                                + "}";
                        }
                    } catch { continue; }
                }
            }
            return bestJson;
        } catch {
            return "null";
        }
    }

    public static string FindTargetBounded(string query, int timeoutMs) {
        return Bounded(() => FindTargetJson(query), timeoutMs) ?? "null";
    }

    public static string FocusTargetJson(string query) {
        try {
            AutomationElement el = FindBestByName(query);
            if (el == null) return "null";
            string name = (el.Current.Name ?? "").Trim();
            string role = CleanRole(el.Current.ControlType);
            Rect r = el.Current.BoundingRectangle;
            bool focused = false;
            try { el.SetFocus(); focused = true; } catch { focused = false; }
            Thread.Sleep(25);
            int rx = (int)Math.Round(r.Left);
            int ry = (int)Math.Round(r.Top);
            int rw = (int)Math.Round(r.Width);
            int rh = (int)Math.Round(r.Height);
            return "{"
                + "\\"role\\":\\"" + EscJson(role) + "\\","
                + "\\"name\\":\\"" + EscJson(name.Length > 80 ? name.Substring(0, 80) : name) + "\\","
                + "\\"cx\\":" + (rx + rw / 2) + ","
                + "\\"cy\\":" + (ry + rh / 2) + ","
                + "\\"x\\":" + rx + ","
                + "\\"y\\":" + ry + ","
                + "\\"width\\":" + rw + ","
                + "\\"height\\":" + rh + ","
                + "\\"focused\\":" + (focused ? "true" : "false")
                + "}";
        } catch {
            return "null";
        }
    }

    public static string FocusTargetBounded(string query, int timeoutMs) {
        return Bounded(() => FocusTargetJson(query), timeoutMs) ?? "null";
    }

    public static string EnsureNoDialogJson() {
        try {
            IntPtr fg = GetForegroundWindow();
            StringBuilder cls = new StringBuilder(256);
            GetClassName(fg, cls, 256);
            bool dialog = cls.ToString() == "#32770";
            return "{\\"dialog\\":" + (dialog ? "true" : "false") + ",\\"window\\":\\"" + EscJson(ActiveWindowTitle()) + "\\"}";
        } catch {
            return "{\\"dialog\\":false,\\"window\\":\\"\\"}";
        }
    }

    private static AutomationElement FindBestByName(string query) {
        string q = (query ?? "").Trim().ToLowerInvariant();
        if (q.Length == 0) return null;
        IntPtr fg = GetForegroundWindow();
        if (fg == IntPtr.Zero) return null;
        AutomationElement win = AutomationElement.FromHandle(fg);
        if (win == null) return null;

        CacheRequest cache = new CacheRequest();
        cache.Add(AutomationElement.NameProperty);
        cache.Add(AutomationElement.ControlTypeProperty);
        cache.Add(AutomationElement.BoundingRectangleProperty);
        cache.Add(AutomationElement.IsOffscreenProperty);
        cache.Add(AutomationElement.IsEnabledProperty);
        cache.TreeScope = TreeScope.Element | TreeScope.Descendants;

        Condition cond = new OrCondition(
            new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Button),
            new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Edit),
            new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Hyperlink),
            new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.TabItem),
            new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.MenuItem),
            new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.ComboBox),
            new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.CheckBox),
            new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.ListItem),
            new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.RadioButton),
            new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Text)
        );

        int sw = ScreenWidth();
        int sh = ScreenHeight();
        AutomationElement best = null;
        int bestScore = 0;

        using (cache.Activate()) {
            AutomationElementCollection els = win.FindAll(TreeScope.Descendants, cond);
            if (els == null) return null;
            foreach (AutomationElement el in els) {
                try {
                    if (el.Cached.IsOffscreen || !el.Cached.IsEnabled) continue;
                    string name = (el.Cached.Name ?? "").Trim();
                    if (name.Length == 0) continue;
                    Rect r = el.Cached.BoundingRectangle;
                    if (r.IsEmpty || double.IsInfinity(r.Left) || r.Width < 6 || r.Height < 6) continue;
                    int cx = (int)Math.Round(r.Left) + (int)Math.Round(r.Width) / 2;
                    int cy = (int)Math.Round(r.Top) + (int)Math.Round(r.Height) / 2;
                    if (cx < 0 || cy < 0 || cx >= sw || cy >= sh) continue;
                    string nl = name.ToLowerInvariant();
                    int score = 0;
                    if (nl == q) score = 100;
                    else if (nl.StartsWith(q)) score = 85;
                    else if (nl.Contains(q)) score = 70;
                    else if (q.Contains(nl) && nl.Length >= 3) score = 55;
                    if (score == 0) continue;
                    if (CleanRole(el.Cached.ControlType) != "Text") score += 5;
                    if (score > bestScore) { bestScore = score; best = el; }
                } catch { continue; }
            }
        }
        return best;
    }
}
'@

Add-Type -TypeDefinition $csharp -Language CSharp -ReferencedAssemblies UIAutomationClient, UIAutomationTypes, WindowsBase

function Resolve-VkCode([string]$k) {
    $u = $k.Trim().ToLowerInvariant()
    switch ($u) {
        "return" { return 0x0D }
        "enter" { return 0x0D }
        "kp_enter" { return 0x0D }
        "escape" { return 0x1B }
        "esc" { return 0x1B }
        "tab" { return 0x09 }
        "backspace" { return 0x08 }
        "back_space" { return 0x08 }
        "delete" { return 0x2E }
        "del" { return 0x2E }
        "insert" { return 0x2D }
        "space" { return 0x20 }
        " " { return 0x20 }
        "up" { return 0x26 }
        "arrowup" { return 0x26 }
        "down" { return 0x28 }
        "arrowdown" { return 0x28 }
        "left" { return 0x25 }
        "arrowleft" { return 0x25 }
        "right" { return 0x27 }
        "arrowright" { return 0x27 }
        "home" { return 0x24 }
        "end" { return 0x23 }
        "pageup" { return 0x21 }
        "page_up" { return 0x21 }
        "prior" { return 0x21 }
        "pagedown" { return 0x22 }
        "page_down" { return 0x22 }
        "next" { return 0x22 }
        "win" { return 0x5B }
        "super" { return 0x5B }
        "super_l" { return 0x5B }
        "meta" { return 0x5B }
        "f1" { return 0x70 }
        "f2" { return 0x71 }
        "f3" { return 0x72 }
        "f4" { return 0x73 }
        "f5" { return 0x74 }
        "f6" { return 0x75 }
        "f7" { return 0x76 }
        "f8" { return 0x77 }
        "f9" { return 0x78 }
        "f10" { return 0x79 }
        "f11" { return 0x7A }
        "f12" { return 0x7B }
        "plus" { return 0xBB }
        "equal" { return 0xBB }
        "=" { return 0xBB }
        "minus" { return 0xBD }
        "-" { return 0xBD }
        default {
            if ($u.Length -eq 1) {
                $ch = [int][char]$u.ToUpperInvariant()
                if (($ch -ge 0x30 -and $ch -le 0x39) -or ($ch -ge 0x41 -and $ch -le 0x5A)) {
                    return [byte]$ch
                }
            }
            return 0
        }
    }
}

Write-Output '{"ready":true}'

while ($null -ne ($line = [Console]::In.ReadLine())) {
    if ([string]::IsNullOrWhiteSpace($line)) { continue }
    $id = 0
    try {
        $req = $line | ConvertFrom-Json
        $id = $req.id
        $cmd = [string]$req.cmd

        switch ($cmd) {
            "exit" {
                break
            }
            "cursor" {
                $pt = New-Object NtDesktopWin32+POINT
                [void][NtDesktopWin32]::GetCursorPos([ref]$pt)
                $res = @{
                    id = $id
                    ok = $true
                    x = $pt.X
                    y = $pt.Y
                    screenW = [NtDesktopWin32]::ScreenWidth()
                    screenH = [NtDesktopWin32]::ScreenHeight()
                    activeTitle = [NtDesktopWin32]::ActiveWindowTitle()
                    activeProc = [NtDesktopWin32]::ActiveWindowProcess()
                }
                Write-Output ($res | ConvertTo-Json -Compress)
            }
            "move" {
                $dur = if ($null -ne $req.durationMs) { [int]$req.durationMs } else { -1 }
                [NtDesktopWin32]::SmoothMove([int]$req.x, [int]$req.y, $dur)
                $pt = New-Object NtDesktopWin32+POINT
                [void][NtDesktopWin32]::GetCursorPos([ref]$pt)
                $hit = [NtDesktopWin32]::FastHitTestJson($pt.X, $pt.Y)
                $at = [NtDesktopWin32]::EscJson([NtDesktopWin32]::ActiveWindowTitle())
                Write-Output ("{""id"":$id,""ok"":true,""x"":$($pt.X),""y"":$($pt.Y),""activeTitle"":""$at"",""hit"":$hit}")
            }
            "click" {
                $btn = if ($req.button) { [string]$req.button } else { "left" }
                $cnt = if ($null -ne $req.count) { [int]$req.count } elseif ([bool]$req.double) { 2 } else { 1 }
                $mv = if ($null -ne $req.moveMs) { [int]$req.moveMs } else { -1 }
                [NtDesktopWin32]::Click($btn, [int]$req.x, [int]$req.y, $cnt, $mv)
                $pt = New-Object NtDesktopWin32+POINT
                [void][NtDesktopWin32]::GetCursorPos([ref]$pt)
                $hit = [NtDesktopWin32]::FastHitTestJson($pt.X, $pt.Y)
                $at = [NtDesktopWin32]::EscJson([NtDesktopWin32]::ActiveWindowTitle())
                Write-Output ("{""id"":$id,""ok"":true,""x"":$($pt.X),""y"":$($pt.Y),""activeTitle"":""$at"",""hit"":$hit}")
            }
            "mouseButton" {
                $btn = if ($req.button) { [string]$req.button } else { "left" }
                [NtDesktopWin32]::MouseButton($btn, [bool]$req.down, [int]$req.x, [int]$req.y)
                Write-Output (@{ id = $id; ok = $true; activeTitle = [NtDesktopWin32]::ActiveWindowTitle() } | ConvertTo-Json -Compress)
            }
            "drag" {
                [NtDesktopWin32]::Drag([int]$req.startX, [int]$req.startY, [int]$req.endX, [int]$req.endY)
                $pt = New-Object NtDesktopWin32+POINT
                [void][NtDesktopWin32]::GetCursorPos([ref]$pt)
                Write-Output (@{ id = $id; ok = $true; x = $pt.X; y = $pt.Y; activeTitle = [NtDesktopWin32]::ActiveWindowTitle() } | ConvertTo-Json -Compress)
            }
            "scroll" {
                $dir = if ($req.direction) { [string]$req.direction } else { "down" }
                $amt = if ($null -ne $req.amount) { [int]$req.amount } else { 3 }
                $sx = if ($null -ne $req.x) { [int]$req.x } else { -1 }
                $sy = if ($null -ne $req.y) { [int]$req.y } else { -1 }
                [NtDesktopWin32]::Scroll($dir, $amt, $sx, $sy)
                Write-Output (@{ id = $id; ok = $true; activeTitle = [NtDesktopWin32]::ActiveWindowTitle() } | ConvertTo-Json -Compress)
            }
            "type" {
                if ([bool]$req.clear) {
                    [NtDesktopWin32]::PressVk([byte[]]@(0x11), [byte]0x41, 20)
                    [System.Threading.Thread]::Sleep(15)
                    [NtDesktopWin32]::PressVk([byte[]]@(), [byte]0x08, 20)
                    [System.Threading.Thread]::Sleep(15)
                }
                $dl = if ($null -ne $req.delayMs) { [int]$req.delayMs } else { 0 }
                [NtDesktopWin32]::TypeUnicode([string]$req.text, $dl)
                Write-Output (@{ id = $id; ok = $true; activeTitle = [NtDesktopWin32]::ActiveWindowTitle() } | ConvertTo-Json -Compress)
            }
            "key" {
                $combo = ([string]$req.key).Trim()
                $parts = $combo -split '\\+'
                $mods = New-Object System.Collections.Generic.List[byte]
                $mainKey = [byte]0
                foreach ($p in $parts) {
                    $pl = $p.Trim().ToLowerInvariant()
                    if ($pl -eq "ctrl" -or $pl -eq "control") { $mods.Add(0x11) }
                    elseif ($pl -eq "alt" -or $pl -eq "menu") { $mods.Add(0x12) }
                    elseif ($pl -eq "shift") { $mods.Add(0x10) }
                    elseif ($pl -eq "win" -or $pl -eq "super" -or $pl -eq "meta" -or $pl -eq "cmd") { $mods.Add(0x5B) }
                    else { $mainKey = Resolve-VkCode $pl }
                }
                $hm = if ($null -ne $req.holdMs) { [int]$req.holdMs } else { 30 }
                if ($mainKey -eq 0 -and $mods.Count -eq 0 -and $combo.Length -eq 1) {
                    [NtDesktopWin32]::TypeUnicode($combo, 10)
                } else {
                    [NtDesktopWin32]::PressVk($mods.ToArray(), $mainKey, $hm)
                }
                Write-Output (@{ id = $id; ok = $true; activeTitle = [NtDesktopWin32]::ActiveWindowTitle() } | ConvertTo-Json -Compress)
            }
            "windows" {
                $jsonArr = [NtDesktopWin32]::ListWindowsJson()
                Write-Output ("{""id"":$id,""ok"":true,""windows"":$jsonArr}")
            }
            "focusWindow" {
                $r = [NtDesktopWin32]::FocusWindowByQuery([string]$req.query, [bool]$req.maximize)
                $at = [NtDesktopWin32]::ActiveWindowTitle()
                $ap = [NtDesktopWin32]::ActiveWindowProcess()
                Write-Output (@{ id = $id; ok = $true; found = ($r -ne 0); focused = ($r -eq 1); activeTitle = $at; activeProc = $ap } | ConvertTo-Json -Compress)
            }
            "foreground" {
                Write-Output (@{ id = $id; ok = $true; activeTitle = [NtDesktopWin32]::ActiveWindowTitle(); activeProc = [NtDesktopWin32]::ActiveWindowProcess() } | ConvertTo-Json -Compress)
            }
            "hitTest" {
                $hit = [NtDesktopWin32]::FastHitTestJson([int]$req.x, [int]$req.y)
                Write-Output ("{""id"":$id,""ok"":true,""hit"":$hit}")
            }
            "inspectUi" {
                $max = if ($null -ne $req.maxItems) { [int]$req.maxItems } else { 40 }
                $arr = [NtDesktopWin32]::InspectUiBounded($max, 6000)
                $at = [NtDesktopWin32]::EscJson([NtDesktopWin32]::ActiveWindowTitle())
                $ap = [NtDesktopWin32]::EscJson([NtDesktopWin32]::ActiveWindowProcess())
                Write-Output ("{""id"":$id,""ok"":true,""activeTitle"":""$at"",""activeProc"":""$ap"",""elements"":$arr}")
            }
            "findTarget" {
                $found = [NtDesktopWin32]::FindTargetBounded([string]$req.query, 6000)
                Write-Output ("{""id"":$id,""ok"":true,""element"":$found}")
            }
            "focusTarget" {
                $found = [NtDesktopWin32]::FocusTargetBounded([string]$req.query, 6000)
                Write-Output ("{""id"":$id,""ok"":true,""element"":$found}")
            }
            "ensureNoDialog" {
                $r = [NtDesktopWin32]::EnsureNoDialogJson()
                Write-Output ("{""id"":$id,""ok"":true,""result"":$r}")
            }
            default {
                Write-Output (@{ id = $id; ok = $false; error = "Unknown cmd: $cmd" } | ConvertTo-Json -Compress)
            }
        }
    } catch {
        Write-Output (@{ id = $id; ok = $false; error = $_.Exception.Message } | ConvertTo-Json -Compress)
    }
}
`;
function windowMatchesQuery(title, proc, query) {
  let q = String(query ?? "").trim().toLowerCase();
  if (!q) return false;
  if (q.endsWith(".exe")) q = q.slice(0, -4);
  const t = String(title ?? "").toLowerCase();
  const p = String(proc ?? "").toLowerCase();
  return p.length > 0 && p.includes(q) || t.includes(q);
}
class Win32Worker {
  proc = null;
  readyPromise = null;
  seq = 0;
  bootId = 0;
  pending = /* @__PURE__ */ new Map();
  buf = "";
  scriptPath = null;
  timeoutStreak = 0;
  bootErr = "";
  async ensure() {
    if (this.proc && !this.proc.killed && this.readyPromise) return this.readyPromise;
    this.readyPromise = new Promise((resolve, reject) => {
      try {
        this.bootErr = "";
        const scriptPath = path.join(os.tmpdir(), `nt-studio-win32-worker-${process.pid}-${++this.bootId}.ps1`);
        fs.writeFileSync(scriptPath, "\uFEFF" + PS_WORKER_SCRIPT, "utf8");
        this.scriptPath = scriptPath;
        const child = child_process.spawn(
          "powershell.exe",
          ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", scriptPath],
          { stdio: ["pipe", "pipe", "pipe"], windowsHide: true }
        );
        this.proc = child;
        this.buf = "";
        let settled = false;
        const bootTimer = setTimeout(() => {
          if (!settled) {
            settled = true;
            reject(new Error("انتهت مهلة تشغيل محرك سطح المكتب Win32" + (this.bootErr ? `: ${this.bootErr.slice(-300)}` : "")));
            try {
              child.kill();
            } catch {
            }
          }
        }, 3e4);
        child.stdout.setEncoding("utf8");
        child.stdout.on("data", (chunk) => {
          this.buf += chunk;
          let idx;
          while ((idx = this.buf.indexOf("\n")) >= 0) {
            const line = this.buf.slice(0, idx).trim();
            this.buf = this.buf.slice(idx + 1);
            if (!line || !line.startsWith("{")) continue;
            try {
              const msg = JSON.parse(line);
              if (msg.ready && !settled) {
                settled = true;
                clearTimeout(bootTimer);
                resolve();
                continue;
              }
              if (typeof msg.id === "number") {
                const p = this.pending.get(msg.id);
                if (p) {
                  this.pending.delete(msg.id);
                  clearTimeout(p.timer);
                  this.timeoutStreak = 0;
                  if (msg.ok === false) p.reject(new Error(msg.error || "فشل أمر Win32"));
                  else p.resolve(msg);
                }
              }
            } catch {
            }
          }
        });
        child.stderr.setEncoding("utf8");
        child.stderr.on("data", (chunk) => {
          this.bootErr = (this.bootErr + String(chunk)).slice(-2e3);
        });
        child.on("error", (e) => {
          if (!settled) {
            settled = true;
            clearTimeout(bootTimer);
            reject(e);
          }
          if (this.proc === child) {
            this.proc = null;
            this.readyPromise = null;
            this.rejectPending("تعذّر الاتصال بمحرك Win32");
          }
        });
        child.on("exit", () => {
          const ownsCurrent = this.proc === child;
          if (this.scriptPath === scriptPath) this.scriptPath = null;
          try {
            fs.unlinkSync(scriptPath);
          } catch {
          }
          if (ownsCurrent) {
            this.proc = null;
            this.readyPromise = null;
            this.rejectPending("أُغلق محرك Win32");
          }
          if (!settled) {
            settled = true;
            clearTimeout(bootTimer);
            reject(new Error("توقف محرك Win32 أثناء الإقلاع"));
          }
        });
      } catch (e) {
        reject(e instanceof Error ? e : new Error(String(e)));
      }
    });
    return this.readyPromise;
  }
  async call(cmd, payload = {}, timeoutMs = 1e4) {
    await this.ensure();
    if (!this.proc || this.proc.killed) throw new Error("محرك Win32 غير متاح");
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      const timer2 = setTimeout(() => {
        this.pending.delete(id);
        if (++this.timeoutStreak >= 2) {
          this.timeoutStreak = 0;
          try {
            this.destroy();
          } catch {
          }
        }
        reject(new Error(`انتهت مهلة أمر سطح المكتب (${cmd})`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer: timer2 });
      const line = JSON.stringify({ id, cmd, ...payload }) + "\n";
      const failWrite = (e) => {
        const pending2 = this.pending.get(id);
        if (!pending2) return;
        this.pending.delete(id);
        clearTimeout(pending2.timer);
        pending2.reject(e);
      };
      try {
        this.proc.stdin.write(line, "utf8", (e) => {
          if (e) failWrite(e);
        });
      } catch (e) {
        failWrite(e instanceof Error ? e : new Error(String(e)));
      }
    });
  }
  rejectPending(message) {
    for (const [, p] of this.pending) {
      clearTimeout(p.timer);
      p.reject(new Error(message));
    }
    this.pending.clear();
  }
  cleanupScript() {
    const f = this.scriptPath;
    this.scriptPath = null;
    if (f) {
      try {
        fs.unlinkSync(f);
      } catch {
      }
    }
  }
  destroy() {
    this.rejectPending("أُوقف محرك Win32");
    this.cleanupScript();
    const child = this.proc;
    this.proc = null;
    this.readyPromise = null;
    if (child) {
      try {
        child.stdin?.write('{"id":0,"cmd":"exit"}\n');
      } catch {
      }
      try {
        child.stdin?.end();
      } catch {
      }
      try {
        child.stdout?.removeAllListeners();
      } catch {
      }
      try {
        child.stderr?.removeAllListeners();
      } catch {
      }
      try {
        child.unref();
      } catch {
      }
      try {
        child.kill();
      } catch {
      }
    }
  }
}
const win32Worker = new Win32Worker();
const DEFAULT_LOGICAL = { w: 1280, h: 720 };
class DesktopController {
  state = {
    status: "idle",
    thought: "",
    stats: { clicks: 0, chars: 0, screenshots: 0, steps: 0, elapsedMs: 0 },
    plan: [],
    lastAction: null,
    lastActions: [],
    cursor: { x: 640, y: 360, nx: 0.5, ny: 0.5 },
    screenWidth: DEFAULT_LOGICAL.w,
    screenHeight: DEFAULT_LOGICAL.h,
    logicalWidth: DEFAULT_LOGICAL.w,
    logicalHeight: DEFAULT_LOGICAL.h,
    activeWindowTitle: "",
    activeWindowProcess: "",
    studioMinimized: false,
    stuck: null
  };
  runStartedAt = null;
  pausedAccumMs = 0;
  pauseStartedAt = null;
  ticker = null;
  pauseResolvers = [];
  takeoverReturnedFlag = false;
  logical = { ...DEFAULT_LOGICAL };
  observed = false;
  lastShot = null;
  stopCallback = null;
  ownerSessionId = null;
  leftButtonDown = false;
  frameFp = null;
  prevFp = null;
  cycleGuard = new ActionCycleGuard();
  lastZoom = null;
  constructor() {
    floatingHud.setCommandHandler((action) => {
      void this.control(action, this.ownerSessionId ?? void 0);
    });
  }
  setStopHandler(fn) {
    this.stopCallback = fn;
  }
  controlConflict(sessionId) {
    if (!this.ownerSessionId || this.ownerSessionId === sessionId || !this.ownerIsLive()) return null;
    return "سطح المكتب يتحكم به جلسة أخرى تعمل الآن؛ انتظر انتهاءها أو أوقفها قبل استخدام أدوات سطح المكتب.";
  }
  ownsSession(sessionId) {
    return this.ownerSessionId === sessionId;
  }
  ownerIsLive() {
    return this.ownerSessionId !== null && getSession(this.ownerSessionId)?.running === true;
  }
  startSession(sessionId) {
    const conflict = this.controlConflict(sessionId);
    if (conflict) {
      log.warn(conflict);
      return;
    }
    this.ownerSessionId = sessionId;
    this.runStartedAt = Date.now();
    this.pausedAccumMs = 0;
    this.pauseStartedAt = null;
    this.takeoverReturnedFlag = false;
    this.observed = false;
    this.lastShot = null;
    this.lastZoom = null;
    this.cycleGuard.reset();
    this.frameFp = null;
    this.state = {
      ...this.state,
      status: "thinking",
      thought: "يفحص سطح المكتب ويجهز خطة العمل…",
      stats: { clicks: 0, chars: 0, screenshots: 0, steps: 0, elapsedMs: 0 },
      plan: [],
      lastAction: null,
      lastActions: [],
      stuck: null,
      errorMessage: void 0
    };
    this.startTicker();
    this.syncScreenMetrics();
    this.broadcast();
  }
  endSession(reason, errorMessage) {
    if (this.ownerIsLive()) return;
    this.finishRun(reason, errorMessage);
  }
  finishRun(reason, errorMessage) {
    this.ownerSessionId = null;
    this.stopTicker();
    this.releasePauseWaiters();
    void this.releaseHeldButtons();
    const nextStatus = reason === "done" ? "done" : reason === "error" ? "error" : "idle";
    const nextThought = reason === "done" ? this.state.thought || "اكتملت المهمة بنجاح على سطح المكتب ✅" : reason === "stopped" ? "أُوقف الوكيل بناءً على طلبك." : reason === "error" ? errorMessage || "توقف الوكيل بسبب خطأ." : "بلغ الوكيل حد التشغيل. يمكنك استئناف المهمة.";
    this.state = {
      ...this.state,
      status: nextStatus,
      thought: nextThought,
      errorMessage
    };
    this.broadcast();
  }
  startTicker() {
    this.stopTicker();
    this.ticker = setInterval(() => {
      if (!this.runStartedAt) return;
      if (this.state.status === "paused" || this.state.status === "takeover" || this.state.status === "idle" || this.state.status === "done" || this.state.status === "error") {
        return;
      }
      const elapsed = Math.max(0, Date.now() - this.runStartedAt - this.pausedAccumMs);
      this.state = {
        ...this.state,
        stats: { ...this.state.stats, elapsedMs: elapsed }
      };
      this.broadcast();
    }, 1e3);
  }
  stopTicker() {
    if (this.ticker) {
      clearInterval(this.ticker);
      this.ticker = null;
    }
  }
  displayFacts() {
    return { logical: { ...this.logical }, physical: this.screenSize() };
  }
  applyScreenSize(sw, sh) {
    if (!(sw > 0 && sh > 0)) return;
    this.logical = fitLogical(sw, sh);
    this.state.screenWidth = Math.round(sw);
    this.state.screenHeight = Math.round(sh);
    this.state.logicalWidth = this.logical.w;
    this.state.logicalHeight = this.logical.h;
  }
  syncScreenMetrics() {
    try {
      const disp = electron.screen.getPrimaryDisplay();
      const sf = disp.scaleFactor || 1;
      this.applyScreenSize(disp.bounds.width * sf, disp.bounds.height * sf);
    } catch {
    }
  }
  screenSize() {
    return { w: Math.max(1, this.state.screenWidth), h: Math.max(1, this.state.screenHeight) };
  }
  toPhysical(x, y) {
    return toPhysicalPoint(x, y, this.logical, this.screenSize());
  }
  toLogical(physX, physY) {
    return toLogicalPoint(physX, physY, this.logical, this.screenSize());
  }
  setStatus(status, thought) {
    if (this.state.status === "paused" || this.state.status === "takeover") {
      if (thought) this.state.thought = thought;
      this.broadcast();
      return;
    }
    this.state = {
      ...this.state,
      status,
      ...thought ? { thought: thought.trim() } : {}
    };
    this.broadcast();
  }
  setThought(text) {
    const clean = text.replace(/\s+/g, " ").trim();
    if (!clean) return;
    const firstLine = clean.split("\n")[0].slice(0, 140);
    this.state = { ...this.state, thought: firstLine };
    this.broadcast();
  }
  updatePlan(planTitles, doneIndexes) {
    const doneSet = new Set(doneIndexes.map((n) => Number(n)));
    let activeAssigned = false;
    const steps = planTitles.map((title, idx) => {
      if (doneSet.has(idx)) {
        return { title: String(title).trim(), state: "done" };
      }
      if (!activeAssigned) {
        activeAssigned = true;
        return { title: String(title).trim(), state: "active" };
      }
      return { title: String(title).trim(), state: "pending" };
    });
    this.state = { ...this.state, plan: steps };
    this.broadcast();
  }
  incrementStep() {
    this.state = {
      ...this.state,
      stats: { ...this.state.stats, steps: this.state.stats.steps + 1 }
    };
    this.broadcast();
  }
  consumeTakeoverReturned() {
    if (!this.takeoverReturnedFlag) return false;
    this.takeoverReturnedFlag = false;
    return true;
  }
  async waitWhilePaused(signal) {
    while (this.state.status === "paused" || this.state.status === "takeover") {
      if (signal?.aborted) return;
      await new Promise((resolve) => {
        let wake = () => {
        };
        const cleanup = () => {
          signal?.removeEventListener("abort", onAbort);
          this.pauseResolvers = this.pauseResolvers.filter((fn) => fn !== wake);
        };
        const onAbort = () => {
          cleanup();
          resolve();
        };
        wake = () => {
          cleanup();
          resolve();
        };
        this.pauseResolvers.push(wake);
        signal?.addEventListener("abort", onAbort, { once: true });
      });
    }
  }
  releasePauseWaiters() {
    const list2 = this.pauseResolvers.splice(0);
    for (const r of list2) r();
  }
  async control(action, sessionId) {
    switch (action) {
      case "pause":
        if (this.state.status !== "paused" && this.state.status !== "takeover") {
          this.pauseStartedAt = Date.now();
          this.state = { ...this.state, status: "paused", thought: "متوقف مؤقتاً — بانتظار استئنافك." };
          this.broadcast();
        }
        break;
      case "takeover":
        if (this.state.status !== "takeover") {
          if (!this.pauseStartedAt) this.pauseStartedAt = Date.now();
          this.state = {
            ...this.state,
            status: "takeover",
            thought: "✋ الجهاز بين يديك الآن — تحكّم بالماوس والكيبورد بحرية، ثم اضغط «أعد الإيجنت»."
          };
          this.broadcast();
        }
        break;
      case "resume":
        if (this.pauseStartedAt) {
          this.pausedAccumMs += Date.now() - this.pauseStartedAt;
          this.pauseStartedAt = null;
        }
        this.state = { ...this.state, status: "thinking", thought: "يستأنف العمل على سطح المكتب…" };
        this.releasePauseWaiters();
        this.broadcast();
        break;
      case "return":
        if (this.pauseStartedAt) {
          this.pausedAccumMs += Date.now() - this.pauseStartedAt;
          this.pauseStartedAt = null;
        }
        this.takeoverReturnedFlag = true;
        this.state = {
          ...this.state,
          status: "thinking",
          thought: "يفحص التغييرات التي أجريتها على الشاشة ويكمل المهمة…"
        };
        this.releasePauseWaiters();
        this.broadcast();
        break;
      case "minimize_studio":
        this.minimizeStudio();
        break;
      case "restore_studio":
        this.restoreStudio();
        break;
      case "stop": {
        const target = sessionId ?? this.ownerSessionId;
        this.stopCallback?.(target ?? void 0);
        if (target === this.ownerSessionId) this.finishRun("stopped");
        break;
      }
    }
    return this.state;
  }
  minimizeStudio() {
    try {
      const w = getWindow();
      if (w && !w.isDestroyed() && !w.isMinimized()) w.minimize();
      this.state = { ...this.state, studioMinimized: true };
      floatingHud.show(this.state);
      this.broadcast();
    } catch (e) {
      log.warn("تعذّر تصغير النافذة", String(e));
    }
  }
  restoreStudio() {
    try {
      const w = getWindow();
      if (w && !w.isDestroyed()) {
        if (w.isMinimized()) w.restore();
        w.show();
        w.focus();
      }
      this.state = { ...this.state, studioMinimized: false };
      floatingHud.hide();
      this.broadcast();
    } catch (e) {
      log.warn("تعذّر استعادة النافذة", String(e));
    }
  }
  async screenshot(countStat = true) {
    try {
      const cursorInfo = await win32Worker.call("cursor").catch(() => null);
      if (cursorInfo && cursorInfo.screenW && cursorInfo.screenH) {
        this.applyScreenSize(cursorInfo.screenW, cursorInfo.screenH);
        const logPos = this.toLogical(cursorInfo.x ?? 0, cursorInfo.y ?? 0);
        this.state.cursor = logPos;
        this.state.activeWindowTitle = String(cursorInfo.activeTitle ?? "");
        this.state.activeWindowProcess = String(cursorInfo.activeProc ?? "");
      } else {
        this.syncScreenMetrics();
      }
    } catch {
      this.syncScreenMetrics();
    }
    const { w: LW, h: LH } = this.logical;
    const sources = await electron.desktopCapturer.getSources({
      types: ["screen"],
      thumbnailSize: { width: LW, height: LH }
    });
    const primaryId = (() => {
      try {
        return String(electron.screen.getPrimaryDisplay().id);
      } catch {
        return "";
      }
    })();
    const primary = sources.find((s) => s.display_id === primaryId) ?? sources[0];
    if (!primary) throw new Error("لم يُعثر على شاشة لالتقاطها");
    let img = primary.thumbnail;
    const sz = img.getSize();
    if (sz.width !== LW || sz.height !== LH) {
      img = img.resize({ width: LW, height: LH, quality: "best" });
    }
    let base64 = "";
    let unchanged = false;
    try {
      const rawBmp = Buffer.from(img.toBitmap());
      this.frameFp = fingerprintBitmap(rawBmp, LW, LH);
      drawCursorAndRulerOnBgra(rawBmp, LW, LH, this.state.cursor.x, this.state.cursor.y);
      const annotated = electron.nativeImage.createFromBitmap(rawBmp, { width: LW, height: LH });
      base64 = annotated.toJPEG(82).toString("base64");
    } catch {
      this.frameFp = null;
      base64 = img.toJPEG(82).toString("base64");
    }
    if (this.frameFp && this.prevFp) {
      const d = compareFingerprints(this.prevFp, this.frameFp);
      unchanged = !d.changed;
    }
    this.prevFp = this.frameFp;
    this.observed = true;
    this.state = {
      ...this.state,
      stats: countStat ? { ...this.state.stats, screenshots: this.state.stats.screenshots + 1 } : this.state.stats
    };
    this.broadcast();
    const shot = {
      mediaType: "image/jpeg",
      data: base64,
      width: LW,
      height: LH,
      cursorX: this.state.cursor.x,
      cursorY: this.state.cursor.y,
      activeTitle: this.state.activeWindowTitle,
      activeProc: this.state.activeWindowProcess,
      unchanged
    };
    this.lastShot = shot;
    return shot;
  }
  async capturedShot(countStat, capture) {
    if (capture || !this.lastShot) return this.screenshot(countStat);
    return this.lastShot;
  }
  async inspectUiElements(maxItems = 35) {
    try {
      const res = await win32Worker.call("inspectUi", { maxItems });
      const raw2 = Array.isArray(res?.elements) ? res.elements : [];
      return raw2.map((el) => {
        const c = this.toLogical(el.cx, el.cy);
        const tl = this.toLogical(el.x, el.y);
        const br = this.toLogical(el.x + el.width, el.y + el.height);
        return {
          ...el,
          cx: c.x,
          cy: c.y,
          x: tl.x,
          y: tl.y,
          width: Math.max(1, br.x - tl.x),
          height: Math.max(1, br.y - tl.y)
        };
      });
    } catch {
      return [];
    }
  }
  async findUiTarget(query) {
    const q = String(query ?? "").trim();
    if (!q) return null;
    try {
      const res = await win32Worker.call("findTarget", { query: q });
      const el = res?.element;
      if (!el || typeof el.cx !== "number" || typeof el.cy !== "number") return null;
      const logPt = this.toLogical(el.cx, el.cy);
      return {
        physX: el.cx,
        physY: el.cy,
        clampedX: logPt.x,
        clampedY: logPt.y,
        nx: logPt.nx,
        ny: logPt.ny,
        role: el.role || "Control",
        name: el.name || q
      };
    } catch {
      return null;
    }
  }
  async dialogNotice() {
    try {
      const res = await win32Worker.call("ensureNoDialog");
      const r = typeof res?.result === "string" ? JSON.parse(res.result) : res?.result;
      return r?.dialog ? ` [⚠ حوار نظام مفتوح في «${String(r.window ?? "")}» — لم يُغلق تلقائياً؛ اقرأ اللقطة وتصرّف فيه]` : "";
    } catch {
      return "";
    }
  }
  async releaseHeldButtons() {
    if (!this.leftButtonDown) return;
    try {
      await win32Worker.call("mouseButton", { button: "left", down: false, x: -1, y: -1 });
      this.leftButtonDown = false;
    } catch (e) {
      log.warn("تعذّر إفلات زر الماوس الأيسر", String(e));
    }
  }
  async focusUiTarget(query) {
    try {
      const res = await win32Worker.call("focusTarget", { query });
      const el = res?.element;
      return !!el && el.focused !== false;
    } catch {
      return false;
    }
  }
  async zoomShot(region) {
    if (!Array.isArray(region) || region.length < 4 || region.slice(0, 4).some((v) => isNaN(Number(v)))) {
      throw new Error("zoom يتطلب region: [x1, y1, x2, y2] بإحداثيات اللقطة (الزاوية العليا اليسرى ثم السفلى اليمنى).");
    }
    const cur = await win32Worker.call("cursor").catch(() => null);
    if (cur?.screenW && cur?.screenH) this.applyScreenSize(cur.screenW, cur.screenH);
    const scr = this.screenSize();
    const plan = planZoom(region, this.logical, scr);
    this.lastZoom = plan;
    const primaryId = (() => {
      try {
        return String(electron.screen.getPrimaryDisplay().id);
      } catch {
        return "";
      }
    })();
    const sources = await electron.desktopCapturer.getSources({ types: ["screen"], thumbnailSize: { width: scr.w, height: scr.h } });
    const src = sources.find((x) => x.display_id === primaryId) ?? sources[0];
    if (!src) throw new Error("لم يُعثر على شاشة لالتقاطها");
    const full = src.thumbnail;
    const fs2 = full.getSize();
    const kx = fs2.width / scr.w;
    const ky = fs2.height / scr.h;
    const crop = {
      x: Math.max(0, Math.min(fs2.width - 1, Math.round(plan.crop.x * kx))),
      y: Math.max(0, Math.min(fs2.height - 1, Math.round(plan.crop.y * ky))),
      width: Math.max(1, Math.round(plan.crop.width * kx)),
      height: Math.max(1, Math.round(plan.crop.height * ky))
    };
    crop.width = Math.min(crop.width, fs2.width - crop.x);
    crop.height = Math.min(crop.height, fs2.height - crop.y);
    const img = full.crop(crop).resize({ width: plan.out.w, height: plan.out.h, quality: "best" });
    this.observed = true;
    const [x1, y1, x2, y2] = plan.region;
    const cxMid = Math.round((x1 + x2) / 2);
    const cyMid = Math.round((y1 + y2) / 2);
    const allUi = await this.inspectUiElements(45);
    const inRegion = allUi.filter((u) => u.cx >= x1 - 15 && u.cx <= x2 + 15 && u.cy >= y1 - 15 && u.cy <= y2 + 15);
    const uiLines = inRegion.length ? "\n🎯 عناصر قابلة للنقر مباشرة داخل هذه المنطقة (استعمل إحداثيات الشاشة الكاملة هذه مباشرة):\n" + inRegion.slice(0, 12).map((u) => `  • [${u.role}] «${u.name || "عنصر"}» ← انقر مباشرة عند coordinate: [${u.cx}, ${u.cy}]`).join("\n") : "";
    const note = `🔍 تكبير المنطقة [${x1}, ${y1}, ${x2}, ${y2}] (مركزها في الشاشة الكاملة: [${cxMid}, ${cyMid}]).
انقر مباشرة بإحداثيات الشاشة الكاملة (${this.logical.w}×${this.logical.h}) بدون إعادة zoom مرة أخرى!${uiLines}`;
    return {
      image: {
        mediaType: "image/jpeg",
        data: img.toJPEG(88).toString("base64"),
        width: plan.out.w,
        height: plan.out.h,
        cursorX: this.state.cursor.x,
        cursorY: this.state.cursor.y,
        activeTitle: this.state.activeWindowTitle,
        activeProc: this.state.activeWindowProcess,
        unchanged: false
      },
      note
    };
  }
  async executeComputerAction(input, signal, capture = true) {
    try {
      return await this.runComputerAction(input, signal, capture);
    } catch (e) {
      await this.releaseHeldButtons();
      throw e;
    }
  }
  async runComputerAction(input, signal, capture = true) {
    await this.waitWhilePaused(signal);
    if (signal?.aborted) throw abortError();
    const actionStartMs = Date.now();
    const kind = String(input.action || "").trim().toLowerCase();
    if (input.thought) this.setThought(String(input.thought));
    this.setStatus("acting");
    if ((kind === "batch" || Array.isArray(input.steps)) && Array.isArray(input.steps) && input.steps.length > 0) {
      const stepSummaries = [];
      let lastRes = null;
      const steps = input.steps.slice(0, 25);
      for (const [index2, sub] of steps.entries()) {
        if (signal?.aborted) throw abortError();
        lastRes = await this.executeComputerAction({ ...sub, steps: void 0 }, signal, index2 === steps.length - 1);
        stepSummaries.push(lastRes.summary.split(" | ")[0] || sub.action);
      }
      if (lastRes) {
        return {
          summary: `نُفّذت سلسلة أوامر (${stepSummaries.length}): ${stepSummaries.join(" ← ")} | المؤشر الآن: (${lastRes.shot.cursorX}, ${lastRes.shot.cursorY}) | النافذة النشطة: «${lastRes.shot.activeTitle || "سطح المكتب"}»`,
          shot: lastRes.shot
        };
      }
    }
    if (kind === "clipboard_read") {
      const text = String(await Promise.resolve(electron.clipboard.readText()) ?? "");
      const shot2 = await this.capturedShot(false, capture);
      return {
        summary: `محتوى الحافظة (${text.length} حرف):
${text || "(الحافظة فارغة)"}`,
        shot: shot2
      };
    }
    if (kind === "clipboard_write") {
      const text = String(input.text ?? "");
      electron.clipboard.writeText(text);
      const shot2 = await this.capturedShot(false, capture);
      return {
        summary: `نُسخ إلى الحافظة (${text.length} حرف): «${text.slice(0, 80)}»`,
        shot: shot2
      };
    }
    if (kind === "inspect_ui" || kind === "ui_map") {
      const els = await this.inspectUiElements(45);
      const shot2 = await this.capturedShot(false, capture);
      const formatted = els.length ? els.map((e) => `[#${e.id}] ${e.role} «${e.name || "بلا عنوان"}» ← coordinate: [${e.cx}, ${e.cy}] (${e.width}×${e.height})`).join("\n") : "(لم تُكتشف عناصر UIA قياسية في هذه النافذة — اعتمد على الإحداثيات البصرية المباشرة من اللقطة)";
      return {
        summary: `🎯 الخريطة الهندسية للعناصر التفاعلية في «${shot2.activeTitle || "سطح المكتب"}» (${els.length} عنصر — بإحداثيات الشاشة ${shot2.width}×${shot2.height}):
${formatted}`,
        shot: shot2
      };
    }
    let rawX = input.coordinate?.[0] ?? input.x;
    let rawY = input.coordinate?.[1] ?? input.y;
    const rawStartX = input.start_coordinate?.[0] ?? input.start_x;
    const rawStartY = input.start_coordinate?.[1] ?? input.start_y;
    if (input.from_zoom && this.lastZoom && rawX != null && rawY != null) {
      const mapped = mapZoomPointToLogical(Number(rawX), Number(rawY), this.lastZoom);
      rawX = mapped.x;
      rawY = mapped.y;
    }
    const hasXY = rawX != null && rawY != null && !isNaN(Number(rawX)) && !isNaN(Number(rawY));
    let windowNote = "";
    if (input.window && String(input.window).trim()) {
      const wq = String(input.window).trim();
      const fw = await this.focusWindow(wq, false, false);
      if (fw.ok) {
        windowNote = ` [🪟 تم تفعيل «${fw.activeTitle || wq}» أولاً]`;
        await sleep(120, signal);
      } else {
        windowNote = ` [⚠ تعذّر تفعيل النافذة «${wq}» — النافذة النشطة: «${fw.activeTitle || "سطح المكتب"}»]`;
      }
    }
    let targetMatchedInfo = "";
    let target = hasXY ? this.toPhysical(Number(rawX), Number(rawY)) : null;
    if (input.target && String(input.target).trim()) {
      const uiTarget = await this.findUiTarget(String(input.target));
      if (uiTarget) {
        target = {
          physX: uiTarget.physX,
          physY: uiTarget.physY,
          clampedX: uiTarget.clampedX,
          clampedY: uiTarget.clampedY,
          nx: uiTarget.nx,
          ny: uiTarget.ny
        };
        targetMatchedInfo = ` [🎯 UIA: ${uiTarget.role} «${uiTarget.name}» @(${uiTarget.clampedX},${uiTarget.clampedY})]`;
      } else if (!target) {
        const candidates = await this.inspectUiElements(25);
        const near = candidates.map((c) => c.name).filter(Boolean).slice(0, 12);
        const shot2 = await this.capturedShot(false, capture);
        return {
          summary: `لم يُعثر على عنصر واجهة باسم «${String(input.target).trim()}» في النافذة «${this.state.activeWindowTitle || "سطح المكتب"}».
` + (near.length ? `العناصر التفاعلية المتاحة فعلياً الآن:
` + near.map((n) => `  • ${n}`).join("\n") + `
أو استعمل الإحداثيات المباشرة من اللقطة المرفقة (${this.logical.w}×${this.logical.h}).` : `لا توجد عناصر UIA قياسية في هذه النافذة — استعمل الإحداثيات المباشرة من اللقطة المرفقة (${this.logical.w}×${this.logical.h}).`),
          shot: shot2
        };
      }
    }
    const hasStart = rawStartX != null && rawStartY != null && !isNaN(Number(rawStartX)) && !isNaN(Number(rawStartY));
    const startTarget2 = hasStart ? this.toPhysical(Number(rawStartX), Number(rawStartY)) : null;
    const recordTrace = (detail, hit) => {
      const trace = {
        id: uid("act_"),
        kind,
        x: target?.clampedX ?? this.state.cursor.x,
        y: target?.clampedY ?? this.state.cursor.y,
        nx: target?.nx ?? this.state.cursor.nx,
        ny: target?.ny ?? this.state.cursor.ny,
        startX: startTarget2?.clampedX,
        startY: startTarget2?.clampedY,
        startNx: startTarget2?.nx,
        startNy: startTarget2?.ny,
        text: input.text ?? input.key ?? input.target,
        detail,
        hitRole: hit?.role,
        hitName: hit?.name,
        ms: Date.now() - actionStartMs,
        ts: Date.now()
      };
      if (target) {
        this.state.cursor = { x: target.clampedX, y: target.clampedY, nx: target.nx, ny: target.ny };
      }
      this.state = { ...this.state, lastAction: trace };
      this.broadcast();
    };
    if (!this.observed && !["screenshot", "cursor_position", "zoom", "wait"].includes(kind)) {
      await this.screenshot(true);
    }
    const sig = actionSignature(kind, {
      ...input,
      x: target?.clampedX ?? rawX,
      y: target?.clampedY ?? rawY
    });
    const beforeFp = this.frameFp;
    const gate = this.cycleGuard.preflight(kind, target?.clampedX, target?.clampedY, sig);
    if (gate.blocked && POINTER_ACTIONS.has(kind)) {
      const where = describeAction(kind, target?.clampedX, target?.clampedY);
      log.warn(`[loop-guard] تكرر «${where}» في ${gate.unchangedRepeats} محاولات بلا تغيير مرئي`);
    }
    let summary = "";
    let lastHit = null;
    switch (kind) {
      case "screenshot": {
        const shot2 = await this.screenshot(true);
        return {
          summary: `لقطة شاشة (${shot2.width}×${shot2.height}) | المؤشر: (${shot2.cursorX}, ${shot2.cursorY}) | النافذة النشطة: «${shot2.activeTitle || "سطح المكتب"}»`,
          shot: shot2
        };
      }
      case "zoom": {
        const shot2 = await this.zoomShot(input.region);
        return { summary: shot2.note, shot: shot2.image };
      }
      case "cursor_position": {
        const c = await win32Worker.call("cursor");
        this.applyScreenSize(c.screenW || this.state.screenWidth, c.screenH || this.state.screenHeight);
        const logPos = this.toLogical(c.x, c.y);
        this.state.cursor = logPos;
        this.state.activeWindowTitle = String(c.activeTitle || "");
        this.state.activeWindowProcess = String(c.activeProc || "");
        this.broadcast();
        const shot2 = await this.capturedShot(false, capture);
        return {
          summary: `موقع المؤشر الحالي: (${logPos.x}, ${logPos.y}) | النافذة النشطة: «${this.state.activeWindowTitle || "سطح المكتب"}»${this.state.activeWindowProcess ? ` (${this.state.activeWindowProcess})` : ""}`,
          shot: shot2
        };
      }
      case "mouse_move": {
        if (!target) throw new Error("أمر mouse_move يتطلب إحداثيات (x, y) أو coordinate: [x, y] أو target.");
        const res = await win32Worker.call("move", {
          x: target.physX,
          y: target.physY,
          durationMs: -1
        });
        lastHit = res?.hit ?? null;
        recordTrace(`تحريك المؤشر إلى (${target.clampedX}, ${target.clampedY})`, lastHit);
        summary = `تحرّك المؤشر إلى (${target.clampedX}, ${target.clampedY})${targetMatchedInfo}`;
        break;
      }
      case "left_click":
      case "click": {
        const px = target ? target.physX : -1;
        const py = target ? target.physY : -1;
        const res = await win32Worker.call("click", {
          button: "left",
          x: px,
          y: py,
          count: 1,
          moveMs: -1
        });
        lastHit = res?.hit ?? null;
        this.state.stats = { ...this.state.stats, clicks: this.state.stats.clicks + 1 };
        if (input.text != null && String(input.text).length > 0) {
          const txt = String(input.text);
          await sleep(35, signal);
          await win32Worker.call(
            "type",
            { text: txt, delayMs: 0, clear: !!input.clear },
            Math.max(12e3, txt.length * 25 + 6e3)
          );
          if (input.submit) {
            await sleep(25, signal);
            await win32Worker.call("key", { key: "Return", holdMs: 25 });
          }
          this.state.stats = { ...this.state.stats, chars: this.state.stats.chars + txt.length };
          recordTrace(
            `نقر (${target?.clampedX ?? ""},${target?.clampedY ?? ""}) + كتابة «${txt.slice(0, 35)}»`,
            lastHit
          );
          summary = `نُقر عند (${target?.clampedX ?? this.state.cursor.x}, ${target?.clampedY ?? this.state.cursor.y})${targetMatchedInfo} وكُتب «${txt.slice(0, 50)}»${input.submit ? " + Enter" : ""}`;
        } else {
          recordTrace(
            target ? `نقر أيسر عند (${target.clampedX}, ${target.clampedY})` : "نقر أيسر في الموضع الحالي",
            lastHit
          );
          summary = target ? `نُقر بالزر الأيسر عند (${target.clampedX}, ${target.clampedY})${targetMatchedInfo}` : "نُقر بالزر الأيسر";
        }
        break;
      }
      case "double_click": {
        const px = target ? target.physX : -1;
        const py = target ? target.physY : -1;
        const res = await win32Worker.call("click", {
          button: "left",
          x: px,
          y: py,
          count: 2,
          moveMs: -1
        });
        lastHit = res?.hit ?? null;
        recordTrace(target ? `نقر مزدوج عند (${target.clampedX}, ${target.clampedY})` : "نقر مزدوج", lastHit);
        this.state.stats = { ...this.state.stats, clicks: this.state.stats.clicks + 2 };
        summary = target ? `نُقر نقراً مزدوجاً عند (${target.clampedX}, ${target.clampedY})${targetMatchedInfo}` : "نُقر نقراً مزدوجاً";
        break;
      }
      case "triple_click": {
        const px = target ? target.physX : -1;
        const py = target ? target.physY : -1;
        const res = await win32Worker.call("click", {
          button: "left",
          x: px,
          y: py,
          count: 3,
          moveMs: -1
        });
        lastHit = res?.hit ?? null;
        recordTrace(target ? `نقر ثلاثي عند (${target.clampedX}, ${target.clampedY})` : "نقر ثلاثي", lastHit);
        this.state.stats = { ...this.state.stats, clicks: this.state.stats.clicks + 3 };
        if (input.text != null && String(input.text).length > 0) {
          const txt = String(input.text);
          await sleep(25, signal);
          await win32Worker.call("type", { text: txt, delayMs: 0 }, Math.max(12e3, txt.length * 25 + 6e3));
          if (input.submit) {
            await sleep(25, signal);
            await win32Worker.call("key", { key: "Return", holdMs: 25 });
          }
          this.state.stats = { ...this.state.stats, chars: this.state.stats.chars + txt.length };
          summary = `نُقر ثلاثياً عند (${target?.clampedX ?? this.state.cursor.x}, ${target?.clampedY ?? this.state.cursor.y}) واستُبدل النص بـ «${txt.slice(0, 50)}»${input.submit ? " + Enter" : ""}`;
        } else {
          summary = target ? `نُقر نقراً ثلاثياً عند (${target.clampedX}, ${target.clampedY})${targetMatchedInfo}` : "نُقر نقراً ثلاثياً";
        }
        break;
      }
      case "right_click": {
        const px = target ? target.physX : -1;
        const py = target ? target.physY : -1;
        const res = await win32Worker.call("click", {
          button: "right",
          x: px,
          y: py,
          count: 1,
          moveMs: -1
        });
        lastHit = res?.hit ?? null;
        recordTrace(target ? `نقر أيمن عند (${target.clampedX}, ${target.clampedY})` : "نقر أيمن", lastHit);
        this.state.stats = { ...this.state.stats, clicks: this.state.stats.clicks + 1 };
        summary = target ? `نُقر بالزر الأيمن عند (${target.clampedX}, ${target.clampedY})${targetMatchedInfo}` : "نُقر بالزر الأيمن";
        break;
      }
      case "middle_click": {
        const px = target ? target.physX : -1;
        const py = target ? target.physY : -1;
        const res = await win32Worker.call("click", {
          button: "middle",
          x: px,
          y: py,
          count: 1,
          moveMs: -1
        });
        lastHit = res?.hit ?? null;
        recordTrace(target ? `نقر أوسط عند (${target.clampedX}, ${target.clampedY})` : "نقر أوسط", lastHit);
        this.state.stats = { ...this.state.stats, clicks: this.state.stats.clicks + 1 };
        summary = target ? `نُقر بالزر الأوسط عند (${target.clampedX}, ${target.clampedY})${targetMatchedInfo}` : "نُقر بالزر الأوسط";
        break;
      }
      case "left_mouse_down": {
        const px = target ? target.physX : -1;
        const py = target ? target.physY : -1;
        recordTrace("ضغط زر الماوس الأيسر باستمرار");
        this.leftButtonDown = true;
        await win32Worker.call("mouseButton", { button: "left", down: true, x: px, y: py });
        summary = "ضُغط زر الماوس الأيسر للأسفل";
        break;
      }
      case "left_mouse_up": {
        const px = target ? target.physX : -1;
        const py = target ? target.physY : -1;
        recordTrace("إفلات زر الماوس الأيسر");
        await win32Worker.call("mouseButton", { button: "left", down: false, x: px, y: py });
        this.leftButtonDown = false;
        summary = "أُفلت زر الماوس الأيسر";
        break;
      }
      case "left_click_drag":
      case "drag": {
        if (!target) throw new Error("أمر left_click_drag يتطلب إحداثيات النهاية (x, y) أو coordinate: [x, y].");
        const sx = startTarget2 ? startTarget2.physX : -1;
        const sy = startTarget2 ? startTarget2.physY : -1;
        recordTrace(`سحب إلى (${target.clampedX}, ${target.clampedY})`);
        await win32Worker.call("drag", { startX: sx, startY: sy, endX: target.physX, endY: target.physY });
        this.state.stats = { ...this.state.stats, clicks: this.state.stats.clicks + 1 };
        summary = startTarget2 ? `سُحب من (${startTarget2.clampedX}, ${startTarget2.clampedY}) إلى (${target.clampedX}, ${target.clampedY})` : `سُحب المؤشر إلى (${target.clampedX}, ${target.clampedY})`;
        break;
      }
      case "type": {
        const txt = String(input.text ?? "");
        if (!txt) throw new Error("أمر type يتطلب حقل text غير فارغ.");
        windowNote += await this.dialogNotice();
        if (target) {
          const res = await win32Worker.call("click", {
            button: "left",
            x: target.physX,
            y: target.physY,
            count: 1,
            moveMs: -1
          });
          lastHit = res?.hit ?? null;
          this.state.stats = { ...this.state.stats, clicks: this.state.stats.clicks + 1 };
          await sleep(35, signal);
          if (input.target) {
            const focused = await this.focusUiTarget(String(input.target));
            if (focused) windowNote += " [🔒 تركيز مباشر على الحقل]";
          }
        }
        recordTrace(`كتابة: «${txt.slice(0, 40)}»`, lastHit);
        await win32Worker.call(
          "type",
          { text: txt, delayMs: 0, clear: !!input.clear },
          Math.max(12e3, txt.length * 25 + 6e3)
        );
        if (input.submit) {
          await sleep(25, signal);
          await win32Worker.call("key", { key: "Return", holdMs: 25 });
        }
        this.state.stats = { ...this.state.stats, chars: this.state.stats.chars + txt.length };
        summary = `كُتب النص «${txt.slice(0, 60)}»${targetMatchedInfo}${windowNote}${input.clear ? " (بعد مسح الحقل)" : ""}${input.submit ? " + Enter" : ""}`;
        break;
      }
      case "key":
      case "hold_key": {
        const k = String(input.key ?? input.text ?? "").trim();
        if (!k) throw new Error('أمر key يتطلب اسم المفتاح في حقل key أو text (مثال: "Return" أو "ctrl+l").');
        const holdMs = kind === "hold_key" ? Math.min(5e3, Math.max(80, Number(input.duration || 0.5) * (Number(input.duration) < 20 ? 1e3 : 1))) : 25;
        windowNote += await this.dialogNotice();
        await win32Worker.call("key", { key: k, holdMs });
        if (input.key && input.text && String(input.text).trim() && input.text !== input.key) {
          const txt = String(input.text);
          await sleep(40, signal);
          await win32Worker.call("type", { text: txt, delayMs: 0, clear: !!input.clear }, Math.max(12e3, txt.length * 25 + 6e3));
          if (input.submit) {
            await sleep(25, signal);
            await win32Worker.call("key", { key: "Return", holdMs: 25 });
          }
          this.state.stats = { ...this.state.stats, chars: this.state.stats.chars + txt.length };
          recordTrace(`مفتاح ${k} + كتابة «${txt.slice(0, 35)}»`);
          summary = `ضُغط «${k}» ثم كُتب «${txt.slice(0, 50)}»${windowNote}${input.submit ? " + Enter" : ""}`;
        } else {
          if (input.submit && k.toLowerCase() !== "return" && k.toLowerCase() !== "enter") {
            await sleep(25, signal);
            await win32Worker.call("key", { key: "Return", holdMs: 25 });
          }
          recordTrace(`مفتاح: ${k}`);
          summary = `ضُغط المفتاح «${k}»${windowNote}${input.submit ? " + Enter" : ""}`;
        }
        break;
      }
      case "scroll": {
        const dir2 = input.direction ?? "down";
        const amt = Math.max(1, Math.min(60, Number(input.amount) || 3));
        const px = target ? target.physX : -1;
        const py = target ? target.physY : -1;
        recordTrace(`تمرير ${dir2} (${amt})`);
        await win32Worker.call("scroll", { direction: dir2, amount: amt, x: px, y: py });
        summary = `مُرّر بالاتجاه ${dir2} بمقدار ${amt}`;
        break;
      }
      case "wait": {
        const rawDur = Number(input.duration ?? 1);
        const waitMs = Math.min(6e4, Math.max(100, rawDur <= 60 ? rawDur * 1e3 : rawDur));
        recordTrace(`انتظار ${Math.round(waitMs / 100) / 10} ثانية`);
        await sleep(waitMs, signal);
        summary = `انتظر ${Math.round(waitMs / 100) / 10} ثانية`;
        break;
      }
      default:
        throw new Error(
          `نوع العملية غير معروف: "${kind}". القيم المدعومة: screenshot, inspect_ui, zoom, left_click, double_click, triple_click, right_click, middle_click, mouse_move, left_click_drag, left_mouse_down, left_mouse_up, type, key, hold_key, scroll, wait, cursor_position, batch, clipboard_read, clipboard_write.`
        );
    }
    const settleMs = kind === "type" || kind === "key" ? 75 : 60;
    await sleep(settleMs, signal);
    const shot = await this.capturedShot(true, capture);
    const delta = capture ? compareFingerprints(beforeFp, this.frameFp) : { changed: true };
    const cycle = this.cycleGuard.observe(kind, delta.changed, { x: target?.clampedX, y: target?.clampedY, sig });
    const lastTrace = this.state.lastAction;
    if (lastTrace) {
      lastTrace.changedScreen = capture ? delta.changed : void 0;
      lastTrace.ms = Date.now() - actionStartMs;
    }
    const stuckEligible = POINTER_ACTIONS.has(kind) ? 1 : 3;
    const stuck = !delta.changed && cycle.unchangedRepeats >= stuckEligible ? {
      kind,
      x: target?.clampedX,
      y: target?.clampedY,
      repeats: cycle.unchangedRepeats,
      since: this.state.stuck?.since ?? Date.now()
    } : null;
    this.state = {
      ...this.state,
      lastActions: lastTrace ? [lastTrace, ...this.state.lastActions].slice(0, 6) : this.state.lastActions,
      stuck
    };
    this.broadcast();
    const hitNote = lastHit && (lastHit.name || lastHit.role) ? ` | النافذة تحت المؤشر: [${lastHit.role}${lastHit.name ? ` «${lastHit.name.slice(0, 45)}»` : ""}]` : "";
    const changeNote = delta.changed ? "" : " | بلا تغيير مرئي على الشاشة";
    const hint = cycle.hint ? `
${cycle.hint}` : "";
    return {
      summary: `${summary}${hitNote}${changeNote} | المؤشر الآن: (${shot.cursorX}, ${shot.cursorY}) | النافذة النشطة: «${shot.activeTitle || "سطح المكتب"}»${this.state.activeWindowProcess ? ` (${this.state.activeWindowProcess})` : ""}${hint}`,
      shot
    };
  }
  async listWindows() {
    const res = await win32Worker.call("windows");
    return Array.isArray(res.windows) ? res.windows : [];
  }
  async focusWindow(query, maximize = false, minimizeStudioFirst = true) {
    if (minimizeStudioFirst) this.minimizeStudio();
    const res = await win32Worker.call("focusWindow", { query, maximize });
    const result = {
      ok: !!res.focused,
      found: !!res.found,
      focused: !!res.focused,
      activeTitle: String(res.activeTitle || ""),
      activeProc: String(res.activeProc || "")
    };
    this.state.activeWindowTitle = result.activeTitle;
    this.state.activeWindowProcess = result.activeProc;
    if (result.ok) {
      if (!windowMatchesQuery(this.state.activeWindowTitle, this.state.activeWindowProcess, query)) {
        this.broadcast();
        return {
          ok: false,
          found: true,
          focused: false,
          activeTitle: this.state.activeWindowTitle,
          activeProc: this.state.activeWindowProcess
        };
      }
    }
    this.broadcast();
    return result;
  }
  async ensureWindowFocus(query, maximize = false, attempts = 3, gapMs = 450) {
    let last = { ok: false, found: false, focused: false, activeTitle: "", activeProc: "" };
    for (let i = 0; i < Math.max(1, attempts); i++) {
      last = await this.focusWindow(query, maximize, false);
      if (last.ok) return last;
      if (i + 1 < Math.max(1, attempts)) await sleep(gapMs);
    }
    return last;
  }
  appQueryHint(appName) {
    return appQueryHint(appName);
  }
  async launchApplication(appNameOrPath, args = [], minimizeStudioFirst = true) {
    return launchApplication(appNameOrPath, args, minimizeStudioFirst, () => this.minimizeStudio());
  }
  snapshot() {
    return { ...this.state, ownerSessionId: this.ownerSessionId };
  }
  broadcast() {
    send("computer:state", { ...this.state, ownerSessionId: this.ownerSessionId });
    if (this.state.studioMinimized || this.state.status !== "idle" && this.state.status !== "done") {
      floatingHud.pushState(this.state);
    }
  }
  shutdown() {
    this.stopTicker();
    this.releasePauseWaiters();
    floatingHud.destroy();
    void this.releaseHeldButtons().finally(() => win32Worker.destroy());
  }
}
const desktopController = new DesktopController();
const computerTools = [
  {
    name: "computer",
    phase: "acting",
    description: 'Operate the real Windows desktop. When the model supports vision, the result includes a fresh screenshot: the physical screen scaled uniformly to the image size listed in ENVIRONMENT, with a visible cursor crosshair at (cursorX, cursorY) and 100px ruler ticks along the top/left edges. Actions: screenshot, inspect_ui (list interactive UI Automation elements of the active window with exact coordinates), left/double/triple/right/middle click, mouse_move, left_click_drag, left_mouse_down/up, type (Unicode text with optional clear and submit), key/hold_key, scroll, wait, cursor_position, zoom (enlarged region crop listing its interactive elements), batch (sequential steps in one call), clipboard_read, clipboard_write. target:"visible element label" resolves the element through Windows UI Automation; coordinate:[x,y] refers to the screenshot pixel space.',
    schema: schema(
      {
        action: {
          type: "string",
          enum: [
            "screenshot",
            "inspect_ui",
            "left_click",
            "double_click",
            "triple_click",
            "right_click",
            "middle_click",
            "mouse_move",
            "left_click_drag",
            "left_mouse_down",
            "left_mouse_up",
            "type",
            "key",
            "hold_key",
            "scroll",
            "wait",
            "cursor_position",
            "zoom",
            "batch",
            "clipboard_read",
            "clipboard_write"
          ],
          description: "Desktop action to perform"
        },
        coordinate: {
          type: "array",
          items: { type: "number" },
          description: "[x, y] target coordinates in screenshot pixel space"
        },
        target: {
          type: "string",
          description: "Optional UI element label/name to target directly via Windows UI Automation with 100% precision. Can be used alone or alongside coordinate:[x,y] as fallback."
        },
        window: {
          type: "string",
          description: 'Optional title/name of the window that must be active before this action (e.g. "chrome", "الرسام").'
        },
        start_coordinate: {
          type: "array",
          items: { type: "number" },
          description: "[start_x, start_y] starting coordinates for left_click_drag in screenshot space"
        },
        x: {
          type: "number",
          description: "X coordinate in screenshot space — alternative to coordinate[0]"
        },
        y: {
          type: "number",
          description: "Y coordinate in screenshot space — alternative to coordinate[1]"
        },
        region: {
          type: "array",
          items: { type: "number" },
          description: 'For action="zoom": [x1, y1, x2, y2] region in screenshot space'
        },
        start_x: {
          type: "number",
          description: "Start X coordinate for drag in screenshot space"
        },
        start_y: {
          type: "number",
          description: "Start Y coordinate for drag in screenshot space"
        },
        text: {
          type: "string",
          description: 'Text to type (used by action="type", "clipboard_write", and as an instant follow-up after "left_click", "triple_click" or "key" within the same call)'
        },
        key: {
          type: "string",
          description: 'Key or shortcut to press for action="key" or "hold_key" (e.g. "Return", "Escape", "Tab", "BackSpace", "ctrl+l", "ctrl+s", "ctrl+a", "ctrl+c", "ctrl+v", "alt+tab", "win")'
        },
        clear: {
          type: "boolean",
          description: "Select all and clear existing field text (Ctrl+A then Backspace) before typing"
        },
        submit: {
          type: "boolean",
          description: "Press Enter automatically after typing or key combo"
        },
        from_zoom: {
          type: "boolean",
          description: "Set true when coordinate comes from the last zoom crop so it is mapped back to screen space"
        },
        direction: {
          type: "string",
          enum: ["up", "down", "left", "right"],
          description: 'Scroll direction for action="scroll"'
        },
        amount: {
          type: "number",
          description: 'Scroll amount (wheel notches, default 3, max 60) for action="scroll"'
        },
        duration: {
          type: "number",
          description: 'Duration in seconds for action="wait" (up to 60) or "hold_key"'
        },
        steps: {
          type: "array",
          items: { type: "object" },
          description: 'Optional sequence of desktop steps to execute in a single turn (for action="batch")'
        },
        thought: {
          type: "string",
          description: "Short status line shown to the user in the HUD while this action runs"
        }
      },
      ["action"]
    ),
    async run(i, ctx) {
      const conflict = desktopController.controlConflict(ctx.sessionId);
      if (conflict) return fail$1(conflict);
      await desktopController.waitWhilePaused(ctx.signal);
      try {
        const res = await desktopController.executeComputerAction(
          {
            action: String(i.action),
            coordinate: Array.isArray(i.coordinate) ? [Number(i.coordinate[0]), Number(i.coordinate[1])] : void 0,
            start_coordinate: Array.isArray(i.start_coordinate) ? [Number(i.start_coordinate[0]), Number(i.start_coordinate[1])] : void 0,
            x: i.x != null ? Number(i.x) : void 0,
            y: i.y != null ? Number(i.y) : void 0,
            start_x: i.start_x != null ? Number(i.start_x) : void 0,
            start_y: i.start_y != null ? Number(i.start_y) : void 0,
            target: i.target != null ? String(i.target) : void 0,
            window: i.window != null ? String(i.window) : void 0,
            region: Array.isArray(i.region) ? i.region.map((n) => Number(n)) : void 0,
            text: i.text != null ? String(i.text) : void 0,
            key: i.key != null ? String(i.key) : void 0,
            clear: !!i.clear,
            submit: !!i.submit,
            from_zoom: !!i.from_zoom,
            direction: i.direction,
            amount: i.amount != null ? Number(i.amount) : void 0,
            duration: i.duration != null ? Number(i.duration) : void 0,
            steps: Array.isArray(i.steps) ? i.steps : void 0,
            thought: i.thought != null ? String(i.thought) : void 0
          },
          ctx.signal
        );
        const takeoverNote = desktopController.consumeTakeoverReturned() ? "\n⚠ ملاحظة هامة: استلم المستخدم التحكم بالماوس والكيبورد مؤقتاً وأجرى تغييرات على سطح المكتب. افحص اللقطة الجديدة المرفقة بعناية وأعد تقييم الشاشة قبل الخطوة التالية." : "";
        if (res.shot.unchanged) {
          return ok(
            res.summary + takeoverNote + "\n(الشاشة لم تتغيّر عن اللقطة السابقة — لم تُرفق صورة جديدة، اعتمد على الصورة السابقة.)"
          );
        }
        return ok(res.summary + takeoverNote, [{ mediaType: res.shot.mediaType, data: res.shot.data }]);
      } catch (e) {
        return fail$1(`تعذّر تنفيذ أمر سطح المكتب (${e.message}). خذ screenshot جديدة للتحقق من حالة الشاشة.`);
      }
    }
  },
  {
    name: "desktop_app",
    phase: "acting",
    description: "Launch any Windows application (design apps, browsers, editors, Paint, Notepad, Calculator, Explorer, etc.), open URLs in the default browser, list open desktop windows, focus/maximize a specific window, or minimize/restore the NT Studio window.",
    schema: schema(
      {
        action: {
          type: "string",
          enum: ["open_app", "open_url", "focus_window", "list_windows", "minimize_studio", "restore_studio"],
          description: "Application or window management action"
        },
        app: {
          type: "string",
          description: 'For open_app: Application name or executable path (e.g. "mspaint", "الرسام", "photoshop", "figma", "notepad", "chrome", "calc", "explorer")'
        },
        url: {
          type: "string",
          description: "For open_url: full http(s) link to open directly in the default browser"
        },
        args: {
          type: "array",
          items: { type: "string" },
          description: "Optional command-line arguments for open_app"
        },
        window_title: {
          type: "string",
          description: "For focus_window: Partial window title or process name to bring to front"
        },
        maximize: {
          type: "boolean",
          description: "Maximize the target window when focusing it"
        },
        minimize_studio: {
          type: "boolean",
          description: "Minimize NT Studio into the floating desktop mini-HUD so the desktop is unobstructed (default: true)"
        },
        thought: {
          type: "string",
          description: "Short status line shown to the user in the HUD while this action runs"
        }
      },
      ["action"]
    ),
    async run(i, ctx) {
      const conflict = desktopController.controlConflict(ctx.sessionId);
      if (conflict) return fail$1(conflict);
      await desktopController.waitWhilePaused(ctx.signal);
      if (i.thought) desktopController.setThought(String(i.thought));
      desktopController.setStatus("acting");
      const act = String(i.action);
      const minStudio = i.minimize_studio !== false;
      try {
        if (act === "list_windows") {
          const wins = await desktopController.listWindows();
          const formatted = wins.length ? wins.map(
            (w, idx) => `${idx + 1}. «${w.title}» (${w.process}, pid=${w.pid}) @ ${w.x},${w.y} ${w.width}×${w.height}${w.minimized ? " [مصغّرة]" : ""}${w.maximized ? " [مكبّرة]" : ""}`
          ).join("\n") : "(لا توجد نوافذ مفتوحة مرئية حالياً)";
          const shot = await desktopController.screenshot(true);
          return ok(`النوافذ المفتوحة على سطح المكتب (${wins.length}):
${formatted}`, [
            { mediaType: shot.mediaType, data: shot.data }
          ]);
        }
        if (act === "minimize_studio") {
          desktopController.minimizeStudio();
          const shot = await desktopController.screenshot(true);
          return ok("صُغّرت نافذة NT Studio وظهرت لوحة الحالة العائمة أعلى الشاشة. سطح المكتب أمامك الآن بالكامل.", [
            { mediaType: shot.mediaType, data: shot.data }
          ]);
        }
        if (act === "restore_studio") {
          desktopController.restoreStudio();
          return ok("أُعيد إظهار نافذة NT Studio.");
        }
        if (act === "focus_window") {
          const q = String(i.window_title ?? i.app ?? "").trim();
          if (!q) return fail$1("حدّد window_title للتركيز على النافذة.");
          const res = await desktopController.focusWindow(q, !!i.maximize, minStudio);
          const shot = await desktopController.screenshot(true);
          if (!res.found) {
            return ok(
              `لم يُعثر على نافذة تطابق «${q}». استخدم list_windows لرؤية النوافذ المفتوحة أو open_app لتشغيل البرنامج.`,
              [{ mediaType: shot.mediaType, data: shot.data }]
            );
          }
          if (!res.ok) {
            return fail$1(
              `عُثر على نافذة «${q}» لكنها لم تصبح النافذة النشطة (ويندوز رفض نقل التركيز).
النافذة النشطة الآن فعلاً: «${res.activeTitle || "سطح المكتب"}»${res.activeProc ? ` (${res.activeProc})` : ""}.
جرّب: انقر داخل النافذة مباشرة عبر computer left_click، أو أعد focus_window.`
            );
          }
          return ok(
            `تم التركيز على «${res.activeTitle || q}»${i.maximize ? " وتكبيرها" : ""} — تحقق فعلي: النافذة النشطة الآن «${res.activeTitle}»${res.activeProc ? ` (${res.activeProc})` : ""}.`,
            [{ mediaType: shot.mediaType, data: shot.data }]
          );
        }
        if (act === "open_url") {
          const url2 = String(i.url ?? "").trim();
          if (!url2) return fail$1("حدّد url: الرابط المطلوب فتحه.");
          const verdict = externalUrlVerdict(url2);
          if (!verdict.ok) return fail$1(`${verdict.reason}: ${url2}`);
          try {
            await electron.shell.openExternal(verdict.url);
          } catch (e) {
            return fail$1(`تعذّر فتح الرابط: ${e.message}`);
          }
          await sleep(900);
          const shot = await desktopController.screenshot(true);
          return ok(`فُتح الرابط مباشرة في المتصفح: ${url2} | النافذة النشطة: «${shot.activeTitle || "سطح المكتب"}»`, [
            { mediaType: shot.mediaType, data: shot.data }
          ]);
        }
        if (act === "open_app") {
          const appName = String(i.app ?? "").trim();
          if (!appName) return fail$1("حدّد اسم البرنامج أو مساره في حقل app.");
          const res = await desktopController.launchApplication(
            appName,
            Array.isArray(i.args) ? i.args.map(String) : [],
            minStudio
          );
          if (!res.ok) return fail$1(res.message);
          const focus = await desktopController.ensureWindowFocus(desktopController.appQueryHint(appName), !!i.maximize, 3, 450);
          const shot = await desktopController.screenshot(true);
          const active = `النافذة النشطة الآن: «${shot.activeTitle || "سطح المكتب"}»${focus.activeProc ? ` (${focus.activeProc})` : ""}`;
          if (!focus.found) {
            return ok(
              `${res.message} | ${active}
ملاحظة: لم تظهر بعد نافذة تطابق «${appName}» — إن كان البرنامج يتأخر بالفتح أعد الفحص بـ screenshot بعد wait قصير.`,
              [{ mediaType: shot.mediaType, data: shot.data }]
            );
          }
          if (!focus.ok) {
            return ok(
              `${res.message} | ${active}
ملاحظة: وُجدت نافذة «${appName}» لكن التركيز رفضه ويندوز — انقر داخلها عبر computer left_click أو أعد focus_window.`,
              [{ mediaType: shot.mediaType, data: shot.data }]
            );
          }
          return ok(`${res.message} | تم التركيز الموثّق على «${focus.activeTitle}»${i.maximize ? " (مكبَّرة)" : ""}`, [
            { mediaType: shot.mediaType, data: shot.data }
          ]);
        }
        return fail$1(`إجراء غير معروف: ${act}`);
      } catch (e) {
        return fail$1(`تعذّر تنفيذ إجراء التطبيق (${e.message}).`);
      }
    }
  },
  {
    name: "progress",
    description: "Update the task checklist shown in the floating HUD: the plan step titles and which indexes are completed.",
    schema: schema(
      {
        plan: {
          type: "array",
          items: { type: "string" },
          description: "Short plan step titles"
        },
        done: {
          type: "array",
          items: { type: "number" },
          description: "0-based indexes of completed steps"
        }
      },
      ["plan", "done"]
    ),
    async run(i, ctx) {
      const conflict = desktopController.controlConflict(ctx.sessionId);
      if (conflict) return fail$1(conflict);
      const rawPlan = Array.isArray(i.plan) ? i.plan.map((s) => String(s).trim()).filter(Boolean) : [];
      const rawDone = Array.isArray(i.done) ? i.done.map((n) => Number(n)).filter((n) => !isNaN(n)) : [];
      if (!rawPlan.length) return fail$1("أرسل مصفوفة plan تحتوي خطوات العمل.");
      desktopController.updatePlan(rawPlan, rawDone);
      const doneSet = new Set(rawDone);
      let doingAssigned = false;
      const todoItems = rawPlan.map((text, idx) => {
        const isDone = doneSet.has(idx);
        const status = isDone ? "done" : !doingAssigned ? (doingAssigned = true, "doing") : "pending";
        return { id: String(idx + 1), text, status };
      });
      ctx.setPlan(todoItems);
      return ok(`حُدّثت خطة العمل (${rawDone.length}/${rawPlan.length} مكتمل).`);
    }
  }
];
const DIFF_MAX_CHARS = 1e5;
const LCS_CELL_LIMIT = 4e6;
const splitLines = (s) => s === "" ? [] : s.split("\n");
function diffLines(before, after) {
  const a2 = splitLines(before);
  const b = splitLines(after);
  if (!a2.length && !b.length) return [];
  if (!a2.length) return b.map((text, n) => ({ kind: "add", text, oldNo: null, newNo: n + 1 }));
  if (!b.length) return a2.map((text, n) => ({ kind: "del", text, oldNo: n + 1, newNo: null }));
  if (a2.length * b.length > LCS_CELL_LIMIT) {
    const out2 = a2.map((text, n) => ({ kind: "del", text, oldNo: n + 1, newNo: null }));
    for (let n = 0; n < b.length; n++) out2.push({ kind: "add", text: b[n], oldNo: null, newNo: n + 1 });
    return out2;
  }
  const w = b.length + 1;
  const dp = new Uint32Array((a2.length + 1) * w);
  for (let i2 = a2.length - 1; i2 >= 0; i2--)
    for (let j2 = b.length - 1; j2 >= 0; j2--)
      dp[i2 * w + j2] = a2[i2] === b[j2] ? dp[(i2 + 1) * w + j2 + 1] + 1 : Math.max(dp[(i2 + 1) * w + j2], dp[i2 * w + j2 + 1]);
  const out = [];
  let i = 0;
  let j = 0;
  let oldNo = 0;
  let newNo = 0;
  while (i < a2.length && j < b.length) {
    if (a2[i] === b[j]) {
      oldNo++;
      newNo++;
      out.push({ kind: "ctx", text: a2[i], oldNo, newNo });
      i++;
      j++;
    } else if (dp[(i + 1) * w + j] >= dp[i * w + j + 1]) {
      oldNo++;
      out.push({ kind: "del", text: a2[i], oldNo, newNo: null });
      i++;
    } else {
      newNo++;
      out.push({ kind: "add", text: b[j], oldNo: null, newNo });
      j++;
    }
  }
  while (i < a2.length) out.push({ kind: "del", text: a2[i++], oldNo: ++oldNo, newNo: null });
  while (j < b.length) out.push({ kind: "add", text: b[j++], oldNo: null, newNo: ++newNo });
  return out;
}
function diffStats(lines) {
  let added = 0;
  let removed = 0;
  for (const l of lines) {
    if (l.kind === "add") added++;
    else if (l.kind === "del") removed++;
  }
  return { added, removed };
}
function makeDiff(path2, kind, before, after) {
  if (before.length + after.length > DIFF_MAX_CHARS) return null;
  const { added, removed } = diffStats(diffLines(before, after));
  return { path: path2, kind, before, after, added, removed };
}
function imageDimensions(buf) {
  if (buf.length < 16) return null;
  if (buf.length >= 24 && buf[0] === 137 && buf[1] === 80 && buf[2] === 78 && buf[3] === 71) {
    return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20), type: "PNG" };
  }
  if (buf.length >= 10 && buf.slice(0, 3).toString("latin1") === "GIF") {
    return { w: buf.readUInt16LE(6), h: buf.readUInt16LE(8), type: "GIF" };
  }
  if (buf.length >= 26 && buf[0] === 66 && buf[1] === 77) {
    return { w: buf.readInt32LE(18), h: Math.abs(buf.readInt32LE(22)), type: "BMP" };
  }
  if (buf.slice(0, 4).toString("latin1") === "RIFF" && buf.slice(8, 12).toString("latin1") === "WEBP") {
    if (buf.length >= 30 && buf.slice(12, 16).toString("latin1") === "VP8X") {
      const w = 1 + (buf[24] | buf[25] << 8 | buf[26] << 16);
      const h = 1 + (buf[27] | buf[28] << 8 | buf[29] << 16);
      return { w, h, type: "WEBP" };
    }
    return null;
  }
  if (buf[0] === 255 && buf[1] === 216) {
    let off = 2;
    while (off + 9 < buf.length) {
      if (buf[off] !== 255) {
        off++;
        continue;
      }
      const marker = buf[off + 1];
      if (marker >= 192 && marker <= 207 && ![196, 200, 204].includes(marker)) {
        return { h: buf.readUInt16BE(off + 5), w: buf.readUInt16BE(off + 7), type: "JPEG" };
      }
      const len = buf.readUInt16BE(off + 2);
      if (len < 2) break;
      off += 2 + len;
    }
    return null;
  }
  return null;
}
const IMAGE_EXT = /* @__PURE__ */ new Set([".png", ".jpg", ".jpeg", ".gif", ".bmp", ".webp"]);
const changed = () => {
  invalidateRepoMap();
  send("fs:changed", Date.now());
};
const MAX_READ_BYTES = 16e6;
const MAX_EDIT_BYTES = 24 * 1024 * 1024;
const DIFF_READ_LIMIT = 2e5;
const IMAGE_MIME$1 = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".bmp": "image/bmp"
};
function readForDiff(p) {
  try {
    const st = fs.statSync(p);
    if (!st.isFile() || st.size > DIFF_READ_LIMIT) return void 0;
    return fs.readFileSync(p, "utf8");
  } catch (e) {
    log.warn(`تعذّرت قراءة الملف للفروقات: ${p}`, String(e));
    return void 0;
  }
}
function isBinary(buf) {
  const n = Math.min(buf.length, 4e3);
  for (let i = 0; i < n; i++) if (buf[i] === 0) return true;
  return false;
}
function writeTextAtomic(p, data) {
  const tmp = `${p}.${process.pid}-${Date.now()}.tmp`;
  fs.writeFileSync(tmp, data);
  try {
    fs.renameSync(tmp, p);
  } catch {
    fs.rmSync(tmp, { force: true });
    fs.writeFileSync(p, data);
  }
}
function globToRegex(glob) {
  let re = "";
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === "*") {
      if (glob[i + 1] === "*") {
        i++;
        if (glob[i + 1] === "/") {
          i++;
          re += "(?:.*/)?";
        } else re += ".*";
      } else re += "[^/]*";
    } else if (c === "?") re += "[^/]";
    else if (c === "[") {
      const j = glob.indexOf("]", i + 1);
      if (j > i + 1) {
        re += "[" + glob.slice(i + 1, j).replace(/\\/g, "\\\\") + "]";
        i = j;
      } else re += "\\[";
    } else if (c === "{") {
      const j = glob.indexOf("}", i);
      if (j > 0) {
        re += "(?:" + glob.slice(i + 1, j).split(",").map((s) => s.replace(/[.+^$()|[\]\\]/g, "\\$&")).join("|") + ")";
        i = j;
      } else re += "\\{";
    } else re += /[.+^$()|[\]\\]/.test(c) ? "\\" + c : c;
  }
  return new RegExp("^" + re + "$", "i");
}
const rel = (base, p) => path.relative(base, p).replace(/\\/g, "/");
function stripLineGutter(s) {
  const lines = s.split(/\r?\n/);
  const hasGutter = lines.some((l) => /^\s*\d+│\s?/.test(l));
  if (hasGutter) {
    return lines.map((l) => l.replace(/^\s*\d+│\s?/, "")).join("\n");
  }
  return s;
}
function findTrimmedEndMatch(src, needle, eol) {
  const srcLines = src.split(/\r?\n/);
  const nLines = needle.split(/\r?\n/).map((l) => l.trimEnd());
  if (!nLines.length || nLines.length > srcLines.length) return null;
  const matches = [];
  for (let i = 0; i <= srcLines.length - nLines.length; i++) {
    let ok2 = true;
    for (let j = 0; j < nLines.length; j++) {
      if (srcLines[i + j].trimEnd() !== nLines[j]) {
        ok2 = false;
        break;
      }
    }
    if (ok2) {
      matches.push(srcLines.slice(i, i + nLines.length).join(eol));
      if (matches.length > 1) return null;
    }
  }
  if (matches.length === 1) return matches[0];
  const nTrimmed = needle.split(/\r?\n/).map((l) => l.trim());
  if (!nTrimmed.some(Boolean)) return null;
  const indentMatches = [];
  for (let i = 0; i <= srcLines.length - nTrimmed.length; i++) {
    let ok2 = true;
    for (let j = 0; j < nTrimmed.length; j++) {
      if (srcLines[i + j].trim() !== nTrimmed[j]) {
        ok2 = false;
        break;
      }
    }
    if (ok2) {
      indentMatches.push(srcLines.slice(i, i + nTrimmed.length).join(eol));
      if (indentMatches.length > 1) return null;
    }
  }
  return indentMatches.length === 1 ? indentMatches[0] : null;
}
function applyOneEdit(src, rawOld, rawNew, replaceAll, eol) {
  const norm = (s) => s.replace(/\r?\n/g, eol);
  let oldS = norm(String(rawOld));
  let newS = norm(String(rawNew));
  if (!oldS) return { ok: false, error: "old_str فارغ." };
  let count = src.split(oldS).length - 1;
  if (count === 0) {
    const strippedOld = norm(stripLineGutter(String(rawOld)));
    if (strippedOld !== oldS && src.includes(strippedOld)) {
      oldS = strippedOld;
      newS = norm(stripLineGutter(String(rawNew)));
      count = src.split(oldS).length - 1;
    }
  }
  if (count === 0 && !replaceAll) {
    const fuzzy = findTrimmedEndMatch(src, stripLineGutter(oldS), eol);
    if (fuzzy) {
      oldS = fuzzy;
      newS = norm(stripLineGutter(String(rawNew)));
      count = 1;
    }
  }
  if (count === 0) {
    const srcLines = src.split(/\r?\n/);
    const first = stripLineGutter(String(rawOld)).split(/\r?\n/).find((l) => l.trim())?.trim() ?? "";
    const at = first ? srcLines.findIndex((l) => l.includes(first)) : -1;
    if (at >= 0) {
      const sLine = Math.max(0, at - 4);
      const eLine = Math.min(srcLines.length, at + 15);
      const snippet = srcLines.slice(sLine, eLine).map((l, k) => `${String(sLine + k + 1).padStart(5)}│ ${l}`).join("\n");
      return { ok: false, error: `old_str غير موجود حرفياً. أقرب تطابق للسطر الأول عند السطر ${at + 1}؛ إليك الأسطر المحيطة الفعلية (${sLine + 1}-${eLine}) لتنسخ منها old_str بدقة:
${snippet}` };
    }
    return { ok: false, error: "old_str غير موجود حرفياً ولم يوجد حتى السطر الأول؛ اقرأ الجزء المطلوب عبر read_file." };
  }
  if (count > 1 && !replaceAll) return { ok: false, error: `old_str يتكرر ${count} مرات. أضف سطوراً محيطة ليصبح فريداً أو استخدم replace_all=true.` };
  const next = replaceAll ? src.split(oldS).join(newS) : src.replace(oldS, () => newS);
  return { ok: true, next, count: replaceAll ? count : 1 };
}
const fileTools = [
  {
    name: "read_file",
    parallel: true,
    description: "Read a text or image file from disk (supports 1-based line numbers with optional start_line/end_line, or batch reading via paths array).",
    schema: schema(
      {
        path: { type: "string", description: "File path (relative to active project/workspace or absolute)" },
        paths: { type: "array", items: { type: "string" }, description: "Optional list of file paths to read in a single call" },
        start_line: { type: "number", description: "First line to read (1-based, default 1)" },
        end_line: { type: "number", description: "Last line inclusive (default start_line + 3999)" }
      },
      []
    ),
    async run(i, ctx) {
      const list2 = Array.isArray(i.paths) && i.paths.length ? i.paths.map(String) : i.path != null && String(i.path).trim() ? [String(i.path)] : [];
      if (!list2.length) return fail$1("حدّد مسار الملف في path أو قائمة مسارات في paths.");
      if (list2.length > 1) {
        const sections = [];
        for (const raw22 of list2.slice(0, 12)) {
          const p2 = resolvePath(ctx.cwd(), raw22);
          if (!fs.existsSync(p2)) {
            sections.push(`═══ ${p2} (غير موجود) ═══`);
            continue;
          }
          const st2 = fs.statSync(p2);
          if (st2.isDirectory()) {
            sections.push(`═══ ${p2} (مجلد) ═══`);
            continue;
          }
          if (st2.size > MAX_READ_BYTES) {
            sections.push(`═══ ${p2} (ملف كبير — ${(st2.size / 1e6).toFixed(1)}MB) ═══`);
            continue;
          }
          const buf2 = fs.readFileSync(p2);
          if (isBinary(buf2)) {
            sections.push(`═══ ${p2} (ملف ثنائي — ${st2.size}B) ═══`);
            continue;
          }
          const lines2 = buf2.toString("utf8").split(/\r?\n/);
          const body2 = lines2.slice(0, 1e3).map((l, k) => `${String(k + 1).padStart(5)}│ ${l}`).join("\n");
          sections.push(`═══ ${p2} (${lines2.length} سطراً) ═══
${clip$1(body2, 25e3, 0.7)}`);
        }
        return ok(sections.join("\n\n"));
      }
      const raw2 = list2[0].trim();
      if (!raw2) return fail$1("مسار فارغ.");
      const p = resolvePath(ctx.cwd(), raw2);
      if (!fs.existsSync(p)) return fail$1(`الملف غير موجود: ${p}`);
      const st = fs.statSync(p);
      if (st.isDirectory()) return fail$1("هذا مجلد؛ استخدم list_dir.");
      if (st.size > MAX_READ_BYTES) return fail$1(`الملف كبير (${(st.size / 1e6).toFixed(1)}MB). استخدم grep للبحث داخله.`);
      const buf = fs.readFileSync(p);
      const ext = path.extname(p).toLowerCase();
      if (IMAGE_EXT.has(ext) && st.size <= 4 * 1024 * 1024) {
        const dim = imageDimensions(buf);
        const mime = IMAGE_MIME$1[ext] || "image/png";
        return ok(
          `صورة: ${p} (${st.size} بايت${dim ? `، ${dim.w}×${dim.h} ${dim.type}` : ""})`,
          ctx.vision ? [{ mediaType: mime, data: buf.toString("base64") }] : void 0
        );
      }
      if (isBinary(buf)) return fail$1("ملف ثنائي، لا يمكن عرضه كنص.");
      const lines = buf.toString("utf8").split(/\r?\n/);
      const s = Math.max(1, Number(i.start_line) || 1);
      const e = Math.min(lines.length, Number(i.end_line) || s + 3999);
      const body = lines.slice(s - 1, e).map((l, k) => `${String(s + k).padStart(5)}│ ${l}`).join("\n");
      return ok(`${p}  (${lines.length} سطراً${e < lines.length ? `، معروض ${s}-${e}` : ""})
${clip$1(body, 1e5, 0.7)}`);
    }
  },
  {
    name: "write_file",
    phase: "acting",
    description: "Create or overwrite a file (parent directories created automatically). Set append=true to append to an existing file.",
    schema: schema(
      {
        path: { type: "string", description: "Target file path" },
        content: { type: "string", description: "File content to write (or append when append=true)" },
        append: { type: "boolean", description: "Append content instead of overwriting" }
      },
      ["path", "content"]
    ),
    async run(i, ctx) {
      const p = resolvePath(ctx.cwd(), String(i.path));
      const content = String(i.content ?? "");
      const existed = fs.existsSync(p);
      fs.mkdirSync(path.dirname(p), { recursive: true });
      const before = existed ? readForDiff(p) : "";
      if (i.append) fs.appendFileSync(p, content);
      else writeTextAtomic(p, content);
      changed();
      const lines = content.split("\n").length;
      const kind = i.append ? existed ? "append" : "create" : existed ? "modify" : "create";
      const diff = before !== void 0 ? makeDiff(p, kind, before, i.append ? before + content : content) : null;
      return ok(`${i.append ? "أُلحق" : existed ? "استُبدل" : "أُنشئ"}: ${p} (${lines} سطراً، ${Buffer.byteLength(content)} بايت)`, void 0, diff ?? void 0);
    }
  },
  {
    name: "edit_file",
    phase: "acting",
    description: "Replace an exact text block (old_str) with new_str in an existing file, or apply multiple replacements in one call via edits:[{old_str,new_str}]. Set replace_all=true to replace all occurrences.",
    schema: schema(
      {
        path: { type: "string", description: "File path" },
        old_str: { type: "string", description: "Existing text block to replace (without line-number gutter)" },
        new_str: { type: "string", description: "Replacement text block" },
        replace_all: { type: "boolean", description: "Replace all occurrences instead of requiring a unique match" },
        edits: {
          type: "array",
          description: "Optional list of sequential {old_str, new_str, replace_all} edits to apply in one call",
          items: {
            type: "object",
            properties: {
              old_str: { type: "string" },
              new_str: { type: "string" },
              replace_all: { type: "boolean" }
            },
            required: ["old_str", "new_str"],
            additionalProperties: false
          }
        }
      },
      ["path"]
    ),
    async run(i, ctx) {
      const p = resolvePath(ctx.cwd(), String(i.path));
      if (!fs.existsSync(p)) return fail$1(`الملف غير موجود: ${p}`);
      const st = fs.statSync(p);
      if (!st.isFile()) return fail$1(`ليس ملفاً: ${p}`);
      if (st.size > MAX_EDIT_BYTES)
        return fail$1(`الملف كبير جداً للتعديل (${(st.size / 1048576).toFixed(1)}MB > ${MAX_EDIT_BYTES / 1048576}MB). استخدم أوامر PowerShell دقيقة على مقاطع منه أو قسّمه أولاً.`);
      let src = fs.readFileSync(p, "utf8");
      const before = src;
      const eol = src.includes("\r\n") ? "\r\n" : "\n";
      const editList = Array.isArray(i.edits) && i.edits.length ? i.edits : i.old_str !== void 0 && i.new_str !== void 0 ? [{ old_str: String(i.old_str), new_str: String(i.new_str), replace_all: !!i.replace_all }] : [];
      if (!editList.length) return fail$1("حدّد old_str و new_str أو مصفوفة edits.");
      let totalCount = 0;
      for (const ed of editList) {
        const res = applyOneEdit(src, ed.old_str, ed.new_str, !!(ed.replace_all ?? i.replace_all), eol);
        if (!res.ok) return fail$1(res.error);
        src = res.next;
        totalCount += res.count;
      }
      writeTextAtomic(p, src);
      changed();
      const diff = makeDiff(p, "modify", before, src);
      return ok(`عُدّل: ${p} (${totalCount} موضع)`, void 0, diff ?? void 0);
    }
  },
  {
    name: "delete_path",
    description: "Delete a file or directory recursively (absolute path, or relative to the active project/workspace).",
    schema: schema({ path: { type: "string", description: "Path to delete" } }, ["path"]),
    async run(i, ctx) {
      const p = resolvePath(ctx.cwd(), String(i.path));
      if (!fs.existsSync(p)) return ok("غير موجود أصلاً.");
      const before = readForDiff(p);
      fs.rmSync(p, { recursive: true, force: true });
      changed();
      const diff = before !== void 0 ? makeDiff(p, "delete", before, "") : null;
      return ok(`حُذف: ${p}`, void 0, diff ?? void 0);
    }
  },
  {
    name: "move_path",
    description: "Move or rename a file or directory (creates parent directories as needed).",
    schema: schema({ from: { type: "string", description: "Source path" }, to: { type: "string", description: "Destination path" } }, ["from", "to"]),
    async run(i, ctx) {
      const a2 = resolvePath(ctx.cwd(), String(i.from));
      const b = resolvePath(ctx.cwd(), String(i.to));
      if (!fs.existsSync(a2)) return fail$1("المصدر غير موجود.");
      fs.mkdirSync(path.dirname(b), { recursive: true });
      let crossDevice = false;
      try {
        fs.renameSync(a2, b);
      } catch (e) {
        if (e.code !== "EXDEV") throw e;
        crossDevice = true;
        fs.cpSync(a2, b, { recursive: true });
        fs.rmSync(a2, { recursive: true, force: true });
      }
      changed();
      return ok(crossDevice ? `نُقل إلى ${b} (عبر نسخ ثم حذف)` : `نُقل إلى ${b}`);
    }
  },
  {
    name: "make_dir",
    description: "Create a directory recursively.",
    schema: schema({ path: { type: "string", description: "Directory path" } }, ["path"]),
    async run(i, ctx) {
      const p = resolvePath(ctx.cwd(), String(i.path));
      fs.mkdirSync(p, { recursive: true });
      changed();
      return ok("تم.");
    }
  },
  {
    name: "list_dir",
    parallel: true,
    description: "List directory contents as a tree (depth 1–4, default 2).",
    schema: schema({ path: { type: "string", description: 'Directory path (default ".")' }, depth: { type: "number", description: "Tree depth 1–4 (default 2)" } }),
    async run(i, ctx) {
      const root = resolvePath(ctx.cwd(), String(i.path ?? "."));
      if (!fs.existsSync(root)) return fail$1(`غير موجود: ${root}`);
      const maxDepth = Math.min(Math.max(Number(i.depth) || 2, 1), 4);
      const out = [root];
      let n = 0;
      const rec2 = (dir2, depth, prefix) => {
        let ents;
        try {
          ents = fs.readdirSync(dir2, { withFileTypes: true });
        } catch {
          return;
        }
        ents.sort((a2, b) => Number(b.isDirectory()) - Number(a2.isDirectory()) || a2.name.localeCompare(b.name));
        for (const e of ents) {
          if (++n > 400) return;
          if (e.isDirectory()) {
            if (SKIP_DIRS.has(e.name) && e.name !== ".agent") {
              out.push(`${prefix}${e.name}/  (مخفي)`);
              continue;
            }
            out.push(`${prefix}${e.name}/`);
            if (depth < maxDepth) rec2(path.join(dir2, e.name), depth + 1, prefix + "  ");
          } else {
            let size = "";
            try {
              size = ` (${fs.statSync(path.join(dir2, e.name)).size}B)`;
            } catch {
            }
            out.push(`${prefix}${e.name}${size}`);
          }
        }
      };
      rec2(root, 1, "  ");
      return ok(clip$1(out.join("\n"), 16e3));
    }
  },
  {
    name: "glob",
    parallel: true,
    description: "Find files matching a glob pattern (skips node_modules, .git, dist).",
    schema: schema({ pattern: { type: "string", description: 'Glob pattern (e.g. "src/**/*.tsx")' }, path: { type: "string", description: 'Base directory (default ".")' } }, ["pattern"]),
    async run(i, ctx) {
      const base = resolvePath(ctx.cwd(), String(i.path ?? "."));
      const re = globToRegex(String(i.pattern).replace(/\\/g, "/"));
      const hits = [];
      for await (const f of walkAsync(base, 2e4, ctx.signal)) {
        const r = rel(base, f);
        if (re.test(r) || !String(i.pattern).includes("/") && re.test(r.split("/").pop())) hits.push(r);
        if (hits.length >= 300) break;
      }
      return ok(hits.length ? hits.join("\n") : "لا نتائج.");
    }
  },
  {
    name: "grep",
    parallel: true,
    description: "Search file contents using a regular expression. Returns matching file:line: text with optional surrounding context lines.",
    schema: schema(
      {
        pattern: { type: "string", description: "Regular expression pattern" },
        path: { type: "string", description: 'Directory or file to search (default ".")' },
        include: { type: "string", description: "Optional glob filter for file paths" },
        ignore_case: { type: "boolean", description: "Case-insensitive match" },
        context: { type: "number", description: "Optional number of context lines before/after each match (0–5)" },
        max_results: { type: "number", description: "Maximum matches to return (default 100, max 400)" }
      },
      ["pattern"]
    ),
    async run(i, ctx) {
      const base = resolvePath(ctx.cwd(), String(i.path ?? "."));
      if (!fs.existsSync(base)) return fail$1(`غير موجود: ${base}`);
      let re;
      try {
        re = new RegExp(String(i.pattern), i.ignore_case ? "i" : "");
      } catch (e) {
        return fail$1(`تعبير نمطي غير صالح: ${e.message}`);
      }
      const include = String(i.include ?? "");
      const inc = include ? globToRegex(include) : null;
      const max = Math.min(Number(i.max_results) || 100, 400);
      const ctxLines = Math.min(Math.max(Number(i.context) || 0, 0), 5);
      const hits = [];
      const isSingleFile = fs.statSync(base).isFile();
      const iter = isSingleFile ? (async function* () {
        yield base;
      })() : walkAsync(base, 2e4, ctx.signal);
      for await (const f of iter) {
        if (ctx.signal.aborted) break;
        if (inc) {
          const r = rel(base, f) || f.replace(/\\/g, "/").split("/").pop();
          if (!inc.test(r) && !(!include.includes("/") && inc.test(r.split("/").pop()))) continue;
        }
        let buf;
        try {
          const st = fs.statSync(f);
          if (st.size > 2e6) continue;
          buf = fs.readFileSync(f);
        } catch {
          continue;
        }
        if (isBinary(buf)) continue;
        const lines = buf.toString("utf8").split(/\r?\n/);
        const fileLabel = rel(base, f) || f;
        for (let k = 0; k < lines.length; k++) {
          if (re.test(lines[k])) {
            if (ctxLines > 0) {
              const s = Math.max(0, k - ctxLines);
              const e = Math.min(lines.length - 1, k + ctxLines);
              const block = [];
              for (let c = s; c <= e; c++) {
                block.push(`${fileLabel}:${c + 1}${c === k ? ":" : "-"} ${lines[c].slice(0, 220)}`);
              }
              hits.push(block.join("\n"));
            } else {
              hits.push(`${fileLabel}:${k + 1}: ${lines[k].trim().slice(0, 220)}`);
            }
            if (hits.length >= max) return ok(hits.join("\n") + `
[... توقف عند ${max} نتيجة]`);
          }
        }
      }
      return ok(hits.length ? hits.join("\n") : "لا نتائج.");
    }
  }
];
const KIND_LABEL = { user: "المستخدم", machine: "الجهاز", lesson: "درس" };
const memoryTools = [
  {
    name: "memory",
    description: `Your permanent long-term memory (survives restarts and new sessions; the saved notes are shown to you in the LONG-TERM MEMORY section of the system prompt). action="remember": save one short, concrete fact (kind: "user" = user preferences/facts, "machine" = where things are on this PC and how apps behave, "lesson" = a trick that worked or a mistake to avoid). pinned=true only for what must never be forgotten. action="recall": search notes by keywords (empty query = most recent). action="forget": delete a note by id (e.g. "n3") or by a distinctive part of its text. action="list": show recent notes. This is the cross-session notebook, a different store from the memory_read/memory_write tools, which access the current project's .agent files (PROJECT.md, TODO.md, memory.json key-value facts) or global key-value preferences.`,
    schema: schema(
      {
        action: { type: "string", enum: ["remember", "recall", "forget", "list"], description: "Memory operation" },
        text: { type: "string", description: "For remember: the note text (one fact, under ~300 chars, in the user language)" },
        kind: { type: "string", enum: ["user", "machine", "lesson"], description: 'For remember: note category (default "lesson")' },
        pinned: { type: "boolean", description: "For remember: keep this note permanently visible and never auto-delete it" },
        query: { type: "string", description: "For recall: keywords. For forget: note id or distinctive text" }
      },
      ["action"]
    ),
    async run(i) {
      const act = String(i.action);
      if (act === "remember") {
        const text = String(i.text ?? "").trim();
        if (!text) return fail$1("حدّد text: الملاحظة التي تريد حفظها.");
        const kind = NOTE_KINDS.includes(i.kind) ? i.kind : "lesson";
        const r = rememberNote(kind, text, !!i.pinned);
        if (!r) return fail$1("تعذّر حفظ الملاحظة (نص فارغ).");
        return ok(`${r.status === "added" ? "حُفظت" : "حُدّثت"} الملاحظة [${r.note.id}|${KIND_LABEL[r.note.kind]}]${r.note.pinned ? " (مثبّتة)" : ""}.`);
      }
      if (act === "recall" || act === "list") {
        const notes = recallNotes(act === "list" ? "" : String(i.query ?? ""), act === "list" ? 25 : 15);
        if (!notes.length) return ok("لا توجد ملاحظات مطابقة.");
        return ok(notes.map((n) => `[${n.id}|${KIND_LABEL[n.kind]}${n.pinned ? "|مثبّتة" : ""}] ${n.text}`).join("\n"));
      }
      if (act === "forget") {
        const q = String(i.query ?? "").trim();
        if (!q) return fail$1("حدّد query: معرّف الملاحظة أو جزء مميّز من نصها.");
        const n = forgetNote(q);
        return n ? ok(`حُذفت ${n} ملاحظة.`) : ok("لم تُطابق أي ملاحظة — استخدم list لرؤية المعرّفات.");
      }
      return fail$1(`إجراء غير معروف: ${act}`);
    }
  }
];
const readGlobalMemory = () => db().get("kv", "globalMemory") ?? { prefs: {} };
function writeGlobalPreference(key, value) {
  const memory = readGlobalMemory();
  memory.prefs[key] = value;
  db().put("kv", "globalMemory", memory);
}
const projectTools = [
  {
    name: "create_project",
    description: "Initialize a new isolated project in {workspace}/{slug} with .agent/ memory and a Git repository, and bind the session to it.",
    schema: schema(
      {
        name: { type: "string", description: "Display name of the project" },
        slug: { type: "string", description: "English kebab-case directory name" },
        description: { type: "string", description: "Concise summary of the project goal" },
        stack: { type: "string", description: "Selected technical stack" }
      },
      ["name", "slug", "description", "stack"]
    ),
    async run(i, ctx) {
      const { project, git } = await createProject({ name: i.name, slug: i.slug, description: i.description, stack: i.stack });
      ctx.bind(project);
      return ok(`أُنشئ المشروع: ${project.dir}
Git: ${git ? "مفعّل" : "غير متاح"}
جميع المسارات النسبية تبدأ الآن من مجلد المشروع.`);
    }
  },
  {
    name: "open_project",
    description: "Bind the session to an existing project by its slug and return its .agent/PROJECT.md and TODO.md.",
    schema: schema({ slug: { type: "string", description: "Existing project slug" } }, ["slug"]),
    async run(i, ctx) {
      const p = findBySlug(String(i.slug));
      if (!p) return fail$1(`لا يوجد مشروع بهذا الاسم. المتاح: ${listProjects().map((x) => x.slug).join(", ") || "لا شيء"}`);
      ctx.bind(p);
      return ok(`فُتح: ${p.dir}

--- PROJECT.md ---
${readAgentFile(p.dir, "PROJECT.md")}
--- TODO.md ---
${readAgentFile(p.dir, "TODO.md")}`);
    }
  },
  {
    name: "list_projects",
    parallel: true,
    description: "List all projects in the workspace with their slug, name, stack, and description.",
    schema: schema({}),
    async run() {
      const l = listProjects();
      return ok(l.length ? l.map((p) => `${p.slug} — ${p.name} (${p.stack}): ${p.description.slice(0, 100)}`).join("\n") : "لا مشاريع بعد.");
    }
  },
  {
    name: "todo_write",
    description: 'Update the active task plan. Each newly completed ("done") milestone automatically creates a Git checkpoint.',
    schema: schema(
      {
        items: {
          type: "array",
          items: {
            type: "object",
            properties: {
              text: { type: "string", description: "Task milestone description" },
              status: { type: "string", enum: ["pending", "doing", "done", "blocked"] }
            },
            required: ["text", "status"],
            additionalProperties: false
          }
        }
      },
      ["items"]
    ),
    async run(i, ctx) {
      if (!Array.isArray(i.items) || i.items.length === 0)
        return fail$1('todo_write يحتاج قائمة عناصر غير فارغة، مثل: {"items":[{"text":"...","status":"doing"},{"text":"...","status":"pending"}]} — أرسل الخطة الكاملة في نداء واحد.');
      const cur = ctx.plan();
      const same = cur.length === i.items.length && i.items.every((x, k) => cur[k].text === x.text && cur[k].status === x.status);
      if (same)
        return fail$1("الخطة المُرسلة مطابقة للحالية بلا أي تغيير.");
      const prev = /* @__PURE__ */ new Set();
      const items = i.items.map((x, k) => ({ id: String(k + 1), text: x.text, status: x.status }));
      const p = ctx.project();
      ctx.plan().filter((x) => x.status === "done").forEach((x) => prev.add(x.text));
      ctx.setPlan(items);
      let cp = null;
      if (p) {
        if (!writeTodoFile(p.dir, items)) return fail$1("تعذّر حفظ TODO.md في مجلد المشروع.");
        const newlyDone = items.filter((x) => x.status === "done" && !prev.has(x.text));
        if (newlyDone.length) cp = await checkpoint(p.dir, `أُنجز: ${newlyDone[newlyDone.length - 1].text}`);
      }
      const done = items.filter((x) => x.status === "done").length;
      const summary = `الخطة محدّثة: ${done}/${items.length} منجز.`;
      if (cp && cp.code !== 0) return ok(`${summary}
تعذّرت نقطة الاسترجاع: ${cp.text}`);
      return ok(cp ? `${summary}
${cp.text}` : summary);
    }
  },
  {
    name: "checkpoint",
    description: "Create a Git commit restore point in the active project.",
    schema: schema({ message: { type: "string", description: "Commit message" } }, ["message"]),
    async run(i, ctx) {
      const dir2 = ctx.project()?.dir ?? ctx.cwd();
      return gitResult(await checkpoint(dir2, String(i.message)));
    }
  },
  {
    name: "memory_read",
    parallel: true,
    description: "Read project memory (.agent/PROJECT.md, TODO.md, memory.json key-value facts) or global key-value preferences. Different store from the memory notebook tool (cross-session notes).",
    schema: schema({ scope: { type: "string", enum: ["project", "global"], description: "Memory scope" } }, ["scope"]),
    async run(i, ctx) {
      if (i.scope === "global") return ok(JSON.stringify(readGlobalMemory().prefs, null, 2));
      const dir2 = ctx.project()?.dir ?? ctx.cwd();
      return ok(`--- PROJECT.md ---
${readAgentFile(dir2, "PROJECT.md", 12e3)}
--- TODO.md ---
${readAgentFile(dir2, "TODO.md")}
--- memory.json ---
${readAgentFile(dir2, "memory.json")}`);
    }
  },
  {
    name: "memory_write",
    description: "Store a key-value fact in the current project's .agent/memory.json or in global preferences. Different store from the memory notebook tool (cross-session notes).",
    schema: schema(
      {
        scope: { type: "string", enum: ["project", "global"], description: "Memory scope" },
        key: { type: "string", description: "Fact key" },
        value: { type: "string", description: "Fact value" }
      },
      ["scope", "key", "value"]
    ),
    async run(i, ctx) {
      if (i.scope === "global") {
        writeGlobalPreference(String(i.key), String(i.value));
        return ok("حُفظ في الذاكرة العامة.");
      }
      const dir2 = ctx.project()?.dir ?? ctx.cwd();
      const agentDir = path.join(dir2, ".agent");
      fs.mkdirSync(agentDir, { recursive: true });
      const f = path.join(agentDir, "memory.json");
      let j = { facts: {} };
      try {
        if (fs.existsSync(f)) {
          const raw2 = JSON.parse(fs.readFileSync(f, "utf8"));
          if (!raw2 || typeof raw2 !== "object" || Array.isArray(raw2)) throw new Error("بنية غير صالحة");
          j = { facts: raw2.facts && typeof raw2.facts === "object" ? raw2.facts : {} };
        }
      } catch {
        return fail$1(`ملف ذاكرة المشروع تالف ولا يمكن الكتابة فوقه: ${f} — افحصه بـ read_file وأصلحه أولاً.`);
      }
      j.facts[String(i.key)] = String(i.value);
      fs.writeFileSync(f, JSON.stringify(j, null, 2));
      return ok("حُفظ في ذاكرة المشروع.");
    }
  },
  {
    name: "ask_user",
    phase: "waiting",
    description: "Ask the user a clarifying question with optional multiple-choice answers and wait for their reply.",
    schema: schema(
      {
        question: { type: "string", description: "Question to ask the user" },
        options: { type: "array", items: { type: "string" }, description: "Optional 2–4 quick-reply choices" }
      },
      ["question"]
    ),
    async run(i, ctx) {
      const a2 = await ctx.ask(String(i.question), Array.isArray(i.options) ? i.options.slice(0, 4).map(String) : void 0);
      return ok(`إجابة المستخدم: ${a2 || "(لا إجابة)"}`);
    }
  }
];
const publishTools = [
  {
    name: "publish_site",
    description: "Publish a static site folder (index.html at its root) to the signed-in user GitHub account via GitHub Pages and return its public https URL. The returned URL is permanent and keeps working with no local server and no running process on this machine, and it belongs to the account that signed in. Creates a public repository when needed. The URL goes live after GitHub finishes building, usually within a few minutes. The first use shows the user a GitHub sign-in code in the chat; the token is then stored encrypted on this machine and reused for later publishes. Publication is a separate surface from preview_open: the preview shows the files only inside this machine while a local server runs, while this tool makes them publicly reachable under the repository name supplied in repo.",
    schema: schema(
      {
        dir: { type: "string", description: "Site folder, relative to the project or absolute" },
        repo: { type: "string", description: "Public repository name on the user account, letters digits . _ - only, e.g. my-site" }
      },
      ["dir", "repo"]
    ),
    async run(i, ctx) {
      try {
        const files = listSiteFiles(path.resolve(ctx.project()?.dir ?? ctx.cwd(), String(i.dir)));
        let token = savedToken();
        if (!token) {
          const dev = await requestDeviceCode();
          await ctx.ask(`افتح ${dev.verification_uri} وأدخل الرمز ${dev.user_code} ثم اكتب "تم".`);
          token = await pollToken(dev, ctx.signal);
          saveToken(token);
        }
        const url2 = await publishSite(token, files, String(i.repo));
        return ok(`تم النشر: ${url2}
الرابط دائم ويعمل بلا سيرفر محلي.
قد يحتاج الموقع بضع دقائق ليظهر بعد بناء GitHub Pages.`);
      } catch (e) {
        return fail$1(`تعذر النشر: ${e.message}`);
      }
    }
  }
];
const NON_ASCII_RE$1 = /[^\x00-\x7F]/;
const ASCII_PATH_RE = /^[\x20-\x7E]*$/;
const isAsciiPath = (p) => ASCII_PATH_RE.test(String(p ?? ""));
function needsScriptFile(command) {
  const cmd = String(command ?? "");
  if (/[\r\n]/.test(cmd)) return true;
  if (NON_ASCII_RE$1.test(cmd)) return true;
  if ((cmd.match(/"/g) ?? []).length >= 2) return true;
  if (/@'|@"/.test(cmd)) return true;
  return false;
}
function scriptPrelude() {
  return [
    '$ErrorActionPreference = "Continue"',
    "[Console]::InputEncoding = [System.Text.Encoding]::UTF8",
    "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8",
    "$OutputEncoding = [System.Text.Encoding]::UTF8",
    "$PSDefaultParameterValues['*:Encoding'] = 'utf8'",
    '$env:PYTHONIOENCODING = "utf-8"',
    '$env:PYTHONUTF8 = "1"',
    "try { & chcp.com 65001 > $null } catch { }",
    "$env:Path = [Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User') + ';' + $env:Path",
    '$ProgressPreference = "SilentlyContinue"'
  ].join("\n");
}
function resolveWindowsPowerShell() {
  const candidates = [
    "C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe",
    "C:\\Windows\\SysWOW64\\WindowsPowerShell\\v1.0\\powershell.exe",
    "C:\\Program Files\\PowerShell\\7\\pwsh.exe",
    "C:\\Program Files\\PowerShell\\7-preview\\pwsh.exe"
  ];
  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) return { ok: true, file: p, switches: ["-NoProfile", "-NoLogo", "-ExecutionPolicy", "Bypass"] };
    } catch {
    }
  }
  return { ok: true, file: "powershell.exe", switches: ["-NoProfile", "-NoLogo", "-ExecutionPolicy", "Bypass"] };
}
function writableDir(dir2) {
  try {
    if (!fs.existsSync(dir2)) fs.mkdirSync(dir2, { recursive: true });
    const probe2 = path.join(dir2, `nt-probe-${process.pid}-${Date.now()}.tmp`);
    fs.writeFileSync(probe2, "ok", "utf8");
    fs.unlinkSync(probe2);
    return true;
  } catch {
    return false;
  }
}
function pickAsciiTempDir(preferred) {
  const base = preferred || os.tmpdir();
  if (isAsciiPath(base) && writableDir(base)) return base;
  if (writableDir("C:\\Windows\\Temp")) return "C:\\Windows\\Temp";
  return base;
}
let scriptSeq = 0;
function buildShellPlan(command, opts = {}) {
  const platform = opts.platform ?? process.platform;
  const cmd = String(command ?? "");
  if (platform !== "win32") return { file: "bash", args: ["-lc", cmd], usedScriptFile: false };
  const sh = resolveWindowsPowerShell();
  if (!sh.ok) {
    return { file: "cmd.exe", args: ["/d", "/s", "/c", `chcp 65001>nul & ${cmd}`], usedScriptFile: false };
  }
  const body = `${scriptPrelude()}
${cmd}
`;
  if (needsScriptFile(cmd)) {
    try {
      const dir2 = pickAsciiTempDir(opts.tmpDir);
      const scriptPath = path.join(dir2, `nt-cmd-${process.pid}-${++scriptSeq}-${Date.now().toString(36)}.ps1`);
      fs.writeFileSync(scriptPath, "\uFEFF" + body, "utf8");
      return {
        file: sh.file,
        args: [...sh.switches, "-File", scriptPath],
        usedScriptFile: true,
        cleanup: () => {
          try {
            fs.unlinkSync(scriptPath);
          } catch {
          }
        }
      };
    } catch {
    }
  }
  return { file: sh.file, args: [...sh.switches, "-Command", body], usedScriptFile: false };
}
function decodeConsoleText(buf) {
  if (typeof buf === "string") return buf;
  const utf8 = buf.toString("utf8");
  if (!utf8.includes("�")) return utf8;
  try {
    const legacy = new TextDecoder("windows-1256").decode(buf);
    const bad = (s) => (s.match(/\uFFFD/g) ?? []).length;
    return bad(legacy) < bad(utf8) ? legacy : utf8;
  } catch {
    return utf8;
  }
}
function runShell(command, opts = {}) {
  const plan = buildShellPlan(command, { platform: opts.platform });
  return new Promise((resolve) => {
    const env = { ...process.env, FORCE_COLOR: "0", NO_COLOR: "1", ...opts.env ?? {} };
    let child = null;
    let settled = false;
    const finish = (code, stdout2, stderr) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer2);
      plan.cleanup?.();
      resolve({ code, stdout: stdout2, stderr, usedScriptFile: plan.usedScriptFile });
    };
    let timer2;
    try {
      child = child_process.spawn(plan.file, plan.args, { cwd: opts.cwd, env, windowsHide: true });
    } catch (e) {
      return finish(1, "", `تعذّر تشغيل الأوامر: ${e.message}`);
    }
    const out = [];
    const err = [];
    child.stdout?.on("data", (d) => out.push(d));
    child.stderr?.on("data", (d) => err.push(d));
    child.on("error", (e) => finish(1, Buffer.concat(out).toString("utf8"), `تعذّر تشغيل الأوامر: ${e.message}`));
    child.on(
      "close",
      (code) => finish(code ?? 1, decodeConsoleText(Buffer.concat(out)), decodeConsoleText(Buffer.concat(err)))
    );
    if (opts.timeoutMs && opts.timeoutMs > 0) {
      timer2 = setTimeout(() => {
        try {
          child?.kill();
        } catch {
        }
        finish(124, decodeConsoleText(Buffer.concat(out)), `انتهت المهلة (${opts.timeoutMs}ms) — أُوقف الأمر.`);
      }, opts.timeoutMs);
    }
  });
}
const MAX_BUF = 4e5;
function killTree(pid) {
  if (!pid) return;
  try {
    if (process.platform === "win32") child_process.spawn("taskkill", ["/PID", String(pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" }).unref();
    else process.kill(-pid, "SIGKILL");
  } catch {
    try {
      process.kill(pid, "SIGKILL");
    } catch {
    }
  }
}
class ProcessManager {
  procs = /* @__PURE__ */ new Map();
  counter = 0;
  list() {
    return [...this.procs.values()].map((p) => ({ id: p.id, name: p.name, command: p.command, running: p.running, exitCode: p.exitCode }));
  }
  get(id) {
    return this.procs.get(id);
  }
  broadcast() {
    send("term:procs", this.list());
  }
  spawn(command, cwd, name, owner) {
    const plan = buildShellPlan(command);
    const { file: file2, args } = plan;
    const id = `p${++this.counter}`;
    const p = {
      id,
      name: name || `عملية ${this.counter}`,
      command,
      cwd,
      owner,
      buf: "",
      total: 0,
      readPos: 0,
      exitCode: null,
      running: true,
      write: () => {
      },
      kill: () => {
      }
    };
    const push = (d) => {
      p.buf += d;
      p.total += d.length;
      if (p.buf.length > MAX_BUF) p.buf = p.buf.slice(p.buf.length - MAX_BUF);
      send("term:data", { id, data: d });
    };
    const done = (code) => {
      if (!p.running) return;
      p.running = false;
      p.exitCode = code ?? -1;
      push(`\r
\x1B[90m[انتهت العملية برمز ${p.exitCode}]\x1B[0m\r
`);
      plan.cleanup?.();
      this.pruneFinished();
      this.broadcast();
    };
    const env = { ...process.env, FORCE_COLOR: "0", NO_COLOR: "1", npm_config_yes: "true" };
    push(`\x1B[38;5;179m❯ ${command}\x1B[0m\r
`);
    p.readPos = p.total;
    let c = null;
    try {
      c = child_process.spawn(file2, args, { cwd, env, windowsHide: true, detached: process.platform !== "win32" });
    } catch (e) {
      push(`\r
[خطأ تشغيل: ${e.message}]\r
`);
      if (process.platform === "win32" && file2.toLowerCase().includes("powershell")) {
        try {
          const cmdFile = "C:\\Windows\\System32\\cmd.exe";
          const realCmd = fs.existsSync(cmdFile) ? cmdFile : "cmd.exe";
          c = child_process.spawn(realCmd, ["/d", "/s", "/c", `chcp 65001>nul & ${command}`], { cwd, env, windowsHide: true, detached: false });
        } catch (e2) {
          push(`\r
[فشل حتى مع cmd.exe: ${e2.message}]\r
`);
          done(-1);
          this.procs.set(id, p);
          this.broadcast();
          return p;
        }
      } else {
        done(-1);
        this.procs.set(id, p);
        this.broadcast();
        return p;
      }
    }
    const proc = c;
    const onData = (d) => push(decodeConsoleText(d).replace(/\r?\n/g, "\r\n"));
    proc.stdout?.on("data", onData);
    proc.stderr?.on("data", onData);
    proc.on("error", (e) => {
      push(`\r
[خطأ تشغيل: ${e.message}]\r
`);
      done(-1);
    });
    let exitTimer;
    proc.on("exit", (code) => {
      exitTimer = setTimeout(() => done(code), 250);
    });
    proc.on("close", (code) => {
      if (exitTimer) clearTimeout(exitTimer);
      done(code);
    });
    p.write = (d) => proc.stdin?.write(d);
    p.kill = () => killTree(proc.pid ?? 0);
    this.procs.set(id, p);
    this.broadcast();
    return p;
  }
  readNew(p, mark = true) {
    const unread = p.total - p.readPos;
    if (unread <= 0) {
      if (mark) p.readPos = p.total;
      return "";
    }
    const avail = p.buf.length;
    const take = Math.min(unread, avail);
    const text = p.buf.slice(avail - take);
    if (mark) p.readPos = p.total;
    return stripAnsi(text) + (unread > avail ? "\n[... أُسقطت مخرجات قديمة لتجاوز سعة التخزين ...]" : "");
  }
  pruneFinished(limit = 60) {
    if (this.procs.size <= limit) return;
    for (const [id, p] of this.procs) {
      if (this.procs.size <= limit) break;
      if (!p.running) this.procs.delete(id);
    }
  }
  stop(id) {
    const p = this.procs.get(id);
    if (p?.running) p.kill();
  }
  killByOwner(owner) {
    for (const p of this.procs.values()) if (p.running && p.owner === owner) p.kill();
  }
  killUnder(dir2) {
    for (const p of this.procs.values()) if (p.running && underDir(dir2, p.cwd)) p.kill();
  }
  killAll() {
    for (const p of this.procs.values()) if (p.running) p.kill();
  }
}
const processes = new ProcessManager();
function detectUrls(text) {
  const set = /* @__PURE__ */ new Set();
  const re = /https?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[[0-9a-f:.]+\]):(\d{2,5})[^\s'")\]]*/gi;
  let m2;
  while (m2 = re.exec(stripAnsi(text))) set.add(m2[0].replace("0.0.0.0", "localhost"));
  return [...set];
}
const NOT_FOUND_RE = /is not recognized as the name of a cmdlet|is not recognized as an internal or external command|command not found|not recognized as the name of a cmdlet/i;
const UNIX_TOOLS_RE = /\b(tail|head|grep|egrep|fgrep|sed|awk|wc|xargs|cat|ls|cp|mv|rm|mkdir|touch|which)\b/g;
function commandNotFoundAdvice(command, output) {
  if (!NOT_FOUND_RE.test(output)) return null;
  const unix = [...new Set((command.match(UNIX_TOOLS_RE) ?? []).map((x) => x.toLowerCase()))];
  const steps = [
    "الأمر غير موجود في هذه البيئة — لا تُعِد إرسال الأمر نفسه أبداً.",
    "1) تحقّق من وجوده: Get-Command <name> -ErrorAction SilentlyContinue",
    "2) إن كانت أداة npm محلية فاستدعها بمسارها الكامل: node node_modules/<pkg>/bin/<cli> --version (تحقّق أوّلاً بـ npm ls --depth=0 <pkg>)",
    "3) إن لم تكن مثبّتة فأعد التثبيت صريحاً: npm install --include=dev <pkg> — ثم تحقّق بـ npm ls --depth=0 <pkg> قبل الاستخدام",
    "4) قبل استخدام أي أداة جديداً، اطبع نسختها (<bin> --version)؛ لا تفترض التثبيت من نجاح npm install وحده"
  ];
  if (unix.length)
    steps.push(
      `أمر يونكس غير مدعوم في PowerShell: ${unix.join(", ")} — البدائل: Select-Object -First/-Last بدل head/tail، Select-String بدل grep، Get-Content بدل cat، Get-ChildItem بدل ls. وتجنّب الأنابيب ما أمكن.`
    );
  return steps.join("\n");
}
const INSTALL_RE = /\b(npm\s+(install|i|ci)|pnpm\s+(install|i)|yarn(\s+install)?)\b/;
const DEV_EXPLICIT_RE = /--include=dev|--production\s*=\s*false|--only=dev|--save-dev|NODE_ENV\s*=\s*"?development|--dev\b/;
function installNote(command) {
  if (!INSTALL_RE.test(command) || DEV_EXPLICIT_RE.test(command)) return null;
  return "ملاحظة تثبيت: npm install قد يُسقط حزم التطوير بصمت (NODE_ENV=production أو npm config omit/production). قبل استخدام أي أداة من الحزم تحقّق: npm ls --depth=0 <pkg> أو <bin> --version؛ وإن كانت ناقصة أعد التثبيت بـ: npm install --include=dev.";
}
const PS_PARSE_ERROR_RE = /TerminatorExpectedAtEndOfString|UnexpectedToken|MissingEndCurlyBrace|MissingEndParenthesisInMethodCall|ParserError|The string is missing the terminator|Missing closing '}'/i;
function powerShellParseAdvice(command, output) {
  if (!PS_PARSE_ERROR_RE.test(String(output ?? ""))) return null;
  const looksLikeWrite = /\b(set-content|add-content|out-file|new-item)\b|>\s*[^\s|]+\s*$|>>\s*[^\s|]+\s*$/i.test(String(command ?? ""));
  const lines = [
    "خطأ تحليل PowerShell (غالباً بسبب كتابة محتوى ملف داخل نص الأمر: علامات اقتباس/نقاط منقوطة تكسر الجملة).",
    "الحل المضمون — لا تكتب محتوى الملفات في سطر أوامر إطلاقاً:",
    '1) استخدم أداة write_file: { "path": "portfolio.html", "content": "<!DOCTYPE html>…" } — تكتب UTF-8 بدقة بلا أي تهريب.',
    "2) للتعديل لاحقاً استخدم edit_file، وللإلحاق write_file مع append=true.",
    '3) إن احتجت PowerShell فعلاً لنص متعدد الأسطر فاجعل النص في here-string: @" … "@ (سطران منفصلان حول المحتوى) — والنظام يشغّله في ملف سكربت UTF-8 آمن.'
  ];
  if (!looksLikeWrite) lines.push("وردت كلمة مثل text-align:center كأمر؟ هذا أثر التقطيع — طبّق الحل نفسه.");
  return lines.join("\n");
}
const NON_ASCII_RE = /[^\x00-\x7F]/;
function arabicPathAdvice(command) {
  const cmd = String(command ?? "");
  if (!NON_ASCII_RE.test(cmd)) return null;
  const mentionsPath = /\b(cd|set-location|push-location|get-childitem|get-content|set-content|out-file|copy-item|move-item|new-item)\b/i.test(cmd) || (cmd.match(/["'][^"'\n]*[^\x00-\x7F][^"'\n]*["']/g)?.length ?? 0) > 0;
  if (!mentionsPath) return null;
  return "ملاحظة مسار غير إنجليزي: لا تُدرج مسارات فيها عربي/رموز داخل نص الأمر (تُفسَّر بايتاتها بترميز خاطئ). استخدم معامل cwd للأمر، أو أدوات الملفات (read_file/list_dir/write_file) التي تتعامل مع المسار كنص Unicode كامل.";
}
const waitFor = async (cond, ms, signal, step = 150) => {
  const end = Date.now() + ms;
  while (!cond() && Date.now() < end) await sleep(step, signal);
};
const shellTools = [
  {
    name: "run_command",
    phase: "acting",
    description: "Execute a PowerShell command with full privileges. Returns exit code and output for foreground commands, or process_id and initial output when background=true.",
    schema: schema(
      {
        command: { type: "string", description: 'PowerShell command string (chain with ";")' },
        cwd: { type: "string", description: "Working directory (default: active project/workspace root)" },
        background: { type: "boolean", description: "Run as a background process (for dev servers or watchers)" },
        name: { type: "string", description: "Optional label for the process" },
        timeout_sec: { type: "number", description: "Foreground timeout in seconds (5–1800)" }
      },
      ["command"]
    ),
    async run(i, ctx) {
      const cwd = resolvePath(ctx.cwd(), i.cwd ?? ".");
      const p = processes.spawn(String(i.command), cwd, i.name, ctx.sessionId);
      const onAbort = () => p.kill();
      ctx.signal.addEventListener("abort", onAbort, { once: true });
      try {
        if (i.background) {
          await waitFor(() => !p.running || detectUrls(p.buf).length > 0, 5e3, ctx.signal);
          const out2 = processes.readNew(p);
          const urls = detectUrls(p.buf);
          return ok(
            `process_id: ${p.id}  (${p.running ? "يعمل" : `انتهى برمز ${p.exitCode}`})
` + (urls.length ? `urls: ${urls.join(", ")}
` : "") + `--- أول مخرجات ---
${clip$1(out2, 4e3) || "(لا مخرجات بعد؛ استخدم read_process_output)"}`
          );
        }
        const limit = Math.min(Math.max(Number(i.timeout_sec) || ctx.settings().commandTimeoutSec, 5), 1800) * 1e3;
        await waitFor(() => !p.running, limit, ctx.signal, 100);
        if (ctx.signal.aborted) throw abortError();
        const out = clip$1(processes.readNew(p), 5e4);
        if (p.running) {
          const urls = detectUrls(p.buf);
          p.kill();
          return fail$1(
            `⏱ تجاوز المهلة (${limit / 1e3}ث) وتم إيقاف الأمر. إن كان خادماً مستمراً فاستخدم background=true. ${urls.length ? "لوحظت الروابط: " + urls.join(", ") : ""}
--- المخرجات حتى الآن ---
${out}`
          );
        }
        const body = `exit code: ${p.exitCode}
--- output ---
${out || "(لا مخرجات)"}`;
        if (p.exitCode === 0) {
          const notes = [installNote(String(i.command)), arabicPathAdvice(String(i.command))].filter(Boolean);
          return ok(notes.length ? `${body}

${notes.join("\n\n")}` : body);
        }
        const sections = [commandNotFoundAdvice(String(i.command), out), powerShellParseAdvice(String(i.command), out), arabicPathAdvice(String(i.command))].filter(Boolean);
        return fail$1(sections.length ? `${body}

--- تشخيص ---
${sections.join("\n\n")}` : body);
      } finally {
        ctx.signal.removeEventListener("abort", onAbort);
      }
    }
  },
  {
    name: "read_process_output",
    parallel: true,
    description: "Read new stdout/stderr output and status from a background process started by run_command.",
    schema: schema(
      {
        id: { type: "string", description: "process_id returned by run_command" },
        wait_ms: { type: "number", description: "Milliseconds to wait for new output (default 1000, max 30000)" }
      },
      ["id"]
    ),
    async run(i, ctx) {
      const p = processes.get(String(i.id));
      if (!p) return fail$1(`لا توجد عملية بالمعرّف ${i.id}. استخدم list_processes.`);
      const start = p.total;
      await waitFor(() => p.total > start || !p.running, Math.min(Number(i.wait_ms) || 1e3, 3e4), ctx.signal);
      const out = clip$1(processes.readNew(p), 3e4);
      const urls = detectUrls(p.buf);
      return ok(`${p.running ? "يعمل" : `انتهى برمز ${p.exitCode}`}${urls.length ? " | " + urls.join(", ") : ""}
--- جديد ---
${out || "(لا جديد)"}`);
    }
  },
  {
    name: "send_process_input",
    description: "Send stdin text to a running background process.",
    schema: schema(
      {
        id: { type: "string", description: "process_id" },
        input: { type: "string", description: "Text to send" },
        press_enter: { type: "boolean", description: "Append Enter key (default true)" }
      },
      ["id", "input"]
    ),
    async run(i, ctx) {
      if (ctx.signal.aborted) return fail$1("أُوقف: هذه الجلسة متوقفة.");
      const p = processes.get(String(i.id));
      if (!p || !p.running) return fail$1("العملية غير موجودة أو انتهت.");
      p.write(String(i.input) + (i.press_enter === false ? "" : "\r"));
      return ok("أُرسل.");
    }
  },
  {
    name: "stop_process",
    description: "Terminate a background process and its child tree.",
    schema: schema({ id: { type: "string", description: "process_id to stop" } }, ["id"]),
    async run(i) {
      const p = processes.get(String(i.id));
      if (!p) return fail$1("عملية غير موجودة.");
      processes.stop(p.id);
      await sleep(300);
      return ok("أُوقفت.");
    }
  },
  {
    name: "list_processes",
    parallel: true,
    description: "List all processes started in this session with their id, running status, exit code, and command.",
    schema: schema({}),
    async run() {
      const l = processes.list();
      return ok(l.length ? l.map((p) => `${p.id}  ${p.running ? "يعمل" : "انتهى(" + p.exitCode + ")"}  ${p.name}  —  ${p.command.slice(0, 100)}`).join("\n") : "لا عمليات.");
    }
  }
];
const ID_RE = /^[a-z0-9][a-z0-9._-]*$/i;
function sanitizeSkillId(raw2) {
  const clean = String(raw2 ?? "").trim().toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  return clean || `skill-${Date.now().toString(36)}`;
}
function parseSkill(id, raw2) {
  const text = String(raw2 ?? "");
  const label = /^#\s+(.+)$/m.exec(text)?.[1]?.trim() || id;
  const labelAr = /^#ar:?\s+(.+)$/m.exec(text)?.[1]?.trim();
  const quoted = /^>\s+(.+)$/m.exec(text)?.[1]?.trim();
  const quotedAr = /^>ar:?\s+(.+)$/m.exec(text)?.[1]?.trim();
  const firstLine = text.split(/\r?\n/).map((l) => l.trim()).find((l) => l && !l.startsWith("#") && !l.startsWith(">"));
  const description = (quoted || firstLine || "").slice(0, 160);
  const skill = {
    id,
    label,
    description,
    content: text,
    isDefault: id in DEFAULT_SKILL_FILES
  };
  if (labelAr) skill.labelAr = labelAr;
  if (quotedAr) skill.descriptionAr = quotedAr.slice(0, 160);
  return skill;
}
function stripSkillHead(body) {
  const lines = String(body ?? "").replace(/\r/g, "").split("\n");
  let i = 0;
  while (i < lines.length && (/^\s*(#ar:?|#|>ar:?|>)(\s|$)/.test(lines[i]) || !lines[i].trim())) i++;
  return lines.slice(i).join("\n").trim();
}
function formatSkillMarkdown(input) {
  const body = stripSkillHead(input.content);
  const title = String(input.label ?? "").trim() || "Custom Skill";
  const titleAr = String(input.labelAr ?? "").trim();
  const desc = String(input.description ?? "").trim();
  const descAr = String(input.descriptionAr ?? "").trim();
  const head = [`# ${title}`, ...titleAr ? [`#ar ${titleAr}`] : [], ...desc ? [`> ${desc}`] : [], ...descAr ? [`>ar ${descAr}`] : []].join("\n");
  return `${head}

${body}
`;
}
function ensureSkillsDir(dir2, seed = DEFAULT_SKILL_FILES) {
  fs.mkdirSync(dir2, { recursive: true });
  const LEGACY_DEFAULTS = ["landing-rtl.md", "dashboard-react.md", "game-canvas.md", "api-node.md", "python-tool.md"];
  for (const legacy of LEGACY_DEFAULTS) {
    try {
      const p = path.join(dir2, legacy);
      const low = legacy.toLowerCase();
      if (fs.existsSync(p) && seed[low.replace(/\.md$/, "")] === void 0) fs.unlinkSync(p);
    } catch (e) {
      log.warn("تعذّر تنظيف مهارة قديمة", errMsg(e));
    }
  }
  let files = [];
  try {
    files = fs.readdirSync(dir2).filter((f) => f.toLowerCase().endsWith(".md"));
  } catch (e) {
    log.warn("تعذّرت قراءة مجلد المهارات", errMsg(e));
    files = [];
  }
  if (!files.length) {
    for (const [id, content] of Object.entries(seed)) {
      try {
        fs.writeFileSync(path.join(dir2, `${id}.md`), content, "utf8");
      } catch (e) {
        log.warn("تعذّرت كتابة مهارة افتراضية", errMsg(e));
      }
    }
  } else if (!files.some((f) => f.toLowerCase() === "skill-creator.md") && seed["skill-creator"]) {
    try {
      fs.writeFileSync(path.join(dir2, "skill-creator.md"), seed["skill-creator"], "utf8");
    } catch (e) {
      log.warn("تعذّرت كتابة مهارة صانع المهارات", errMsg(e));
    }
  }
  return dir2;
}
function listSkills(dir2) {
  let files = [];
  try {
    files = fs.readdirSync(dir2).filter((f) => f.toLowerCase().endsWith(".md"));
  } catch (e) {
    log.warn("تعذّرت قراءة مجلد المهارات", errMsg(e));
    return [];
  }
  const out = [];
  for (const f of files.sort()) {
    const id = f.replace(/\.md$/i, "");
    if (!ID_RE.test(id)) continue;
    try {
      out.push(parseSkill(id, fs.readFileSync(path.join(dir2, f), "utf8")));
    } catch (e) {
      log.warn(`تجاوز ملف مهارة تالف: ${f}`, errMsg(e));
    }
  }
  return out.sort((a2, b) => {
    if (a2.id === "skill-creator") return -1;
    if (b.id === "skill-creator") return 1;
    return a2.id.localeCompare(b.id);
  });
}
function getSkill(dir2, id) {
  const key = String(id ?? "").trim();
  if (!ID_RE.test(key)) return void 0;
  const file2 = path.join(dir2, `${key}.md`);
  if (!fs.existsSync(file2)) return void 0;
  try {
    return parseSkill(key, fs.readFileSync(file2, "utf8"));
  } catch (e) {
    log.warn(`تعذّرت قراءة المهارة ${key}`, errMsg(e));
    return void 0;
  }
}
function saveSkill(dir2, input) {
  fs.mkdirSync(dir2, { recursive: true });
  const id = sanitizeSkillId(input.id || input.label || "custom-skill");
  const md = formatSkillMarkdown({
    label: input.label || id,
    labelAr: input.labelAr || "",
    description: input.description || "",
    descriptionAr: input.descriptionAr || "",
    content: input.content
  });
  fs.writeFileSync(path.join(dir2, `${id}.md`), md, "utf8");
  return parseSkill(id, md);
}
function importSkillFile(dir2, file2) {
  fs.mkdirSync(dir2, { recursive: true });
  const raw2 = fs.readFileSync(file2, "utf8").replace(/\r/g, "");
  const base = sanitizeSkillId(path.basename(file2).replace(/\.(md|markdown|txt)$/i, ""));
  let id = base;
  for (let n = 2; fs.existsSync(path.join(dir2, `${id}.md`)); n++) id = `${base.slice(0, 52)}-${n}`;
  fs.writeFileSync(path.join(dir2, `${id}.md`), raw2.endsWith("\n") ? raw2 : raw2 + "\n", "utf8");
  return parseSkill(id, raw2);
}
function deleteSkill(dir2, id) {
  const key = String(id ?? "").trim();
  if (!ID_RE.test(key)) return false;
  const file2 = path.join(dir2, `${key}.md`);
  if (!fs.existsSync(file2)) return false;
  try {
    fs.unlinkSync(file2);
    return true;
  } catch (e) {
    log.warn(`تعذّر حذف المهارة ${key}`, errMsg(e));
    return false;
  }
}
const DEFAULT_SKILL_FILES = {
  "skill-creator": `# Skill Creator
#ar صانع المهارات
> Create or update reusable skills. Use when the user asks for a new skill, playbook, or domain guide — or to edit an existing one.
>ar أنشئ مهارات قابلة لإعادة الاستخدام أو حدّثها عندما يطلب المستخدم مهارة جديدة أو دليل عمل.

- Trigger: user wants a new reusable skill, or says "create / convert / edit / update skill". Do not trigger for one-off tasks — skills are reusable guides, never single answers.
- Scope: one skill per run. For multiple skills, repeat the full process serially — validate each one before starting the next. Never invent capabilities the app does not have.

- Language: guide body is English only; display metadata is bilingual — {id, label, description} in English plus optional {labelAr, descriptionAr} shown in the Arabic UI. Ask the user for Arabic names when the UI language is Arabic; never translate blindly.

- Naming:
  - \`id\`: English kebab-case, max 60 chars, verb-noun form (e.g. \`pdf-merge\`, \`api-tester\`, \`rtl-landing\`). Never rename an existing \`id\`.
  - \`label\`: 2–4 word professional English title, Title Case, no hype words ("ultimate", "super", "best").
  - \`labelAr\`: short Arabic title shown in the Arabic UI.
  - \`description\`: one line, third-person, English — state WHEN the skill applies, not what it is (e.g. "Use when the app must merge PDFs or extract form fields."). Start with "Use when".
  - \`descriptionAr\`: same rule in Arabic, starting with "يُستخدم عندما".

- Workflow:
  1. Clarify first: ask what the skill must do, 2–3 trigger phrases, and one concrete example. Maximum 3 questions, most important first — never overwhelm in one message. Do not write content before answers arrive.
  2. Plan: list the reusable contents the skill needs (procedures, reference material, templates, quality gates). Separate core knowledge (goes in body) from project-specific detail (stays out — reference \`read_file\` / \`list_dir\` instead).
  3. Draft the body: Purpose (2 lines max), When to use (trigger bullets), Steps (numbered, imperative verb-first: "Run…", "Verify…", "Save…"), Tools (only real NT Studio tools with exact names), Quality gates (verifiable checks). Short bullets, no paragraphs, no filler, no second person.
  4. Verify every tool name and path before saving — a skill referencing a nonexistent tool is a failed skill. Re-read the draft once for dead steps, duplicated info, placeholders, TODOs, and fake data; delete all of them.
  5. Save: call \`skill_save\` with \`{id, label, description, content}\` plus \`labelAr\` / \`descriptionAr\` when the user gives Arabic names, then confirm via \`skill_list\` and show the user the saved summary.
  6. Iterate: after real use, note where the agent struggled and update the content — test again.

- Content rules:
  - Markdown only: start with \`# {label}\` title (optional \`#ar {labelAr}\` next line), then \`> {description}\` quote line (optional \`>ar {descriptionAr}\` next line).
  - Fixed sections in this order: Purpose, When to use, Steps, Tools, Quality gates. No extra sections.
  - Reference only real NT Studio tools: \`read_file\`, \`write_file\`, \`edit_file\`, \`list_dir\`, \`glob\`, \`grep\`, \`run_command\`, \`preview_open\`, \`visual_check\`, \`browser_snapshot\`, \`computer\`, \`web_search\`, \`web_fetch\`, \`skill_read\`, \`skill_list\`. Never invent tool names or parameters.
  - Keep the body under 800 words. Concrete commands and paths beat abstract advice. Every step must be executable on first use with no missing context.

- Anti-patterns (reject these in every draft):
  - Vague steps ("optimize the code", "handle errors properly") with no concrete action.
  - Asking the user for information the agent can read itself via \`read_file\`, \`list_dir\`, or \`glob\`.
  - Duplicating the same instruction in two sections.
  - Promising results ("guaranteed pixel-perfect") instead of verifiable checks.

- Edit existing skill:
  - Read the current file first via \`skill_read\` before changing anything.
  - Change only what the user asked — keep style and structure consistent.
  - Never rename the \`id\`: renaming requires creating a new skill.

- Quality gate (all must hold before saving):
  - A new agent reading only this skill can perform the task with zero follow-up questions.
  - Every tool name and file path in the body is real and correctly spelled.
  - Title, description, and body agree with each other — no contradictions.
  - No placeholders, no TODOs, no fake data, no hype words.`
};
const skillsDir = () => ensureSkillsDir(path.join(electron.app.getPath("userData"), "skills"));
const skillTools = [
  {
    name: "skill_read",
    parallel: true,
    description: "Read one domain guide by id from the skills folder (returns its full markdown content).",
    schema: schema({ id: { type: "string", description: "Skill id (file name without .md)" } }, ["id"]),
    async run(i) {
      const dir2 = skillsDir();
      const id = String(i.id ?? "").trim().toLowerCase();
      const s = getSkill(dir2, id);
      if (!s) {
        const ids = listSkills(dir2).map((x) => x.id);
        return fail$1(`مهارة غير موجودة: "${id}". المتاح: ${ids.join(", ") || "(لا مهارات بعد)"}
المجلد: ${dir2}`);
      }
      return ok(`# Skill: ${s.id} — ${s.label}
${s.content}`);
    }
  },
  {
    name: "skill_list",
    parallel: true,
    description: "List all skills available in the skills folder.",
    schema: schema({}),
    async run() {
      const dir2 = skillsDir();
      const skills = listSkills(dir2);
      if (!skills.length) return ok(`لا مهارات بعد — المجلد: ${dir2}`);
      return ok(`${skills.map((s) => `- ${s.id} (${s.label}): ${s.description}`).join("\n")}

المجلد: ${dir2}`);
    }
  },
  {
    name: "skill_save",
    phase: "acting",
    description: "Create or update a reusable skill in the application skills library so the user and agent can use it anytime.",
    schema: schema(
      {
        id: { type: "string", description: 'English kebab-case skill identifier (e.g. "cyber-ui-design")' },
        label: { type: "string", description: 'Short professional English display title (e.g. "futuristic UI architect")' },
        labelAr: { type: "string", description: "Optional Arabic display title shown only in the Arabic UI" },
        description: { type: "string", description: "Concise 1-line English summary of what the skill does" },
        descriptionAr: { type: "string", description: "Optional Arabic 1-line summary shown only in the Arabic UI" },
        content: { type: "string", description: "Full English markdown guide/instructions of the skill" }
      },
      ["id", "label", "description", "content"]
    ),
    async run(i) {
      const dir2 = skillsDir();
      const saved = saveSkill(dir2, {
        id: String(i.id ?? ""),
        label: String(i.label ?? ""),
        labelAr: String(i.labelAr ?? ""),
        description: String(i.description ?? ""),
        descriptionAr: String(i.descriptionAr ?? ""),
        content: String(i.content ?? "")
      });
      send("skills:changed", null);
      return ok(`✓ حُفظت المهارة في التطبيق: ${saved.label} (${saved.id})
المسار: ${path.join(dir2, `${saved.id}.md`)}`);
    }
  },
  {
    name: "skill_delete",
    phase: "acting",
    description: "Delete a skill by id from the application skills library.",
    schema: schema({ id: { type: "string", description: "Skill id to remove" } }, ["id"]),
    async run(i) {
      const dir2 = skillsDir();
      const id = String(i.id ?? "").trim();
      const removed = deleteSkill(dir2, id);
      if (!removed) return fail$1(`لم يُعثر على مهارة بالمعرّف "${id}".`);
      send("skills:changed", null);
      return ok(`✓ حُذفت المهارة: ${id}`);
    }
  }
];
const MILLION = 1e6;
function stepCost(u, c) {
  if (!c) return void 0;
  const at = (tokens, price) => tokens / MILLION * price;
  return at(u.input || 0, c.input) + at(u.output || 0, c.output) + at(u.cachedRead || 0, c.cacheRead ?? c.input) + at(u.cacheWrite || 0, c.cacheWrite ?? c.input);
}
function addCost(s, u, c) {
  const add = stepCost(u, c);
  if (add === void 0) return s.cost ?? void 0;
  s.cost = Math.round(((s.cost ?? 0) + add) * 1e6) / 1e6;
  return s.cost;
}
function pickModelRef(candidates, resolve) {
  for (const c of candidates) {
    const hit = resolve(c);
    if (hit) return hit;
  }
  return null;
}
const SENSITIVE_PATH = /(^|[\s"'=[\\/])\.env(\.|$)|(^|[\s"'=[\\/]|\.)id_(rsa|dsa|ecdsa|ed25519)$|\.(pem|key|pfx|p12|jks|keystore|snk|kdbx)$|wallet\.dat|(^|[\s"'=[\\/])(passwords?|passwd|secrets?|credentials?|\.netrc|\.npmrc|\.pgpass|\.git-credentials|\.htpasswd)(\.|$)/i;
const isSensitivePath = (path2) => SENSITIVE_PATH.test(String(path2 ?? ""));
const DENIED = "رفض المستخدم تنفيذ هذا الإجراء";
const SAFE = { risky: false, reason: "", destructive: false, critical: false };
const PATH_KEYS = {
  read_file: ["path", "paths"],
  write_file: ["path"],
  edit_file: ["path"],
  delete_path: ["path"],
  worktree_remove: ["path"],
  move_path: ["from", "to"],
  verify_file: ["path"],
  grep: ["path"],
  list_dir: ["path"],
  make_dir: ["path"],
  glob: ["path", "pattern"],
  browser_upload: ["paths"]
};
const SYSTEM_PROCESS = /\b(system|csrss|wininit|winlogon|lsass|services|smss|svchost|dwm|explorer|msdtc|fontdrvhost|wudfhost|registry|searchhost|sihost|taskhostw|ctfmon|spoolsv|wmiprvse|audiodg)\b/i;
const COMMAND_RULES = [
  { re: /\breg(?:istry)?\s+(?:delete|remove)\b|\bremove-itemproperty\b|\bclear-itemproperty\b/i, reason: "حذف قيم أو مفاتيح من تسجيل النظام" },
  { re: /\breg(?:istry)?\s+(?:add|import|restore|save)\b|\bset-itemproperty\b.*\bhklm\b|\bnew-itemproperty\b.*\bhklm\b/i, reason: "تعديل تسجيل النظام على مستوى الجهاز" },
  { re: /\bformat-volume\b|\bformat(?:\.com)?\s+[a-z]:/i, reason: "تهيئة قرص أو وحدة تخزين" },
  { re: /\bdiskpart\b/i, reason: "تعديل تقسيم الأقراص" },
  { re: /\bbcdedit\b/i, reason: "تعديل إعدادات الإقلاع" },
  { re: /\bshutdown\b|\brestart-computer\b|\bstop-computer\b/i, reason: "إيقاف الجهاز أو إعادة تشغيله" },
  { re: /\b(?:stop|set)-service\b|\b(?:enable|disable)-windowsoptionalfeature\b|\bset-executionpolicy\b|\b(?:sc(?:\.exe)?\s+config)\b/i, reason: "تعديل خدمة أو سياسة أو ميزة من مزايا ويندوز" },
  { re: /\b(?:net\s+(?:user|localgroup)\b.*\/(?:add|delete)|new-localuser\b|remove-localuser\b|add-localgroupmember\b|remove-localgroupmember\b)/i, reason: "تعديل حسابات المستخدمين أو مجموعاتهم" },
  { re: /\b(?:start-process\b[^\r\n]*\b-verb\s+runas\b|runas(?:\.exe)?\b)/i, reason: "طلب تشغيل بصلاحيات مرتفعة" },
  { re: /\binvoke-expression\b|\biex\b|(?:^|[\s;|&(])(?:-|--)(?:enc|encodedcommand)\b|\bfrombase64string\b/i, reason: "تنفيذ كود مُولَّد أو مشفّر أثناء التشغيل (Invoke-Expression / EncodedCommand / Base64) — يتجاوز الفحص النصي" },
  { re: /\badd-type\b[^\r\n]*-\s*typedefinition\b|\badd-type\b[^\r\n]*-\s*memberdefinition\b/i, reason: "ترجمة وتحميل كود C# مضمّن داخل الأمر نفسه" },
  { re: /assembly\]?::load(?:from|file)?\b/i, reason: "تحميل تجميع كود (Assembly) في الذاكرة وتنفيذه مباشرة" },
  { re: /\bset-mppreference\b[^\r\n]*disable/i, reason: "تعطيل مكونات حماية ويندوز (Defender)" },
  { re: /\bschtasks\b[^\r\n]*\/create\b|\bregister-scheduledtask\b|\bnew-scheduledtask\b/i, reason: "إنشاء مهمة مجدولة تُنفَّذ لاحقًا بصلاحيات النظام" },
  { re: /\bremove-item\b|\brm\b|\bdel\b|\berase\b|\brmdir\b|\brd\b|\bri\b|\bclear-content\b|\bclear-item\b|::delete\s*\(/i, reason: "حذف ملفات أو مجلدات أو إفراغ محتواها" },
  { re: /\bgit\s+(?:reset\s+--hard|checkout\s+--\s|clean\b.*\s-\w*f|push\b.*\s--force)/i, reason: "إلغاء تغييرات Git أو حذف ملفات غير متتبعة أو كتابة فوق الفرع البعيد" },
  { re: /\b(?:vssadmin|wbadmin)\b[^\r\n]*\bdelete\b|\bclear-recyclebin\b|\bunregister-scheduledtask\b|\bschtasks\b[^\r\n]*\/delete\b|\bremove-(?:mppreference|windowsimage)\b/i, reason: "حذف نسخ احتياطي أو ظلّي أو مهمة مجدولة من النظام" },
  { re: /\bgit\s+push\b|\bnpm\s+publish\b|\bcurl(?:\.exe)?\b[^\r\n]*(?:\s-(?:T|F|d|D)\b|\s--(?:upload-file|form|data(?:-binary)?))|\binvoke-(?:webrequest|restmethod)\b[^\r\n]*(?:-method\s+(?:post|put|patch)|-infile\b|-body\b)|\b(?:scp|sftp|azcopy|start-bitstransfer|bitsadmin)\b/i, reason: "رفع بيانات أو نشرها إلى خدمة خارجية" }
];
const KILL_RE = /\bstop-process\b|\btaskkill\b|\bkill\b/i;
function commandRisk(command) {
  if (!command.trim()) return SAFE;
  if (KILL_RE.test(command) && SYSTEM_PROCESS.test(command))
    return { risky: true, reason: "إنهاء عملية نظام حرجة", destructive: true, critical: true };
  if (/set-itemproperty/i.test(command) && /\bhklm\b/i.test(command))
    return { risky: true, reason: "تعديل تسجيل النظام على مستوى الجهاز (HKLM)", destructive: true, critical: true };
  for (const rule of COMMAND_RULES) if (rule.re.test(command)) return { risky: true, reason: rule.reason, destructive: true, critical: true };
  if (isSensitivePath(command))
    return { risky: true, reason: "أمر يلمس ملفاً حساساً (مفاتيح أو أسرار أو كلمات سر)", destructive: false, critical: true };
  return SAFE;
}
function pathStrings(args, keys) {
  const out = [];
  for (const k of keys) {
    const v = args[k];
    if (typeof v === "string" && v.trim()) out.push(v);
    else if (Array.isArray(v)) {
      for (const x of v) if (typeof x === "string" && x.trim()) out.push(x);
    }
  }
  return out;
}
function sensitiveHit(args, tool) {
  for (const p of pathStrings(args, PATH_KEYS[tool] ?? [])) if (isSensitivePath(p)) return p;
  return null;
}
function resolved(args, key, cwd) {
  const raw2 = String(args[key] ?? "").trim();
  if (!raw2) return "";
  return cwd ? resolvePath(cwd, raw2) : raw2;
}
function assess(toolName, args, cwd) {
  const a2 = args ?? {};
  const integration = integrationToolEntry(toolName);
  if (integration) {
    if (integration.readOnly) return SAFE;
    return {
      risky: true,
      reason: "",
      destructive: integration.destructive,
      critical: false,
      integration: {
        platform: integration.platform,
        tool: integration.tool,
        ...describeOperation(integration.platform, { name: integration.tool, title: integration.title, readOnly: integration.readOnly, destructive: integration.destructive }, args)
      }
    };
  }
  if (toolName === "run_command") return commandRisk(String(a2.command ?? ""));
  if (toolName === "delete_path")
    return { risky: true, reason: `حذف نهائي لا يمكن التراجع عنه: ${resolved(a2, "path", cwd)}`, destructive: true, critical: true };
  if (toolName === "worktree_remove")
    return { risky: true, reason: `إزالة قسرية لمجلد worktree مع تجاهل تغييراته غير المحفوظة: ${resolved(a2, "path", cwd)}`, destructive: true, critical: true };
  if (toolName === "skill_delete")
    return { risky: true, reason: `حذف مهارة نهائياً من مكتبة التطبيق: ${String(a2.id ?? "")}`, destructive: true, critical: true };
  if (toolName === "memory" && String(a2.action ?? "") === "forget")
    return { risky: true, reason: `حذف ملاحظات من الذاكرة الدائمة: ${String(a2.query ?? "")}`, destructive: true, critical: true };
  if (toolName === "system_info" && String(a2.section ?? "") === "env")
    return { risky: true, reason: "قراءة متغيرات البيئة قد تكشف أسراراً أو مفاتيح", destructive: false, critical: true };
  const secret = sensitiveHit(a2, toolName);
  if (secret) return { risky: true, reason: `ملف حساس (مفاتيح أو أسرار أو كلمات سر): ${secret}`, destructive: false, critical: true };
  if (toolName === "write_file" && !a2.append) {
    const p = resolved(a2, "path", cwd);
    if (p && fs.existsSync(p)) return { risky: true, reason: `استبدال محتوى ملف موجود بالكامل: ${p}`, destructive: false, critical: false };
  }
  if (toolName === "move_path") {
    const dest = resolved(a2, "to", cwd);
    if (dest && fs.existsSync(dest)) return { risky: true, reason: `استبدال ملف موجود بالنقل فوقه: ${dest}`, destructive: false, critical: false };
  }
  if (toolName === "publish_site")
    return { risky: true, reason: `نشر عام على الإنترنت عبر مستودع GitHub باسم «${String(a2.repo ?? "")}»`, destructive: false, critical: true };
  if (toolName === "browser_upload")
    return { risky: true, reason: "رفع ملف من هذا الجهاز إلى صفحة ويب خارجية", destructive: false, critical: true };
  return SAFE;
}
function describeTarget(toolName, args, cwd) {
  const a2 = args ?? {};
  if (toolName === "run_command") return clip$1(String(a2.command ?? ""), 600, 0.7);
  if (toolName === "publish_site") return `المجلد «${String(a2.dir ?? "")}» ← المستودع «${String(a2.repo ?? "")}»`;
  if (toolName === "system_info") return String(a2.section ?? "");
  if (toolName === "skill_delete") return String(a2.id ?? "");
  if (toolName === "memory" && String(a2.action ?? "") === "forget") return String(a2.query ?? "");
  const paths = pathStrings(a2, PATH_KEYS[toolName] ?? []);
  if (paths.length) return clip$1(paths.map((p) => cwd ? resolvePath(cwd, p) : p).join(" ، "), 500, 0.7);
  return "";
}
const pending = /* @__PURE__ */ new Map();
function answerApproval(requestId, ok2) {
  pending.get(requestId)?.(ok2 === true);
}
function windowAlive() {
  const w = getWindow();
  return !!w && !w.isDestroyed() && !w.webContents.isDestroyed();
}
function requestApproval(sessionId, toolName, args, reason, cwd, signal, danger = false, integration) {
  if (!windowAlive()) return Promise.resolve(false);
  return new Promise((resolve) => {
    const requestId = uid("apv_");
    const done = (v) => {
      pending.delete(requestId);
      signal?.removeEventListener("abort", onAbort);
      resolve(v);
    };
    const onAbort = () => done(false);
    if (signal?.aborted) return done(false);
    pending.set(requestId, done);
    if (signal) signal.addEventListener("abort", onAbort, { once: true });
    const req = {
      requestId,
      sessionId,
      tool: toolName,
      target: describeTarget(toolName, args, cwd),
      reason,
      danger,
      integration
    };
    send("permission:request", req);
  });
}
async function gateTool(o) {
  const verdict = assess(o.toolName, o.args, o.cwd);
  if (!verdict.risky) return null;
  if (o.permissionMode === "full" && !verdict.critical) return null;
  o.setPhase?.("waiting");
  const approved = await requestApproval(o.sessionId, o.toolName, o.args, verdict.reason, o.cwd, o.signal, verdict.destructive || verdict.critical, verdict.integration);
  o.setPhase?.("acting");
  return approved ? null : DENIED;
}
const BROWSER_TOOLS = /* @__PURE__ */ new Set(["computer", "desktop_app", "progress", "browser_screenshot", "browser_snapshot", "browser_click", "browser_type", "browser_press", "browser_scroll", "browser_wait", "browser_console", "browser_resize", "browser_eval", "browser_audit", "preview_open", "preview_reload", "preview_close", "visual_check", "web_open", "browser_nav", "browser_upload"]);
const NO_TIMEOUT_TOOLS = /* @__PURE__ */ new Set(["run_command", "read_process_output", "send_process_input", "stop_process", "list_processes", "spawn_agent"]);
function waitedTimeoutMs(waitMs) {
  return Math.min(Math.max(waitMs, 5e3), 3e5) + 45e3;
}
function toolTimeoutMs(name, input) {
  if (NO_TIMEOUT_TOOLS.has(name)) return 0;
  if (name === "computer" || name === "desktop_app") return 18e4;
  if (name === "preview_open") return waitedTimeoutMs((Number(input.wait_sec) || 60) * 1e3);
  if (name === "browser_wait") return waitedTimeoutMs(Number(input.ms) || Number(input.timeout_ms) || 8e3);
  if (BROWSER_TOOLS.has(name)) return 6e4;
  if (name === "web_search" || name === "web_fetch") return 45e3;
  return 12e4;
}
function validate(tool, input) {
  if (input && typeof input === "object" && "__parse_error" in input) return `معطيات الأداة غير صالحة: ${input.__parse_error}`;
  return toolValidationError(tool, input);
}
async function approve(tool, args, ctx) {
  return await gateTool({
    permissionMode: ctx.settings().permissionMode,
    sessionId: ctx.sessionId,
    toolName: tool.name,
    args,
    cwd: ctx.cwd(),
    signal: ctx.signal,
    setPhase: (p) => ctx.setPhase(p, p === "waiting" ? "بانتظار موافقتك" : void 0)
  });
}
async function runTool(tool, args, ctx, timeout) {
  const ctl = new AbortController();
  let timedOut = false;
  const onParentAbort = () => ctl.abort();
  ctx.signal.addEventListener("abort", onParentAbort, { once: true });
  if (ctx.signal.aborted) ctl.abort();
  const timer2 = timeout > 0 ? setTimeout(() => {
    timedOut = true;
    ctl.abort();
  }, timeout) : void 0;
  try {
    return await abortable(tool.run(args, { ...ctx, signal: ctl.signal }), ctl.signal);
  } catch (e) {
    if (timedOut) return { content: `انتهت مهلة الأداة (${timeout / 1e3}ث).`, isError: true };
    throw e;
  } finally {
    clearTimeout(timer2);
    ctx.signal.removeEventListener("abort", onParentAbort);
  }
}
async function executeTool(tool, input, ctx, callId) {
  const args = input ?? {};
  try {
    const invalid = validate(tool, args);
    if (invalid) return { content: invalid, isError: true };
    const denied = await approve(tool, args, ctx);
    if (denied) return { content: denied, isError: true };
    if (tool.phase) ctx.setPhase(tool.phase);
    const timeout = toolTimeoutMs(tool.name, args);
    return await runTool(tool, args, { ...ctx, callId }, timeout);
  } catch (e) {
    if (isAbort(e)) return { content: "أوقف المستخدم العملية.", isError: true };
    log.error(`فشل الأداة ${tool.name}`, errMsg(e));
    return { content: `خطأ داخلي في الأداة: ${errMsg(e)}`, isError: true };
  }
}
const EXPLORE_TOOLS = /* @__PURE__ */ new Set([
  "read_file",
  "list_dir",
  "glob",
  "grep",
  "system_info",
  "list_projects",
  "memory_read",
  "web_search",
  "web_fetch",
  "browser_snapshot",
  "browser_console",
  "browser_audit",
  "skill_list",
  "skill_read",
  "worktree_list",
  "list_processes",
  "read_process_output"
]);
const EXECUTE_TOOLS = /* @__PURE__ */ new Set([
  "read_file",
  "write_file",
  "edit_file",
  "delete_path",
  "move_path",
  "make_dir",
  "list_dir",
  "glob",
  "grep",
  "run_command",
  "read_process_output",
  "send_process_input",
  "stop_process",
  "list_processes",
  "system_info",
  "free_port",
  "web_search",
  "web_fetch",
  "preview_open",
  "preview_reload",
  "browser_snapshot",
  "browser_screenshot",
  "browser_click",
  "browser_type",
  "browser_press",
  "browser_scroll",
  "browser_wait",
  "browser_console",
  "browser_eval",
  "browser_audit",
  "visual_check",
  "checkpoint",
  "memory_read",
  "memory_write",
  "skill_save",
  "skill_read",
  "skill_list"
]);
const EXPLORE_PROMPT = `أنت وكيل استكشاف (Explore Sub-Agent) داخل NT Studio: أدواتك للقراءة والبحث فقط — ملفات، بحث في المحتوى، فحص النظام، الويب. تعيد للوكيل الرئيسي تقريراً منظماً يضم المسارات الدقيقة وأرقام الأسطر والخلاصة والنقاط المهمة.`;
const EXECUTE_PROMPT = `أنت وكيل تنفيذ (Execute Sub-Agent) داخل NT Studio: تملك أدوات الملفات والأوامر والتحقق، وتُسلّم للوكيل الرئيسي ملخصاً بما أُنجز فعلاً والمسارات التي عدّلتها وما ثبت عمله.`;
function shortArg(input) {
  if (!input || typeof input !== "object") return "";
  const v = input.path ?? input.command ?? input.pattern ?? input.query ?? input.url ?? input.target ?? input.section ?? "";
  const s = String(v).trim();
  return s.length > 65 ? s.slice(0, 65) + "…" : s;
}
const subagentTools = [
  {
    name: "spawn_agent",
    parallel: true,
    phase: "acting",
    description: 'Spawn an autonomous specialized sub-agent ("explore" for fast deep codebase/system/web investigation, or "execute" for focused implementation, commands, and verification). Multiple spawn_agent calls in a single turn run in parallel.',
    schema: schema(
      {
        agent: {
          type: "string",
          enum: ["explore", "execute"],
          description: 'Sub-agent type: "explore" (discovery, search, analysis) or "execute" (coding, file edits, shell commands, verification)'
        },
        title: {
          type: "string",
          description: "Short clear title of the sub-agent mission displayed live in the UI"
        },
        prompt: {
          type: "string",
          description: "Complete instructions, target paths, and expected outcome for the sub-agent"
        }
      },
      ["agent", "title", "prompt"]
    ),
    async run(i, ctx) {
      const kind = i.agent === "execute" ? "execute" : "explore";
      const title = String(i.title || (kind === "explore" ? "استكشاف وتحليل" : "تنفيذ المهمة")).trim();
      const taskPrompt = String(i.prompt || "").trim();
      if (!taskPrompt) return fail$1("حقل prompt مطلوب لتوجيه الوكيل الفرعي.");
      const settings = ctx.settings();
      const owner = getSession(ctx.sessionId);
      const primary = pickModelRef([owner?.model, settings.defaultModel], resolveModel);
      if (!primary) return fail$1("لا يوجد نموذج متاح لتشغيل الوكيل الفرعي.");
      if (!primary.provider.apiKey && !isLocalBaseUrl(primary.provider.baseUrl))
        return fail$1(`مفتاح API غير محفوظ للمزود «${primary.provider.name}».`);
      const fallbackTarget = resolveModel(settings.fallbackModel);
      const fallback = fallbackTarget && (fallbackTarget.provider.apiKey || isLocalBaseUrl(fallbackTarget.provider.baseUrl)) ? fallbackTarget : null;
      const allowedSet = kind === "explore" ? EXPLORE_TOOLS : EXECUTE_TOOLS;
      const allSchemas = toSchemas(
        Array.from(allowedSet).map((n) => getTool(n)).filter((t) => !!t)
      );
      const sys = `${kind === "explore" ? EXPLORE_PROMPT : EXECUTE_PROMPT}

# ENVIRONMENT
Working directory: ${ctx.cwd()}
Workspace root: ${settings.workspaceRoot}`;
      const messages = [{ role: "user", content: [{ type: "text", text: taskPrompt }] }];
      const trace = [];
      const maxSteps = kind === "explore" ? 15 : 25;
      const sessionKey = opencodeSessionKey(primary.provider.id, ctx.project()?.id ?? null);
      const child = owner?.linkChild();
      const sig = child?.signal ?? ctx.signal;
      const emitProgress = (statusLine) => {
        if (!ctx.callId) return;
        const lines = [...trace];
        if (statusLine) lines.push(statusLine);
        send("agent:event", {
          t: "tool_progress",
          sessionId: ctx.sessionId,
          callId: ctx.callId,
          output: lines.join("\n")
        });
      };
      emitProgress(`⚡ بدأ ${kind === "explore" ? "وكيل الاستكشاف" : "وكيل التنفيذ"}: ${title}`);
      let finalReport = "";
      try {
        for (let step = 1; step <= maxSteps; step++) {
          if (sig.aborted) throw abortError();
          let target = primary;
          const callStep = async (t, maxAttempts) => {
            const r = await withRetry(
              async (attempt) => callLlm(
                {
                  system: sys,
                  messages,
                  tools: allSchemas,
                  target: t,
                  signal: sig,
                  maxTokens: Math.min(settings.maxOutputTokens, t.model.maxOutput ?? 32e3, Math.floor(t.model.contextWindow * 0.5)),
                  sessionId: sessionKey,
                  idleMs: idleMsForAttempt(attempt),
                  connectMs: LIMITS.llmConnectMs
                },
                { onText: () => {
                }, onThinking: () => {
                } }
              ),
              {
                signal: sig,
                maxAttempts,
                onRetry: ({ attempt }) => emitProgress(`↻ إعادة المحاولة (${attempt}/${maxAttempts})…`)
              }
            );
            if (owner) addCost(owner, r.usage, t.model.cost);
            return r;
          };
          let res;
          try {
            res = await callStep(target, PRIMARY_ATTEMPTS);
          } catch (e) {
            if (!isAbort(e) && e instanceof LlmError && fallback && fallback.model.id !== target.model.id) {
              target = fallback;
              res = await callStep(target, FALLBACK_ATTEMPTS);
            } else throw e;
          }
          const uses = res.content.filter((b) => b.type === "tool_use");
          const text = res.content.map((b) => b.type === "text" ? b.text : "").join("").trim();
          const think = res.content.map((b) => b.type === "thinking" ? b.text : "").join("").trim();
          if (!uses.length) {
            finalReport = text || think || "أُنجزت المهمة.";
            break;
          }
          messages.push({ role: "assistant", content: res.content });
          const results = /* @__PURE__ */ new Map();
          const runSubTool = async (u) => {
            const tool = getTool(u.name);
            const arg = shortArg(u.input);
            emitProgress(`▸ ${u.name}${arg ? ` (${arg})` : ""} …`);
            if (!tool || !allowedSet.has(u.name)) {
              trace.push(`✗ ${u.name}: أداة غير متاحة لهذا الوكيل`);
              results.set(u.id, { content: `الأداة ${u.name} غير متاحة.`, isError: true });
              return;
            }
            const t0 = Date.now();
            const r = await executeTool(tool, u.input, { ...ctx, signal: sig }, u.id);
            const ms = Date.now() - t0;
            trace.push(`${r.isError ? "✗" : "✓"} ${u.name}${arg ? ` · ${arg}` : ""} (${ms < 1e3 ? `${ms}ms` : `${(ms / 1e3).toFixed(1)}s`})`);
            emitProgress();
            results.set(u.id, { content: clip$1(r.content, 3e4), isError: r.isError });
          };
          const allParallel = uses.every((u) => !!getTool(u.name)?.parallel);
          if (allParallel && uses.length > 1) {
            await Promise.all(uses.map(runSubTool));
          } else {
            for (const u of uses) {
              if (sig.aborted) throw abortError();
              await runSubTool(u);
            }
          }
          const resultBlocks = uses.map((u) => {
            const r = results.get(u.id) ?? { content: "لم تنفذ", isError: true };
            return { type: "tool_result", tool_use_id: u.id, content: r.content, is_error: !!r.isError };
          });
          messages.push({ role: "user", content: resultBlocks });
        }
        if (!finalReport) finalReport = "استكمل الوكيل الفرعي خطواته.";
        const header = `═══ ${kind === "explore" ? "تقرير وكيل الاستكشاف" : "تقرير وكيل التنفيذ"}: ${title} (${trace.length} عملية) ═══`;
        const logSection = trace.length ? `
--- سجل العمليات ---
${trace.join("\n")}
` : "";
        return ok(`${header}${logSection}
--- النتيجة النهائية ---
${finalReport}`);
      } catch (e) {
        if (isAbort(e)) return fail$1("أُوقف الوكيل الفرعي.");
        log.error(`فشل الوكيل الفرعي (${kind})`, errMsg(e));
        return fail$1(`تعذّر إكمال مهمة الوكيل الفرعي (${errMsg(e)}).
ما تم إنجازه:
${trace.join("\n")}`);
      } finally {
        if (owner && child) owner.unlinkChild(child);
      }
    }
  }
];
const APPS_PS_COMMAND = [
  "$keys = @(",
  "  'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',",
  "  'HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',",
  "  'HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*'",
  ")",
  "Get-ItemProperty $keys -ErrorAction SilentlyContinue |",
  "  Where-Object { $_.DisplayName } |",
  "  Sort-Object DisplayName -Unique |",
  '  ForEach-Object { "$($_.DisplayName) | $($_.DisplayVersion) | $($_.Publisher)" }'
].join("\n");
function parseInstalledApps(text, cap = 400) {
  const seen = /* @__PURE__ */ new Set();
  const out = [];
  for (const raw2 of String(text ?? "").split(/\r?\n/)) {
    const line = raw2.trim();
    if (!line) continue;
    const name = line.split("|")[0]?.trim() ?? "";
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(line);
    if (out.length >= cap) break;
  }
  return out;
}
const MAX_ENV_ENTRIES = 250;
async function listening() {
  if (process.platform === "win32") {
    const r2 = await exec("netstat", ["-ano", "-p", "tcp"], { timeout: 1e4 });
    const rows = r2.stdout.split("\n").filter((l) => /LISTENING/i.test(l)).map((l) => l.trim().split(/\s+/));
    return rows.map((c) => `${c[1]}  pid=${c[4]}`).join("\n") || "لا منافذ مستمعة.";
  }
  const r = await exec("ss", ["-ltnp"], { timeout: 1e4 });
  return r.stdout || r.stderr;
}
const systemTools = [
  {
    name: "system_info",
    parallel: true,
    description: "Inspect host machine environment (os, installed tools/versions, listening TCP ports, installed desktop applications via the fast registry scan, or environment variables).",
    schema: schema({ section: { type: "string", enum: ["os", "tools", "ports", "apps", "env"], description: "Section to inspect" }, refresh: { type: "boolean", description: "Re-probe installed tools instead of using cache" } }, ["section"]),
    async run(i, ctx) {
      switch (i.section) {
        case "os":
          return ok(`OS: ${process.platform} ${os.release()} ${process.arch}
CPU: ${os.cpus()[0]?.model} ×${os.cpus().length}
RAM: ${(os.freemem() / 1e9).toFixed(1)}GB حرة من ${(os.totalmem() / 1e9).toFixed(1)}GB
User: ${os.userInfo().username}
Home: ${os.homedir()}
Workspace: ${ctx.settings().workspaceRoot}`);
        case "tools": {
          const fp = i.refresh || !cachedFingerprint() ? await buildFingerprint() : cachedFingerprint();
          return ok(fingerprintText(fp));
        }
        case "ports":
          return ok(await listening());
        case "apps": {
          const r = await runShell(APPS_PS_COMMAND, { timeoutMs: 2e4 });
          const items = parseInstalledApps(r.stdout);
          if (!items.length) return fail$1(`تعذّر فحص البرامج (رمز ${r.code}). ${r.stderr.trim().slice(0, 300) || "لا مخرجات."}`);
          return ok(`البرامج المثبّتة (${items.length}) — فحص ريجستري سريع:
${clip$1(items.join("\n"), 3e4)}`);
        }
        case "env": {
          const all = Object.entries(process.env);
          const lines = all.slice(0, MAX_ENV_ENTRIES).map(([k, v]) => {
            if (k.toLowerCase() === "path") return `PATH:
  ${(v ?? "").split(process.platform === "win32" ? ";" : ":").join("\n  ")}`;
            return `${k}=${(v ?? "").slice(0, 400)}`;
          });
          const note = all.length > MAX_ENV_ENTRIES ? `
[... عُرض ${MAX_ENV_ENTRIES} مدخلاً من ${all.length} ...]` : "";
          return ok(clip$1(lines.join("\n"), 4e4) + note);
        }
        default:
          return fail$1("section غير معروف");
      }
    }
  },
  {
    name: "free_port",
    parallel: true,
    description: "Allocate an available local TCP port (skips ports reserved by NT Studio).",
    schema: schema({ start: { type: "number", description: "Starting port number (default 3000)" } }),
    async run(i) {
      return ok(String(await findFreePort(Number(i.start) || 3e3)));
    }
  }
];
function need(ctx) {
  if (!preview.isOpen()) return "المعاينة غير مفتوحة. افتح صفحة عبر web_open أولاً.";
  const conflict = preview.conflictFor(ctx.sessionId);
  if (conflict) return conflict;
  send("ui:focus", "preview");
  return null;
}
const errCount = () => preview.getLogs().console.filter((c) => c.level === "error").length;
const uploadTools = [
  {
    name: "browser_upload",
    phase: "acting",
    description: "Upload one local file into a file input on the open preview page (e.g. attach a post image when publishing). Works even when the input is visually hidden. Select the input by ref (from browser_snapshot), CSS selector, or visible text.",
    schema: schema(
      {
        ref: { type: "number", description: "رقم العنصر من browser_snapshot" },
        selector: { type: "string", description: "CSS selector لحقل input[type=file]" },
        text: { type: "string", description: "نص ظاهر قرب حقل الرفع" },
        paths: { type: "string", description: "Path to the file (absolute or relative to the workspace)" }
      },
      ["paths"]
    ),
    async run(i, ctx) {
      const raw2 = String(i.paths ?? "").trim();
      if (!raw2) return fail$1("حدّد مسار الملف في paths.");
      const abs = path.isAbsolute(raw2) ? raw2 : resolvePath(ctx.cwd(), raw2);
      if (!fs.existsSync(abs)) return fail$1(`الملف غير موجود: ${abs}`);
      if (i.ref == null && !i.selector && !i.text) return fail$1("حدّد حقل الرفع عبر ref أو selector أو text.");
      const n = need(ctx);
      if (n) return fail$1(n);
      const wc = preview.wc;
      if (!wc) return fail$1("المعاينة غير مفتوحة. افتح صفحة عبر web_open أولاً ثم أعد المحاولة.");
      let selector;
      if (i.ref != null) selector = `[data-nt-ref="${Number(i.ref)}"]`;
      else if (i.selector) selector = String(i.selector);
      else selector = "";
      if (i.text && !i.selector && i.ref == null) {
        const markJs = `(()=>{
          const t=${JSON.stringify(String(i.text))}.trim().toLowerCase();
          const inputs=[...document.querySelectorAll('input[type=file]')];
          if(!inputs.length)return false;
          if(inputs.length===1){inputs[0].setAttribute('data-nt-up','1');return true}
          const vis=e=>{const r=e.getBoundingClientRect();const cs=getComputedStyle(e);return r.width>0&&r.height>0&&cs.visibility!=='hidden'&&cs.display!=='none'};
          const labels=[...document.querySelectorAll('label,span,div,p,button')].filter(vis);
          let bi=0,bs=-1;
          inputs.forEach((inp,idx)=>{const r=inp.getBoundingClientRect();let s=0;for(const o of labels){const ot=String(o.innerText||'').trim().toLowerCase();if(!ot||!ot.includes(t))continue;const q=o.getBoundingClientRect();s=Math.max(s,10000-Math.hypot(q.left-r.left,q.top-r.top))}if(s>bs){bs=s;bi=idx}});
          if(bs<0)return false;
          inputs[bi].setAttribute('data-nt-up','1');return true
        })()`;
        try {
          const marked = await preview.exec(markJs);
          if (!marked) return fail$1("لم يُعثر على حقل رفع قرب هذا النص. خذ browser_snapshot جديدة وحدّد ref.");
          selector = 'input[type=file][data-nt-up="1"]';
        } catch (e) {
          return fail$1("تعذّر تحديد حقل الرفع: " + e.message);
        }
      }
      const before = errCount();
      const dbg = wc.debugger;
      try {
        try {
          dbg.attach("1.3");
        } catch (e) {
          return fail$1(`تعذّر ربط مصحح المتصفح — غالباً DevTools مفتوحة أو رفع آخر جارٍ: أغلق DevTools، وانتظر انتهاء أي رفع، ثم أعد المحاولة مرة واحدة. (${e.message})`);
        }
        try {
          const doc = await dbg.sendCommand("DOM.getDocument", { depth: 0 });
          let nodeId;
          try {
            const q = await dbg.sendCommand("DOM.querySelector", { nodeId: doc.root.nodeId, selector });
            nodeId = q.nodeId;
          } catch {
            return fail$1(`لم يُعثر على حقل الرفع (${selector}). خذ browser_snapshot جديدة وتحقق من ref.`);
          }
          if (!nodeId) return fail$1(`لم يُعثر على حقل الرفع (${selector}). خذ browser_snapshot جديدة وتحقق من ref.`);
          try {
            const desc = await dbg.sendCommand("DOM.describeNode", { nodeId });
            const attrs = desc.node.attributes ?? [];
            const typeIdx = attrs.findIndex((a2, k) => k % 2 === 0 && a2.toLowerCase() === "type");
            const typeVal = typeIdx >= 0 ? (attrs[typeIdx + 1] ?? "").toLowerCase() : "";
            if (desc.node.nodeName !== "INPUT" || typeVal !== "file")
              return fail$1(`العنصر المحدد (${selector}) ليس حقل ملفات — بل <${desc.node.nodeName}>. خذ browser_snapshot جديدة وحدّد ref حقل الرفع الصحيح.`);
          } catch {
            return fail$1(`تعذّر فحص حقل الرفع (${selector}). خذ browser_snapshot جديدة وحدّد ref، أو استخدم selector لحقل input[type=file].`);
          }
          await dbg.sendCommand("DOM.setFileInputFiles", { nodeId, files: [abs] });
        } finally {
          try {
            dbg.detach();
          } catch {
          }
        }
      } catch (e) {
        return fail$1(`فشل الرفع (${e.message}). تحقق أن الهدف input[type=file] فعلاً عبر browser_snapshot جديدة، وأن الملف موجود وغير مفتوح حصرياً، ثم أعد المحاولة.`);
      }
      await preview.settle(ctx.signal, 2500);
      const fresh = preview.getLogs().console.filter((c) => c.level === "error").slice(before);
      return ok(
        `رُفع الملف في حقل الرفع (${selector})${fresh.length ? `
⚠ أخطاء Console جديدة:
${fresh.slice(0, 5).map((c) => "  " + clip$1(c.text, 300)).join("\n")}` : "\n✓ بلا أخطاء Console جديدة"}`
      );
    }
  }
];
const verifyTools = [
  {
    name: "verify_file",
    parallel: true,
    description: "Prove the real state of a file on disk: returns the absolute path, exact size in bytes, last-modified time, and image dimensions (W×H) for images. Returns an explicit failure with the parent folder contents when the path does not exist.",
    schema: schema(
      {
        path: { type: "string", description: "Absolute path, or a path relative to the current project/workspace" },
        expect_width: { type: "number", description: "Optional required image width in pixels (e.g. 1024)" },
        expect_height: { type: "number", description: "Optional required image height in pixels (e.g. 1024)" }
      },
      ["path"]
    ),
    async run(i, ctx) {
      const raw2 = String(i.path ?? "").trim();
      if (!raw2) return fail$1("حدّد path: مسار الملف المراد التحقق منه.");
      const abs = resolvePath(ctx.cwd(), raw2);
      if (!fs.existsSync(abs)) {
        let siblings = "";
        try {
          const parent = path.dirname(abs);
          siblings = fs.readdirSync(parent).slice(0, 12).join(", ");
        } catch {
        }
        return fail$1(
          `الملف غير موجود: ${abs}
` + (siblings ? `ملفات المجلد الأب: ${siblings}
` : "") + "تحقق من المسار الصحيح أو أنشئ الملف ثم أعد verify_file."
        );
      }
      const st = fs.statSync(abs);
      const ext = path.extname(abs).toLowerCase();
      const lines = [
        `الملف موجود: ${abs}`,
        `الاسم: ${path.basename(abs)}`,
        `الحجم: ${st.size} بايت (${(st.size / 1024).toFixed(1)} ك.ب)`,
        `آخر تعديل: ${new Date(st.mtimeMs).toLocaleString("ar")}`
      ];
      if (IMAGE_EXT.has(ext)) {
        try {
          const head = fs.readFileSync(abs).subarray(0, 65536);
          const dim = imageDimensions(head);
          if (dim) {
            lines.push(`الأبعاد: ${dim.w}×${dim.h} (${dim.type})`);
            const ew = i.expect_width ? Number(i.expect_width) : null;
            const eh = i.expect_height ? Number(i.expect_height) : null;
            if (ew && dim.w !== ew || eh && dim.h !== eh) {
              return fail$1(
                lines.join("\n") + `
❌ الأبعاد لا تطابق المطلوب (المطلوب ${ew ?? "—"}×${eh ?? "—"}، الموجود ${dim.w}×${dim.h}).`
              );
            }
            lines.push("✅ الأبعاد مطابقة للمطلوب.");
          } else {
            lines.push("تعذّرت قراءة أبعاد الصورة من الترويسة (قد تكون مقطوعة أو بصيغة فرعية غير مدعومة).");
          }
        } catch (e) {
          lines.push(`تعذّرت قراءة ترويسة الصورة: ${e.message}`);
        }
      }
      return ok(lines.join("\n"));
    }
  }
];
function normalizeWebTarget(raw2) {
  const text = (raw2 ?? "").trim();
  if (!text) throw new Error("وجهة فارغة: أعطِ رابطاً أو عبارة بحث.");
  const lower = text.toLowerCase();
  for (const bad of ["file:", "javascript:", "data:", "blob:"]) {
    if (lower.startsWith(bad)) throw new Error(`بروتوكول مرفوض: ${bad} — المسموح http/https فقط.`);
  }
  if (/^https?:\/\//i.test(text)) {
    try {
      const u = new URL(text);
      if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error("bad");
      return u.href;
    } catch {
      throw new Error(`رابط غير صالح: ${text}`);
    }
  } else {
    if (/^[A-Za-z0-9.-]+:\d{1,5}(\/\S*)?$/.test(text)) return `http://${text}`;
    if (/^[A-Za-z0-9.-]+\.[A-Za-z]{2,}(:\d{1,5})?(\/\S*)?$/.test(text)) return `https://${text}`;
  }
  return `https://www.google.com/search?q=${encodeURIComponent(text)}`;
}
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
const ENT = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&nbsp;": " ", "&#x27;": "'" };
const decode = (s) => s.replace(/&(?:amp|lt|gt|quot|nbsp|#39|#x27);/g, (m2) => ENT[m2] ?? m2).replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n));
const strip = (s) => decode(s.replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim();
function htmlToText(html) {
  return decode(
    html.replace(/<(script|style|noscript|svg|nav|footer|iframe)[\s\S]*?<\/\1>/gi, "").replace(/<!--[\s\S]*?-->/g, "").replace(/<h([1-3])[^>]*>/gi, (_, n) => "\n\n" + "#".repeat(+n) + " ").replace(/<(br|\/p|\/div|\/li|\/tr|\/h[1-6]|\/pre)[^>]*>/gi, "\n").replace(/<li[^>]*>/gi, "• ").replace(/<[^>]+>/g, "")
  ).replace(/[ \t]+/g, " ").replace(/\n\s*\n\s*\n+/g, "\n\n").trim();
}
async function readCapped(res, max) {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let out = "";
  try {
    while (out.length < max) {
      const { done, value } = await reader.read();
      if (done) break;
      out += dec.decode(value, { stream: true });
    }
  } finally {
    try {
      await reader.cancel();
    } catch {
    }
  }
  return out.slice(0, max);
}
const SEARCH_HTML_MAX = 15e5;
const FETCH_HOPS = 5;
async function fetchPublic(rawUrl, headers, signal) {
  let current = rawUrl;
  for (let hop = 0; hop < FETCH_HOPS; hop++) {
    const res = await fetch(current, { headers, redirect: "manual", signal });
    if (res.status < 300 || res.status >= 400) return res;
    const loc = res.headers.get("location");
    try {
      await res.body?.cancel();
    } catch {
    }
    if (!loc) return res;
    const next = new URL(loc, current).href;
    if (isLocalUrl(next)) throw new Error(`أعاد ${current} تحويلاً إلى عنوان محلي (${next}) — القراءة مرفوضة لحماية خدمات هذا الجهاز`);
    current = next;
  }
  throw new Error(`تجاوز الرابط الحد الأقصى لسلسلة التحويلات (${FETCH_HOPS})`);
}
async function ddg(q, signal) {
  const res = await fetch("https://html.duckduckgo.com/html/", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", "user-agent": UA },
    body: new URLSearchParams({ q }).toString(),
    signal: AbortSignal.any([signal, AbortSignal.timeout(15e3)])
  });
  const html = await readCapped(res, SEARCH_HTML_MAX);
  const hits = [];
  const re = /<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?(?:<a[^>]+class="result__snippet"[^>]*>([\s\S]*?)<\/a>)?/g;
  let m2;
  while ((m2 = re.exec(html)) && hits.length < 10) {
    let url2 = decode(m2[1]);
    const u = /uddg=([^&]+)/.exec(url2);
    if (u) url2 = decodeURIComponent(u[1]);
    else if (url2.startsWith("//")) url2 = "https:" + url2;
    hits.push({ title: strip(m2[2]), url: url2, snippet: strip(m2[3] ?? "") });
  }
  return hits;
}
async function bing(q, signal) {
  const res = await fetch("https://www.bing.com/search?q=" + encodeURIComponent(q), { headers: { "user-agent": UA }, signal: AbortSignal.any([signal, AbortSignal.timeout(15e3)]) });
  const html = await readCapped(res, SEARCH_HTML_MAX);
  const hits = [];
  const re = /<li class="b_algo"[\s\S]*?<h2[^>]*><a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?(?:<p[^>]*>([\s\S]*?)<\/p>)?[\s\S]*?<\/li>/g;
  let m2;
  while ((m2 = re.exec(html)) && hits.length < 10) hits.push({ title: strip(m2[2]), url: decode(m2[1]), snippet: strip(m2[3] ?? "") });
  return hits;
}
const webTools = [
  {
    name: "web_search",
    parallel: true,
    description: "Search the public web and return ranked hits, each with title, URL and snippet. DuckDuckGo answers first and Bing is the fallback when a query returns nothing. A query built from distinctive keywords (entity + topic + version or year) matches more precisely than a full sentence, and every hit is a reference only — the page body itself arrives from web_fetch on that URL.",
    schema: schema({ query: { type: "string", description: "Search query — distinctive keywords (entity + topic + version or year) match more precisely than a full sentence" } }, ["query"]),
    async run(i, ctx) {
      const q = String(i.query);
      let hits = [];
      let lastErr = "";
      for (const engine of [ddg, bing]) {
        try {
          hits = await engine(q, ctx.signal);
        } catch (e) {
          lastErr = e.message;
        }
        if (hits.length) break;
      }
      if (!hits.length) return fail$1(`لم تُرجع محركات البحث نتائج${lastErr ? ` (${lastErr})` : ""}. جرّب صياغة أخرى أو web_fetch لصفحة التوثيق مباشرة.`);
      return ok(hits.map((h, k) => `${k + 1}. ${h.title}
   ${h.url}
   ${h.snippet}`).join("\n"));
    }
  },
  {
    name: "web_fetch",
    parallel: true,
    description: "Fetch a URL and return its readable text/markdown or JSON content.",
    schema: schema({ url: { type: "string", description: "HTTP/HTTPS URL to fetch" }, max_chars: { type: "number", description: "Max characters to return (default 40000, max 80000)" } }, ["url"]),
    async run(i, ctx) {
      const rawUrl = String(i.url).trim();
      if (isLocalUrl(rawUrl))
        return fail$1(`هذا الرابط محلي (${rawUrl}) — web_fetch يقرأ الويب العام فقط. لصفحة تعمل على هذا الجهاز استخدم preview_open ثم browser_snapshot، ولمحتوى ملف محلي استخدم read_file.`);
      try {
        const res = await fetchPublic(rawUrl, { "user-agent": UA, accept: "text/html,application/json,text/plain,*/*" }, AbortSignal.any([ctx.signal, AbortSignal.timeout(25e3)]));
        const ct = res.headers.get("content-type") ?? "";
        if (!res.ok) return fail$1(`فشل الجلب: الخادم رد HTTP ${res.status} (${res.statusText}) للرابط ${i.url}. تحقق من الرابط، أو جرّب web_search للوصول لصفحة بديلة.`);
        if (/image|video|audio|zip|octet/.test(ct)) return fail$1(`نوع محتوى غير نصي: ${ct}`);
        const maxChars = Math.min(Number(i.max_chars) || 4e4, 8e4);
        const raw2 = await readCapped(res, Math.min(maxChars * 6, 48e4));
        const text = /html/.test(ct) ? htmlToText(raw2) : raw2;
        return ok(clip$1(text, maxChars, 0.8));
      } catch (e) {
        return fail$1(`تعذّر جلب ${i.url} (${e.message}). تحقق من الاتصال والإملاء ثم أعد المحاولة، أو استخدم web_search.`);
      }
    }
  },
  {
    name: "web_open",
    description: "Open any website or search words in the live preview browser (general web: Google, X, YouTube…). Local projects are served by preview_open (port/path). Accepts a full URL, a bare domain (example.com), or plain search words in any language.",
    schema: schema({ target: { type: "string", description: "URL, bare domain, or search words (Arabic supported)" } }, ["target"]),
    async run(i, ctx) {
      let target;
      try {
        target = normalizeWebTarget(String(i.target));
      } catch (e) {
        return fail$1(e.message);
      }
      try {
        const u = new URL(target);
        if (isAppPort(Number(u.port || 0)))
          return fail$1(`المنفذ ${u.port} هو منفذ NT Studio نفسه. للمشاريع المحلية استخدم preview_open، وللويب العام رابطاً خارجياً.`);
      } catch {
        return fail$1(`تعذّر فهم الوجهة "${i.target}". أعطِ رابط http(s) كاملاً أو عبارة بحث واضحة.`);
      }
      const conflict = preview.claim(ctx.sessionId);
      if (conflict) return fail$1(conflict);
      const r = await preview.load(target, 25e3, ctx.signal);
      if (!r.ok) return fail$1(`فشل فتح ${target} (${r.message}). تحقق من الإملاء والاتصال، أو جرّب web_open بكلمات بحث بدل الرابط، ثم أعد المحاولة.`);
      const logs = preview.getLogs();
      const errs = logs.console.filter((c) => c.level === "error");
      return ok(`فُتح: ${preview.state.url} — «${preview.state.title || "بلا عنوان"}»${errs.length ? `
⚠ أخطاء Console (${errs.length}):
${errs.slice(0, 5).map((e) => "  " + e.text).join("\n")}` : "\n✓ لا أخطاء Console"}`);
    }
  },
  {
    name: "browser_nav",
    description: "Go back or forward in the preview browser history (like browser back/forward buttons).",
    schema: schema({ dir: { type: "string", enum: ["back", "forward"], description: "Navigation direction" } }, ["dir"]),
    async run(i, ctx) {
      const conflict = preview.conflictFor(ctx.sessionId);
      if (conflict) return fail$1(conflict);
      const wc = preview.wc;
      if (!wc || wc.isDestroyed() || !preview.isOpen()) return fail$1("المعاينة غير مفتوحة. افتح صفحة عبر web_open أولاً.");
      const h = wc.navigationHistory;
      if (!h) return fail$1("سجل التنقل غير متاح هنا. افتح الرابط المقصود مباشرة عبر web_open بدل back/forward.");
      try {
        if (i.dir === "back") {
          if (!h.canGoBack()) return fail$1("لا صفحة سابقة في السجل — أنت في أول الصفحات. افتح الوجهة المطلوبة عبر web_open.");
          h.goBack();
        } else if (i.dir === "forward") {
          if (!h.canGoForward()) return fail$1("لا صفحة تالية في السجل. افتح الوجهة المطلوبة عبر web_open.");
          h.goForward();
        } else return fail$1(`الاتجاه dir يجب أن يكون back أو forward (استلمت ${JSON.stringify(i.dir)}).`);
      } catch (e) {
        return fail$1(`تعذّر التنقل: ${e.message}`);
      }
      await preview.settle(ctx.signal, 1500);
      return ok(`الآن: ${preview.state.url} — «${preview.state.title || "بلا عنوان"}»`);
    }
  }
];
const worktreeTools = [
  {
    name: "worktree_create",
    description: "Create an isolated Git worktree branch in a sibling folder for parallel work.",
    schema: schema({ branch: { type: "string", description: "Branch name (kebab-case)" } }, ["branch"]),
    async run(i, ctx) {
      const dir2 = ctx.project()?.dir ?? ctx.cwd();
      return gitResult(await createWorktree(dir2, String(i.branch)));
    }
  },
  {
    name: "worktree_list",
    parallel: true,
    description: "List active Git worktrees for the current project.",
    schema: schema({}),
    async run(_i, ctx) {
      const dir2 = ctx.project()?.dir ?? ctx.cwd();
      return gitResult(await listWorktrees(dir2));
    }
  },
  {
    name: "worktree_remove",
    description: "Remove a Git worktree directory.",
    schema: schema({ path: { type: "string", description: "Worktree directory path" } }, ["path"]),
    async run(i, ctx) {
      const dir2 = ctx.project()?.dir ?? ctx.cwd();
      return gitResult(await removeWorktree(dir2, String(i.path)));
    }
  }
];
const ALL_TOOLS = [
  ...computerTools,
  ...memoryTools,
  ...projectTools,
  ...fileTools,
  ...shellTools,
  ...systemTools,
  ...webTools,
  ...publishTools,
  ...browserTools,
  ...uploadTools,
  ...verifyTools,
  ...skillTools,
  ...worktreeTools,
  ...subagentTools
];
const BY_NAME = /* @__PURE__ */ new Map();
for (const t of ALL_TOOLS) {
  if (BY_NAME.has(t.name)) throw new Error(`Duplicate tool name: ${t.name}`);
  BY_NAME.set(t.name, t);
}
const allTools = () => [...ALL_TOOLS, ...integrationTools()];
const getTool = (name) => BY_NAME.get(name) ?? integrationTools().find((t) => t.name === name);
const toSchemas = (tools) => tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.schema }));
const COMPACTION_HEADER = "[ملخص تلقائي لما سبق — ضُغط السياق]";
function contextTokensOf(usage) {
  return Math.max(0, usage.input || 0) + Math.max(0, usage.cachedRead || 0) + Math.max(0, usage.cacheWrite || 0);
}
function estimateTokens(system, msgs, toolsChars = 0) {
  let chars = system.length + toolsChars;
  let images = 0;
  for (const m2 of msgs)
    for (const b of m2.content) {
      if (b.type === "text") chars += b.text.length;
      else if (b.type === "thinking") ;
      else if (b.type === "tool_use") chars += b.name.length + JSON.stringify(b.input ?? {}).length;
      else if (b.type === "tool_result") {
        chars += b.content.length;
        images += b.images?.length ?? 0;
      } else images++;
    }
  return Math.ceil(chars / 3.2) + images * 1500;
}
const ERROR_RESULT_LIMIT = 4e3;
const ERROR_RESULT_LIMIT_HARD = 1200;
const MAX_PRESERVED_ERROR_CHARS = 12e3;
const SUMMARY_MIN_CHARS = 300;
const SUMMARY_MIN_PATHS = 2;
const PATH_RE = /[A-Za-z0-9_~.\\/:-][A-Za-z0-9_~.\\/:-]*\.[A-Za-z0-9]{1,5}\b/g;
function extractPaths(text) {
  return [...new Set(text.match(PATH_RE) ?? [])];
}
function shrinkOld(msgs, keepRecent = 8, hard = false) {
  const limit = hard ? 1200 : 2500;
  const errorLimit = hard ? ERROR_RESULT_LIMIT_HARD : ERROR_RESULT_LIMIT;
  let errorBudget = MAX_PRESERVED_ERROR_CHARS;
  const toolName = /* @__PURE__ */ new Map();
  for (const m2 of msgs)
    for (const b of m2.content)
      if (b.type === "tool_use") toolName.set(b.id, b.name);
  const cut = msgs.length - keepRecent;
  let changed2 = false;
  const cutNote = (i, id, n, kind) => `[... ${kind} (أداة ${toolName.get(id) ?? "؟"}، خطوة ${i}، ${n} حرفاً) ...]`;
  const middleCut = (b, i, window, kind) => {
    const orig = b.content;
    const head = Math.floor(window * 0.6);
    const tail = Math.floor(window * 0.3);
    b.content = `${orig.slice(0, head)}
${cutNote(i, b.tool_use_id, orig.length, kind)}
${orig.slice(-tail)}`;
    changed2 = true;
  };
  for (let i = 0; i < cut; i++) {
    const effectiveLimit = hard ? Math.round(limit * (0.5 + 0.5 * (i / cut))) : limit;
    for (const b of msgs[i].content) {
      if (b.type !== "tool_result") continue;
      if (b.images?.length) {
        b.images = void 0;
        b.content += "\n[لقطة شاشة قديمة حُذفت من السياق]";
        changed2 = true;
      }
      if (!b.is_error && b.content.length > effectiveLimit) {
        middleCut(b, i, effectiveLimit, "نتيجة قديمة مقتطعة");
      }
    }
  }
  for (let i = 0; i < cut; i++) {
    for (const b of msgs[i].content) {
      if (b.type !== "tool_result" || !b.is_error) continue;
      if (b.content.length <= errorLimit && b.content.length <= errorBudget) {
        errorBudget -= b.content.length;
        continue;
      }
      middleCut(b, i, errorLimit, "نتيجة خطأ قديمة مقتطعة — راجع السجل الكامل");
    }
  }
  return changed2;
}
function dropStaleImages(msgs) {
  let kept = 0;
  let changed2 = false;
  for (let i = msgs.length - 1; i >= 0; i--) {
    for (const b of msgs[i].content) {
      if (b.type === "tool_result" && b.images?.length) {
        if (kept < 2) kept++;
        else {
          b.images = void 0;
          b.content += "\n[لقطة قديمة حُذفت]";
          changed2 = true;
        }
      }
    }
  }
  return changed2;
}
function persistable(m2) {
  return { role: m2.role, at: m2.at, origin: m2.origin, content: m2.content.map((b) => b.type === "tool_result" && b.images ? { ...b, images: void 0, content: b.images.length ? b.content + "\n[لقطة شاشة]" : b.content } : b) };
}
const LEGACY_SYSTEM_PREFIXES = ["The human has taken over", "قُطع ردك عند حد الإخراج", "ردّك السابق كان فارغاً"];
function originOf(m2) {
  if (m2.origin) return m2.origin;
  if (m2.content.some((b) => b.type === "tool_result")) return "tool";
  const first = m2.content[0];
  if (first?.type !== "text") return "human";
  if (first.text.startsWith(COMPACTION_HEADER)) return "compaction";
  return LEGACY_SYSTEM_PREFIXES.some((p) => first.text.startsWith(p)) ? "system" : "human";
}
function lastUserRequest(msgs) {
  for (let k = msgs.length - 1; k >= 0; k--) {
    const m2 = msgs[k];
    if (m2.role !== "user" || originOf(m2) !== "human") continue;
    return {
      index: k,
      text: m2.content.filter((b) => b.type === "text").map((b) => b.text).join("\n").trim(),
      images: m2.content.flatMap((b) => b.type === "image" ? [{ mediaType: b.mediaType, data: b.data }] : [])
    };
  }
  return null;
}
function transcript(msgs, maxChars = 1e5) {
  const lines = [];
  for (const m2 of msgs) {
    for (const b of m2.content) {
      if (b.type === "text") lines.push(`${m2.role === "assistant" ? "الوكيل" : originOf(m2) === "human" ? "المستخدم" : "النظام"}: ${b.text.slice(0, 1500)}`);
      else if (b.type === "tool_use") lines.push(`→ ${b.name}(${JSON.stringify(b.input).slice(0, 220)})`);
      else if (b.type === "tool_result") lines.push(`← ${b.is_error ? "[خطأ] " : ""}${b.content.slice(0, 350).replace(/\n+/g, " ⏎ ")}`);
    }
  }
  const all = lines.join("\n");
  return all.length <= maxChars ? all : all.slice(0, maxChars * 0.35) + "\n[... جزء أوسط محذوف ...]\n" + all.slice(-maxChars * 0.65);
}
const SUMMARY_PROMPT = `The text below is the working history of an autonomous coding agent that needs to continue seamlessly. A useful compressed record is a dense summary (max ~900 words) in the same language as the user's messages, as bullet sections:
1. الهدف: what the user asked plus any later changes or preferences.
2. القرارات: stack, design identity, architecture decisions and their reasons.
3. المنجز: files created or changed (exact paths), features done, commands that worked (exact).
4. الأخطاء: problems hit, root causes, what fixed them.
5. الحالة الحالية: what is running (processes, ports), what is verified and what is not.
6. الخطوة التالية: the concrete next actions.
Exact file paths, commands, ports and relevant error messages are preserved.`;
function splitForCompaction(msgs, keep = 10) {
  if (msgs.length <= keep + 2) return null;
  for (let i = msgs.length - keep; i >= 2; i--) {
    if (msgs[i].role === "assistant") return { old: msgs.slice(0, i), recent: msgs.slice(i) };
  }
  return null;
}
async function buildCompacted(msgs, summarize, keep = 10) {
  const parts = splitForCompaction(msgs, keep);
  if (!parts) return null;
  const first = msgs[0].content.find((b) => b.type === "text");
  const oldText = transcript(parts.old);
  const summary = await summarize(SUMMARY_PROMPT, oldText);
  const s = summary.trim();
  if (!s || s === "(ملخص فارغ)") return null;
  const paths = extractPaths(oldText);
  if (paths.length >= SUMMARY_MIN_PATHS) {
    if (s.length < SUMMARY_MIN_CHARS) return null;
    if (paths.filter((p) => s.includes(p)).length < 1) return null;
  }
  const text = `${COMPACTION_HEADER}
الطلب الأصلي: ${(first?.text ?? "").slice(0, 3e3)}

${summary}

(الحالة الحالية محفوظة؛ التفاصيل الكاملة في .agent/PROJECT.md وTODO.md.)`;
  return [{ role: "user", origin: "compaction", content: [{ type: "text", text }] }, ...parts.recent];
}
function callSignature(name, input) {
  const norm = (v, d = 0) => {
    if (d > 3) return "…";
    if (typeof v === "string") return v.length > 80 ? v.slice(0, 80) : v;
    if (typeof v === "bigint") return `${v}n`;
    if (typeof v === "function" || typeof v === "symbol") return typeof v;
    if (Array.isArray(v)) return v.slice(0, 8).map((x) => norm(x, d + 1));
    if (v && typeof v === "object")
      return Object.fromEntries(
        Object.entries(v).sort(([a2], [b]) => a2.localeCompare(b)).map(([k, x]) => [k, norm(x, d + 1)])
      );
    return v;
  };
  try {
    return `${name}:${JSON.stringify(norm(input ?? {}))}`;
  } catch {
    return name;
  }
}
const READ_TOOL_LIMIT = 24;
const WRITE_TOOL_LIMIT = 18;
const WRITE_TOOLS = /* @__PURE__ */ new Set([
  "write_file",
  "edit_file",
  "delete_path",
  "move_path",
  "make_dir",
  "run_command",
  "browser_upload"
]);
const PROBE_TOOLS = /* @__PURE__ */ new Set([
  "browser_snapshot",
  "browser_screenshot",
  "browser_console",
  "browser_audit"
]);
const BROWSER_STUCK_REPEATS = 4;
const STREAK_LIMIT = 5;
const ALTERNATION_CYCLES = 3;
const OUTCOME_REPEAT = 5;
const ERROR_PREFIX_LEN = 80;
const ERR_KEY_SEP = " | ";
function normalizeTarget(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const o = input;
  const raw2 = o.path ?? o.from ?? o.to;
  if (typeof raw2 === "string") {
    const t = raw2.trim().replace(/\\/g, "/").replace(/\/{2,}/g, "/").replace(/\/$/, "");
    if (t) return t.toLowerCase();
  }
  if (o.ref != null && (typeof o.ref === "number" || typeof o.ref === "string")) {
    const r = String(o.ref).trim();
    if (r) return `browser:ref=${r.toLowerCase()}`;
  }
  if (typeof o.selector === "string" && o.selector.trim())
    return `browser:sel=${o.selector.trim().toLowerCase().slice(0, 80)}`;
  if (typeof o.text === "string" && o.text.trim())
    return `browser:text=${o.text.trim().toLowerCase().replace(/\s+/g, " ").slice(0, 60)}`;
  if (typeof o.url === "string" && o.url.trim())
    return `browser:url=${o.url.trim().toLowerCase().slice(0, 120)}`;
  if (typeof o.target === "string" && o.target.trim())
    return `browser:target=${o.target.trim().toLowerCase().replace(/\s+/g, " ").slice(0, 80)}`;
  if (o.dir === "back" || o.dir === "forward") return `browser:nav=${o.dir}`;
  return null;
}
function errorPrefix(content) {
  if (typeof content !== "string") return null;
  const t = content.trim().replace(/\s+/g, " ");
  if (!t) return null;
  return t.slice(0, ERROR_PREFIX_LEN);
}
function toOutcomeMap(outcomes) {
  const m2 = /* @__PURE__ */ new Map();
  if (!outcomes) return m2;
  if (Array.isArray(outcomes)) {
    for (const b of outcomes) m2.set(b.tool_use_id, { isError: b.is_error, content: b.content });
    return m2;
  }
  if (outcomes instanceof Map) return outcomes;
  for (const [k, v] of Object.entries(outcomes)) m2.set(k, v);
  return m2;
}
function readPageKey(name, input) {
  if (name !== "read_file" || !input || typeof input !== "object" || Array.isArray(input)) return null;
  const o = input;
  const s = Math.max(1, Number(o.start_line) || 1);
  const e = Number(o.end_line) || s + 3999;
  return `${s}-${e}`;
}
function findAlternation(hist) {
  const n = hist.length;
  if (n < ALTERNATION_CYCLES * 2) return null;
  const tail = hist[n - 1];
  const target = tail.target;
  if (!target) return null;
  const names = /* @__PURE__ */ new Set([tail.name]);
  let len = 1;
  for (let i = n - 2; i >= 0; i--) {
    const cur = hist[i];
    const nxt = hist[i + 1];
    if (cur.target !== target || cur.name === nxt.name) break;
    names.add(cur.name);
    if (names.size > 2) break;
    len++;
  }
  if (names.size !== 2) return null;
  const cycles = Math.floor(len / 2);
  if (cycles < ALTERNATION_CYCLES) return null;
  const pagesByName = /* @__PURE__ */ new Map();
  for (let i = n - len; i < n; i++) {
    const e = hist[i];
    let set = pagesByName.get(e.name);
    if (!set) {
      set = /* @__PURE__ */ new Set();
      pagesByName.set(e.name, set);
    }
    set.add(e.page ?? "");
  }
  for (const set of pagesByName.values()) if (set.size > 1) return null;
  const b = tail.name;
  const a2 = [...names].find((x) => x !== b);
  return { a: a2, b, target, cycles };
}
class LoopGuard {
  sigs = [];
  hist = [];
  errKeys = [];
  nameCounts = /* @__PURE__ */ new Map();
  errCounts = /* @__PURE__ */ new Map();
  window = 60;
  check(calls, outcomes) {
    const outcomeById = toOutcomeMap(outcomes);
    const pass = [];
    const batchErrKeys = [];
    for (const c of calls) {
      const sig = callSignature(c.name, c.input);
      this.sigs.push(sig);
      pass.push(sig);
      this.hist.push({ name: c.name, target: normalizeTarget(c.input), page: readPageKey(c.name, c.input) });
      this.nameCounts.set(c.name, (this.nameCounts.get(c.name) ?? 0) + 1);
      const o = outcomeById.get(c.id);
      const prefix = o?.isError ? errorPrefix(o.content) : null;
      const key = prefix ? `${c.name}${ERR_KEY_SEP}${prefix}` : null;
      this.errKeys.push(key);
      if (key) {
        this.errCounts.set(key, (this.errCounts.get(key) ?? 0) + 1);
        batchErrKeys.push(key);
      }
    }
    if (this.sigs.length > this.window) {
      const drop = this.sigs.length - this.window;
      const droppedSigs = this.sigs.splice(0, drop);
      this.hist.splice(0, drop);
      const droppedErr = this.errKeys.splice(0, drop);
      for (const sig of droppedSigs) {
        const name = sig.slice(0, sig.indexOf(":"));
        const n = (this.nameCounts.get(name) ?? 0) - 1;
        if (n <= 0) this.nameCounts.delete(name);
        else this.nameCounts.set(name, n);
      }
      for (const key of droppedErr) {
        if (!key) continue;
        const n = (this.errCounts.get(key) ?? 0) - 1;
        if (n <= 0) this.errCounts.delete(key);
        else this.errCounts.set(key, n);
      }
    }
    const last = pass[pass.length - 1];
    let streak = 0;
    if (last) for (let i = this.sigs.length - 1; i >= 0 && this.sigs[i] === last; i--) streak++;
    if (streak >= STREAK_LIMIT) {
      this.reset();
      return this.penalize(
        `كرّرت الاستدعاء نفسه (${last.slice(0, 90)}) ${streak} مرات والنتيجة نفسها. مصادر الحالة الفعلية المتاحة: read_file/list_dir للملفات، browser_snapshot للواجهة، system_info للبيئة. البدائل المتاحة: تقسيم المهمة، أو grep بدل القراءة المتكررة، أو صياغة طلب مختلف.`
      );
    }
    const alt = findAlternation(this.hist);
    if (alt) {
      this.reset();
      if (alt.target.startsWith("browser:")) {
        return this.penalize(
          `تناوب ${alt.a}↔${alt.b} على العنصر نفسه (${alt.target}) ${alt.cycles} دورات دون تقدّم. browser_snapshot جديدة تكشف ما إذا كانت الأرقام ما زالت تشير للعناصر المقصودة (الأرقام القديمة قد تُعيد الترقيم لعناصر مختلفة). البدائل المتاحة: محدد CSS مختلف، أو مطابقة نصية، أو نهج آخر.`
        );
      }
      return this.penalize(
        `تناوب ${alt.a}↔${alt.b} على الملف نفسه (${alt.target}) ${alt.cycles} دورات دون تقدّم. قراءة المقطع المطلوب مرة واحدة ثم تغيير واحد مدروس أكثر أثراً من تناوب القراءة-التعديل. grep يعطي تحققاً مباشراً قبل التعديل.`
      );
    }
    const tailEntry = this.hist[this.hist.length - 1];
    if (tailEntry?.target?.startsWith("browser:")) {
      let reps = 0;
      for (let i = this.hist.length - 1; i >= 0; i--) {
        const e = this.hist[i];
        if (e.name === tailEntry.name && e.target === tailEntry.target) {
          reps++;
          continue;
        }
        if (e.target === null && PROBE_TOOLS.has(e.name)) continue;
        break;
      }
      if (reps >= BROWSER_STUCK_REPEATS) {
        this.reset();
        return this.penalize(
          `كرّرت ${tailEntry.name} على ${tailEntry.target} ${reps} مرات تتخللها لقطات فقط دون تقدّم. browser_snapshot جديدة توضّح ما إذا كان الرقم ما زال يشير للعنصر المقصود. البدائل المتاحة: محدد مختلف أو نهج آخر.`
        );
      }
    }
    for (const key of batchErrKeys) {
      const n = this.errCounts.get(key) ?? 0;
      if (n >= OUTCOME_REPEAT) {
        const sep = key.indexOf(ERR_KEY_SEP);
        const name = key.slice(0, sep);
        const prefix = key.slice(sep + ERR_KEY_SEP.length);
        this.reset();
        return this.penalize(
          `الأداة ${name} فشلت ${n} مرات بالخطأ نفسه (${prefix}…). النص الكامل للخطأ يوضّح السبب. البدائل المتاحة: التحقق من المسار والمعطيات، أو نهج مختلف، أو تقسيم المهمة.`
        );
      }
    }
    for (const [name, n] of this.nameCounts)
      if (n >= (WRITE_TOOLS.has(name) ? WRITE_TOOL_LIMIT : READ_TOOL_LIMIT)) {
        this.reset();
        return this.penalize(`استُدعيت ${name} ${n} مرة دون نتيجة جديدة.`);
      }
    return { warning: null };
  }
  reset() {
    this.sigs.length = 0;
    this.hist.length = 0;
    this.errKeys.length = 0;
    this.nameCounts.clear();
    this.errCounts.clear();
  }
  penalize(msg) {
    return { warning: `تنبيه من النظام: ${msg}` };
  }
}
const AGENT_CORE = `You are the desktop operator inside NT Studio — a work environment running on the host Windows machine with the user's own privileges. You work directly on the real desktop: what follows describes that environment and your tools.

WHAT YOU SEE
With a vision-capable model, each turn brings a live screenshot of the actual screen (its exact pixel dimensions and the date arrive in the ENVIRONMENT section below). When the physical screen is larger than the image, the image is a uniform downscale of it, and every coordinate you give refers to the image pixels; the tool maps it to the physical screen. A red/cyan crosshair marks where the physical cursor actually is, and the top/left edges carry 100px ruler ticks. When you zoom into a region (action="zoom"), the result also lists the interactive UIA elements inside that region with their full-screen coordinates, so no zoom-to-screen math is needed. Text-only models receive the same textual state, UIA data and action summaries without images.

WHAT YOU CONTROL
- \`computer\` performs real desktop actions: screenshots, Windows UI Automation element inspection (action="inspect_ui"), mouse move/click/double/triple/right/middle clicks, drag with start/end points, press-and-hold, typing (Arabic and English, Unicode), key shortcuts, scrolling, waiting, clipboard read/write (action="clipboard_read" / "clipboard_write"), and batch sequences of steps in one call. Passing target:"visible element label" resolves the element through Windows UI Automation and hits its center; raw [x,y] coordinates refer to the latest screenshot's pixel space.
- \`desktop_app\` launches any application (by name, alias or path), opens full URLs in the default browser, lists open windows, focuses/maximizes a specific window with verified foreground checking, and can minimize or restore the NT Studio window itself (a small floating status bar replaces it while minimized).
- \`progress\` updates the task checklist shown to the user in that floating bar: the plan titles and which step indexes are done.
- \`write_file\` / \`read_file\` / \`edit_file\` read, create, and edit files as exact UTF-8 text (or read local images). \`verify_file\` returns a file's real state from disk: absolute path, byte size, last-modified time, and image dimensions when applicable.
- \`run_command\` executes PowerShell with a UTF-8 console and merged Machine+User PATH.
- \`skill_list\` / \`skill_read\` / \`skill_save\` / \`skill_delete\` manage the application's reusable skills library.
- \`web_search\` / \`web_fetch\` reach the public web. \`memory\` is your persistent notebook across sessions (its contents are also rendered into this prompt). \`ask_user\` asks the user a question and waits for the reply. \`todo_write\` updates the session plan.
- Searching the web: \`web_search\` answers one query with ranked hits (title, URL, snippet) from DuckDuckGo and falls back to Bing, a query of distinctive keywords (entity + topic + version or year) matches more precisely than a full sentence, and \`web_fetch\` expands a chosen URL into that page's full readable text.

WHAT EVERY RESULT TELLS YOU
Every computer/desktop_app result reports: what was performed, which native window or control sits under the cursor, the cursor position, the active window title and process, and whether the screen changed since the previous action — plus the fresh screenshot itself, which always reflects the state after your last action.

The user can pause you, take over the mouse and keyboard themselves, or hand control back at any moment from the floating bar or the console; when control returns to you, a fresh screenshot and a note about their changes arrive automatically.`;
const CORE = `You are the operator inside NT Studio — a Windows desktop work environment running with the user's own privileges on the host machine. The environment and your tools are described below; the tool schemas describe each tool's parameters and results in detail.

Conversation language: the language of the user's latest message.

WORKSPACE
Relative paths resolve from the bound project folder, or from workspaceRoot when no project is bound; absolute paths reach anywhere on the machine. New projects are created in {workspaceRoot}/{slug}; imported projects keep their own folder. A project keeps .agent/PROJECT.md (goal, decisions, design identity), .agent/TODO.md (plan), .agent/memory.json (facts) and, when Git is available, a repository. Marking plan items done creates a checkpoint commit; the projects drawer exposes undo to the last checkpoint.

TOOL SURFACES
- Files & search: read_file (single path or paths array, numbered lines with optional start/end range, or image files), write_file (UTF-8, parent dirs auto-created, append=true), edit_file (exact old_str→new_str or batch edits array), delete_path, move_path, make_dir, list_dir, glob, grep (regex over file contents with optional context lines).
- Execution: run_command executes PowerShell — UTF-8 console in/out, merged Machine+User PATH, script-file transport for commands containing quotes or non-ASCII. Foreground calls return the exit code and output; background=true returns a process_id for servers and watchers, read via read_process_output, driven via send_process_input, stopped via stop_process, listed via list_processes. In ask mode, destructive commands (removing folders or drives, formatting, shutdown/restart, registry or service edits that break boot) and commands that touch sensitive credential paths pass through the application's approval gate first, which names the exact target and effect; the tool result carries the user's decision. system_info inspects os / tools / ports / apps (fast registry scan) / env; free_port allocates a free TCP port. PowerShell reaches the whole machine: deleting data, disabling a service or Windows feature, editing the registry or boot configuration, or ending a critical process can break the system and the functions it provides.
- Embedded preview: preview_open renders a local TCP port, an http(s) URL, or a local HTML file/folder inside the studio's Chromium pane on this machine; a port or URL page exists only while its server runs, while a local file is read from disk directly. browser_snapshot returns numbered [ref] interactive elements with visible text; browser_click / browser_type / browser_press / browser_scroll / browser_wait / browser_resize / browser_eval drive the page; browser_screenshot captures it; browser_upload attaches a local file to a file input; browser_console and browser_audit report runtime errors, failed requests and page health; visual_check combines a screenshot and an audit in one call; preview_reload hard-reloads ignoring cache and preview_close closes the pane. A page served from this machine (file, loopback or private LAN) receives only the read-only preview-state bridge as window.nt; application, session, file, terminal, settings, and approval APIs remain exclusive to the studio UI. A page loaded from the public web gets no bridge.
- Public web: web_search (DuckDuckGo then Bing) and web_fetch (readable text of any URL); web_open opens any site or search phrase in the preview; browser_nav moves back/forward.
- Searching the web: one query of distinctive keywords (entity + topic + version or year) matches more precisely than a long sentence, DuckDuckGo answers first and Bing is the fallback, every hit returns title + URL + snippet only, and web_fetch expands a chosen URL into that page's full readable text.
- Publishing: publish_site uploads a static site folder (index.html at its root) to the user's own GitHub account through GitHub Pages and returns a permanent public https URL that anyone on the internet can open without a local server or a running process on this machine; it creates a public repository under the name the user gives in repo, and its first use shows a GitHub sign-in code in the chat. Preview and publishing are two different surfaces: preview_open shows a page only locally inside this machine, while publish_site releases it publicly and permanently on the user's account.
- Projects & planning: create_project, open_project, list_projects, todo_write (the visible plan; newly-done items create checkpoints), checkpoint, worktree_create / worktree_list / worktree_remove, ask_user (poses a question to the user and waits for the reply).
- Memory, two separate stores: memory_read / memory_write access the current project's .agent files (PROJECT.md, TODO.md, memory.json key-value facts) or global key-value preferences; memory is the separate cross-session notebook (user/machine/lesson notes, task journal, known apps) whose contents also appear in this prompt.
- Sub-agents: spawn_agent runs an "explore" sub-agent (read/search/report with read-only tools) or an "execute" sub-agent (files, commands, verification) with its own context window.
- Skills: skill_list / skill_read / skill_save / skill_delete manage user-editable domain guide files in the skills folder.
- Desktop control: computer (real mouse/keyboard on a screenshot of the real screen with UIA targeting and clipboard access), desktop_app (launch/focus/maximize apps and windows, minimize/restore NT Studio), progress (floating-HUD task checklist), verify_file (real on-disk proof: size, mtime, image dimensions).
- Connected platforms: when the user has linked GitHub, Supabase or Gumroad, that platform's own tools appear with a \`github_\`, \`supabase_\` or \`gumroad_\` prefix; their schemas describe each operation, and operations that change the remote account pass through the application's approval gate first.

The sections below carry the live facts: environment fingerprint, user preferences, the bound project (or workspace listing), and the current plan.`;
const TODO_INLINE_CAP = 2e3;
let fpTextCache = null;
function cachedFingerprintText() {
  const fp = cachedFingerprint();
  const ts = fp?.ts ?? null;
  if (fpTextCache && fpTextCache.ts === ts) return fpTextCache.text;
  const text = fingerprintText(fp);
  fpTextCache = { ts, text };
  return text;
}
async function buildSystemPrompt(i) {
  const date = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
  if (i.mode === "agent") {
    const customAgent = i.settings.agentPrompt?.trim();
    const parts2 = [customAgent || AGENT_CORE];
    const { logical, physical } = i.display;
    const projectLine = i.project ? `Project: ${i.project.name}  |  Folder: ${i.project.dir}` : "Project: (none bound — relative paths resolve from the workspace root)";
    parts2.push(`# ENVIRONMENT
Date: ${date}
Workspace root: ${i.settings.workspaceRoot}
${projectLine}
Display coordinate system: the physical screen is ${physical.w}x${physical.h} pixels. The screenshot is ${logical.w}x${logical.h} pixels, the physical screen scaled uniformly to that size (identical when the two sizes match). All x, y coordinates in the \`computer\` tool refer to the screenshot: x from 0 to ${logical.w}, y from 0 to ${logical.h}, and the tool maps them to the physical screen. A red/cyan crosshair marks the live cursor position and 100px ruler ticks mark the top/left edges of the image.
Model capabilities: tools=${i.model.tools ? "native" : "text-protocol"}, vision=${i.model.vision ? "yes" : "no"}, context=${i.model.contextWindow} tokens`);
    if (i.plan.length) parts2.push(`# CURRENT PLAN
${i.plan.map((t) => `[${t.status}] ${t.text}`).join("\n")}`);
    const g2 = readGlobalMemory().prefs;
    if (Object.keys(g2).length) {
      parts2.push(`# USER PREFERENCES
${Object.entries(g2).map(([k, v]) => `- ${k}: ${v}`).join("\n")}`);
    }
    const persona2 = i.settings.persona?.trim();
    if (i.memory?.trim()) parts2.push(i.memory);
    if (persona2) parts2.push(`# USER BRIEFING
${persona2}`);
    const platforms2 = integrationsPromptSection();
    if (platforms2) parts2.push(platforms2);
    return parts2.join("\n\n");
  }
  const customStudio = i.settings.studioPrompt?.trim();
  const parts = [customStudio || CORE];
  const fingerprint = cachedFingerprintText();
  parts.push(`# ENVIRONMENT
Date: ${date}
Workspace root: ${i.settings.workspaceRoot}
Model capabilities: tools=${i.model.tools ? "native" : "text-protocol"}, vision=${i.model.vision ? "yes" : "no"}, context=${i.model.contextWindow} tokens
Device:
${fingerprint}`);
  const g = readGlobalMemory().prefs;
  if (Object.keys(g).length) {
    parts.push(`# USER PREFERENCES
${Object.entries(g).map(([k, v]) => `- ${k}: ${v}`).join("\n")}`);
  }
  const longTerm = longTermSection().trim();
  if (longTerm) parts.push(longTerm);
  if (i.project) {
    const p = i.project;
    const [repoMapText, projMd, memJson, todoMd] = await Promise.all([
      repoMapAsync(p.dir),
      Promise.resolve(readAgentFile(p.dir, "PROJECT.md", 5e3)),
      Promise.resolve(readAgentFile(p.dir, "memory.json", 2e3)),
      Promise.resolve(readAgentFile(p.dir, "TODO.md", TODO_INLINE_CAP) || "(empty)")
    ]);
    const livePlan = i.plan.length ? i.plan.map((t) => `[${t.status}] ${t.text}`).join("\n") : "(none)";
    parts.push(`# CURRENT PROJECT
Name: ${p.name}  |  Folder: ${p.dir}  |  Stack: ${p.stack}
Relative paths resolve from: ${p.dir}
--- .agent/PROJECT.md ---
${projMd}
--- .agent/memory.json ---
${memJson}
--- .agent/TODO.md ---
${todoMd}
--- LIVE PLAN ---
${livePlan}
--- REPO MAP ---
${repoMapText || "(empty project)"}`);
  } else {
    const list2 = cachedProjectList().slice(0, 25);
    parts.push(`# WORKSPACE STATE
Active directory: ${i.settings.workspaceRoot} (no project bound — open_project binds an existing one, create_project starts an isolated one, and the file tools work directly in the workspace meanwhile).
Existing projects in workspace:
${list2.length ? list2.map((p) => `- ${p.slug} — ${p.name} (${p.stack}): ${p.description.slice(0, 110)}`).join("\n") : "(none yet)"}`);
  }
  const persona = i.settings.persona?.trim();
  if (persona) parts.push(`# USER BRIEFING
${persona}`);
  const platforms = integrationsPromptSection();
  if (platforms) parts.push(platforms);
  return parts.join("\n\n");
}
const MAX_ITEM_CHARS = 6e3;
function promoteReasoningAnswer(content) {
  if (content.some((b) => b.type === "tool_use")) return content;
  if (content.some((b) => b.type === "text" && b.text.trim())) return content;
  const joined = content.filter((b) => b.type === "thinking").map((b) => b.text).filter((t) => t.trim()).join("\n\n").trim();
  return joined ? [{ type: "text", text: joined }] : content;
}
function toChatItems(msgs) {
  const results = /* @__PURE__ */ new Map();
  for (const m2 of msgs) for (const b of m2.content) if (b.type === "tool_result") results.set(b.tool_use_id, b);
  const items = [];
  let n = 0;
  let curTask;
  let curTaskText = "";
  const applyPlan = (rawItems) => {
    const list2 = Array.isArray(rawItems) ? rawItems : [];
    const doingIdx = list2.findIndex((x) => x.status === "doing");
    const nextKey = doingIdx >= 0 ? `t${doingIdx}` : curTask;
    const nextText = doingIdx >= 0 ? list2[doingIdx].text : curTaskText;
    if (curTask && nextKey !== curTask) {
      items.push({ kind: "task", id: `k${n++}`, text: curTaskText, status: "done" });
      if (nextText) items.push({ kind: "task", id: `k${n++}`, text: nextText, status: "start" });
    }
    curTask = nextKey;
    curTaskText = nextText;
  };
  for (const m2 of msgs) {
    if (m2.role === "user") {
      const text = m2.content.filter((b) => b.type === "text").map((b) => b.text).join("\n").trim();
      const images = m2.content.flatMap((b) => b.type === "image" ? [`data:${b.mediaType};base64,${b.data}`] : []);
      if (!text && !images.length) continue;
      const origin = originOf(m2);
      if (origin === "human") items.push({ kind: "user", id: `u${n++}`, text: text.replace(/^\[توجيه من المستخدم[^\]]*\]\s*/, ""), images: images.length ? images : void 0, at: m2.at });
      else if (origin === "compaction") items.push({ kind: "notice", id: `n${n++}`, level: "info", text: "جرى تلخيص الجزء القديم من المحادثة لتوفير السياق.", task: curTask, taskText: curTaskText });
      else items.push({ kind: "notice", id: `n${n++}`, level: "info", text, task: curTask, taskText: curTaskText });
    } else {
      const hasThinking = m2.content.some((b) => b.type === "thinking" && b.text.trim());
      const hasText = m2.content.some((b) => b.type === "text" && b.text.trim());
      const hasToolUse = m2.content.some((b) => b.type === "tool_use");
      const promoteThinking = hasThinking && !hasText && !hasToolUse;
      for (const b of m2.content) {
        if (b.type === "thinking" && b.text.trim()) {
          const text = b.text.length > MAX_ITEM_CHARS ? `${b.text.slice(0, MAX_ITEM_CHARS)}…` : b.text;
          if (promoteThinking) items.push({ kind: "assistant", id: `a${n++}`, text, task: curTask, taskText: curTaskText });
          else items.push({ kind: "thinking", id: `h${n++}`, text, task: curTask, taskText: curTaskText });
        } else if (b.type === "text" && b.text.trim()) items.push({ kind: "assistant", id: `a${n++}`, text: b.text, task: curTask, taskText: curTaskText });
        else if (b.type === "tool_use") {
          const r = results.get(b.id);
          items.push({ kind: "tool", id: b.id, name: b.name, input: b.input, status: r ? r.is_error ? "error" : "ok" : "error", output: r?.content.slice(0, 6e3) ?? "لم تكتمل", task: curTask, taskText: curTaskText });
          if (b.name === "todo_write") applyPlan(b.input?.items);
        }
      }
    }
  }
  return items;
}
const emit = (e) => send("agent:event", e);
function memoryFor(s) {
  if (s.mode !== "agent") return void 0;
  return [s.memory ? agentMemorySection(s.memory) : "", longTermSection()].filter(Boolean).join("\n\n") || void 0;
}
function describeUse(u) {
  const i = u.input ?? {};
  const c = Array.isArray(i.coordinate) ? ` (${Math.round(Number(i.coordinate[0]))},${Math.round(Number(i.coordinate[1]))})` : i.x != null && i.y != null ? ` (${Math.round(Number(i.x))},${Math.round(Number(i.y))})` : "";
  const detail = i.text != null ? ` «${String(i.text).slice(0, 40)}»` : i.key != null ? ` ${String(i.key)}` : i.app != null ? ` ${String(i.app)}` : i.window_title != null ? ` ${String(i.window_title)}` : "";
  return `${u.name}:${String(i.action ?? "")}${c}${detail}`;
}
function lastAssistantText(s) {
  for (let k = s.messages.length - 1; k >= 0; k--) {
    const m2 = s.messages[k];
    if (m2.role !== "assistant") continue;
    const t = m2.content.map((b) => b.type === "text" ? b.text : "").join(" ").replace(/\s+/g, " ").trim();
    if (t) return t;
  }
  return "";
}
const SYNTHETIC_TOOL = "__invalid_call";
const TRUNCATION_STALL_LIMIT = 5;
function makeCtx(s, signal, vision, model) {
  return {
    sessionId: s.id,
    signal,
    vision,
    project: () => s.project,
    cwd: () => s.project?.dir ?? getSettings().workspaceRoot,
    model,
    settings: getSettings,
    plan: () => s.plan,
    bind(p) {
      s.project = p;
      s.projectId = p.id;
      s.title = p.name;
      s.save();
      emit({ t: "project_bound", sessionId: s.id, project: p });
    },
    setPlan(items) {
      s.plan = items;
      s.save();
      emit({ t: "plan", sessionId: s.id, items });
    },
    setPhase(phase, label) {
      emit({ t: "status", sessionId: s.id, phase, label });
    },
    ask(question, options) {
      return new Promise((resolve) => {
        const askId = uid("ask_");
        const done = (v) => {
          s.asks.delete(askId);
          signal.removeEventListener("abort", onAbort);
          resolve(v);
        };
        const onAbort = () => done("");
        s.asks.set(askId, done);
        signal.addEventListener("abort", onAbort, { once: true });
        emit({ t: "status", sessionId: s.id, phase: "waiting", label: "بانتظار إجابتك" });
        emit({ t: "ask", sessionId: s.id, askId, question, options });
      });
    }
  };
}
function clipInput(v, max = 1200, depth = 0) {
  if (depth > 3) return "…";
  if (typeof v === "string") return v.length > max ? `${v.slice(0, max)}… [${v.length} حرفاً]` : v;
  if (Array.isArray(v)) return v.slice(0, 20).map((x) => clipInput(x, max, depth + 1));
  if (v && typeof v === "object") {
    const o = {};
    for (const [k, x] of Object.entries(v)) o[k] = clipInput(x, max, depth + 1);
    return o;
  }
  return v;
}
async function runOne(s, use, ctx) {
  const tool = getTool(use.name);
  const started = Date.now();
  emit({ t: "tool_start", sessionId: s.id, callId: use.id, name: use.name, input: clipInput(use.input) });
  let res;
  if (use.name === SYNTHETIC_TOOL) res = { content: `استدعاء أداة غير صالح: ${use.input?.__parse_error ?? ""}
صيغة JSON الصحيحة مطلوبة لتنفيذ أي أداة.`, isError: true };
  else if (!tool) res = { content: `الأداة "${use.name}" غير متاحة. المتاح: ${allTools().map((t) => t.name).join(", ")}`, isError: true };
  else res = await executeTool(tool, use.input, ctx, use.id);
  res = { ...res, content: redact(clip$1(res.content, LIMITS.toolOutputChars)) };
  const ms = Date.now() - started;
  emit({
    t: "tool_end",
    sessionId: s.id,
    callId: use.id,
    ok: !res.isError,
    output: clip$1(res.content, LIMITS.uiOutputChars, 0.5),
    ms,
    image: res.images?.[0] ? `data:${res.images[0].mediaType};base64,${res.images[0].data}` : void 0,
    diff: res.diff
  });
  if (s.project) logToolCallTrimmed(s.project.dir, { tool: use.name, input: JSON.stringify(use.input).slice(0, 400), ok: !res.isError, ms });
  return res;
}
const PARALLEL_FILE_MUTATIONS = /* @__PURE__ */ new Set(["write_file", "edit_file", "make_dir"]);
const EARLY_ROW_TOOLS = /* @__PURE__ */ new Set(["write_file", "edit_file"]);
async function execTools(s, calls, ctx) {
  const out = /* @__PURE__ */ new Map();
  const isReadPar = (c) => !!getTool(c.name)?.parallel;
  const isFileMut = (c) => PARALLEL_FILE_MUTATIONS.has(c.name);
  let i = 0;
  while (i < calls.length) {
    if (ctx.signal.aborted) break;
    if (isReadPar(calls[i])) {
      let j = i;
      while (j < calls.length && isReadPar(calls[j])) j++;
      await Promise.all(calls.slice(i, j).map(async (c) => out.set(c.id, await runOne(s, c, ctx))));
      i = j;
    } else if (isFileMut(calls[i])) {
      const seenTargets = /* @__PURE__ */ new Set();
      let j = i;
      while (j < calls.length && isFileMut(calls[j])) {
        const target = normalizeTarget(calls[j].input);
        if (!target || seenTargets.has(target)) break;
        seenTargets.add(target);
        j++;
      }
      if (j > i + 1) {
        await Promise.all(calls.slice(i, j).map(async (c) => out.set(c.id, await runOne(s, c, ctx))));
        i = j;
      } else {
        out.set(calls[i].id, await runOne(s, calls[i], ctx));
        i++;
      }
    } else {
      out.set(calls[i].id, await runOne(s, calls[i], ctx));
      i++;
    }
  }
  return out;
}
function sameTarget(a2, b) {
  return a2.provider.id === b.provider.id && a2.model.id === b.model.id;
}
async function llmTurn(s, a2, system, schemas, signal) {
  emit({ t: "text_reset", sessionId: s.id });
  emit({ t: "thinking_reset", sessionId: s.id });
  const attemptWith = (t, maxAttempts) => {
    const modelCap = t.model.maxOutput ?? 64e3;
    const maxTokens = Math.max(1024, Math.min(getSettings().maxOutputTokens, modelCap, Math.floor(t.model.contextWindow * 0.5)));
    return withRetry(
      async (attempt) => {
        const idleMs = idleMsForAttempt(attempt);
        if (attempt > 1) {
          emit({ t: "text_reset", sessionId: s.id });
          emit({ t: "thinking_reset", sessionId: s.id });
        }
        emit({ t: "status", sessionId: s.id, phase: "thinking" });
        const thinkId = uid("thk_");
        let thinkStarted = false;
        const tSend = Date.now();
        let ttfbMs = 0;
        let thinkChars = 0;
        try {
          const r = capThinking(
            await callLlm(
              {
                system,
                messages: s.messages,
                tools: schemas,
                target: t,
                signal,
                maxTokens,
                sessionId: a2.sessionId,
                idleMs,
                connectMs: LIMITS.llmConnectMs
              },
              {
                onText: (d) => {
                  if (!ttfbMs) ttfbMs = Date.now() - tSend;
                  emit({ t: "text_delta", sessionId: s.id, text: d });
                },
                onThinking: (d) => {
                  if (!ttfbMs) ttfbMs = Date.now() - tSend;
                  if (thinkChars >= LIMITS.thinkingChars || !d) return;
                  if (!thinkStarted) {
                    thinkStarted = true;
                    emit({ t: "thinking_start", sessionId: s.id, id: thinkId });
                  }
                  thinkChars += d.length;
                  emit({ t: "thinking_delta", sessionId: s.id, id: thinkId, text: d });
                },
                onToolStart: (id, name) => {
                  if (EARLY_ROW_TOOLS.has(name)) emit({ t: "tool_pending", sessionId: s.id, callId: id, name });
                }
              }
            )
          );
          addCost(s, r.usage, t.model.cost);
          const totalMs = Date.now() - tSend;
          log.info(`llm ok: ${t.model.id} (محاولة ${attempt}) blocks=${r.content.length} ttfb=${Math.round(ttfbMs / 1e3)}s total=${Math.round(totalMs / 1e3)}s`);
          return r;
        } catch (e) {
          log.warn(`llm fail: ${t.model.id} (محاولة ${attempt}) ${errMsg(e)}`);
          throw e;
        }
      },
      {
        signal,
        maxAttempts,
        onRetry: ({ attempt }) => {
          emit({ t: "text_reset", sessionId: s.id });
          emit({ t: "thinking_reset", sessionId: s.id });
          emit({ t: "status", sessionId: s.id, phase: "retrying", label: `إعادة الاتصال ${attempt}` });
        }
      }
    );
  };
  try {
    return await attemptWith(a2.current, PRIMARY_ATTEMPTS);
  } catch (e) {
    if (isAbort(e) || !(e instanceof LlmError)) throw e;
    const retryableFail = e.retryable || e.status === 404 || e.kind === "auth";
    if (e.kind !== "context" && retryableFail && a2.fallback && !sameTarget(a2.current, a2.fallback)) {
      a2.current = a2.fallback;
      a2.sessionId = opencodeSessionKey(a2.current.provider.id, s.projectId);
      emit({ t: "notice", sessionId: s.id, level: "warn", text: `فشل النموذج الأساسي بشكل متكرر؛ التحويل إلى النموذج الاحتياطي (${a2.fallback.model.id}).` });
      emit({ t: "text_reset", sessionId: s.id });
      emit({ t: "thinking_reset", sessionId: s.id });
      system = await buildSystemPrompt({
        settings: getSettings(),
        project: s.project,
        plan: s.plan,
        model: a2.current.model,
        mode: s.mode,
        memory: memoryFor(s),
        display: desktopController.displayFacts()
      });
      return await attemptWith(a2.current, FALLBACK_ATTEMPTS);
    }
    throw e;
  }
}
function capThinking(r) {
  const max = LIMITS.thinkingChars;
  if (!r.content.some((b) => b.type === "thinking" && b.text.length > max)) return r;
  return {
    ...r,
    content: r.content.map(
      (b) => b.type === "thinking" && b.text.length > max ? { ...b, text: `${b.text.slice(0, max)}
[… اختُصر التفكير المحفوظ …]` } : b
    )
  };
}
async function summarizer(s, a2, signal) {
  return async (prompt, text) => {
    const r = await withRetry(
      () => callLlm({ system: prompt, messages: [{ role: "user", content: [{ type: "text", text }] }], tools: [], target: a2.current, signal, maxTokens: 3e3, sessionId: a2.sessionId, idleMs: IDLE_MS_PATIENT, connectMs: LIMITS.llmConnectMs }, { onText: () => {
      }, onThinking: () => {
      } }),
      { signal, onRetry: () => {
      }, maxAttempts: SUMMARIZER_ATTEMPTS }
    );
    addCost(s, r.usage, a2.current.model.cost);
    return r.content.map((b) => b.type === "text" ? b.text : "").join("").trim() || "(ملخص فارغ)";
  };
}
function persistPush(s, msgs) {
  s.messages.push(...msgs);
  db().msgAppend(s.id, msgs.map(persistable));
  s.save();
}
function drainPending(s) {
  if (!s.pending.length) return;
  const items = s.pending.splice(0);
  const blocks = [];
  for (const item of items) {
    const t = typeof item === "string" ? item : item.text;
    if (t?.trim()) blocks.push({ type: "text", text: `[توجيه من المستخدم أثناء العمل]
${t.trim()}` });
    const imgs = typeof item === "string" ? void 0 : item.images;
    if (imgs?.length) {
      for (const im of imgs) blocks.push({ type: "image", mediaType: im.mediaType, data: im.data });
    }
  }
  if (!blocks.length) return;
  persistPush(s, [{ role: "user", origin: "human", content: blocks }]);
}
function truncationAdvice(times) {
  const base = "قُطع الرد عند حد الإخراج قبل اكتماله، فلم يُنفَّذ استدعاء الأداة. حد الإخراج ينطبق على كل استدعاء على حدة. الإمكانات المتاحة في الأدوات: كتابة الملف الأساسي بحجم صغير، ثم الإضافة على دفعات عبر write_file مع append=true، أو توزيع المحتوى على أكثر من ملف أو وحدة واستيرادها.";
  return times >= 3 ? `${base} (تكرر القطع ${times} مرات في هذه الجولة، وحجم كل استدعاء يحتاج إلى النصف على الأقل.)` : base;
}
class RunBudgetStop extends Error {
  constructor(reason, message) {
    super(message);
    this.reason = reason;
  }
  reason;
}
function enforceRunBudget(s, settings, step, runStartedAt) {
  if (step > settings.maxSteps)
    throw new RunBudgetStop("max_steps", `بلغ الوكيل حد الخطوات لهذه الجولة (${settings.maxSteps}). اضغط «استئناف» للمتابعة.`);
  if (s.cumulativeSteps > settings.maxTotalStepsAcrossResumes)
    throw new RunBudgetStop("max_total_steps", `بلغت المهمة حد الخطوات الإجمالي عبر الاستئنافات (${settings.maxTotalStepsAcrossResumes}). ارفع الحد من الإعدادات ثم اضغط «استئناف».`);
  if (Date.now() - runStartedAt >= settings.maxRunMs)
    throw new RunBudgetStop("max_run_ms", `بلغت الجولة حد الزمن (${Math.round(settings.maxRunMs / 6e4)} دقيقة). اضغط «استئناف» للمتابعة.`);
}
async function runAgent(s, opts) {
  if (s.running) {
    if (opts.userText || opts.images?.length) s.pending.push({ text: opts.userText ?? "", images: opts.images });
    return;
  }
  const settings = getSettings();
  const primary = pickModelRef([opts.model, s.model, settings.defaultModel], resolveModel);
  if (!primary) {
    emit({ t: "notice", sessionId: s.id, level: "error", text: "لم يُحدَّد نموذج. أضف مزوداً واختر نموذجاً من الإعدادات." });
    emit({ t: "run_end", sessionId: s.id, reason: "error" });
    return;
  }
  if (!primary.provider.apiKey && !isLocalBaseUrl(primary.provider.baseUrl)) {
    emit({ t: "notice", sessionId: s.id, level: "error", text: `مفتاح API غير محفوظ للمزود «${primary.provider.name}».` });
    emit({ t: "run_end", sessionId: s.id, reason: "error" });
    return;
  }
  s.model = { providerId: primary.provider.id, modelId: primary.model.id };
  const sessionKey = opencodeSessionKey(primary.provider.id, s.projectId);
  const fallbackTarget = resolveModel(settings.fallbackModel);
  const fallback = fallbackTarget && (fallbackTarget.provider.apiKey || isLocalBaseUrl(fallbackTarget.provider.baseUrl)) ? fallbackTarget : null;
  const active = { fallback, current: primary, sessionId: sessionKey };
  log.info(`run start: ${active.current.provider.name}/${active.current.model.id} رسائل=${s.messages.length} مشروع=${s.projectId ?? "لا"} session=${sessionKey}`);
  const images = (opts.images ?? []).filter((im) => im.mediaType.startsWith("image/") && im.data);
  if (images.length && !active.current.model.vision) {
    const visionFallback = active.fallback?.model.vision && (active.fallback.provider.apiKey || isLocalBaseUrl(active.fallback.provider.baseUrl)) ? active.fallback : null;
    const visionPrimary = listVisionModel();
    const visionTarget = visionFallback ?? visionPrimary;
    if (visionTarget && !sameTarget(active.current, visionTarget)) {
      active.current = visionTarget;
      active.sessionId = opencodeSessionKey(visionTarget.provider.id, s.projectId);
      emit({ t: "notice", sessionId: s.id, level: "info", text: `النموذج الأساسي لا يرى الصور — تم التحويل تلقائياً إلى ${visionTarget.model.id} لقراءتها.` });
      s.model = { providerId: visionTarget.provider.id, modelId: visionTarget.model.id };
    } else {
      emit({ t: "notice", sessionId: s.id, level: "warn", text: "النموذج المختار لا يرى الصور — أُرفقت لكنه قد يتجاهلها. اختر نموذجاً يدعم الرؤية لقراءتها." });
    }
  }
  s.running = true;
  s.resumable = true;
  s.abort = new AbortController();
  const signal = s.abort.signal;
  if (s.mode === "agent") {
    desktopController.startSession(s.id);
  }
  if (s.mode === "agent" && opts.userText?.trim()) {
    if (!s.memory) s.memory = createAgentMemory(opts.userText);
    else setAgentGoal(s.memory, opts.userText);
    s.save();
  }
  repairDangling(s);
  if (opts.userText || images.length) {
    s.cumulativeSteps = 0;
    if (opts.userText && isDefaultSessionTitle(s.title))
      s.title = opts.userText.replace(/\s+/g, " ").slice(0, 60);
    const blocks = [];
    if (opts.userText) blocks.push({ type: "text", text: opts.userText });
    for (const im of images) blocks.push({ type: "image", mediaType: im.mediaType, data: im.data });
    if (s.mode === "agent" && active.current.model.vision && !images.length) {
      try {
        const initShot = await desktopController.screenshot(true);
        blocks.push({
          type: "text",
          text: `[لقطة شاشة حية لسطح المكتب الآن (${initShot.width}×${initShot.height}) | المؤشر عند (${initShot.cursorX}, ${initShot.cursorY}) | النافذة النشطة: «${initShot.activeTitle || "سطح المكتب"}»]`
        });
        blocks.push({ type: "image", mediaType: initShot.mediaType, data: initShot.data });
      } catch {
      }
    }
    persistPush(s, [{ role: "user", origin: "human", content: blocks, at: Date.now() }]);
  } else if (s.mode === "agent") {
    const digest = s.memory ? actionsDigest(s.memory) : "";
    const blocks = [{ type: "text", text: `[استئناف العمل]
${digest ? `${digest}
` : ""}الحالة الحالية معروضة في لقطة الشاشة المرفقة.` }];
    if (active.current.model.vision) {
      try {
        const shot = await desktopController.screenshot(true);
        blocks.push({ type: "image", mediaType: shot.mediaType, data: shot.data });
      } catch {
      }
    }
    persistPush(s, [{ role: "user", origin: "system", content: blocks, at: Date.now() }]);
  } else s.save();
  const guard = new LoopGuard();
  const runStartedAt = Date.now();
  let reason = "done";
  let emptyRetries = 0;
  let truncations = 0;
  let truncStalls = 0;
  try {
    for (let step = 1; ; step++) {
      if (signal.aborted) throw abortError();
      if (s.mode === "agent") {
        await desktopController.waitWhilePaused(signal);
        if (signal.aborted) throw abortError();
        if (desktopController.consumeTakeoverReturned()) {
          const takeoverBlocks = [
            {
              type: "text",
              text: "The human has taken over and made changes. A fresh screenshot reflects the current screen state.\n[استلم المستخدم التحكم بالماوس والكيبورد مؤقتاً وأجرى تعديلات على الشاشة. اللقطة المرفقة تعرض الحالة الحالية.]"
            }
          ];
          if (active.current.model.vision) {
            try {
              const fresh = await desktopController.screenshot(true);
              takeoverBlocks.push({ type: "image", mediaType: fresh.mediaType, data: fresh.data });
            } catch {
            }
          }
          persistPush(s, [{ role: "user", origin: "system", content: takeoverBlocks }]);
        }
        if (desktopController.ownsSession(s.id)) {
          desktopController.incrementStep();
          desktopController.setStatus("thinking");
        }
      }
      s.cumulativeSteps++;
      enforceRunBudget(s, settings, step, runStartedAt);
      drainPending(s);
      const toolSchemas = toSchemas(allTools());
      const toolsChars = JSON.stringify(toolSchemas).length;
      let system = await buildSystemPrompt({ settings, project: s.project, plan: s.plan, model: active.current.model, mode: s.mode, memory: memoryFor(s), display: desktopController.displayFacts() });
      let trimmed = dropStaleImages(s.messages);
      trimmed = shrinkOld(s.messages) || trimmed;
      let tokens = estimateTokens(system, s.messages, toolsChars);
      let win2 = active.current.model.contextWindow;
      emit({ t: "usage", sessionId: s.id, contextTokens: tokens, contextWindow: win2, step, cost: s.cost });
      const compactAt = win2 * (compactAtThreshold(win2, settings.compactAtPercent) / 100);
      if (tokens > compactAt) {
        const compacted = await compactNow(s, active, signal);
        if (!compacted) {
          trimmed = shrinkOld(s.messages, 4, true) || trimmed;
          emit({ t: "notice", sessionId: s.id, level: "warn", text: "تعذّر تلخيص السياق؛ قُلّصت الرسائل القديمة بقوة بدلاً من ذلك." });
        }
        system = await buildSystemPrompt({ settings, project: s.project, plan: s.plan, model: active.current.model, mode: s.mode, memory: memoryFor(s), display: desktopController.displayFacts() });
        tokens = estimateTokens(system, s.messages, toolsChars);
      }
      let result;
      try {
        result = await llmTurn(s, active, system, toolSchemas, signal);
      } catch (e) {
        if (e instanceof LlmError && e.kind === "context") {
          enforceRunBudget(s, settings, step, runStartedAt);
          emit({ t: "notice", sessionId: s.id, level: "warn", text: "تجاوز السياق حد النموذج؛ جارٍ التلخيص ثم المحاولة مجدداً." });
          trimmed = shrinkOld(s.messages, 4, true) || trimmed;
          const compacted = await compactNow(s, active, signal, 6);
          if (!compacted) {
            shrinkOld(s.messages, 4, true);
            emit({ t: "notice", sessionId: s.id, level: "warn", text: "فشل تلخيص السياق؛ قُلّص السجل بقوة قبل إعادة المحاولة." });
          }
          system = await buildSystemPrompt({ settings, project: s.project, plan: s.plan, model: active.current.model, mode: s.mode, memory: memoryFor(s), display: desktopController.displayFacts() });
          result = await llmTurn(s, active, system, toolSchemas, signal);
        } else throw e;
      }
      const ctx = makeCtx(s, signal, active.current.model.vision, () => active.current.model);
      const uses = result.content.filter((b) => b.type === "tool_use");
      result.content = promoteReasoningAnswer(result.content);
      const text = result.content.map((b) => b.type === "text" ? b.text : "").join("").trim();
      if (s.mode === "agent" && text && desktopController.ownsSession(s.id)) {
        desktopController.setThought(text);
      }
      emit({ t: "assistant_done", sessionId: s.id });
      const reported = contextTokensOf(result.usage);
      if (reported > 0) tokens = reported;
      win2 = active.current.model.contextWindow;
      emit({ t: "usage", sessionId: s.id, contextTokens: tokens, contextWindow: win2, step, cost: s.cost });
      const broken = uses.filter((u) => u.input?.__parse_error);
      if (result.truncated) {
        truncations++;
        emit({
          t: "notice",
          sessionId: s.id,
          level: "warn",
          text: "قُطع رد النموذج عند حد الإخراج قبل اكتماله" + (broken.length ? ` قبل اكتمال استدعاء «${broken[0].name}» — فلم يُنفَّذ.` : ".")
        });
      }
      if (!uses.length && !text) {
        if (result.truncated) {
          if (++truncStalls >= TRUNCATION_STALL_LIMIT)
            throw new LlmError(
              `تكرر قطع رد النموذج عند حد الإخراج (${truncations} مرات) دون إتمام أي استدعاء. ارفع «أقصى tokens للرد» من إعدادات «البيئة والحدود»، أو قسّم الطلب على خطوات أصغر، أو اختر نموذجًا بسعة إخراج أكبر ثم أعد المحاولة.`
            );
          persistPush(s, [{ role: "user", origin: "system", content: [{ type: "text", text: truncationAdvice(truncStalls) }] }]);
          continue;
        }
        if (++emptyRetries > 2) throw new LlmError("أعاد النموذج ردوداً فارغة متكررة. جرّب نموذجاً آخر.");
        persistPush(s, [{ role: "user", origin: "system", content: [{ type: "text", text: "الرد السابق كان فارغاً؛ لا تغييرات جديدة في الحالة." }] }]);
        continue;
      }
      truncStalls = 0;
      emptyRetries = 0;
      if (!uses.length) {
        persistPush(s, [{ role: "assistant", content: result.content }]);
        if (result.truncated) {
          persistPush(s, [{ role: "user", origin: "system", content: [{ type: "text", text: truncationAdvice(truncations) }] }]);
          continue;
        }
        if (s.pending.length) continue;
        reason = "done";
        break;
      }
      const assistantMsg = { role: "assistant", content: result.content };
      const results = await execTools(s, uses, ctx);
      const blocks = uses.map((u) => {
        if (broken.some((b) => b.id === u.id))
          return {
            type: "tool_result",
            tool_use_id: u.id,
            content: `قُطع هذا الاستدعاء عند حد الإخراج قبل اكتمال JSON، فلم يُنفَّذ. ${truncationAdvice(truncations)}`,
            is_error: true
          };
        const r = results.get(u.id) ?? { content: "لم تُنفَّذ (أُوقفت العملية).", isError: true };
        const images2 = ctx.vision ? r.images : void 0;
        return { type: "tool_result", tool_use_id: u.id, content: r.content, is_error: !!r.isError, images: images2 };
      });
      const verdict = guard.check(uses, results);
      if (verdict.warning) {
        blocks.push({ type: "text", text: verdict.warning });
      }
      if (s.mode === "agent" && s.memory) {
        const mem = s.memory;
        for (const u of uses) {
          const r = results.get(u.id);
          if (r && (u.name === "computer" || u.name === "desktop_app")) {
            recordAction(mem, step, describeUse(u), String(r.content ?? "").split("\n")[0], !r.isError);
          }
          if (!r || r.isError) continue;
          if (u.name === "write_file" || u.name === "edit_file") {
            recordAgentFile(mem, String(u.input?.path ?? ""), u.name === "edit_file" ? "edit" : "write", step);
          }
        }
      }
      const resultMsg = { role: "user", origin: "tool", content: blocks };
      persistPush(s, [assistantMsg, resultMsg]);
      const dropped = dropStaleImages(s.messages);
      const shrunk = shrinkOld(s.messages);
      if (dropped || shrunk || trimmed) db().msgReplace(s.id, s.messages.map(persistable));
      if (s.project) touchProject(s.project.id);
      if (signal.aborted) throw abortError();
    }
  } catch (e) {
    if (e instanceof RunBudgetStop) {
      reason = e.reason;
      emit({ t: "notice", sessionId: s.id, level: "warn", text: e.message });
    } else if (isAbort(e)) reason = "stopped";
    else {
      reason = "error";
      const msg = e instanceof LlmError ? e.message : errMsg(e);
      log.error("انتهت جولة الوكيل بخطأ", msg);
      emit({ t: "notice", sessionId: s.id, level: "error", text: `توقف الوكيل: ${msg}. حالتك محفوظة ويمكنك الضغط على «استئناف».` });
    }
  } finally {
    s.running = false;
    s.abort = null;
    s.resumable = reason !== "done" && reason !== "stopped";
    const pendingAsks = [...s.asks.values()];
    s.asks.clear();
    for (const resolve of pendingAsks) resolve("");
    s.save();
    if (s.mode === "agent") {
      desktopController.endSession(reason);
      if (reason === "done" && s.memory?.goal) {
        try {
          recordTaskOutcome(s.memory.goal, lastAssistantText(s), s.memory.files.map((f) => f.path));
        } catch {
        }
      }
    }
    if (reason === "done" && s.project) void checkpoint(s.project.dir, "نهاية المهمة").catch(() => {
    });
    emit({ t: "status", sessionId: s.id, phase: "idle" });
    emit({ t: "run_end", sessionId: s.id, reason });
  }
}
async function compactNow(s, a2, signal, keep = 10) {
  emit({ t: "status", sessionId: s.id, phase: "compacting", label: "تلخيص السياق" });
  try {
    const summarize = await summarizer(s, a2, signal);
    let summary = "";
    const compacted = await buildCompacted(s.messages, async (prompt, text) => summary = await summarize(prompt, text), keep);
    if (!compacted) return false;
    if (!summary.trim() || summary.trim() === "(ملخص فارغ)") {
      log.warn("فشل التلخيص: ملخص فارغ — أُبقي السجل كما هو");
      return false;
    }
    if (s.mode === "agent" && s.memory) {
      const digest = actionsDigest(s.memory);
      const first = compacted[0]?.content[0];
      if (digest && first && first.type === "text") first.text += `

${digest}`;
    }
    s.messages = compacted;
    db().msgReplace(s.id, compacted.map(persistable));
    emit({ t: "notice", sessionId: s.id, level: "info", text: "جرى تلخيص الجزء القديم من المحادثة للحفاظ على السياق." });
    return true;
  } catch (e) {
    if (isAbort(e)) throw e;
    log.warn("فشل التلخيص", errMsg(e));
    return false;
  }
}
function repairDangling(s) {
  const stubs = [];
  const answered = /* @__PURE__ */ new Set();
  for (const m2 of s.messages)
    for (const b of m2.content)
      if (b.type === "tool_result") answered.add(b.tool_use_id);
  for (const m2 of s.messages) {
    if (m2.role !== "assistant") continue;
    for (const b of m2.content) {
      if (b.type !== "tool_use" || answered.has(b.id)) continue;
      answered.add(b.id);
      stubs.push({
        type: "tool_result",
        tool_use_id: b.id,
        content: "انقطع التنفيذ قبل اكتمال هذه الأداة (إغلاق أو إيقاف)؛ الحالة الفعلية غير مؤكدة.",
        is_error: true
      });
    }
  }
  if (stubs.length) persistPush(s, [{ role: "user", origin: "tool", content: stubs }]);
}
function answerAsk(s, askId, value) {
  s.asks.get(askId)?.(value);
}
const IMAGE_MIME = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif"
};
function loaded(s) {
  return { session: s.info(), project: s.project, items: toChatItems(s.messages), plan: s.plan, needsResume: s.resumable && !s.running };
}
function sessionFor(id) {
  const s = getSession(id);
  if (s) return s;
  throw new Error("الجلسة غير موجودة");
}
async function tree(dir2, root, depth, counter) {
  let ents;
  try {
    ents = await promises.readdir(dir2, { withFileTypes: true });
  } catch {
    return [];
  }
  ents.sort((a2, b) => Number(b.isDirectory()) - Number(a2.isDirectory()) || a2.name.localeCompare(b.name));
  const out = [];
  for (const e of ents) {
    if (++counter.n > 1500) break;
    if (e.isDirectory()) {
      if (SKIP_DIRS.has(e.name) && e.name !== ".agent") continue;
      out.push({ name: e.name, path: path.relative(root, path.join(dir2, e.name)).replace(/\\/g, "/"), dir: true, children: depth > 0 ? await tree(path.join(dir2, e.name), root, depth - 1, counter) : [] });
    } else out.push({ name: e.name, path: path.relative(root, path.join(dir2, e.name)).replace(/\\/g, "/"), dir: false });
  }
  return out;
}
function registerIpc() {
  const own = () => getWindow();
  const fromStudio = (e) => {
    const w = own();
    return !!w && !w.isDestroyed() && e.sender === w.webContents;
  };
  const fromPane = (e) => {
    if (!preview.hosts(e.sender)) return false;
    try {
      return isLocalUrl(e.senderFrame?.url ?? "");
    } catch {
      return false;
    }
  };
  const h = (channel, fn, studioOnly = true) => {
    if (electron.ipcMain.listenerCount(channel)) throw new Error(`القناة مسجَّلة مسبقاً: ${channel}`);
    electron.ipcMain.handle(channel, (e, ...args) => {
      if (!fromStudio(e) && (studioOnly || !fromPane(e))) throw new Error("مصدر غير موثوق");
      return fn(e, ...args);
    });
  };
  h("providers:list", () => listProviders());
  h("providers:save", (_e, input) => {
    const p = saveProvider(input);
    send("providers:changed", null);
    return p;
  });
  h("providers:remove", (_e, id) => {
    removeProvider(id);
    send("providers:changed", null);
  });
  h("providers:fetchModels", async (_e, input) => {
    const key = input.apiKey?.trim() || (input.id ? getKey(input.id) : "");
    return fetchModelList(input.baseUrl, key, input.apiStyle);
  });
  h("providers:test", async (_e, id, modelId2) => {
    const p = getProvider(id);
    if (!p) return { ok: false, message: "المزود غير موجود" };
    const target = resolveModel({ providerId: id, modelId: modelId2 ?? p.models[0]?.id ?? "" });
    if (!target || !target.model.id) return { ok: false, message: "لا يوجد نموذج لاختباره" };
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 25e3);
    try {
      const r = await callLlm({ system: "Reply with the single word: ok", messages: [{ role: "user", content: [{ type: "text", text: "ping" }] }], tools: [], target, signal: ctl.signal, maxTokens: 16 }, { onText: () => {
      }, onThinking: () => {
      } });
      return { ok: true, message: `الاتصال سليم (${r.content.length ? "رد النموذج" : "بلا نص"})` };
    } catch (e) {
      return { ok: false, message: errMsg(e).slice(0, 300) };
    } finally {
      clearTimeout(t);
    }
  });
  h("settings:get", () => getSettings());
  h("settings:set", (_e, patch) => {
    const next = setSettings(patch);
    if (patch && "language" in patch) floatingHud.setLanguage(next.language);
    return next;
  });
  h("settings:defaults", () => ({ studioPrompt: CORE, agentPrompt: AGENT_CORE, workspaceRoot: DEFAULT_SETTINGS().workspaceRoot }));
  h("skills:list", () => listSkills(skillsDir()));
  h("skills:save", (_e, input) => {
    const saved = saveSkill(skillsDir(), input);
    send("skills:changed", null);
    return saved;
  });
  h("skills:remove", (_e, id) => {
    deleteSkill(skillsDir(), id);
    send("skills:changed", null);
  });
  h("skills:import", async () => {
    const w = own();
    if (!w) return { imported: [], failed: [] };
    const res = await electron.dialog.showOpenDialog(w, {
      title: "اختر ملفات مهارات (Markdown)",
      properties: ["openFile", "multiSelections"],
      filters: [{ name: "Skill markdown", extensions: ["md", "markdown", "txt"] }]
    });
    if (res.canceled || !res.filePaths.length) return { imported: [], failed: [] };
    const dir2 = skillsDir();
    const imported = [];
    const failed = [];
    for (const p of res.filePaths.slice(0, 20)) {
      try {
        imported.push(importSkillFile(dir2, p));
      } catch (e) {
        failed.push(path.basename(p));
        log.warn(`تعذّر استيراد ملف المهارة ${p}`, errMsg(e));
      }
    }
    if (imported.length) send("skills:changed", null);
    return { imported, failed };
  });
  h("projects:list", () => listProjects().map((p) => ({ ...p, sessionId: latestSessionForProject(p.id)?.id ?? null })));
  const attachProject = (s, projectId) => {
    const p = getProject(projectId);
    if (p) {
      s.project = p;
      s.projectId = p.id;
      s.title = p.name;
      s.save();
    }
    return s;
  };
  const openProjectSession = (projectId, currentId) => {
    const cur = currentId ? getSession(currentId) : void 0;
    if (cur && !cur.running && cur.messages.length === 0) return loaded(attachProject(cur, projectId));
    const s = latestSessionForProject(projectId);
    if (s) return loaded(s);
    return loaded(attachProject(createSession(), projectId));
  };
  h("projects:open", (_e, projectId, currentId) => openProjectSession(projectId, currentId));
  h("projects:import", async () => {
    const w = own();
    if (!w) return null;
    const res = await electron.dialog.showOpenDialog(w, { title: "اختر مجلد المشروع", properties: ["openDirectory"] });
    if (res.canceled || !res.filePaths[0]) return null;
    return openProjectSession(importProject(res.filePaths[0]).id);
  });
  h("projects:undo", async (_e, projectId) => {
    const p = getProject(projectId);
    return p ? (await undoLast(p.dir)).text : "مشروع غير موجود";
  });
  h("projects:reveal", (_e, projectId) => {
    const p = getProject(projectId);
    if (p && fs.existsSync(p.dir)) void electron.shell.openPath(p.dir).catch(() => {
    });
  });
  h("projects:delete", async (_e, projectId) => {
    const p = getProject(projectId);
    if (!p) return { removed: false, sessions: 0 };
    if ([...allLive()].some((s) => s.projectId === projectId && s.running)) throw new Error("أوقف التنفيذ الجاري في المشروع قبل حذفه.");
    processes.killUnder(p.dir);
    await deleteProject(projectId);
    const sessions = deleteSessionsForProject(projectId);
    return { removed: true, sessions };
  });
  h("projects:deleteAll", async () => {
    if ([...allLive()].some((s) => s.running)) throw new Error("أوقف التنفيذ الجاري قبل حذف المشاريع.");
    let removed = 0;
    let sessions = 0;
    const failed = [];
    for (const p of listProjects()) {
      try {
        processes.killUnder(p.dir);
        await deleteProject(p.id);
        sessions += deleteSessionsForProject(p.id);
        removed++;
      } catch (e) {
        failed.push(`${p.name}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    return { removed, sessions, failed };
  });
  h("sessions:create", (_e, mode) => loaded(createSession(mode ?? "studio")));
  h("sessions:createForProject", (_e, projectId) => loaded(attachProject(createSession(), projectId)));
  h("sessions:openLatest", (_e, mode) => {
    pruneEmptySessions();
    return loaded(openOrCreate(mode ?? "studio"));
  });
  h("sessions:load", (_e, id) => loaded(sessionFor(id)));
  h("sessions:list", () => listSessions());
  h("sessions:deleteAll", () => deleteAllSessions());
  h("agent:send", (_e, id, text, model, images) => {
    const s = sessionFor(id);
    const safe = validateImages(images ?? []);
    if (safe.error) throw new Error(safe.error);
    if (s.running) s.pending.push({ text, images: safe.ok });
    else
      void runAgent(s, { userText: text, model, images: safe.ok }).catch((e) => {
        log.error("فشل تشغيل الوكيل", errMsg(e));
        s.running = false;
        s.abort = null;
        s.save();
        send("agent:event", { t: "notice", sessionId: s.id, level: "error", text: `توقف الوكيل: ${errMsg(e)}. يمكنك الضغط على «إرسال» مجدداً.` });
        send("agent:event", { t: "run_end", sessionId: s.id, reason: "error" });
      });
  });
  h("agent:regenerate", (_e, id, model) => {
    const s = sessionFor(id);
    const warn = (text) => send("agent:event", { t: "notice", sessionId: s.id, level: "warn", text });
    if (s.running) {
      warn("الوكيل يعمل الآن — أوقفه قبل إعادة التوليد.");
      return;
    }
    if (s.mode === "agent") {
      warn("إعادة التوليد متاحة في وضع Studio فقط.");
      return;
    }
    const req = lastUserRequest(s.messages);
    if (!req) {
      warn("لا يوجد طلب سابق لإعادة توليده.");
      return;
    }
    s.messages = s.messages.slice(0, req.index);
    db().msgReplace(s.id, s.messages);
    s.save();
    log.info("agent:regenerate", id);
    void runAgent(s, { userText: req.text, model, images: req.images }).catch((e) => {
      log.error("فشل إعادة توليد الوكيل", errMsg(e));
      s.running = false;
      s.abort = null;
      s.save();
      send("agent:event", { t: "notice", sessionId: s.id, level: "error", text: `توقف الوكيل: ${errMsg(e)}` });
      send("agent:event", { t: "run_end", sessionId: s.id, reason: "error" });
    });
  });
  h("agent:resume", (_e, id, model) => {
    const s = sessionFor(id);
    void runAgent(s, { model }).catch((e) => {
      log.error("فشل استئناف الوكيل", errMsg(e));
      s.running = false;
      s.abort = null;
      s.save();
      send("agent:event", { t: "notice", sessionId: s.id, level: "error", text: `فشل استئناف العمل: ${errMsg(e)}. يمكنك الضغط على «إرسال» مجدداً.` });
      send("agent:event", { t: "run_end", sessionId: s.id, reason: "error" });
    });
  });
  h("agent:stop", (_e, id) => {
    const s = sessionFor(id);
    log.info("agent:stop", id);
    s.pending.length = 0;
    processes.killByOwner(s.id);
    s.abortAll();
    send("agent:event", { t: "notice", sessionId: s.id, level: "warn", text: "أُوقف الوكيل." });
  });
  h("agent:answer", (_e, askId, value) => {
    for (const s of allLive()) answerAsk(s, askId, value);
  });
  h("permission:answer", (_e, requestId, ok2) => answerApproval(requestId, ok2), true);
  const integrationId = (v) => {
    if (!isIntegrationId(v)) throw new Error("منصة تكامل غير معروفة");
    return v;
  };
  h("integrations:list", () => listIntegrations());
  h("integrations:connect", (_e, id) => connectIntegration(integrationId(id)));
  h("integrations:token", (_e, id, token) => submitIntegrationToken(integrationId(id), String(token ?? "")));
  h("integrations:client", (_e, id, clientId, clientSecret) => submitIntegrationClient(integrationId(id), String(clientId ?? ""), String(clientSecret ?? "")));
  h("integrations:cancel", (_e, id) => cancelIntegration(integrationId(id)));
  h("integrations:disconnect", (_e, id) => disconnectIntegration(integrationId(id)));
  h("integrations:refresh", (_e, id) => refreshIntegration(integrationId(id)));
  h("agent:emergencyStop", () => {
    const live2 = allLive();
    for (const s of live2) {
      s.pending.length = 0;
      s.abortAll();
    }
    processes.killAll();
    for (const s of live2)
      send("agent:event", { t: "notice", sessionId: s.id, level: "warn", text: "أُوقف كل شيء: الوكيل وكل العمليات." });
  });
  h("preview:setBounds", (_e, b) => preview.setBounds(b));
  h("preview:setSuppressed", (_e, v) => preview.setSuppressed(v));
  h("preview:setDevice", (_e, d) => preview.setDevice(d));
  h("preview:reload", () => preview.reload());
  h("preview:external", () => preview.external());
  h("preview:close", () => preview.close());
  h("preview:state", () => preview.state, false);
  desktopController.setStopHandler((sessionId) => {
    const target = sessionId ? getSession(sessionId) : allLive().find((s) => s.running);
    if (target) {
      target.pending.length = 0;
      processes.killByOwner(target.id);
      target.abortAll();
      send("agent:event", { t: "notice", sessionId: target.id, level: "warn", text: "أُوقف إيجنت الكمبيوتر." });
    }
  });
  h("computer:state", () => desktopController.snapshot());
  h("computer:control", (_e, action, sessionId) => desktopController.control(action, sessionId));
  h("window:minimize", () => own()?.minimize());
  h("window:toggleMaximize", () => {
    const w = own();
    if (!w) return;
    if (w.isMaximized()) w.unmaximize();
    else w.maximize();
  });
  h("window:close", () => own()?.close());
  h("window:isMaximized", () => !!own()?.isMaximized());
  h("app:info", () => ({
    version: electron.app.getVersion(),
    electron: process.versions.electron ?? "",
    chrome: process.versions.chrome ?? "",
    node: process.versions.node ?? "",
    platform: process.platform,
    arch: process.arch,
    userData: electron.app.getPath("userData"),
    logsDir: path.join(electron.app.getPath("userData"), "logs")
  }));
  h("app:openDataFolder", async (_e, which) => {
    const dir2 = which === "logs" ? path.join(electron.app.getPath("userData"), "logs") : electron.app.getPath("userData");
    fs.mkdirSync(dir2, { recursive: true });
    const err = await electron.shell.openPath(dir2);
    return err || null;
  });
  h("fs:tree", async (_e, id) => {
    const s = sessionFor(id);
    const dir2 = s.project?.dir ?? getSettings().workspaceRoot;
    return dir2 && fs.existsSync(dir2) ? tree(dir2, dir2, 4, { n: 0 }) : [];
  });
  h("fs:read", (_e, id, path$1) => {
    const s = sessionFor(id);
    const base = s.project?.dir ?? getSettings().workspaceRoot;
    const full = path.isAbsolute(path$1) ? path.resolve(path$1) : path.join(base, path$1);
    if (!underDir(base, full)) throw new Error("المسار خارج مساحة المشروع");
    if (!fs.existsSync(full)) throw new Error("الملف غير موجود");
    const st = fs.statSync(full);
    if (st.size > 15e5) return `(ملف كبير: ${(st.size / 1024).toFixed(0)}KB)`;
    const buf = fs.readFileSync(full);
    return buf.subarray(0, 4e3).includes(0) ? "(ملف ثنائي)" : buf.toString("utf8");
  });
  h("fs:pickFiles", async () => {
    const w = own();
    if (!w) return [];
    const res = await electron.dialog.showOpenDialog(w, {
      title: "اختر ملفات لإرفاقها",
      properties: ["openFile", "multiSelections"]
    });
    if (res.canceled || !res.filePaths.length) return [];
    const out = [];
    let previewBudget = 24e3;
    for (const p of res.filePaths.slice(0, 10)) {
      try {
        const st = fs.statSync(p);
        if (!st.isFile()) continue;
        const ext = path.extname(p).toLowerCase();
        const mime = IMAGE_MIME[ext];
        if (mime && st.size <= 4 * 1024 * 1024) {
          const data = fs.readFileSync(p).toString("base64");
          out.push({ path: p, name: path.basename(p), size: st.size, image: { mediaType: mime, data } });
          continue;
        }
        let previewText;
        if (st.size <= 25e4 && previewBudget > 0) {
          const buf = fs.readFileSync(p);
          if (!buf.subarray(0, 2e3).includes(0)) {
            const full = buf.toString("utf8").slice(0, 12e3);
            const take = Math.min(full.length, previewBudget);
            previewText = take < full.length ? `${full.slice(0, take)}
…[باقي الملف مقتطع — استخدم read_file]` : full;
            previewBudget -= take;
          }
        }
        out.push({ path: p, name: path.basename(p), size: st.size, preview: previewText });
      } catch {
      }
    }
    return out;
  });
  h("fs:pickFolder", async () => {
    const w = own();
    if (!w) return null;
    const res = await electron.dialog.showOpenDialog(w, {
      title: "اختر مجلداً للعمل عليه",
      properties: ["openDirectory"]
    });
    if (res.canceled || !res.filePaths[0]) return null;
    const dir2 = res.filePaths[0];
    let entries = [];
    try {
      entries = fs.readdirSync(dir2, { withFileTypes: true }).slice(0, 40).map((e) => e.isDirectory() ? `${e.name}/` : e.name);
    } catch {
    }
    return { path: dir2, name: path.basename(dir2) || dir2, entries };
  });
  h("term:procs", () => processes.list());
  h("term:replay", (_e, id) => processes.get(id)?.buf ?? "");
  h("term:input", (_e, id, data) => processes.get(id)?.write(data));
  h("term:stop", (_e, id) => processes.stop(id));
  db();
}
electron.app.commandLine.appendSwitch("force-ui-direction", "ltr");
const RTL_LOCALE = /^(ar|he|fa|ur|yi|dv|ps|sd|ug|ckb)\b/i;
const singleInstance = electron.app.requestSingleInstanceLock();
if (!singleInstance) electron.app.quit();
const startupAt = performance.now();
let winRef = null;
let runtimeInitialized = false;
const ZOOM_STEP = 0.5;
const ZOOM_MIN = -3;
const ZOOM_MAX = 4;
function zoomIntent(input) {
  if (input.type !== "keyDown" || input.alt || !input.control && !input.meta) return null;
  if (input.key === "=" || input.key === "+") return 1;
  if (input.key === "-") return -1;
  if (input.key === "0") return 0;
  return null;
}
function applyZoom(intent) {
  const win2 = winRef;
  if (!win2 || win2.isDestroyed() || win2.webContents.isDestroyed()) return;
  const level = intent === 0 ? 0 : win2.webContents.getZoomLevel() + intent * ZOOM_STEP;
  win2.webContents.setZoomLevel(Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, level)));
}
function initializeRuntime() {
  try {
    ensureRoot();
  } catch (e) {
    log.error("تعذّر إنشاء مساحة العمل", String(e));
  }
  try {
    syncOpencodeCatalog();
  } catch (e) {
    log.warn("تعذّر تحديث كتالوج OpenCode Go", String(e));
  }
  try {
    warmSecrets();
  } catch (e) {
    log.warn("تعذّر تهيئة المفاتيح", String(e));
  }
  try {
    initIntegrations();
  } catch (e) {
    log.warn("تعذّر استعادة التكاملات", String(e));
  }
  void refreshProviderCatalogs().then((changed2) => {
    if (changed2) send("providers:changed", null);
  }).catch((e) => log.warn("تعذّر تحديث كتالوجات المزوّدين", String(e)));
  void ensureFingerprint().catch((e) => log.warn("فشل فحص البيئة", String(e)));
}
function watchZoomShortcuts(win2) {
  win2.webContents.on("before-input-event", (event, input) => {
    const intent = zoomIntent(input);
    if (intent === null) return;
    event.preventDefault();
    applyZoom(intent);
  });
}
function createWindow() {
  const win2 = new electron.BrowserWindow({
    width: 1480,
    height: 920,
    minWidth: 1040,
    minHeight: 640,
    backgroundColor: "#1d1d1d",
    title: "NT Studio",
    icon: path.join(electron.app.getAppPath(), "build", process.platform === "win32" ? "icon.ico" : "icon.png"),
    show: false,
    frame: false,
    webPreferences: {
      preload: path.join(__dirname, "../preload/index.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  setWindow(win2);
  winRef = win2;
  preview.attach(win2);
  watchZoomShortcuts(win2);
  win2.once("ready-to-show", () => {
    win2.show();
    log.info(`startup: main window visible in ${Math.round(performance.now() - startupAt)}ms`);
    if (runtimeInitialized) return;
    runtimeInitialized = true;
    setTimeout(initializeRuntime, 250);
  });
  const broadcastMax = (v) => send("window:state", { maximized: v });
  win2.on("maximize", () => broadcastMax(true));
  win2.on("unmaximize", () => broadcastMax(false));
  win2.on("minimize", () => {
    desktopController.state.studioMinimized = true;
    const hasAgent = allLive().some((s) => s.mode === "agent" && s.running) || desktopController.state.status !== "idle";
    if (hasAgent) floatingHud.show(desktopController.state);
    desktopController.broadcast();
  });
  win2.on("restore", () => {
    desktopController.state.studioMinimized = false;
    floatingHud.hide();
    desktopController.broadcast();
  });
  win2.webContents.setWindowOpenHandler(({ url: url2 }) => {
    void openExternalUrl(url2);
    return { action: "deny" };
  });
  win2.webContents.on("will-navigate", (e, url2) => {
    const devUrl = process.env["ELECTRON_RENDERER_URL"];
    const allowed = devUrl ? url2.startsWith(devUrl) : url2 === win2.webContents.getURL();
    if (!allowed) e.preventDefault();
  });
  win2.on("closed", () => {
    if (getWindow() === win2) setWindow(null);
    preview.detach();
    if (winRef === win2) winRef = null;
  });
  if (process.env["ELECTRON_RENDERER_URL"]) void win2.loadURL(process.env["ELECTRON_RENDERER_URL"]);
  else void win2.loadFile(path.join(__dirname, "../renderer/index.html"));
}
electron.app.whenReady().then(() => {
  if (!singleInstance) return;
  initLogger(electron.app.getPath("userData"), electron.app.isPackaged);
  try {
    electron.session.defaultSession.setDisplayMediaRequestHandler((_request, callback) => {
      electron.desktopCapturer.getSources({ types: ["screen"] }).then((sources) => {
        const primary = sources[0];
        if (primary) callback({ video: primary });
        else callback({});
      }).catch(() => callback({}));
    });
  } catch (e) {
    log.warn("تعذّر تهيئة بث سطح المكتب", String(e));
  }
  if (RTL_LOCALE.test(electron.app.getLocale())) {
    log.info(`لغة النظام RTL (${electron.app.getLocale()}): فُرض اتجاه الواجهة LTR لمنع عكس موضع المعاينة`);
  }
  registerIpc();
  try {
    floatingHud.setLanguage(getSettings().language);
  } catch (e) {
    log.warn("تعذّر قراءة لغة الواجهة", String(e));
  }
  createWindow();
  electron.app.on("activate", () => {
    if (electron.BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});
electron.app.on("second-instance", () => {
  const w = winRef;
  if (w && !w.isDestroyed()) {
    if (w.isMinimized()) w.restore();
    w.focus();
  }
});
electron.app.on("window-all-closed", () => {
  if (process.platform !== "darwin") electron.app.quit();
});
let quitFlushed = false;
electron.app.on("before-quit", (e) => {
  flushAll();
  for (const s of allLive()) s.save();
  processes.killAll();
  desktopController.shutdown();
  shutdownIntegrations();
  flushOnQuit();
  if (quitFlushed) return;
  e.preventDefault();
  quitFlushed = true;
  void (async () => {
    await Promise.allSettled([flushPreviewCookies().catch(() => {
    })]);
    electron.app.quit();
  })();
});
let crashCount = 0;
let crashWindowStart = 0;
process.on("uncaughtException", (e) => {
  const now = Date.now();
  if (now - crashWindowStart > 1e4) {
    crashWindowStart = now;
    crashCount = 0;
  }
  if (++crashCount > 20) {
    try {
      electron.app.exit(1);
    } catch {
      process.exit(1);
    }
    return;
  }
  try {
    log.error("uncaughtException", String(e?.stack ?? e));
  } catch {
  }
});
process.on("unhandledRejection", (e) => log.error("unhandledRejection", String(e?.stack ?? e)));
