const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["./vendor-highlight-DYIHA3-D.js","./vendor-react-DK49IUex.js"])))=>i.map(i=>d[i]);
import { R as React, r as reactExports, j as jsxRuntimeExports, c as clientExports } from "./vendor-react-DK49IUex.js";
import { S as Sparkles, C as ChevronDown, T as TriangleAlert, X, a as ShieldCheck, b as ShieldOff, L as ListChecks, c as LoaderCircle, d as Circle, e as Check, F as FolderKanban, f as Search, P as Plus, R as RotateCcw, g as FolderOpen, h as FileText, i as SquareTerminal, W as WandSparkles, I as ImagePlus, j as FilePlus2, k as FolderPlus, l as ChevronLeft, U as Upload, m as Settings2, n as Square, o as SendHorizontal, B as Bot, p as Cpu, q as Brain, G as Globe, E as Eye, r as FilePen, s as BookOpen, Z as Zap, t as Compass, M as MousePointerClick, u as Trash2, v as GitCommitHorizontal, w as Camera, x as Paperclip, K as Keyboard, y as Play, z as FileSearch, A as Move, D as CodeXml, H as CircleQuestionMark, J as CircleAlert, N as Copy, O as Info, Q as RefreshCw, V as PanelLeftClose, Y as PanelLeftOpen, _ as MessageSquarePlus, $ as Layers, a0 as ArrowDown, a1 as CircleStop, a2 as OctagonX, a3 as MessageSquare, a4 as Plug, a5 as Settings, a6 as Sun, a7 as Moon, a8 as MonitorPlay, a9 as ScrollText, aa as Unplug, ab as ShieldAlert, ac as KeyRound, ad as ExternalLink, ae as Boxes, af as Wallet, ag as CreditCard, ah as Gift, ai as Palette, aj as Monitor, ak as Languages, al as Gauge, am as ChevronRight, an as File, ao as Folder, ap as CircleCheck, aq as Crosshair, ar as Pause, as as Hand, at as Minimize2, au as Activity, av as Smartphone, aw as Tablet, ax as LayoutPanelLeft, ay as PanelLeft, az as Minus, aA as History } from "./vendor-icons-DkfGsvXS.js";
import { x as xtermExports, a as addonFitExports } from "./vendor-xterm-CW3VPUu9.js";
const LANG_KEY = "nt.lang";
function storedLang() {
  try {
    return localStorage.getItem(LANG_KEY) === "en" ? "en" : "ar";
  } catch {
    return "ar";
  }
}
function isEnglish() {
  return storedLang() === "en";
}
const BOOT_TASK = "__boot";
const en$1 = () => isEnglish();
const isBoundary = (i) => i.kind === "user" || i.kind === "assistant" || i.kind === "ask" || i.kind === "task" || i.kind === "notice";
const isHardBreak = (i) => i.kind === "user" || i.kind === "ask" || i.kind === "task" || i.kind === "notice" && i.level === "error";
function rowOf(item) {
  if (item.kind === "tool") return { type: "tool", key: item.id, item };
  if (item.kind === "assistant") return { type: "note", key: item.id, item };
  if (item.kind === "thinking") return { type: "think", key: item.id, item };
  return { type: "notice", key: item.id, item };
}
const taskOf = (i) => "task" in i && i.task ? i.task : BOOT_TASK;
function groupTasks(items, running) {
  const out = [];
  let i = 0;
  const emit2 = (span) => {
    if (!span.some((x) => x.kind === "tool")) {
      for (const item of span) out.push({ type: "item", item });
      return;
    }
    const id = (span.find((x) => x.kind === "tool") ?? span[0]).id;
    out.push({ type: "group", id, task: taskOf(span[0]), rows: span.map(rowOf), live: false });
  };
  while (i < items.length) {
    if (isBoundary(items[i])) {
      out.push({ type: "item", item: items[i++] });
      continue;
    }
    const span = [];
    const key = taskOf(items[i]);
    while (i < items.length && !isBoundary(items[i]) && taskOf(items[i]) === key) span.push(items[i++]);
    emit2(span);
  }
  if (running) for (let n = out.length - 1; n >= 0; n--) {
    const s2 = out[n];
    if (s2.type === "group") {
      s2.live = true;
      break;
    }
    if (s2.type === "item" && isHardBreak(s2.item)) break;
  }
  return out;
}
const spanMs = (s2) => s2.type === "group" ? s2.rows.reduce((t, r) => r.type === "tool" ? t + (r.item.ms ?? 0) : t, 0) : 0;
function groupTurns(segs, running) {
  const blocks = [];
  let cur = [];
  let id = "";
  const flush = (live = false) => {
    if (!cur.length) {
      id = "";
      return;
    }
    const hasGroup = cur.some((s2) => s2.type === "group");
    let tail = null;
    let work = cur;
    if (hasGroup && !live) {
      const last2 = cur[cur.length - 1];
      if (last2.type === "item" && (last2.item.kind === "assistant" || last2.item.kind === "ask")) {
        tail = last2.item;
        work = cur.slice(0, -1);
      }
    }
    blocks.push({ type: "turn", id, ms: cur.reduce((t, s2) => t + spanMs(s2), 0), live: false, work, tail });
    cur = [];
    id = "";
  };
  for (const s2 of segs) {
    if (s2.type === "item" && s2.item.kind === "user") {
      flush();
      blocks.push(s2);
      continue;
    }
    if (!id) id = s2.type === "group" ? s2.id : s2.item.id;
    cur.push(s2);
  }
  flush(running);
  const last = blocks[blocks.length - 1];
  if (running && last && last.type === "turn") last.live = true;
  return blocks;
}
function lastUserIndex(items) {
  for (let k = items.length - 1; k >= 0; k--) if (items[k].kind === "user") return k;
  return -1;
}
function headUnchanged(prev, items, cut) {
  if (prev.cut !== cut) return false;
  for (let k = 0; k < cut; k++) if (prev.items[k] !== items[k]) return false;
  return true;
}
function groupHistory(items, running, prev) {
  const cut = Math.max(lastUserIndex(items), 0);
  const head = prev && headUnchanged(prev, items, cut) ? prev.head : groupTurns(groupTasks(items.slice(0, cut), false), false);
  const tail = groupTurns(groupTasks(items.slice(cut), running), running);
  return { items, cut, head, blocks: [...head, ...tail] };
}
function flowOf(work) {
  const out = [];
  for (const s2 of work) {
    if (s2.type === "group") {
      for (const row of s2.rows) out.push({ type: "row", row });
      continue;
    }
    if (s2.item.kind === "task") {
      if (s2.item.status === "done") {
        for (let n = out.length - 1; n >= 0; n--) {
          const e = out[n];
          if (e.type === "stage") {
            e.status = "done";
            break;
          }
        }
        continue;
      }
      out.push({ type: "stage", key: s2.item.id, text: s2.item.text, status: "running" });
      continue;
    }
    out.push({ type: "item", item: s2.item });
  }
  return out;
}
function formatDuration(ms) {
  if (en$1()) {
    if (ms < 1e3) return `${Math.round(ms)}ms`;
    const s22 = Math.round(ms / 1e3);
    return s22 < 60 ? `${s22}s` : `${Math.floor(s22 / 60)}m ${s22 % 60}s`;
  }
  if (ms < 1e3) return `${Math.round(ms)}ث`;
  const s2 = Math.round(ms / 1e3);
  return s2 < 60 ? `${s2}ث` : `${Math.floor(s2 / 60)}د ${s2 % 60}ث`;
}
const createStoreImpl = (createState) => {
  let state;
  const listeners2 = /* @__PURE__ */ new Set();
  const setState = (partial, replace) => {
    const nextState = typeof partial === "function" ? partial(state) : partial;
    if (!Object.is(nextState, state)) {
      const previousState = state;
      state = (replace != null ? replace : typeof nextState !== "object" || nextState === null) ? nextState : Object.assign({}, state, nextState);
      listeners2.forEach((listener) => listener(state, previousState));
    }
  };
  const getState = () => state;
  const getInitialState = () => initialState;
  const subscribe2 = (listener) => {
    listeners2.add(listener);
    return () => listeners2.delete(listener);
  };
  const api = { setState, getState, getInitialState, subscribe: subscribe2 };
  const initialState = state = createState(setState, getState, api);
  return api;
};
const createStore = ((createState) => createState ? createStoreImpl(createState) : createStoreImpl);
const identity = (arg) => arg;
function useStore$1(api, selector = identity) {
  const slice = React.useSyncExternalStore(
    api.subscribe,
    React.useCallback(() => selector(api.getState()), [api, selector]),
    React.useCallback(() => selector(api.getInitialState()), [api, selector])
  );
  React.useDebugValue(slice);
  return slice;
}
const createImpl = (createState) => {
  const api = createStore(createState);
  const useBoundStore = (selector) => useStore$1(api, selector);
  Object.assign(useBoundStore, api);
  return useBoundStore;
};
const create = ((createState) => createState ? createImpl(createState) : createImpl);
const MAX_IMAGES = 6;
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];
function base64Bytes(b64) {
  if (!b64) return 0;
  const padding = b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor(b64.length * 3 / 4) - padding);
}
function isBase64(s2) {
  return /^[A-Za-z0-9+/]*={0,2}$/.test(s2) && s2.length % 4 === 0;
}
function validateImages(list) {
  if (!list.length) return { ok: [] };
  if (list.length > MAX_IMAGES) return { ok: [], error: `الحد الأقصى ${MAX_IMAGES} صور في الرسالة الواحدة.` };
  const out = [];
  for (const a2 of list) {
    if (!ALLOWED_IMAGE_TYPES.includes(a2.mediaType))
      return { ok: [], error: `نوع غير مدعوم: ${a2.mediaType}. المدعوم: PNG و JPEG و WebP و GIF.` };
    if (!a2.data || !isBase64(a2.data)) return { ok: [], error: "بيانات الصورة تالفة (base64 غير صالح)." };
    const bytes = base64Bytes(a2.data);
    if (bytes > MAX_IMAGE_BYTES) return { ok: [], error: `صورة أضخ من الحد (${(bytes / 1048576).toFixed(1)}MB > 4MB).` };
    out.push({ mediaType: a2.mediaType, data: a2.data });
  }
  return { ok: out };
}
let logId = 0;
const entry = (e) => ({ id: ++logId, ts: Date.now(), ...e });
const uid = () => Math.random().toString(36).slice(2, 9);
let bootPromise = null;
let toastTimer = null;
const lastSeqBySession = /* @__PURE__ */ new Map();
const en = () => {
  const s2 = useStore.getState().settings?.language;
  if (s2 === "ar" || s2 === "en") return s2 === "en";
  return isEnglish();
};
function shouldApply(e, lastSeqForSession) {
  if (typeof e.__seq !== "number") return true;
  return e.__seq > (lastSeqForSession ?? -Infinity);
}
let curTask;
let curTaskText = "";
function finalizeStreaming(items) {
  let hit = false;
  const out = [];
  for (const it of items) {
    if ((it.kind === "thinking" || it.kind === "assistant") && it.streaming) {
      hit = true;
      if (it.text.trim()) out.push({ ...it, streaming: false });
      continue;
    }
    out.push(it);
  }
  return hit ? out : items;
}
const useStore = create((set, get) => ({
  ready: false,
  providers: [],
  settings: null,
  defaultPrompts: { studioPrompt: "", agentPrompt: "", workspaceRoot: "" },
  skills: [],
  activeSkill: null,
  settingsTab: "providers",
  projects: [],
  integrations: [],
  sessionId: null,
  project: null,
  items: [],
  plan: [],
  phase: "idle",
  phaseLabel: "",
  running: false,
  needsResume: false,
  usage: null,
  preview: { url: "", title: "", loading: false, device: "desktop", open: false, errors: 0, boundsEpoch: 0 },
  computer: {
    status: "idle",
    thought: "",
    stats: { clicks: 0, chars: 0, screenshots: 0, steps: 0, elapsedMs: 0 },
    plan: [],
    lastAction: null,
    lastActions: [],
    cursor: { x: 640, y: 360, nx: 0.5, ny: 0.5 },
    screenWidth: 1280,
    screenHeight: 720,
    logicalWidth: 1280,
    logicalHeight: 720,
    activeWindowTitle: "",
    activeWindowProcess: "",
    studioMinimized: false,
    stuck: null
  },
  tab: "preview",
  overlay: null,
  log: [],
  toast: null,
  treeRev: 0,
  selectedFile: null,
  chatW: 500,
  sessions: [],
  mode: "studio",
  studioSessionId: null,
  agentSessionId: null,
  bind() {
    const nt = window.nt;
    const offs = [
      nt.on("agent:event", (e) => get().handle(e)),
      nt.on("preview:state", (p) => set({ preview: p })),
      nt.on(
        "computer:state",
        (c) => set((prev) => ({
          computer: {
            ...prev.computer,
            ...c
          }
        }))
      ),
      nt.on("ui:focus", (t) => {
        if (t === "preview") set({ tab: "preview" });
      }),
      nt.on("providers:changed", () => void get().refreshProviders()),
      nt.on("skills:changed", () => void get().refreshSkills()),
      nt.on("integrations:changed", (list) => set({ integrations: list })),
      nt.on("fs:changed", () => get().bumpTreeRev())
    ];
    void get().refreshSessions().catch(() => get().notify(en() ? "Failed to load chat history" : "تعذّر تحميل سجل المحادثات", "error"));
    let off = false;
    return () => {
      if (off) return;
      off = true;
      for (const f of offs) f();
    };
  },
  async bootstrap() {
    if (bootPromise) return bootPromise;
    bootPromise = (async () => {
      const nt = window.nt;
      const [providers, settings, defaultPrompts, skills] = await Promise.all([
        nt.providers.list(),
        nt.settings.get(),
        nt.settings.defaults().catch(() => ({ studioPrompt: "", agentPrompt: "", workspaceRoot: "" })),
        nt.skills.list().catch(() => [])
      ]);
      set({ providers, settings, defaultPrompts, skills });
      set({ integrations: await nt.integrations.list().catch(() => []) });
      set({ preview: await nt.preview.state() });
      if (nt.computer) {
        try {
          set({ computer: await nt.computer.state() });
        } catch {
        }
      }
      await get().refreshProjects();
      await get().refreshSessions();
      await get().newSession();
      set({ ready: true });
    })();
    try {
      await bootPromise;
    } catch (e) {
      bootPromise = null;
      throw e;
    }
  },
  async refreshProviders() {
    set({ providers: await window.nt.providers.list(), settings: await window.nt.settings.get() });
  },
  async refreshProjects() {
    set({ projects: await window.nt.projects.list() });
  },
  async refreshIntegrations() {
    set({ integrations: await window.nt.integrations.list() });
  },
  async connectIntegration(id) {
    set({ integrations: await window.nt.integrations.connect(id) });
  },
  async submitIntegrationToken(id, token) {
    set({ integrations: await window.nt.integrations.submitToken(id, token) });
  },
  async submitIntegrationClient(id, clientId, clientSecret) {
    set({ integrations: await window.nt.integrations.submitClient(id, clientId, clientSecret) });
  },
  async cancelIntegration(id) {
    set({ integrations: await window.nt.integrations.cancel(id) });
  },
  async disconnectIntegration(id) {
    set({ integrations: await window.nt.integrations.disconnect(id) });
  },
  async refreshIntegration(id) {
    set({ integrations: await window.nt.integrations.refresh(id) });
  },
  async refreshSessions() {
    set({ sessions: await window.nt.sessions.list() });
  },
  async refreshSkills() {
    const skills = await window.nt.skills.list();
    const cur = get().activeSkill;
    set({
      skills,
      activeSkill: cur ? skills.find((s2) => s2.id === cur.id) ?? null : null
    });
  },
  async saveSkill(input) {
    const saved = await window.nt.skills.save(input);
    await get().refreshSkills();
    return saved;
  },
  async removeSkill(id) {
    await window.nt.skills.remove(id);
    await get().refreshSkills();
  },
  async importSkills() {
    const res = await window.nt.skills.import();
    if (res.imported.length) await get().refreshSkills();
    return res;
  },
  setActiveSkill(s2) {
    set({ activeSkill: s2 });
  },
  openSettingsTab(tab) {
    set({ settingsTab: tab, overlay: "settings" });
  },
  async setSettings(p) {
    set({ settings: await window.nt.settings.set(p) });
  },
  applyLoaded(l) {
    const doingIdx = (l.plan ?? []).findIndex((x) => x.status === "doing");
    curTask = doingIdx >= 0 ? `t${doingIdx}` : void 0;
    curTaskText = doingIdx >= 0 ? l.plan[doingIdx].text : "";
    lastSeqBySession.set(l.session.id, -Infinity);
    const slot = l.session.mode === "agent" ? { agentSessionId: l.session.id } : { studioSessionId: l.session.id };
    set({
      sessionId: l.session.id,
      project: l.project,
      items: l.items,
      plan: l.plan,
      running: l.session.running,
      needsResume: l.needsResume,
      phase: "idle",
      phaseLabel: "",
      usage: null,
      selectedFile: null,
      log: [],
      ...slot
    });
  },
  async setMode(m2) {
    if (get().mode === m2) return;
    if (get().running || get().sessions.some((x) => x.running)) {
      get().notify(en() ? "Stop the running task first, then switch mode" : "أوقف العمل الجاري أولاً ثم بدّل الوضع", "warn");
      return;
    }
    const from = get().mode;
    const curId = get().sessionId;
    set({ mode: m2, ...from === "agent" ? { agentSessionId: curId } : { studioSessionId: curId } });
    const slotId = m2 === "agent" ? get().agentSessionId : get().studioSessionId;
    let l = null;
    if (slotId) {
      try {
        l = await window.nt.sessions.load(slotId);
      } catch {
        l = null;
      }
    }
    get().applyLoaded(l ?? await window.nt.sessions.openLatest(m2));
  },
  async newSession() {
    if (get().running || get().sessions.some((x) => x.running)) {
      get().notify(en() ? "Stop the running task first, then start a new chat" : "أوقف العمل الجاري أولاً ثم ابدأ محادثة جديدة", "warn");
      return;
    }
    const l = await window.nt.sessions.create(get().mode);
    get().applyLoaded(l);
    set({ overlay: null });
  },
  async openProject(id) {
    if (get().running || get().sessions.some((x) => x.running)) {
      get().notify(en() ? "Stop the running task first, then switch project" : "أوقف العمل الجاري أولاً ثم بدّل المشروع", "warn");
      return;
    }
    const l = await window.nt.projects.open(id, get().sessionId);
    get().applyLoaded(l);
    set({ overlay: null });
  },
  async loadSession(id) {
    if (get().running || get().sessions.some((x) => x.running)) {
      get().notify(en() ? "Stop the running task first, then switch session" : "أوقف العمل الجاري أولاً ثم بدّل الجلسة", "warn");
      return;
    }
    const l = await window.nt.sessions.load(id);
    get().applyLoaded(l);
    if ((l.session.mode ?? "studio") !== get().mode) set({ mode: l.session.mode ?? "studio" });
  },
  async deleteAllChats() {
    const removed = await window.nt.sessions.deleteAll();
    await get().refreshSessions();
    if (removed > 0 && !get().sessions.some((s2) => s2.id === get().sessionId)) {
      const running = get().sessions.find((s2) => s2.running);
      if (running) get().applyLoaded(await window.nt.sessions.load(running.id));
      else await get().newSession();
    }
    return removed;
  },
  currentModel() {
    return get().settings?.defaultModel ?? null;
  },
  async openNewChatFor(projectId) {
    if (get().running || get().sessions.some((x) => x.running)) {
      get().notify(en() ? "Stop the running task first, then start a new chat" : "أوقف العمل الجاري أولاً ثم ابدأ محادثة جديدة", "warn");
      return;
    }
    const l = await window.nt.sessions.createForProject(projectId);
    get().applyLoaded(l);
    set({ overlay: null });
  },
  async newChatForProject() {
    const { project } = get();
    if (!project) {
      get().notify(en() ? "Open a project first" : "افتح مشروعاً أولاً", "warn");
      return;
    }
    await get().openNewChatFor(project.id);
    get().notify(en() ? "New chat on the same project" : "شات جديد على نفس المشروع", "info");
  },
  async closePreview() {
    await window.nt.preview.close();
    set({ preview: { ...get().preview, open: false } });
  },
  async computerControl(action) {
    try {
      const next = await window.nt.computer.control(action, get().sessionId ?? void 0);
      set({ computer: next });
      if (action === "takeover") {
        get().notify(en() ? "✋ Take over the machine yourself — mouse and keyboard are yours" : "✋ تعامل مع الجهاز بنفسك — الماوس والكيبورد بين يديك", "info");
      } else if (action === "return") {
        get().notify(en() ? "🤖 Control returned to the agent — it is reviewing the screen and continuing" : "🤖 أُعيد التحكم للإيجنت — يقيّم الشاشة الآن ويكمل المهمة", "info");
      } else if (action === "pause") {
        get().notify(en() ? "⏸ Agent paused" : "⏸ أُوقف الإيجنت مؤقتاً", "info");
      } else if (action === "resume") {
        get().notify(en() ? "▶ Agent resumed" : "▶ استؤنف عمل الإيجنت", "info");
      } else if (action === "stop") {
        set({ running: false, phase: "idle", phaseLabel: "" });
        get().notify(en() ? "⏹ Agent stopped immediately" : "⏹ أُوقف الإيجنت فوراً", "warn");
      }
    } catch (e) {
      get().notify(en() ? `Failed to run command: ${e instanceof Error ? e.message : String(e)}` : `تعذّر تنفيذ الأمر: ${e instanceof Error ? e.message : String(e)}`, "error");
    }
  },
  async send(text, images) {
    const { sessionId, running } = get();
    if (!sessionId) return false;
    const safe = validateImages(images ?? []);
    if (safe.error) {
      get().notify(safe.error, "warn");
      return false;
    }
    const body = text.trim();
    if (!body && !safe.ok.length) return false;
    const id = uid();
    set((s2) => ({
      items: [...s2.items, { kind: "user", id, text: body, images: safe.ok.map((im) => `data:${im.mediaType};base64,${im.data}`), at: Date.now() }],
      running: true,
      needsResume: false
    }));
    try {
      await window.nt.agent.send(sessionId, body, get().currentModel() ?? void 0, safe.ok.length ? safe.ok : void 0);
    } catch (e) {
      set((s2) => ({
        items: s2.items.filter((i) => i.id !== id),
        running,
        ...running ? {} : { phase: "idle", phaseLabel: "" }
      }));
      get().notify(en() ? `Failed to start work: ${e.message}` : `تعذّر بدء العمل: ${e.message}`, "error");
      return false;
    }
    if (!running) set({ phase: "thinking" });
    return true;
  },
  async regenerate() {
    const { sessionId, items, mode } = get();
    if (!sessionId) return;
    if (mode === "agent") {
      get().notify(en() ? "Regenerate is available in Studio mode only" : "إعادة التوليد متاحة في وضع Studio فقط", "warn");
      return;
    }
    if (get().running) {
      get().notify(en() ? "Stop the running task first" : "أوقف العمل الجاري أولاً", "warn");
      return;
    }
    let idx = -1;
    for (let k = items.length - 1; k >= 0; k--) if (items[k].kind === "user") {
      idx = k;
      break;
    }
    if (idx < 0) {
      get().notify(en() ? "No previous request to regenerate" : "لا يوجد طلب سابق لإعادة توليده", "warn");
      return;
    }
    set({ items: items.slice(0, idx + 1), running: true, needsResume: false, phase: "thinking" });
    try {
      await window.nt.agent.regenerate(sessionId, get().currentModel() ?? void 0);
    } catch (e) {
      set({ running: false, phase: "idle", phaseLabel: "" });
      get().notify(en() ? `Failed to regenerate: ${e.message}` : `تعذّرت إعادة التوليد: ${e.message}`, "error");
    }
  },
  async stop() {
    const st = get();
    const target = st.running ? st.sessionId : st.sessions.find((x) => x.running)?.id ?? st.sessionId;
    if (!target) return;
    const stopsCurrent = target === st.sessionId;
    set({ phase: "stopping", phaseLabel: en() ? "Stopping the agent…" : "جارٍ إيقاف الوكيل…" });
    try {
      await window.nt.agent.stop(target);
    } catch (e) {
      get().notify(en() ? `Failed to stop work: ${e instanceof Error ? e.message : String(e)}` : `تعذّر إيقاف العمل: ${e instanceof Error ? e.message : String(e)}`, "error");
    }
    if (!stopsCurrent) set({ phase: "idle", phaseLabel: "" });
    void get().refreshSessions().catch(() => {
    });
  },
  async resume() {
    const id = get().sessionId;
    if (!id) return;
    if (get().running) return;
    set({ running: true, needsResume: false, phase: "thinking" });
    try {
      await window.nt.agent.resume(id, get().currentModel() ?? void 0);
    } catch (e) {
      set({ running: false, needsResume: true, phase: "idle" });
      get().notify(en() ? `Failed to resume work: ${e instanceof Error ? e.message : String(e)}` : `تعذّر استئناف العمل: ${e instanceof Error ? e.message : String(e)}`, "error");
    }
  },
  async answer(askId, value) {
    const item = get().items.find((i) => i.kind === "ask" && i.id === askId);
    if (!item || item.kind !== "ask" || item.answered !== void 0) return;
    set((s2) => ({ items: s2.items.map((i) => i.kind === "ask" && i.id === askId ? { ...i, answered: value } : i) }));
    try {
      await window.nt.agent.answer(askId, value);
    } catch (e) {
      set((s2) => ({ items: s2.items.map((i) => i.kind === "ask" && i.id === askId ? { ...i, answered: void 0 } : i) }));
      get().notify(en() ? `Failed to send answer: ${e instanceof Error ? e.message : String(e)}` : `تعذّر إرسال الإجابة: ${e instanceof Error ? e.message : String(e)}`, "error");
    }
  },
  setTab: (tab) => set({ tab }),
  focusTab(tab) {
    get().setTab(tab);
    if (tab === "preview") set((s2) => ({ preview: { ...s2.preview, open: true } }));
  },
  openFileInStage(path) {
    set({ selectedFile: path, tab: "code" });
  },
  setChatWidth: (w) => set({ chatW: w }),
  setOverlay: (overlay) => set({ overlay }),
  bumpTreeRev: () => set((s2) => ({ treeRev: s2.treeRev + 1 })),
  notify(text, level = "info") {
    if (toastTimer) {
      clearTimeout(toastTimer);
      toastTimer = null;
    }
    set({ toast: { text, level } });
    toastTimer = setTimeout(() => {
      toastTimer = null;
      set((s2) => s2.toast?.text === text ? { toast: null } : {});
    }, 4500);
  },
  handle(e) {
    if (e.sessionId !== get().sessionId) {
      if (e.t === "run_end") void get().refreshSessions().catch(() => {
      });
      return;
    }
    const last = lastSeqBySession.get(e.sessionId);
    if (!shouldApply(e, last)) return;
    if (typeof e.__seq === "number") lastSeqBySession.set(e.sessionId, e.__seq);
    switch (e.t) {
      case "status":
        set({ phase: e.phase, phaseLabel: e.label ?? "" });
        break;
      case "text_delta":
        set((s2) => {
          const last2 = s2.items[s2.items.length - 1];
          if (last2?.kind === "assistant" && last2.streaming) return { items: [...s2.items.slice(0, -1), { ...last2, text: last2.text + e.text }] };
          const items = finalizeStreaming(s2.items);
          return { items: [...items, { kind: "assistant", id: uid(), text: e.text, streaming: true, task: curTask, taskText: curTaskText }] };
        });
        break;
      case "thinking_start":
        set((s2) => ({ items: [...finalizeStreaming(s2.items), { kind: "thinking", id: e.id, text: "", streaming: true, task: curTask, taskText: curTaskText }] }));
        break;
      case "thinking_delta":
        set((s2) => {
          const idx = s2.items.findIndex((i) => i.kind === "thinking" && i.streaming && i.id === e.id);
          if (idx < 0) return {};
          const items = [...s2.items];
          const cur = items[idx];
          items[idx] = { ...cur, text: cur.text + e.text };
          return { items };
        });
        break;
      case "thinking_reset":
        set((s2) => s2.items.some((i) => i.kind === "thinking" && i.streaming) ? { items: s2.items.filter((i) => !(i.kind === "thinking" && i.streaming)) } : {});
        break;
      case "text_reset":
        set((s2) => {
          const items = s2.items.some((i) => i.kind === "tool" && i.pending) ? s2.items.filter((i) => !(i.kind === "tool" && i.pending)) : s2.items;
          const last2 = items[items.length - 1];
          if (last2?.kind === "assistant" && last2.streaming) return { items: items.slice(0, -1) };
          return items === s2.items ? {} : { items };
        });
        break;
      case "assistant_done":
        set((s2) => ({ items: finalizeStreaming(s2.items) }));
        break;
      case "tool_pending":
        set((s2) => {
          if (s2.items.some((i) => i.id === e.callId)) return {};
          const items = finalizeStreaming(s2.items);
          return { items: [...items, { kind: "tool", id: e.callId, name: e.name, input: void 0, status: "running", pending: true, task: curTask, taskText: curTaskText }] };
        });
        break;
      case "tool_start":
        set((s2) => {
          const found = s2.items.find((i) => i.kind === "tool" && i.id === e.callId);
          if (found?.pending) return { items: s2.items.map((i) => i === found ? { ...found, name: e.name, input: e.input, pending: false } : i), phase: "acting" };
          if (found) return { phase: "acting" };
          const items = finalizeStreaming(s2.items);
          return { items: [...items, { kind: "tool", id: e.callId, name: e.name, input: e.input, status: "running", task: curTask, taskText: curTaskText }], phase: "acting" };
        });
        break;
      case "tool_progress":
        set((s2) => ({
          items: s2.items.map((i) => i.kind === "tool" && i.id === e.callId ? { ...i, output: e.output } : i)
        }));
        break;
      case "tool_end":
        set((s2) => {
          const found = s2.items.find((i) => i.kind === "tool" && i.id === e.callId);
          const rawIn = found?.input ?? {};
          const arg = String(rawIn.path ?? rawIn.command ?? rawIn.pattern ?? rawIn.query ?? rawIn.target ?? rawIn.url ?? rawIn.text ?? rawIn.slug ?? "").slice(0, 80);
          return {
            items: s2.items.map((i) => i.kind === "tool" && i.id === e.callId ? { ...i, status: e.ok ? "ok" : "error", output: e.output, ms: e.ms, image: e.image, diff: e.diff } : i),
            log: [...s2.log, entry({ kind: "tool", text: found?.name ?? "tool", arg, ok: e.ok, ms: e.ms })].slice(-400)
          };
        });
        break;
      case "project_bound":
        set({ project: e.project });
        void get().refreshProjects();
        break;
      case "ask":
        set((s2) => ({ items: [...s2.items, { kind: "ask", id: e.askId, question: e.question, options: e.options }] }));
        break;
      case "plan": {
        const doingIdx = e.items.findIndex((x) => x.status === "doing");
        const nextKey = doingIdx >= 0 ? `t${doingIdx}` : curTask;
        const nextText = doingIdx >= 0 ? e.items[doingIdx].text : curTaskText;
        const marks = [];
        if (curTask && nextKey !== curTask) {
          marks.push({ kind: "task", id: uid(), text: curTaskText, status: "done" });
          if (nextText) marks.push({ kind: "task", id: uid(), text: nextText, status: "start" });
        }
        curTask = nextKey;
        curTaskText = nextText;
        set((s2) => ({ plan: e.items, items: marks.length ? [...s2.items, ...marks] : s2.items }));
        break;
      }
      case "notice":
        set((s2) => ({
          items: [...s2.items, { kind: "notice", id: uid(), level: e.level, text: e.text, task: curTask, taskText: curTaskText }],
          log: [...s2.log, entry({ kind: "notice", text: e.text, level: e.level })].slice(-400)
        }));
        break;
      case "usage":
        set({ usage: { tokens: e.contextTokens, window: e.contextWindow, step: e.step, cost: e.cost ?? get().usage?.cost } });
        break;
      case "run_end":
        set((s2) => {
          const items = finalizeStreaming(s2.items);
          return { items, running: false, phase: "idle", phaseLabel: "", needsResume: e.reason !== "done" && e.reason !== "stopped" };
        });
        void get().refreshProjects();
        void get().refreshSessions().catch(() => {
        });
        break;
    }
  }
}));
const Ctx$1 = reactExports.createContext({ lang: "ar", setLang: () => {
} });
function readInitial() {
  return storedLang();
}
function LangProvider({ children }) {
  const settingsLang = useStore((s2) => s2.settings?.language);
  const [local, setLocal] = reactExports.useState(readInitial);
  const lang = settingsLang ?? local;
  reactExports.useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
    try {
      localStorage.setItem(LANG_KEY, lang);
    } catch {
    }
  }, [lang]);
  const setLang = reactExports.useCallback((l) => {
    setLocal(l);
    void useStore.getState().setSettings({ language: l }).catch(() => {
    });
  }, []);
  const value = reactExports.useMemo(() => ({ lang, setLang }), [lang, setLang]);
  return /* @__PURE__ */ jsxRuntimeExports.jsx(Ctx$1.Provider, { value, children });
}
function useLang() {
  const v = reactExports.useContext(Ctx$1);
  return { lang: v.lang, setLang: v.setLang, ar: v.lang === "ar" };
}
function L(lang, ar, en2) {
  return lang === "ar" ? ar : en2;
}
function ModelPicker() {
  const { lang } = useLang();
  const providers = useStore((s2) => s2.providers);
  const settings = useStore((s2) => s2.settings);
  const setSettings = useStore((s2) => s2.setSettings);
  const [open, setOpen] = reactExports.useState(false);
  const [q, setQ] = reactExports.useState("");
  const [act, setAct] = reactExports.useState(-1);
  const ref = reactExports.useRef(null);
  const btn = reactExports.useRef(null);
  const filter = reactExports.useRef(null);
  const cur = settings?.defaultModel;
  const flat = reactExports.useMemo(() => providers.flatMap((pr) => pr.models.map((m2) => ({ providerId: pr.id, modelId: m2.id }))), [providers]);
  const many = providers.some((pr) => pr.models.length > 12);
  const groups = reactExports.useMemo(() => {
    const t = q.trim().toLowerCase();
    let i = 0;
    return providers.map((pr) => ({
      id: pr.id,
      name: pr.name,
      models: pr.models.filter((m2) => !t || m2.id.toLowerCase().includes(t) || pr.name.toLowerCase().includes(t)).map((m2) => ({ id: m2.id, k: i++ }))
    })).filter((g) => g.models.length > 0);
  }, [providers, q]);
  const shown = reactExports.useMemo(() => groups.flatMap((g) => g.models.map((m2) => ({ providerId: g.id, modelId: m2.id }))), [groups]);
  const activeId = open && act >= 0 && act < shown.length ? `mp-opt-${act}` : void 0;
  reactExports.useEffect(() => {
    const f = (e) => !ref.current?.contains(e.target) && setOpen(false);
    window.addEventListener("mousedown", f);
    return () => window.removeEventListener("mousedown", f);
  }, []);
  reactExports.useEffect(() => {
    if (open && many) filter.current?.focus();
  }, [open, many]);
  reactExports.useEffect(() => {
    if (!open || act < 0) return;
    ref.current?.querySelector(`[data-i="${act}"]`)?.scrollIntoView({ block: "nearest" });
  }, [open, act]);
  const openList = () => {
    setQ("");
    setOpen(true);
    setAct(Math.max(0, flat.findIndex((m2) => cur?.providerId === m2.providerId && cur.modelId === m2.modelId)));
  };
  const close = () => {
    setOpen(false);
    setQ("");
    setAct(-1);
  };
  const pick = (providerId, modelId) => {
    void setSettings({ defaultModel: { providerId, modelId } });
    close();
    btn.current?.focus();
  };
  const onKey = (e) => {
    if (!open) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        openList();
      }
      return;
    }
    const n = shown.length;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (n) setAct((a2) => (a2 + 1) % n);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (n) setAct((a2) => (a2 - 1 + n) % n);
    } else if (e.key === "Home") {
      e.preventDefault();
      setAct(0);
    } else if (e.key === "End") {
      e.preventDefault();
      setAct(Math.max(0, n - 1));
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      const m2 = shown[act];
      if (m2) pick(m2.providerId, m2.modelId);
    } else if (e.key === "Escape") {
      e.preventDefault();
      close();
    } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (document.activeElement === filter.current) return;
      e.preventDefault();
      if (many) {
        setQ((v) => v + e.key);
        filter.current?.focus();
      } else {
        const i = shown.findIndex((m2) => m2.modelId.toLowerCase().startsWith(e.key.toLowerCase()));
        if (i >= 0) setAct(i);
      }
    }
  };
  return /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { ref, className: "no-drag relative", children: [
    /* @__PURE__ */ jsxRuntimeExports.jsxs(
      "button",
      {
        ref: btn,
        className: "model-pill",
        onClick: () => open ? close() : openList(),
        "aria-haspopup": "listbox",
        "aria-expanded": open,
        "aria-activedescendant": activeId,
        "aria-label": cur ? lang === "ar" ? `النموذج: ${cur.modelId}` : `Model: ${cur.modelId}` : lang === "ar" ? "اختر نموذجاً" : "Choose a model",
        title: cur ? lang === "ar" ? `النموذج الحالي: ${cur.modelId}` : `Current model: ${cur.modelId}` : lang === "ar" ? "اختر نموذجاً" : "Choose a model",
        onKeyDown: onKey,
        children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx(Sparkles, { size: 12, className: "shrink-0 text-brass-hi" }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "mono max-w-[150px] truncate t-xs", children: cur ? cur.modelId : lang === "ar" ? "اختر نموذجاً" : "Choose a model" }),
          /* @__PURE__ */ jsxRuntimeExports.jsx(ChevronDown, { size: 12, className: `shrink-0 text-faint transition ${open ? "rotate-180" : ""}` })
        ]
      }
    ),
    open && /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "pop rise absolute end-0 top-full z-50 mt-[var(--sp-2)] w-80 r-4", children: [
      many && /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "border-b border-hair p-1.5", children: /* @__PURE__ */ jsxRuntimeExports.jsx(
        "input",
        {
          ref: filter,
          value: q,
          onChange: (e) => {
            setQ(e.target.value);
            setAct(0);
          },
          onKeyDown: onKey,
          placeholder: lang === "ar" ? "تصفية النماذج…" : "Filter models…",
          "aria-label": lang === "ar" ? "تصفية النماذج" : "Filter models",
          "aria-controls": "mp-list",
          "aria-activedescendant": activeId,
          className: "field t-xs"
        }
      ) }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { id: "mp-list", role: "listbox", "aria-label": lang === "ar" ? "النماذج المتاحة" : "Available models", className: "max-h-72 overflow-auto p-1.5", children: [
        groups.length === 0 && /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "px-2.5 py-4 text-center t-xs text-faint", children: lang === "ar" ? "لا نموذج مطابق" : "No matching model" }),
        groups.map((g) => /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { role: "group", "aria-label": g.name, children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "px-2.5 pb-1 pt-2 t-2xs text-faint", children: g.name }),
          g.models.map((m2) => {
            const on = cur?.providerId === g.id && cur.modelId === m2.id;
            return /* @__PURE__ */ jsxRuntimeExports.jsx(
              "button",
              {
                id: `mp-opt-${m2.k}`,
                "data-i": m2.k,
                role: "option",
                "aria-selected": on,
                "data-active": m2.k === act,
                "data-on": on,
                onMouseEnter: () => setAct(m2.k),
                onClick: () => pick(g.id, m2.id),
                className: "mono menu-item flex w-full items-center r-2 px-2.5 py-1.5 text-start t-xs",
                children: /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "truncate", children: m2.id })
              },
              m2.id
            );
          })
        ] }, g.id))
      ] })
    ] })
  ] });
}
const PAD = 8;
const WIDTH = 320;
const MIN = 160;
function popStyle(el, width = WIDTH) {
  if (!el) return {};
  const r = el.getBoundingClientRect();
  const host = el.closest(".chat-column")?.getBoundingClientRect();
  const low = Math.max(PAD, (host?.left ?? 0) + PAD);
  const high = Math.min(window.innerWidth - PAD, (host?.right ?? window.innerWidth) - PAD);
  const w = Math.max(MIN, Math.min(width, high - low));
  const top = r.bottom + 6;
  return {
    position: "fixed",
    left: Math.min(Math.max(low, r.right - w), Math.max(low, high - w)),
    top,
    width: w,
    maxHeight: Math.max(96, window.innerHeight - top - PAD),
    overflowY: "auto"
  };
}
let held = 0;
const listeners$2 = /* @__PURE__ */ new Set();
const emit$2 = () => {
  for (const l of listeners$2) l();
};
const subscribe$2 = (l) => {
  listeners$2.add(l);
  return () => {
    listeners$2.delete(l);
  };
};
function useOverlayHold(active = true) {
  reactExports.useEffect(() => {
    if (!active) return;
    held++;
    emit$2();
    return () => {
      held--;
      emit$2();
    };
  }, [active]);
}
function useOverlayOpen() {
  return reactExports.useSyncExternalStore(subscribe$2, () => held > 0);
}
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
function trapDialogFocus(panel, e) {
  if (!panel) return;
  const items = Array.from(panel.querySelectorAll(FOCUSABLE));
  if (!items.length) return;
  const first = items[0];
  const last = items[items.length - 1];
  const active = document.activeElement;
  const inside = active instanceof Node && panel.contains(active);
  if (e.shiftKey) {
    if (!inside || active === first) {
      e.preventDefault();
      last.focus();
    }
  } else if (!inside || active === last) {
    e.preventDefault();
    first.focus();
  }
}
const pending = [];
const listeners$1 = /* @__PURE__ */ new Set();
let seq = 0;
const emit$1 = () => {
  for (const l of listeners$1) l();
};
const subscribe$1 = (l) => {
  listeners$1.add(l);
  return () => {
    listeners$1.delete(l);
  };
};
const current$1 = () => pending[0] ?? null;
function answer$1(v) {
  const e = pending.shift();
  if (!e) return;
  emit$1();
  e.resolve(v);
}
function confirmAction(req) {
  return new Promise((resolve) => {
    pending.push({ ...req, id: ++seq, resolve });
    emit$1();
  });
}
function isConfirmOpen() {
  return pending.length > 0;
}
function ConfirmDialogHost() {
  const entry2 = reactExports.useSyncExternalStore(subscribe$1, current$1, current$1);
  if (!entry2) return null;
  return /* @__PURE__ */ jsxRuntimeExports.jsx(ConfirmPanel, { entry: entry2 }, entry2.id);
}
function ConfirmPanel({ entry: entry2 }) {
  const { lang } = useLang();
  const titleId = reactExports.useId();
  const descId = reactExports.useId();
  const panel = reactExports.useRef(null);
  const cancel = reactExports.useRef(null);
  const danger = entry2.tone !== "brass";
  useOverlayHold();
  reactExports.useEffect(() => {
    const restore = document.activeElement;
    cancel.current?.focus({ preventScroll: true });
    const k = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        answer$1(false);
      } else if (e.key === "Tab") trapDialogFocus(panel.current, e);
    };
    window.addEventListener("keydown", k);
    return () => {
      window.removeEventListener("keydown", k);
      if (restore && document.contains(restore)) restore.focus({ preventScroll: true });
    };
  }, [entry2]);
  return /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "fixed inset-0 z-[60] grid place-items-center bg-black/50 p-6 backdrop-blur-md", onMouseDown: (e) => e.target === e.currentTarget && answer$1(false), children: /* @__PURE__ */ jsxRuntimeExports.jsxs(
    "div",
    {
      ref: panel,
      role: "dialog",
      "aria-modal": "true",
      "aria-labelledby": titleId,
      "aria-describedby": descId,
      tabIndex: -1,
      className: "pop rise r-5 w-full max-w-[420px] p-5",
      children: [
        /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "flex items-start gap-3", children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: `mt-0.5 grid size-9 shrink-0 place-items-center r-3 border ${danger ? "border-coral/40 bg-coral/10 text-coral" : "border-brass/40 bg-brass/10 text-brass-hi"}`, children: /* @__PURE__ */ jsxRuntimeExports.jsx(TriangleAlert, { size: 17 }) }),
          /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "min-w-0 flex-1", children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx("h2", { id: titleId, className: "font-display t-lg font-bold", children: entry2.title }),
            /* @__PURE__ */ jsxRuntimeExports.jsx("p", { id: descId, className: "t-sm mt-1 whitespace-pre-line text-mute", children: entry2.message })
          ] }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("button", { className: "icon-btn -me-1 -mt-1 shrink-0", onClick: () => answer$1(false), "aria-label": lang === "ar" ? "إغلاق" : "Close", children: /* @__PURE__ */ jsxRuntimeExports.jsx(X, { size: 16 }) })
        ] }),
        /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "mt-4 flex justify-end gap-2", children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx("button", { ref: cancel, className: "btn btn-ghost", onClick: () => answer$1(false), children: lang === "ar" ? "إلغاء" : "Cancel" }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("button", { className: `btn ${danger ? "btn-danger" : "btn-brass"}`, onClick: () => answer$1(true), children: entry2.confirmLabel })
        ] })
      ]
    }
  ) });
}
const PERMISSION_OPTIONS = [
  {
    id: "ask",
    label: "الأدوات الافتراضية",
    labelEn: "Default tools",
    short: "افتراضي",
    shortEn: "Default",
    hint: "تنفّذ القراءة والبحث والكتابة والماوس تلقائياً، وتسألك قبل الحذف وأوامر النظام والملفات الحساسة والنشر.",
    hintEn: "Reads, search, writing and mouse run automatically; asks before deletion, system commands, sensitive files and publishing.",
    icon: ShieldCheck
  },
  {
    id: "full",
    label: "الوصول الكامل",
    labelEn: "Full access",
    short: "وصول كامل",
    shortEn: "Full access",
    hint: "ينفّذ كل شيء تلقائياً، ويطلب تأكيدك فقط للحساس جداً: الحذف، أوامر النظام المدمرة، المفاتيح والأسرار، والنشر العام.",
    hintEn: "Runs everything automatically, asking only for the highly sensitive: deletion, destructive system commands, keys and secrets, and public publishing.",
    icon: ShieldOff
  }
];
function pickPermissionText(o, lang) {
  return lang === "ar" ? { label: o.label, short: o.short, hint: o.hint } : { label: o.labelEn, short: o.shortEn, hint: o.hintEn };
}
function currentLang() {
  const s2 = useStore.getState().settings?.language;
  if (s2 === "ar" || s2 === "en") return s2;
  return storedLang();
}
const WARNED_KEY = "nt.fullAccessWarned";
async function applyPermissionMode(mode) {
  if ((useStore.getState().settings?.permissionMode ?? "ask") === mode) return true;
  const lang = currentLang();
  if (mode === "full" && !localStorage.getItem(WARNED_KEY)) {
    const ok = await confirmAction({
      title: lang === "ar" ? "تفعيل الوصول الكامل" : "Enable full access",
      message: lang === "ar" ? "سينفّذ النموذج كل إجراء مباشرة بلا موافقتك، عدا الحساس جداً (حذف الملفات، أوامر النظام المدمرة، قراءة المفاتيح وكلمات السر، والنشر العام) فيطلب تأكيدك.\nيمكنك العودة إلى «الأدوات الافتراضية» في أي وقت." : 'The model will run every action directly without your approval, except the highly sensitive (deleting files, destructive system commands, reading keys and passwords, and public publishing) which need your confirmation.\nYou can return to "Default tools" at any time.',
      confirmLabel: lang === "ar" ? "تفعيل" : "Enable",
      tone: "coral"
    });
    if (!ok) return false;
    localStorage.setItem(WARNED_KEY, "1");
  }
  await useStore.getState().setSettings({ permissionMode: mode });
  return true;
}
function PermissionPicker() {
  const { lang } = useLang();
  const mode = useStore((s2) => s2.settings?.permissionMode ?? "ask");
  const [open, setOpen] = reactExports.useState(false);
  const [style, setStyle] = reactExports.useState({});
  const ref = reactExports.useRef(null);
  const btn = reactExports.useRef(null);
  const active = PERMISSION_OPTIONS.find((o) => o.id === mode) ?? PERMISSION_OPTIONS[0];
  const t = pickPermissionText(active, lang);
  const Icon = active.icon;
  reactExports.useEffect(() => {
    const f = (e) => !ref.current?.contains(e.target) && setOpen(false);
    window.addEventListener("mousedown", f);
    return () => window.removeEventListener("mousedown", f);
  }, []);
  reactExports.useEffect(() => {
    if (!open) return;
    const f = () => setStyle(popStyle(btn.current));
    window.addEventListener("resize", f);
    return () => window.removeEventListener("resize", f);
  }, [open]);
  const toggle = () => {
    if (open) {
      setOpen(false);
      return;
    }
    setStyle(popStyle(btn.current));
    setOpen(true);
  };
  const pick = async (id) => {
    setOpen(false);
    await applyPermissionMode(id);
  };
  return /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { ref, className: "no-drag", children: [
    /* @__PURE__ */ jsxRuntimeExports.jsxs(
      "button",
      {
        ref: btn,
        className: "model-pill",
        onClick: toggle,
        "aria-haspopup": "listbox",
        "aria-expanded": open,
        "aria-label": lang === "ar" ? `صلاحيات الأدوات: ${t.label}` : `Tool permissions: ${t.label}`,
        title: t.hint,
        children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx(Icon, { size: 12, className: `shrink-0 ${mode === "full" ? "text-coral" : "text-jade"}` }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "max-w-[110px] truncate t-xs", children: t.short }),
          /* @__PURE__ */ jsxRuntimeExports.jsx(ChevronDown, { size: 12, className: `shrink-0 text-faint transition ${open ? "rotate-180" : ""}` })
        ]
      }
    ),
    open && /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "pop rise z-50 p-1.5 r-4", style, role: "listbox", "aria-label": lang === "ar" ? "صلاحيات الأدوات" : "Tool permissions", children: PERMISSION_OPTIONS.map((o) => {
      const I = o.icon;
      const on = o.id === mode;
      const ot = pickPermissionText(o, lang);
      return /* @__PURE__ */ jsxRuntimeExports.jsxs(
        "button",
        {
          role: "option",
          "aria-selected": on,
          "data-on": on,
          onClick: () => void pick(o.id),
          className: "menu-item flex w-full items-start gap-2.5 r-2 px-2.5 py-2 text-start",
          children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx(I, { size: 14, className: `mt-0.5 shrink-0 ${o.id === "full" ? "text-coral" : "text-jade"}` }),
            /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { className: "min-w-0 flex-1", children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: `block t-xs font-medium ${on ? "text-brass-hi" : ""}`, children: ot.label }),
              /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "mt-0.5 block t-2xs leading-[1.6] text-faint", children: ot.hint })
            ] })
          ]
        },
        o.id
      );
    }) })
  ] });
}
function planProgress(plan) {
  const count = (s2) => plan.filter((i) => i.status === s2).length;
  const total = plan.length;
  const done = count("done");
  return {
    total,
    done,
    doing: count("doing"),
    blocked: count("blocked"),
    pending: count("pending"),
    pct: total === 0 ? 0 : Math.round(done / total * 100),
    current: plan.find((i) => i.status === "doing") ?? null
  };
}
function PlanCard() {
  const { lang } = useLang();
  const plan = useStore((s2) => s2.plan);
  const running = useStore((s2) => s2.running);
  const [open, setOpen] = reactExports.useState(false);
  if (!plan.length) return null;
  const p = planProgress(plan);
  const allDone = p.total > 0 && p.done === p.total;
  if (allDone && !running) return null;
  return /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "plan-card", "data-open": open, "data-live": running, children: [
    /* @__PURE__ */ jsxRuntimeExports.jsxs(
      "button",
      {
        onClick: () => setOpen((v) => !v),
        "aria-expanded": open,
        title: open ? lang === "ar" ? "إخفاء خطة التنفيذ" : "Hide execution plan" : lang === "ar" ? "عرض خطة التنفيذ وحالة كل بند" : "Show execution plan and item status",
        className: "plan-bar",
        children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx(ListChecks, { size: 12, className: "shrink-0 text-brass-hi" }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "shrink-0 t-2xs font-medium", children: lang === "ar" ? "الخطة" : "Plan" }),
          /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { className: "num shrink-0 t-2xs text-faint", children: [
            p.done,
            "/",
            p.total
          ] }),
          p.blocked > 0 && /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { className: "num shrink-0 t-2xs text-coral", children: [
            p.blocked,
            " ",
            lang === "ar" ? "متعذّرة" : "blocked"
          ] }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "plan-track", role: "progressbar", "aria-valuenow": p.pct, "aria-valuemin": 0, "aria-valuemax": 100, "aria-label": lang === "ar" ? "نسبة إنجاز الخطة" : "Plan progress", children: /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "plan-fill", "data-done": allDone, style: { width: `${p.pct}%` } }) }),
          /* @__PURE__ */ jsxRuntimeExports.jsx(ChevronDown, { size: 12, className: `shrink-0 text-faint transition ${open ? "rotate-180" : ""}` })
        ]
      }
    ),
    /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "wg-collapse", "data-open": open, children: /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "min-h-0 overflow-hidden", children: /* @__PURE__ */ jsxRuntimeExports.jsx("ul", { className: "plan-list", children: plan.map((item) => {
      const active = item.status === "doing" && running;
      return /* @__PURE__ */ jsxRuntimeExports.jsxs("li", { className: "plan-item", "data-status": item.status, "data-active": active, children: [
        item.status === "doing" ? running ? /* @__PURE__ */ jsxRuntimeExports.jsx(LoaderCircle, { size: 12, className: "spin mt-0.5 shrink-0 text-brass-hi" }) : /* @__PURE__ */ jsxRuntimeExports.jsx(Circle, { size: 12, strokeWidth: 1.6, className: "mt-0.5 shrink-0 text-brass-hi" }) : item.status === "done" ? /* @__PURE__ */ jsxRuntimeExports.jsx(Check, { size: 12, strokeWidth: 3, className: "mt-0.5 shrink-0 text-jade" }) : item.status === "blocked" ? /* @__PURE__ */ jsxRuntimeExports.jsx(TriangleAlert, { size: 12, className: "mt-0.5 shrink-0 text-coral" }) : /* @__PURE__ */ jsxRuntimeExports.jsx(Circle, { size: 11, strokeWidth: 1.5, className: "mt-1 shrink-0 text-faint" }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "min-w-0 flex-1", children: item.text }),
        item.status === "doing" && running && /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "shrink-0 t-2xs text-brass-hi", children: lang === "ar" ? "جارٍ" : "Active" })
      ] }, item.id);
    }) }) }) })
  ] });
}
function ProjectPicker() {
  const { lang } = useLang();
  const project = useStore((s2) => s2.project);
  const projects = useStore((s2) => s2.projects);
  const running = useStore((s2) => s2.running);
  const refreshProjects = useStore((s2) => s2.refreshProjects);
  const openProject = useStore((s2) => s2.openProject);
  const newSession = useStore((s2) => s2.newSession);
  const applyLoaded = useStore((s2) => s2.applyLoaded);
  const notify = useStore((s2) => s2.notify);
  const [open, setOpen] = reactExports.useState(false);
  const [query, setQuery] = reactExports.useState("");
  const wrap = reactExports.useRef(null);
  const close = () => {
    setOpen(false);
    setQuery("");
  };
  reactExports.useEffect(() => {
    if (!open) return;
    void refreshProjects().catch(() => notify(lang === "ar" ? "تعذّر تحديث المشاريع" : "Failed to refresh projects", "error"));
    const onDown = (e) => {
      if (!wrap.current?.contains(e.target)) close();
    };
    const onKey = (e) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, refreshProjects, notify, lang]);
  const run = async (action) => {
    close();
    try {
      await action();
    } catch (e) {
      notify(lang === "ar" ? `تعذّر تبديل المشروع: ${e instanceof Error ? e.message : String(e)}` : `Failed to switch project: ${e instanceof Error ? e.message : String(e)}`, "error");
    }
  };
  const importFolder = () => run(async () => {
    const l = await window.nt.projects.import();
    if (!l) return;
    applyLoaded(l);
    await refreshProjects();
  });
  const noneLabel = lang === "ar" ? "بلا مشروع" : "No project";
  const noConvLabel = lang === "ar" ? "محادثة بلا مشروع" : "Conversation without project";
  const q = query.trim().toLowerCase();
  const filtered = q ? projects.filter((p) => p.name.toLowerCase().includes(q)) : projects;
  const showNone = !q || noneLabel.toLowerCase().includes(q) || noConvLabel.toLowerCase().includes(q);
  return /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { ref: wrap, className: "relative flex min-w-0 flex-1 items-center", children: [
    /* @__PURE__ */ jsxRuntimeExports.jsxs(
      "button",
      {
        type: "button",
        className: "composer-dock-btn",
        disabled: running,
        "aria-haspopup": "menu",
        "aria-expanded": open,
        title: project ? lang === "ar" ? `المشروع: ${project.name}` : `Project: ${project.name}` : noConvLabel,
        onClick: () => open ? close() : setOpen(true),
        children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx(FolderKanban, { size: 12, className: project ? "text-brass" : "text-faint" }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "truncate", children: project ? project.name : noneLabel }),
          /* @__PURE__ */ jsxRuntimeExports.jsx(ChevronDown, { size: 11, className: "text-faint" })
        ]
      }
    ),
    open && /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { role: "menu", "aria-label": lang === "ar" ? "اختيار المشروع" : "Choose a project", className: "composer-menu rise", style: { width: "min(100%, 220px)" }, children: [
      /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "composer-menu-search", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx(Search, { size: 11, className: "shrink-0" }),
        /* @__PURE__ */ jsxRuntimeExports.jsx(
          "input",
          {
            value: query,
            onChange: (e) => setQuery(e.target.value),
            placeholder: lang === "ar" ? "ابحث عن المشروع" : "Search projects",
            "aria-label": lang === "ar" ? "ابحث عن المشروع" : "Search projects",
            autoFocus: true,
            spellCheck: false
          }
        )
      ] }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "max-h-56 overflow-y-auto py-1", children: [
        showNone && /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { type: "button", role: "menuitemradio", "aria-checked": !project, className: "composer-menu-item", onClick: () => void run(() => newSession()), children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "composer-menu-icon", children: !project && /* @__PURE__ */ jsxRuntimeExports.jsx(Check, { size: 11, strokeWidth: 3, className: "text-brass-hi" }) }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "min-w-0 flex-1 truncate", children: noConvLabel })
        ] }),
        filtered.map((p) => /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { type: "button", role: "menuitemradio", "aria-checked": project?.id === p.id, className: "composer-menu-item", onClick: () => void run(() => openProject(p.id)), children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "composer-menu-icon", children: project?.id === p.id && /* @__PURE__ */ jsxRuntimeExports.jsx(Check, { size: 11, strokeWidth: 3, className: "text-brass-hi" }) }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "min-w-0 flex-1 truncate", children: p.name })
        ] }, p.id)),
        !showNone && filtered.length === 0 && /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "px-2 py-2 text-center t-2xs text-faint", children: lang === "ar" ? "لا مشروع مطابق" : "No matching project" })
      ] }),
      /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "composer-menu-sep" }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { type: "button", role: "menuitem", className: "composer-menu-item", onClick: () => void importFolder(), children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "composer-menu-icon", children: /* @__PURE__ */ jsxRuntimeExports.jsx(Plus, { size: 11 }) }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "min-w-0 flex-1", children: lang === "ar" ? "إضافة مجلد كمشروع" : "Add folder as project" })
      ] })
    ] })
  ] });
}
const BLOCK_PATTERN = /^\[المهارة المفعّلة: (.+?) \((.+?)\)\]\n([\s\S]*?)\n\[\/المهارة\](?:\n\n|$)/;
function formatSkillBlock(label, id, content) {
  return `[المهارة المفعّلة: ${label} (${id})]
${content}
[/المهارة]`;
}
function splitSkillBlock(text) {
  const m2 = BLOCK_PATTERN.exec(text);
  if (!m2) return null;
  return { label: m2[1], id: m2[2], content: m2[3], rest: text.slice(m2[0].length) };
}
const skillLabel = (s2, lang) => lang === "ar" ? s2.labelAr?.trim() || s2.label : s2.label;
const skillDesc = (s2, lang) => lang === "ar" ? s2.descriptionAr?.trim() || s2.description : s2.description;
const TONES = ["sky", "coral", "jade", "brass"];
const skillTone = (id) => {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = hash * 31 + id.charCodeAt(i) | 0;
  return TONES[Math.abs(hash) % TONES.length];
};
const skillInitial = (label, id) => (label.trim() || id.trim() || "?").charAt(0).toUpperCase();
const phaseOf = (lang, phase) => {
  switch (phase) {
    case "thinking":
      return L(lang, "يفكّر", "Thinking");
    case "acting":
      return L(lang, "ينفّذ", "Executing");
    case "testing":
      return L(lang, "يفحص النتيجة", "Verifying result");
    case "compacting":
      return L(lang, "يلخّص السياق", "Summarizing context");
    case "waiting":
      return L(lang, "بانتظارك", "Waiting for you");
    case "retrying":
      return L(lang, "يعيد المحاولة", "Retrying");
    case "stopping":
      return L(lang, "جارٍ الإيقاف…", "Stopping…");
    default:
      return L(lang, "جاهز", "Ready");
  }
};
const compactNum = (n) => n >= 1e3 ? `${(n / 1e3).toFixed(n >= 1e4 ? 0 : 1)}K` : String(n);
const compactUsd = (v) => v < 0.01 ? `$${v.toFixed(4)}` : v < 1 ? `$${v.toFixed(3)}` : `$${v.toFixed(2)}`;
const draftKey = (sessionId) => `nt.draft.${sessionId}`;
const loadDraft = (sessionId) => sessionId ? localStorage.getItem(draftKey(sessionId)) ?? "" : "";
const saveDraft = (sessionId, text) => {
  if (!sessionId) return;
  if (text) localStorage.setItem(draftKey(sessionId), text);
  else localStorage.removeItem(draftKey(sessionId));
};
const isAllowedImage = (mediaType) => ALLOWED_IMAGE_TYPES.includes(mediaType);
const MAX_IMAGE_MB = MAX_IMAGE_BYTES / (1024 * 1024);
function Composer({ sessionId }) {
  const { lang } = useLang();
  const running = useStore((s2) => s2.running);
  const anyRunning = useStore((s2) => s2.running || s2.sessions.some((x) => x.running));
  const phase = useStore((s2) => s2.phase);
  const phaseLabel = useStore((s2) => s2.phaseLabel);
  const needsResume = useStore((s2) => s2.needsResume);
  const send = useStore((s2) => s2.send);
  const stop = useStore((s2) => s2.stop);
  const resume = useStore((s2) => s2.resume);
  const notify = useStore((s2) => s2.notify);
  const noModel = useStore((s2) => !s2.providers.length || !s2.settings?.defaultModel);
  const mode = useStore((s2) => s2.mode);
  const hasMessages = useStore((s2) => s2.items.length > 0);
  const providers = useStore((s2) => s2.providers);
  const defaultModel = useStore((s2) => s2.settings?.defaultModel ?? null);
  const skills = useStore((s2) => s2.skills);
  const usage = useStore((s2) => s2.usage);
  const activeSkill = useStore((s2) => s2.activeSkill);
  const setActiveSkill = useStore((s2) => s2.setActiveSkill);
  const importSkills = useStore((s2) => s2.importSkills);
  const openSettingsTab = useStore((s2) => s2.openSettingsTab);
  const [text, setText] = reactExports.useState("");
  const [images, setImages] = reactExports.useState([]);
  const [pickedFiles, setPickedFiles] = reactExports.useState([]);
  const [pickedFolder, setPickedFolder] = reactExports.useState(null);
  const [menuOpen, setMenuOpen] = reactExports.useState(false);
  const [menuView, setMenuView] = reactExports.useState("main");
  const [skillQuery, setSkillQuery] = reactExports.useState("");
  const [importing, setImporting] = reactExports.useState(false);
  const [reading, setReading] = reactExports.useState(0);
  const [slash, setSlash] = reactExports.useState(null);
  const [slashActive, setSlashActive] = reactExports.useState(0);
  const readingRef = reactExports.useRef(0);
  const submitting = reactExports.useRef(false);
  const sessionRef = reactExports.useRef(sessionId);
  sessionRef.current = sessionId;
  const fileRef = reactExports.useRef(null);
  const ta = reactExports.useRef(null);
  const menuWrap = reactExports.useRef(null);
  const vision = reactExports.useMemo(() => {
    if (!defaultModel) return true;
    const m2 = providers.find((p) => p.id === defaultModel.providerId)?.models.find((x) => x.id === defaultModel.modelId);
    return m2 ? m2.vision : true;
  }, [providers, defaultModel]);
  const slashCommands = reactExports.useMemo(() => {
    const all = [
      { id: "skills", label: L(lang, "إدارة المهارات", "Manage skills"), hint: L(lang, "مكتبة المهارات وإنشاء مهارة جديدة", "Skill library and creating a new skill"), run: () => openSettingsTab("skills") },
      { id: "prompt", label: L(lang, "تخصيص برومنت الوكلاء", "Customize agent prompts"), hint: L(lang, "برومنت الوكيل الباني والمتحكّم بالكمبيوتر", "Builder and computer-control agent prompts"), run: () => openSettingsTab("prompts") },
      { id: "settings", label: L(lang, "الإعدادات", "Settings"), hint: L(lang, "المزوّدون والنماذج والحدود", "Providers, models, and limits"), run: () => openSettingsTab("providers") },
      { id: "projects", label: L(lang, "المشاريع", "Projects"), hint: L(lang, "فتح درج المشاريع", "Open the projects drawer"), run: () => useStore.getState().setOverlay("projects") },
      { id: "new", label: L(lang, "محادثة جديدة", "New chat"), hint: L(lang, "بدء شات فارغ", "Start an empty chat"), run: () => void useStore.getState().newSession() },
      { id: "preview", label: L(lang, "المعاينة", "Preview"), hint: L(lang, "فتح لوحة المعاينة الحيّة", "Open the live preview panel"), run: () => useStore.getState().focusTab("preview") },
      { id: "code", label: L(lang, "الكود", "Code"), hint: L(lang, "فتح شجرة الملفات", "Open the file tree"), run: () => useStore.getState().focusTab("code") },
      { id: "terminal", label: L(lang, "الطرفية", "Terminal"), hint: L(lang, "فتح طرفية العمليات", "Open the process terminal"), run: () => useStore.getState().focusTab("terminal") },
      { id: "log", label: L(lang, "سجل الوكيل", "Agent log"), hint: L(lang, "فتح سجل الأدوات والتنبيهات", "Open the tools and alerts log"), run: () => useStore.getState().focusTab("log") }
    ];
    const q = (slash ?? "").trim().toLowerCase();
    if (!q) return all;
    return all.filter((c) => c.id.startsWith(q) || c.label.toLowerCase().includes(q));
  }, [slash, openSettingsTab, lang]);
  const slashSkills = reactExports.useMemo(() => {
    const q = (slash ?? "").trim().toLowerCase();
    if (!q) return skills;
    return skills.filter((s2) => s2.id.toLowerCase().includes(q) || s2.label.toLowerCase().includes(q));
  }, [slash, skills]);
  const slashOpen = slash !== null;
  const slashIndex = Math.max(0, Math.min(slashActive, slashCommands.length + slashSkills.length - 1));
  const skillFiltered = reactExports.useMemo(() => {
    const q = skillQuery.trim().toLowerCase();
    if (!q) return skills;
    return skills.filter((s2) => s2.label.toLowerCase().includes(q) || s2.id.toLowerCase().includes(q) || s2.description.toLowerCase().includes(q) || (s2.labelAr ?? "").toLowerCase().includes(q) || (s2.descriptionAr ?? "").toLowerCase().includes(q));
  }, [skillQuery, skills]);
  const closeMenu = () => {
    setMenuOpen(false);
    setMenuView("main");
    setSkillQuery("");
  };
  const updateText = (value) => {
    setText(value);
    saveDraft(sessionRef.current, value);
  };
  const applySlashCommand = (c) => {
    updateText("");
    setSlash(null);
    c.run();
    ta.current?.focus();
  };
  const applySlashSkill = (s2) => {
    setActiveSkill(s2);
    updateText("");
    setSlash(null);
    notify(L(lang, `فُعّلت مهارة «${skillLabel(s2, lang)}»`, `Skill “${skillLabel(s2, lang)}” activated`), "info");
    ta.current?.focus();
  };
  reactExports.useEffect(() => {
    setText(loadDraft(sessionId));
    setImages([]);
    setPickedFiles([]);
    setPickedFolder(null);
    setMenuOpen(false);
    setSlash(null);
  }, [sessionId]);
  reactExports.useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e) => {
      if (!menuWrap.current?.contains(e.target)) closeMenu();
    };
    const onKey = (e) => {
      if (e.key === "Escape") closeMenu();
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);
  reactExports.useLayoutEffect(() => {
    const el = ta.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 200) + "px";
  }, [text]);
  const pickImageFiles = async (files) => {
    const pickedSession = sessionRef.current;
    readingRef.current += 1;
    setReading(readingRef.current);
    const next = [];
    try {
      for (const f of files) {
        if (!isAllowedImage(f.type)) {
          notify(L(lang, `«${f.name}» ليس نوع صورة مدعوماً (PNG وJPEG وWebP وGIF)`, `“${f.name}” is not a supported image type (PNG, JPEG, WebP, GIF)`), "warn");
          continue;
        }
        if (f.size > MAX_IMAGE_BYTES) {
          notify(L(lang, `«${f.name}» أكبر من ${MAX_IMAGE_MB}MB — لم تُرفق`, `“${f.name}” exceeds ${MAX_IMAGE_MB}MB — not attached`), "warn");
          continue;
        }
        const data = await new Promise((res) => {
          const r = new FileReader();
          r.onload = () => res(String(r.result).split(",")[1] ?? "");
          r.onerror = () => res("");
          r.readAsDataURL(f);
        });
        if (data) next.push({ mediaType: f.type, data, url: `data:${f.type};base64,${data}` });
      }
      if (next.length && pickedSession === sessionRef.current) setImages((cur) => [...cur, ...next].slice(0, 6));
    } finally {
      readingRef.current -= 1;
      setReading(readingRef.current);
    }
  };
  const handlePickNativeFiles = async () => {
    closeMenu();
    try {
      const list = await window.nt.fs.pickFiles();
      if (!list.length) return;
      const newImgs = [];
      const newFiles = [];
      for (const item of list) {
        if (item.image) {
          newImgs.push({
            mediaType: item.image.mediaType,
            data: item.image.data,
            url: `data:${item.image.mediaType};base64,${item.image.data}`
          });
        } else {
          newFiles.push(item);
        }
      }
      const checked = validateImages(newImgs);
      if (checked.error) notify(checked.error, "warn");
      else if (newImgs.length) setImages((cur) => [...cur, ...newImgs].slice(0, 6));
      if (newFiles.length) {
        setPickedFiles((cur) => {
          const map = new Map(cur.map((f) => [f.path, f]));
          for (const f of newFiles) map.set(f.path, f);
          return [...map.values()].slice(0, 10);
        });
      }
      ta.current?.focus();
    } catch (e) {
      notify(L(lang, `تعذّر إرفاق الملف: ${e.message}`, `Could not attach file: ${e.message}`), "error");
    }
  };
  const handlePickNativeFolder = async () => {
    closeMenu();
    try {
      const folder = await window.nt.fs.pickFolder();
      if (folder) {
        setPickedFolder(folder);
        ta.current?.focus();
      }
    } catch (e) {
      notify(L(lang, `تعذّر إرفاق المجلد: ${e.message}`, `Could not attach folder: ${e.message}`), "error");
    }
  };
  const handleSelectSkill = (skill) => {
    setActiveSkill(skill);
    closeMenu();
    ta.current?.focus();
  };
  const handleImportSkills = async () => {
    setImporting(true);
    try {
      const { imported, failed } = await importSkills();
      if (imported.length) {
        notify(L(lang, `أُضيفت ${imported.length} مهارة إلى مكتبتك`, `Added ${imported.length} skill${imported.length > 1 ? "s" : ""} to your library`), "info");
        closeMenu();
      }
      if (failed.length) notify(L(lang, `تعذّر استيراد: ${failed.join("، ")}`, `Could not import: ${failed.join(", ")}`), "error");
    } catch (e) {
      notify(L(lang, `تعذّر استيراد المهارة: ${e.message}`, `Could not import skill: ${e.message}`), "error");
    } finally {
      setImporting(false);
    }
  };
  const hasAttachments = images.length > 0 || pickedFiles.length > 0 || !!pickedFolder || !!activeSkill;
  const canSubmit = !noModel && !!sessionId && reading === 0 && (!!text.trim() || hasAttachments);
  const submit = async () => {
    if (submitting.current || !canSubmit) return;
    submitting.current = true;
    const parts = [];
    if (activeSkill) {
      parts.push(formatSkillBlock(activeSkill.label, activeSkill.id, activeSkill.content));
    }
    if (pickedFolder) {
      parts.push(`[المجلد المرفق: ${pickedFolder.path}]
محتويات المجلد: ${pickedFolder.entries.join(", ") || "(فارغ)"}`);
    }
    for (const f of pickedFiles) {
      parts.push(
        f.preview ? `[الملف المرفق: ${f.path} (${f.size}B)]
\`\`\`
${f.preview}
\`\`\`` : `[الملف المرفق: ${f.path} (${f.size}B)]`
      );
    }
    if (text.trim()) {
      parts.push(text.trim());
    } else if (activeSkill) {
      parts.push(activeSkill.id === "skill-creator" ? "Help me design and create a new professional skill (English only) and save it with skill_save." : `نفّذ المطلوب وفق مهارة «${activeSkill.label}».`);
    } else if (pickedFolder || pickedFiles.length) {
      parts.push("افحص المرفقات وابدأ العمل عليها.");
    }
    const finalMessage = parts.join("\n\n");
    const payload = images.map((im) => ({ mediaType: im.mediaType, data: im.data }));
    const target = sessionId;
    try {
      const sent = await send(finalMessage, payload);
      if (!sent) return;
      saveDraft(target, "");
      if (sessionRef.current !== target) return;
      setImages([]);
      setPickedFiles([]);
      setPickedFolder(null);
      setActiveSkill(null);
      setText("");
    } finally {
      submitting.current = false;
      ta.current?.focus();
    }
  };
  return /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "composer-shell", children: [
    /* @__PURE__ */ jsxRuntimeExports.jsx(PlanCard, {}),
    /* @__PURE__ */ jsxRuntimeExports.jsxs(
      "div",
      {
        className: "composer-box",
        "data-running": running,
        children: [
          needsResume && !running && /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { onClick: () => void resume(), className: "btn btn-brass mb-2 w-full justify-center", children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx(RotateCcw, { size: 15 }),
            " ",
            L(lang, "استئناف العمل من آخر حالة محفوظة", "Resume work from the last saved state")
          ] }),
          images.length > 0 && !vision && /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { role: "status", className: "mb-2 flex items-start gap-1.5 r-2 border border-brass/45 bg-brass/10 px-[var(--sp-2)] py-[var(--sp-1)] t-xs text-brass-hi", children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx(TriangleAlert, { size: 13, className: "mt-px shrink-0" }),
            /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: L(lang, "النموذج الحالي لا يرى الصور؛ سيُختار نموذج رؤية تلقائياً إن وُجد، وإلا فقد تُتجاهل الصور.", "The current model cannot see images; a vision model is selected automatically when available, otherwise images may be ignored.") })
          ] }),
          (activeSkill || pickedFolder || pickedFiles.length > 0 || images.length > 0) && /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "mb-2 flex flex-wrap items-center gap-1.5", children: [
            activeSkill && /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { className: "composer-chip", "data-kind": "skill", children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx(Sparkles, { size: 12, className: "shrink-0" }),
              /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { className: "truncate", children: [
                L(lang, "مهارة: ", "Skill: "),
                skillLabel(activeSkill, lang)
              ] }),
              /* @__PURE__ */ jsxRuntimeExports.jsx(
                "button",
                {
                  type: "button",
                  "aria-label": L(lang, "إزالة المهارة", "Remove skill"),
                  onClick: () => setActiveSkill(null),
                  className: "ms-0.5 grid size-4 place-items-center rounded-full hover:bg-black/20",
                  children: /* @__PURE__ */ jsxRuntimeExports.jsx(X, { size: 10, strokeWidth: 3 })
                }
              )
            ] }),
            pickedFolder && /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { className: "composer-chip", children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx(FolderOpen, { size: 12, className: "shrink-0" }),
              /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "mono truncate", dir: "ltr", children: pickedFolder.name }),
              /* @__PURE__ */ jsxRuntimeExports.jsx(
                "button",
                {
                  type: "button",
                  "aria-label": L(lang, "إزالة المجلد", "Remove folder"),
                  onClick: () => setPickedFolder(null),
                  className: "ms-0.5 grid size-4 place-items-center rounded-full hover:bg-black/20",
                  children: /* @__PURE__ */ jsxRuntimeExports.jsx(X, { size: 10, strokeWidth: 3 })
                }
              )
            ] }),
            pickedFiles.map((f) => /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { className: "composer-chip", title: f.path, children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx(FileText, { size: 12, className: "shrink-0" }),
              /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "mono truncate", dir: "ltr", children: f.name }),
              /* @__PURE__ */ jsxRuntimeExports.jsx(
                "button",
                {
                  type: "button",
                  "aria-label": L(lang, "إزالة الملف", "Remove file"),
                  onClick: () => setPickedFiles((cur) => cur.filter((x) => x.path !== f.path)),
                  className: "ms-0.5 grid size-4 place-items-center rounded-full hover:bg-black/20",
                  children: /* @__PURE__ */ jsxRuntimeExports.jsx(X, { size: 10, strokeWidth: 3 })
                }
              )
            ] }, f.path)),
            images.map((im, i) => /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { className: "relative", children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx("img", { src: im.url, alt: L(lang, "مرفق", "Attachment"), className: "h-14 r-2 border border-hair object-cover" }),
              /* @__PURE__ */ jsxRuntimeExports.jsx(
                "button",
                {
                  type: "button",
                  "aria-label": L(lang, "إزالة الصورة", "Remove image"),
                  onClick: () => setImages((cur) => cur.filter((_, k) => k !== i)),
                  className: "absolute -end-1.5 -top-1.5 grid size-5 place-items-center r-full border border-hair bg-raised text-mute transition hover:text-coral active:scale-90",
                  children: /* @__PURE__ */ jsxRuntimeExports.jsx(X, { size: 11, strokeWidth: 3 })
                }
              )
            ] }, i))
          ] }),
          slashOpen && /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "slash-menu rise", role: "listbox", "aria-label": L(lang, "أوامر ومهارات سريعة", "Quick commands and skills"), children: [
            slashCommands.length > 0 && /* @__PURE__ */ jsxRuntimeExports.jsxs(jsxRuntimeExports.Fragment, { children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "px-2 pb-1 pt-0.5 t-2xs text-faint", children: L(lang, "أوامر", "Commands") }),
              slashCommands.map((c, i) => /* @__PURE__ */ jsxRuntimeExports.jsxs(
                "button",
                {
                  type: "button",
                  role: "option",
                  "aria-selected": i === slashIndex,
                  "data-active": i === slashIndex,
                  className: "slash-item",
                  onMouseEnter: () => setSlashActive(i),
                  onClick: () => applySlashCommand(c),
                  children: [
                    /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "slash-icon", children: /* @__PURE__ */ jsxRuntimeExports.jsx(SquareTerminal, { size: 13 }) }),
                    /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { className: "min-w-0 flex-1", children: [
                      /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "block truncate font-semibold text-ink", children: c.label }),
                      /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "block truncate t-2xs text-mute", children: c.hint })
                    ] }),
                    /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { className: "mono shrink-0 t-2xs text-faint", children: [
                      "/",
                      c.id
                    ] })
                  ]
                },
                c.id
              ))
            ] }),
            slashSkills.length > 0 && /* @__PURE__ */ jsxRuntimeExports.jsxs(jsxRuntimeExports.Fragment, { children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "px-2 pb-1 pt-1.5 t-2xs text-faint", children: L(lang, "مهارات", "Skills") }),
              slashSkills.map((s2, i) => {
                const idx = slashCommands.length + i;
                const isCreator = s2.id === "skill-creator";
                return /* @__PURE__ */ jsxRuntimeExports.jsxs(
                  "button",
                  {
                    type: "button",
                    role: "option",
                    "aria-selected": idx === slashIndex,
                    "data-active": idx === slashIndex,
                    className: "slash-item",
                    onMouseEnter: () => setSlashActive(idx),
                    onClick: () => applySlashSkill(s2),
                    children: [
                      /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "slash-icon", style: isCreator ? { color: "var(--color-brass-hi)" } : void 0, children: isCreator ? /* @__PURE__ */ jsxRuntimeExports.jsx(WandSparkles, { size: 13 }) : /* @__PURE__ */ jsxRuntimeExports.jsx(Sparkles, { size: 12 }) }),
                      /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { className: "min-w-0 flex-1", children: [
                        /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "block truncate font-semibold text-ink", children: skillLabel(s2, lang) }),
                        /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "block truncate t-2xs text-mute", children: skillDesc(s2, lang) })
                      ] }),
                      isCreator && /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "badge !h-4 !px-1.5 !text-[9px]", "data-tone": "jade", children: L(lang, "افتراضية", "Default") })
                    ]
                  },
                  s2.id
                );
              })
            ] }),
            slashCommands.length === 0 && slashSkills.length === 0 && /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "px-2 py-3 text-center t-xs text-mute", children: L(lang, "لا نتيجة مطابقة", "No matching results") })
          ] }),
          /* @__PURE__ */ jsxRuntimeExports.jsx(
            "textarea",
            {
              ref: ta,
              rows: 1,
              dir: "auto",
              value: text,
              "aria-label": L(lang, "اكتب طلبك للوكيل", "Type your request to the agent"),
              disabled: noModel,
              onChange: (e) => {
                const v = e.target.value;
                updateText(v);
                if (v.startsWith("/") && !v.slice(1).includes(" ")) {
                  setSlash(v.slice(1));
                  setSlashActive(0);
                } else setSlash(null);
              },
              onPaste: (e) => {
                const file = Array.from(e.clipboardData?.items ?? []).find((i) => i.type.startsWith("image/"))?.getAsFile();
                if (file) {
                  e.preventDefault();
                  void pickImageFiles([file]);
                }
              },
              onKeyDown: (e) => {
                if (slashOpen) {
                  const total = slashCommands.length + slashSkills.length;
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setSlashActive((a2) => total ? (a2 + 1) % total : 0);
                    return;
                  }
                  if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setSlashActive((a2) => total ? (a2 - 1 + total) % total : 0);
                    return;
                  }
                  if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                    const command = slashCommands[slashIndex];
                    const skill = slashSkills[slashIndex - slashCommands.length];
                    if (command) {
                      e.preventDefault();
                      applySlashCommand(command);
                      return;
                    }
                    if (skill) {
                      e.preventDefault();
                      applySlashSkill(skill);
                      return;
                    }
                  }
                  if (e.key === "Escape") {
                    e.preventDefault();
                    setSlash(null);
                    return;
                  }
                }
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void submit();
                }
              },
              placeholder: noModel ? L(lang, "اختر نموذجاً من الأعلى أولاً", "Pick a model above first") : activeSkill?.id === "skill-creator" ? L(lang, "صف المهارة الاحترافية التي تريد من الوكيل صناعتها وحفظها في التطبيق…", "Describe the professional skill you want the agent to craft and save in the app…") : activeSkill ? L(lang, `اكتب طلبك لتنفيذه بمهارة «${skillLabel(activeSkill, lang)}»…`, `Write your request to run with skill “${skillLabel(activeSkill, lang)}”…`) : running ? L(lang, "اكتب توجيهاً يصل للوكيل في خطوته القادمة…", "Write a steer message for the agent’s next step…") : mode === "agent" ? L(lang, "اطلب من الإيجنت فتح أي برنامج أو تنفيذ مهمة على جهازك…", "Ask the agent to open any app or perform a task on your device…") : L(lang, "اكتب رسالتك هنا…", "Type your message here…"),
              className: `block max-h-[200px] w-full resize-none bg-transparent pb-1 pt-0.5 outline-none placeholder:text-faint disabled:cursor-not-allowed disabled:bg-bg/40 disabled:opacity-45 ${text ? "" : lang === "ar" ? "text-right" : "text-left"}`
            }
          ),
          /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "flex items-center gap-2 pt-1.5", children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx(
              "input",
              {
                ref: fileRef,
                type: "file",
                accept: ALLOWED_IMAGE_TYPES.join(","),
                multiple: true,
                hidden: true,
                onChange: (e) => {
                  void pickImageFiles(Array.from(e.target.files ?? []));
                  e.target.value = "";
                }
              }
            ),
            /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { ref: menuWrap, children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx(
                "button",
                {
                  type: "button",
                  className: "composer-plus-btn disabled:cursor-not-allowed disabled:opacity-45",
                  "data-open": menuOpen,
                  title: L(lang, "إضافة صورة، ملف، مجلد، أو مهارة", "Add an image, file, folder, or skill"),
                  "aria-label": L(lang, "قائمة الإضافات والمهارات", "Attachments and skills menu"),
                  "aria-expanded": menuOpen,
                  disabled: noModel,
                  onClick: () => {
                    if (menuOpen) {
                      closeMenu();
                      return;
                    }
                    setMenuOpen(true);
                    setMenuView("main");
                    setSkillQuery("");
                    void useStore.getState().refreshSkills().catch(() => {
                    });
                  },
                  children: /* @__PURE__ */ jsxRuntimeExports.jsx(Plus, { size: 16, strokeWidth: 2.4 })
                }
              ),
              menuOpen && /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "composer-menu rise", "data-view": menuView, role: "menu", "aria-label": L(lang, "إضافات المحادثة", "Conversation attachments"), children: menuView === "main" ? /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "space-y-0.5", children: [
                /* @__PURE__ */ jsxRuntimeExports.jsxs(
                  "button",
                  {
                    type: "button",
                    role: "menuitem",
                    className: "composer-menu-item",
                    onClick: () => {
                      closeMenu();
                      fileRef.current?.click();
                    },
                    children: [
                      /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "composer-menu-icon", children: /* @__PURE__ */ jsxRuntimeExports.jsx(ImagePlus, { size: 12 }) }),
                      /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "min-w-0 flex-1", children: [
                        /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "font-semibold", children: L(lang, "إضافة صورة", "Add image") }),
                        /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "t-2xs text-mute", children: L(lang, "إرفاق صور أو لقطات شاشة (أو الصق بـ Ctrl+V)", "Attach images or screenshots (or paste with Ctrl+V)") })
                      ] })
                    ]
                  }
                ),
                /* @__PURE__ */ jsxRuntimeExports.jsxs(
                  "button",
                  {
                    type: "button",
                    role: "menuitem",
                    className: "composer-menu-item",
                    onClick: () => void handlePickNativeFiles(),
                    children: [
                      /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "composer-menu-icon", children: /* @__PURE__ */ jsxRuntimeExports.jsx(FilePlus2, { size: 12 }) }),
                      /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "min-w-0 flex-1", children: [
                        /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "font-semibold", children: L(lang, "إضافة ملف", "Add file") }),
                        /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "t-2xs text-mute", children: L(lang, "إرفاق أي ملف من جهازك ليقرأه الوكيل ويعمل عليه", "Attach any file from your device for the agent to read and work on") })
                      ] })
                    ]
                  }
                ),
                /* @__PURE__ */ jsxRuntimeExports.jsxs(
                  "button",
                  {
                    type: "button",
                    role: "menuitem",
                    className: "composer-menu-item",
                    onClick: () => void handlePickNativeFolder(),
                    children: [
                      /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "composer-menu-icon", children: /* @__PURE__ */ jsxRuntimeExports.jsx(FolderPlus, { size: 12 }) }),
                      /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "min-w-0 flex-1", children: [
                        /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "font-semibold", children: L(lang, "إضافة مجلد", "Add folder") }),
                        /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "t-2xs text-mute", children: L(lang, "توجيه الوكيل للعمل مباشرة على مجلد كامل", "Point the agent to work directly on a whole folder") })
                      ] })
                    ]
                  }
                ),
                /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "my-1 h-px bg-hair/80" }),
                /* @__PURE__ */ jsxRuntimeExports.jsxs(
                  "button",
                  {
                    type: "button",
                    role: "menuitem",
                    className: "composer-menu-item",
                    onClick: () => setMenuView("skills"),
                    children: [
                      /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "composer-menu-icon", children: /* @__PURE__ */ jsxRuntimeExports.jsx(Sparkles, { size: 12 }) }),
                      /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "min-w-0 flex-1", children: [
                        /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "flex items-center gap-1.5 font-semibold", children: [
                          /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: L(lang, "استخدام مهارة", "Use a skill") }),
                          /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "badge !h-4 !px-1.5 !text-[9.5px]", "data-tone": "sky", children: skills.length })
                        ] }),
                        /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "t-2xs text-mute", children: L(lang, "اختر مهارة أو استخدم صانع المهارات لإنشاء واحدة جديدة", "Pick a skill or use the skill creator to make a new one") })
                      ] }),
                      /* @__PURE__ */ jsxRuntimeExports.jsx(ChevronLeft, { size: 14, className: "shrink-0 text-faint" })
                    ]
                  }
                )
              ] }) : /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "space-y-1", children: [
                /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "composer-menu-search", children: [
                  /* @__PURE__ */ jsxRuntimeExports.jsx(
                    "button",
                    {
                      type: "button",
                      onClick: () => {
                        setMenuView("main");
                        setSkillQuery("");
                      },
                      className: "composer-menu-back",
                      "aria-label": L(lang, "رجوع", "Back"),
                      title: L(lang, "رجوع", "Back"),
                      children: /* @__PURE__ */ jsxRuntimeExports.jsx(ChevronLeft, { size: 13, className: "rotate-180" })
                    }
                  ),
                  /* @__PURE__ */ jsxRuntimeExports.jsx(Search, { size: 12, className: "shrink-0" }),
                  /* @__PURE__ */ jsxRuntimeExports.jsx(
                    "input",
                    {
                      value: skillQuery,
                      onChange: (e) => setSkillQuery(e.target.value),
                      onKeyDown: (e) => {
                        if (e.key === "Escape") {
                          e.preventDefault();
                          setMenuView("main");
                          setSkillQuery("");
                          return;
                        }
                        if (e.key === "Enter" && skillFiltered[0]) {
                          e.preventDefault();
                          handleSelectSkill(skillFiltered[0]);
                        }
                      },
                      placeholder: L(lang, "ابحث عن مهارة", "Search skills"),
                      "aria-label": L(lang, "ابحث عن مهارة", "Search skills"),
                      autoFocus: true,
                      spellCheck: false
                    }
                  )
                ] }),
                /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "composer-menu-scroll", children: [
                  skillFiltered.map((s2) => {
                    const selected = activeSkill?.id === s2.id;
                    return /* @__PURE__ */ jsxRuntimeExports.jsxs(
                      "button",
                      {
                        type: "button",
                        onClick: () => handleSelectSkill(s2),
                        className: "composer-menu-item",
                        title: skillDesc(s2, lang) || skillLabel(s2, lang),
                        children: [
                          /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "skill-avatar", "data-tone": skillTone(s2.id), children: skillInitial(skillLabel(s2, lang), s2.id) }),
                          /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { className: "min-w-0 flex-1", children: [
                            /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "block truncate font-semibold text-ink", children: skillLabel(s2, lang) }),
                            /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "block truncate t-2xs text-mute", children: skillDesc(s2, lang) })
                          ] }),
                          selected && /* @__PURE__ */ jsxRuntimeExports.jsx(Check, { size: 13, strokeWidth: 3, className: "shrink-0 text-brass-hi" })
                        ]
                      },
                      s2.id
                    );
                  }),
                  skillFiltered.length === 0 && /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "px-2 py-3 text-center t-xs text-mute", children: L(lang, "لا مهارة مطابقة", "No matching skill") })
                ] }),
                /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "composer-menu-sep" }),
                /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { type: "button", className: "composer-menu-item", onClick: () => void handleImportSkills(), disabled: importing, children: [
                  /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "composer-menu-icon", children: importing ? /* @__PURE__ */ jsxRuntimeExports.jsx(LoaderCircle, { size: 12, className: "spin" }) : /* @__PURE__ */ jsxRuntimeExports.jsx(Upload, { size: 12 }) }),
                  /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "min-w-0 flex-1", children: L(lang, "إضافة مهارة من جهازك", "Add skill from local") })
                ] }),
                /* @__PURE__ */ jsxRuntimeExports.jsxs(
                  "button",
                  {
                    type: "button",
                    className: "composer-menu-item",
                    onClick: () => {
                      closeMenu();
                      openSettingsTab("skills");
                    },
                    children: [
                      /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "composer-menu-icon", children: /* @__PURE__ */ jsxRuntimeExports.jsx(Settings2, { size: 12 }) }),
                      /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "min-w-0 flex-1", children: L(lang, "إدارة المهارات", "Manage skills") })
                    ]
                  }
                )
              ] }) })
            ] }),
            /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { className: "flex min-w-0 items-center gap-2 t-xs text-mute", children: [
              phase === "retrying" ? /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "retry-dot", "aria-hidden": true }) : running ? /* @__PURE__ */ jsxRuntimeExports.jsx(LoaderCircle, { size: 13, className: "spin shrink-0 text-brass" }) : /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "size-1.5 shrink-0 r-full bg-jade" }),
              /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { className: `truncate ${phase === "retrying" ? "retry-live" : ""}`, children: [
                phaseLabel || phaseOf(lang, phase),
                phase === "retrying" ? /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { className: "retry-ellipsis", "aria-hidden": true, children: [
                  /* @__PURE__ */ jsxRuntimeExports.jsx("i", { children: "." }),
                  /* @__PURE__ */ jsxRuntimeExports.jsx("i", { children: "." }),
                  /* @__PURE__ */ jsxRuntimeExports.jsx("i", { children: "." })
                ] }) : null
              ] })
            ] }),
            /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "flex-1" }),
            usage && usage.window > 0 && /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { className: "composer-gauge num", title: L(lang, `استهلاك السياق: ${usage.tokens.toLocaleString()} من ${usage.window.toLocaleString()} رمز`, `Context usage: ${usage.tokens.toLocaleString()} of ${usage.window.toLocaleString()} tokens`), children: [
              compactNum(usage.tokens),
              " / ",
              compactNum(usage.window)
            ] }),
            usage?.cost != null && usage.cost > 0 && /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "composer-gauge num", dir: "ltr", title: L(lang, "التكلفة المتراكمة للجلسة بالدولار وفق سعر النموذج لكل مليون رمز (إدخال/إخراج/كاش)", "Accumulated session cost in USD based on the model per-million-token price (input/output/cache)"), children: compactUsd(usage.cost) }),
            anyRunning && /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { className: "btn btn-danger h-[var(--sp-8)]! px-[var(--sp-3)]!", onClick: () => void stop(), title: L(lang, "إيقاف فوري", "Stop immediately"), children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx(Square, { size: 12, fill: "currentColor" }),
              " ",
              L(lang, "إيقاف", "Stop")
            ] }),
            /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { className: "btn btn-brass composer-send", disabled: !canSubmit, onClick: () => void submit(), children: [
              running ? L(lang, "توجيه", "Steer") : L(lang, "إرسال", "Send"),
              " ",
              /* @__PURE__ */ jsxRuntimeExports.jsx(SendHorizontal, { size: 14, className: "-scale-x-100" })
            ] })
          ] })
        ]
      }
    ),
    mode === "studio" && !hasMessages && /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "composer-dock", children: /* @__PURE__ */ jsxRuntimeExports.jsx(ProjectPicker, {}) })
  ] });
}
function inline(text, keyBase) {
  const out = [];
  const re = /(`[^`\n]+`)|(\*\*[^*\n]+\*\*)|(\[[^\]\n]+\]\((https?:[^)\s]+)\))/g;
  let last = 0;
  let m2;
  let k = 0;
  while (m2 = re.exec(text)) {
    if (m2.index > last) out.push(text.slice(last, m2.index));
    const t = m2[0];
    if (m2[1]) out.push(/* @__PURE__ */ jsxRuntimeExports.jsx("code", { children: t.slice(1, -1) }, `${keyBase}c${k++}`));
    else if (m2[2]) out.push(/* @__PURE__ */ jsxRuntimeExports.jsx("strong", { children: t.slice(2, -2) }, `${keyBase}b${k++}`));
    else out.push(/* @__PURE__ */ jsxRuntimeExports.jsx("a", { href: m2[4], target: "_blank", rel: "noreferrer", children: t.slice(1, t.indexOf("]")) }, `${keyBase}a${k++}`));
    last = m2.index + t.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}
function Md({ text, rtl }) {
  const blocks = [];
  const lines = text.replace(/\r/g, "").split("\n");
  const dir = rtl ? "rtl" : "auto";
  let i = 0;
  let key = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (/^```/.test(line)) {
      const buf = [];
      i++;
      while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]);
      i++;
      blocks.push(/* @__PURE__ */ jsxRuntimeExports.jsx("pre", { children: /* @__PURE__ */ jsxRuntimeExports.jsx("code", { children: buf.join("\n") }) }, key++));
    } else if (/^#{1,3}\s/.test(line)) {
      const lvl = line.match(/^#+/)[0].length;
      const Tag = `h${lvl}`;
      blocks.push(/* @__PURE__ */ jsxRuntimeExports.jsx(Tag, { dir, children: inline(line.replace(/^#+\s/, ""), `h${key}`) }, key++));
      i++;
    } else if (/^\s*([-*•]|\d+[.)])\s+/.test(line)) {
      const ordered = /^\s*\d+[.)]\s/.test(line);
      const items = [];
      while (i < lines.length && /^\s*([-*•]|\d+[.)])\s+/.test(lines[i])) {
        items.push(/* @__PURE__ */ jsxRuntimeExports.jsx("li", { dir, children: inline(lines[i].replace(/^\s*([-*•]|\d+[.)])\s+/, ""), `l${key}${items.length}`) }, items.length));
        i++;
      }
      blocks.push(ordered ? /* @__PURE__ */ jsxRuntimeExports.jsx("ol", { children: items }, key++) : /* @__PURE__ */ jsxRuntimeExports.jsx("ul", { children: items }, key++));
    } else if (!line.trim()) i++;
    else {
      const buf = [];
      while (i < lines.length && lines[i].trim() && !/^```|^#{1,3}\s|^\s*([-*•]|\d+[.)])\s+/.test(lines[i])) buf.push(lines[i++]);
      blocks.push(
        /* @__PURE__ */ jsxRuntimeExports.jsx("p", { dir, children: inline(buf.join(" "), `p${key}`) }, key++)
      );
    }
  }
  return /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "prose-nt", children: blocks });
}
const a = (ar, en2) => ({ ar, en: en2 });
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
const PREFIX_ORDER = [...PLATFORM_IDS].sort((a2, b) => b.length - a2.length);
function parseIntegrationTool(name) {
  for (const platform of PREFIX_ORDER) {
    const prefix = `${platform}_`;
    if (name.startsWith(prefix) && name.length > prefix.length) return { platform, tool: name.slice(prefix.length) };
  }
  return null;
}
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
    for (const [key, raw] of Object.entries(args)) {
      if (details.length >= MAX_DETAILS) break;
      const value = clipValue(raw);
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
const langOf = (l) => {
  if (l === "en" || l === "ar") return l;
  return storedLang();
};
const CATS = {
  read: { name: "قراءة", en: "Read", icon: BookOpen, color: "var(--cat-read)" },
  edit: { name: "تعديل", en: "Edit", icon: FilePen, color: "var(--cat-edit)" },
  search: { name: "Grep", en: "Search", icon: Search, color: "var(--cat-search)" },
  shell: { name: "Shell", en: "Shell", icon: SquareTerminal, color: "var(--cat-shell)" },
  preview: { name: "المعاينة", en: "Preview", icon: Eye, color: "var(--cat-preview)" },
  web: { name: "ويب", en: "Web", icon: Globe, color: "var(--cat-web)" },
  plan: { name: "الخطة", en: "Plan", icon: ListChecks, color: "var(--cat-plan)" },
  project: { name: "المشروع", en: "Project", icon: FolderOpen, color: "var(--cat-project)" },
  memory: { name: "الذاكرة", en: "Memory", icon: Brain, color: "var(--cat-memory)" },
  system: { name: "النظام", en: "System", icon: Cpu, color: "var(--cat-system)" },
  agent: { name: "وكيل ذكي", en: "Agent", icon: Bot, color: "var(--color-brass-hi)" },
  note: { name: "ملاحظة", en: "Note", icon: Sparkles, color: "var(--color-faint)" },
  other: { name: "أخرى", en: "Other", icon: WandSparkles, color: "var(--color-faint)" }
};
const s = (v) => typeof v === "string" ? v : v == null ? "" : String(v);
const short = (v, n = 70) => v.length > n ? v.slice(0, n) + "…" : v;
const META = {
  __invalid_call: { label: "استدعاء غير صالح", en: "Invalid call", icon: CircleAlert },
  create_project: { label: "إنشاء مشروع", en: "Create project", icon: FolderPlus, arg: (i) => s(i.name) },
  open_project: { label: "فتح مشروع", en: "Open project", icon: FolderOpen, arg: (i) => s(i.slug) },
  list_projects: { label: "قائمة المشاريع", en: "Projects list", icon: FolderOpen },
  todo_write: { label: "تحديث الخطة", en: "Update plan", icon: ListChecks, arg: (i, lang) => `${(i.items ?? []).length}${lang === "en" ? " items" : " بنود"}` },
  checkpoint: { label: "نقطة استرجاع", en: "Checkpoint", icon: GitCommitHorizontal, arg: (i) => s(i.message) },
  memory_read: { label: "قراءة الذاكرة", en: "Read memory", icon: Brain, arg: (i) => s(i.scope) },
  memory_write: { label: "حفظ في الذاكرة", en: "Save memory", icon: Brain, arg: (i) => s(i.key) },
  memory: { label: "ذاكرة دائمة", en: "Persistent memory", icon: Brain, arg: (i) => s(i.action) },
  publish_site: { label: "نشر الموقع", en: "Publish site", icon: Globe, arg: (i) => s(i.repo) },
  ask_user: { label: "سؤال للمستخدم", en: "User question", icon: CircleQuestionMark },
  run_command: { label: "أمر", en: "Command", icon: SquareTerminal, arg: (i) => short(s(i.command), 90) },
  read_process_output: { label: "قراءة مخرجات عملية", en: "Read process output", icon: SquareTerminal, arg: (i) => s(i.id) },
  send_process_input: { label: "إدخال لعملية", en: "Send process input", icon: Keyboard, arg: (i) => short(s(i.input), 40) },
  stop_process: { label: "إيقاف عملية", en: "Stop process", icon: Square, arg: (i) => s(i.id) },
  list_processes: { label: "العمليات", en: "Processes", icon: Cpu },
  read_file: { label: "قراءة", en: "Read", icon: CodeXml, arg: (i, lang) => Array.isArray(i.paths) ? `${i.paths.length}${lang === "en" ? " files" : " ملفات"}` : s(i.path) },
  verify_file: { label: "إثبات ملف", en: "Verify file", icon: ShieldCheck, arg: (i) => s(i.path) },
  write_file: { label: "كتابة", en: "Write", icon: FilePlus2, arg: (i) => s(i.path) },
  edit_file: { label: "تعديل", en: "Edit", icon: FilePen, arg: (i) => s(i.path) },
  delete_path: { label: "حذف", en: "Delete", icon: Trash2, arg: (i) => s(i.path) },
  move_path: { label: "نقل", en: "Move", icon: Move, arg: (i) => `${s(i.from)} ← ${s(i.to)}` },
  make_dir: { label: "مجلد", en: "New folder", icon: FolderPlus, arg: (i) => s(i.path) },
  list_dir: { label: "استعراض", en: "Browse", icon: FolderOpen, arg: (i) => s(i.path ?? ".") },
  glob: { label: "بحث عن ملفات", en: "Find files", icon: FileSearch, arg: (i) => s(i.pattern) },
  grep: { label: "بحث في المحتوى", en: "Search content", icon: Search, arg: (i) => s(i.pattern) },
  system_info: { label: "فحص النظام", en: "System info", icon: Cpu, arg: (i) => s(i.section) },
  free_port: { label: "منفذ حر", en: "Free port", icon: Cpu },
  web_search: { label: "بحث في الويب", en: "Web search", icon: Globe, arg: (i) => s(i.query) },
  web_fetch: { label: "جلب صفحة", en: "Fetch page", icon: Globe, arg: (i) => short(s(i.url), 60) },
  web_open: { label: "فتح موقع", en: "Open site", icon: Globe, arg: (i) => short(s(i.target), 60) },
  browser_nav: { label: "تنقل رجوع/تقدم", en: "Back/forward navigation", icon: Play, arg: (i, lang) => i.dir === "back" ? lang === "en" ? "Back" : "رجوع" : i.dir === "forward" ? lang === "en" ? "Forward" : "تقدم" : s(i.dir) },
  preview_open: { label: "فتح المعاينة", en: "Open preview", icon: Play, arg: (i) => i.port ? `localhost:${i.port}` : s(i.url ?? i.path) },
  preview_reload: { label: "إعادة تحميل", en: "Reload", icon: Play },
  preview_close: { label: "إغلاق المعاينة", en: "Close preview", icon: Eye },
  browser_screenshot: { label: "لقطة شاشة", en: "Screenshot", icon: Camera },
  browser_snapshot: { label: "قراءة الصفحة", en: "Read page", icon: Eye },
  browser_click: { label: "نقر", en: "Click", icon: MousePointerClick, arg: (i) => i.text ? s(i.text) : i.ref != null ? `#${i.ref}` : s(i.selector ?? `${i.x},${i.y}`) },
  browser_type: { label: "كتابة في حقل", en: "Type in field", icon: Keyboard, arg: (i) => short(s(i.value), 40) },
  browser_press: { label: "ضغط مفتاح", en: "Press key", icon: Keyboard, arg: (i) => s(i.key) },
  browser_scroll: { label: "تمرير", en: "Scroll", icon: Eye },
  browser_wait: { label: "انتظار", en: "Wait", icon: Eye },
  browser_console: { label: "قراءة Console", en: "Read console", icon: SquareTerminal },
  browser_resize: { label: "تغيير الحجم", en: "Resize", icon: Eye, arg: (i) => s(i.device) },
  browser_eval: { label: "تنفيذ JS", en: "Run JS", icon: WandSparkles, arg: (i) => short(s(i.js), 60) },
  browser_audit: { label: "فحص شامل للصفحة", en: "Full page audit", icon: Eye },
  browser_upload: { label: "رفع ملف", en: "Upload file", icon: Paperclip, arg: (i) => short(s(i.paths), 60) },
  visual_check: { label: "فحص بصري شامل", en: "Full visual check", icon: Camera },
  skill_read: { label: "قراءة مهارة", en: "Read skill", icon: Sparkles, arg: (i) => s(i.id) },
  skill_list: { label: "فهرس المهارات", en: "Skills index", icon: Sparkles },
  skill_save: { label: "حفظ مهارة", en: "Save skill", icon: Sparkles, arg: (i) => s(i.label || i.id) },
  skill_delete: { label: "حذف مهارة", en: "Delete skill", icon: Trash2, arg: (i) => s(i.id) },
  worktree_create: { label: "نسخة عمل معزولة", en: "Isolated worktree", icon: GitCommitHorizontal, arg: (i) => s(i.branch) },
  worktree_list: { label: "نسخ العمل", en: "Worktrees", icon: GitCommitHorizontal },
  worktree_remove: { label: "إزالة نسخة عمل", en: "Remove worktree", icon: Trash2, arg: (i) => s(i.path) },
  spawn_agent: {
    label: "تشغيل وكيل",
    en: "Run agent",
    icon: Bot,
    arg: (i, lang) => `${i.agent === "execute" ? lang === "en" ? "Execute agent" : "وكيل تنفيذ" : lang === "en" ? "Explore agent" : "وكيل استكشاف"} · ${short(s(i.title || i.prompt), 60)}`
  },
  computer: {
    label: "تحكم بسطح المكتب",
    en: "Desktop control",
    icon: MousePointerClick,
    arg: (i, lang) => {
      const act = s(i.action);
      const cx = Array.isArray(i.coordinate) ? i.coordinate[0] : i.x;
      const cy = Array.isArray(i.coordinate) ? i.coordinate[1] : i.y;
      const pos = cx != null && cy != null ? `(${cx}, ${cy})` : "";
      const tgt = i.target ? `«${short(s(i.target), 28)}» ` : "";
      if (lang === "en") {
        const map2 = {
          screenshot: "desktop screenshot",
          inspect_ui: "Scan interactive elements (UIA)",
          left_click: `Left click ${tgt}${pos}${i.text ? ` + type "${short(s(i.text), 24)}"` : ""}`,
          double_click: `Double click ${tgt}${pos}`,
          triple_click: `Triple click ${tgt}${pos}`,
          right_click: `Right click ${tgt}${pos}`,
          middle_click: `Middle click ${tgt}${pos}`,
          mouse_move: `Move mouse ${tgt}${pos}`,
          left_click_drag: `Drag and drop to ${pos}`,
          type: `Type ${tgt}${pos}: "${short(s(i.text), 35)}"`,
          key: `Key: ${s(i.key || i.text)}${i.key && i.text && i.text !== i.key ? ` + type "${short(s(i.text), 24)}"` : ""}`,
          hold_key: `Hold key: ${s(i.key || i.text)}`,
          scroll: `Scroll ${s(i.direction || "down")}`,
          wait: `Wait ${s(i.duration ?? 1)}s`,
          cursor_position: "Read cursor position",
          clipboard_read: "Read clipboard",
          clipboard_write: `Copy to clipboard: "${short(s(i.text), 30)}"`,
          batch: `Command chain (${Array.isArray(i.steps) ? i.steps.length : 0} steps)`
        };
        return map2[act] ?? `${act} ${tgt}${pos}`.trim();
      }
      const map = {
        screenshot: "لقطة شاشة لسطح المكتب",
        inspect_ui: "مسح العناصر التفاعلية (UIA)",
        left_click: `نقر أيسر ${tgt}${pos}${i.text ? ` + كتابة «${short(s(i.text), 24)}»` : ""}`,
        double_click: `نقر مزدوج ${tgt}${pos}`,
        triple_click: `نقر ثلاثي ${tgt}${pos}`,
        right_click: `نقر أيمن ${tgt}${pos}`,
        middle_click: `نقر أوسط ${tgt}${pos}`,
        mouse_move: `تحريك الماوس ${tgt}${pos}`,
        left_click_drag: `سحب وإفلات إلى ${pos}`,
        type: `كتابة ${tgt}${pos}: «${short(s(i.text), 35)}»`,
        key: `مفتاح: ${s(i.key || i.text)}${i.key && i.text && i.text !== i.key ? ` + كتابة «${short(s(i.text), 24)}»` : ""}`,
        hold_key: `ضغط مطوّل: ${s(i.key || i.text)}`,
        scroll: `تمرير ${s(i.direction || "down")}`,
        wait: `انتظار ${s(i.duration ?? 1)}ث`,
        cursor_position: "قراءة موقع المؤشر",
        clipboard_read: "قراءة الحافظة",
        clipboard_write: `نسخ للحافظة: «${short(s(i.text), 30)}»`,
        batch: `سلسلة أوامر (${Array.isArray(i.steps) ? i.steps.length : 0} خطوات)`
      };
      return map[act] ?? `${act} ${tgt}${pos}`.trim();
    }
  },
  desktop_app: {
    label: "تطبيقات سطح المكتب",
    en: "Desktop apps",
    icon: Cpu,
    arg: (i, lang) => {
      const act = s(i.action);
      if (lang === "en") {
        if (act === "open_app") return `Open app: ${s(i.app)}`;
        if (act === "open_url") return `Open URL: ${short(s(i.url), 40)}`;
        if (act === "focus_window") return `Focus: ${s(i.window_title || i.app)}`;
        if (act === "list_windows") return "Open windows list";
        if (act === "minimize_studio") return "Minimize studio for direct work";
        if (act === "restore_studio") return "Show studio window";
        return act;
      }
      if (act === "open_app") return `فتح تطبيق: ${s(i.app)}`;
      if (act === "open_url") return `فتح رابط: ${short(s(i.url), 40)}`;
      if (act === "focus_window") return `التركيز على: ${s(i.window_title || i.app)}`;
      if (act === "list_windows") return "قائمة النوافذ المفتوحة";
      if (act === "minimize_studio") return "تصغير البرنامج للعمل المباشر";
      if (act === "restore_studio") return "إظهار نافذة البرنامج";
      return act;
    }
  },
  progress: {
    label: "تحديث خطة العمل",
    en: "Work plan update",
    icon: ListChecks,
    arg: (i, lang) => `${Array.isArray(i.done) ? i.done.length : 0}/${Array.isArray(i.plan) ? i.plan.length : 0}${lang === "en" ? " steps done" : " خطوات منجزة"}`
  }
};
const CAT = {
  read_file: "read",
  list_dir: "read",
  list_projects: "read",
  read_process_output: "read",
  list_processes: "read",
  skill_read: "read",
  skill_list: "read",
  verify_file: "read",
  write_file: "edit",
  edit_file: "edit",
  delete_path: "edit",
  move_path: "edit",
  make_dir: "edit",
  skill_save: "edit",
  skill_delete: "edit",
  grep: "search",
  glob: "search",
  run_command: "shell",
  send_process_input: "shell",
  stop_process: "shell",
  web_search: "web",
  web_fetch: "web",
  web_open: "web",
  todo_write: "plan",
  progress: "plan",
  computer: "agent",
  desktop_app: "system",
  create_project: "project",
  open_project: "project",
  checkpoint: "project",
  worktree_create: "project",
  worktree_list: "project",
  worktree_remove: "project",
  memory_read: "memory",
  memory_write: "memory",
  memory: "memory",
  system_info: "system",
  free_port: "system",
  spawn_agent: "agent"
};
function toolCat(name) {
  const direct = CAT[name];
  if (direct) return direct;
  if (name.startsWith("preview_") || name.startsWith("browser_")) return "preview";
  return "other";
}
function toolMeta(name, input, lang) {
  const l = langOf(lang);
  if (name === "spawn_agent") {
    const raw = input ?? {};
    const isExec = raw.agent === "execute";
    return {
      label: l === "en" ? isExec ? "Execute agent" : "Explore agent" : isExec ? "وكيل التنفيذ" : "وكيل الاستكشاف",
      icon: isExec ? Zap : Compass,
      arg: short(s(raw.title || raw.prompt), 65),
      cat: "agent"
    };
  }
  const m2 = META[name] ?? { label: name, en: name, icon: WandSparkles };
  let arg = "";
  try {
    arg = m2.arg ? m2.arg(input ?? {}, l) : "";
  } catch {
  }
  return { label: l === "en" ? m2.en : m2.label, icon: m2.icon, arg, cat: toolCat(name) };
}
const HEAD = /^(\d+)\.\s+(.+)$/;
function domainOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url.slice(0, 48);
  }
}
function parseSearchSources(output) {
  const out = [];
  let current2 = null;
  for (const raw of output.split("\n")) {
    if (!raw.trim()) continue;
    const head = HEAD.exec(raw);
    if (head) {
      current2 = { n: Number(head[1]), title: head[2].trim(), url: "", domain: "", snippet: "" };
      out.push(current2);
      continue;
    }
    if (!current2) continue;
    const line = raw.trim();
    if (!current2.url && /^https?:\/\//i.test(line)) {
      current2.url = line;
      current2.domain = domainOf(line);
      continue;
    }
    if (!current2.snippet) current2.snippet = line;
  }
  return out.filter((s2) => s2.url);
}
const LCS_CELL_LIMIT = 4e6;
const splitLines = (s2) => s2 === "" ? [] : s2.split("\n");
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
const KIND_LABEL = {
  create: { ar: "أُنشئ", en: "Created" },
  modify: { ar: "عُدّل", en: "Modified" },
  append: { ar: "أُلحق", en: "Appended" },
  delete: { ar: "حُذف", en: "Deleted" }
};
const MAX_DIFF_ROWS = 1500;
function DiffView({ diff }) {
  const { lang } = useLang();
  const allLines = reactExports.useMemo(() => diffLines(diff.before, diff.after), [diff]);
  const lines = allLines.slice(0, MAX_DIFF_ROWS);
  return /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "mt-1 overflow-hidden rounded-xl border border-hair bg-bg", dir: "ltr", children: [
    /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "flex items-center gap-2 border-b border-hair px-3 py-1.5 text-[11.5px]", children: [
      /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "font-medium text-mute", children: KIND_LABEL[diff.kind][lang] }),
      /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "mono min-w-0 flex-1 truncate text-faint", style: { unicodeBidi: "plaintext" }, children: diff.path }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { className: "num shrink-0 text-jade", children: [
        "+",
        diff.added
      ] }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { className: "num shrink-0 text-coral", children: [
        "−",
        diff.removed
      ] })
    ] }),
    /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "max-h-96 overflow-auto", children: [
      /* @__PURE__ */ jsxRuntimeExports.jsx("table", { className: "w-full border-collapse text-[11.5px]", children: /* @__PURE__ */ jsxRuntimeExports.jsx("tbody", { children: lines.map((l, n) => /* @__PURE__ */ jsxRuntimeExports.jsxs("tr", { className: l.kind === "add" ? "diff-add" : l.kind === "del" ? "diff-del" : void 0, children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx("td", { className: "num diff-no w-10 select-none px-2 text-end align-top", children: l.oldNo ?? "" }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("td", { className: "num diff-no w-10 select-none px-2 text-end align-top", children: l.newNo ?? "" }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("td", { className: "diff-code whitespace-pre px-2 align-top", children: l.text || " " })
      ] }, n)) }) }),
      allLines.length > MAX_DIFF_ROWS && /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "border-t border-hair px-3 py-1.5 text-[11px] text-faint", children: lang === "ar" ? `عُرضت ${MAX_DIFF_ROWS} من ${allLines.length} سطراً — افتح الملف في الكود لرؤية الباقي.` : `Showing ${MAX_DIFF_ROWS} of ${allLines.length} lines — open the file in Code to see the rest.` })
    ] })
  ] });
}
const PATHS = {
  github: "M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12",
  supabase: "M11.9 1.036c-.015-.986-1.26-1.41-1.874-.637L.764 12.05C-.33 13.427.65 15.455 2.409 15.455h9.579l.113 7.51c.014.985 1.259 1.408 1.873.636l9.262-11.653c1.093-1.375.113-3.403-1.645-3.403h-9.642z",
  gumroad: "M12 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0Zm-.007 5.12c4.48 0 5.995 3.025 6.064 4.744h-3.239c-.069-.962-.897-2.406-2.896-2.406-2.136 0-3.514 1.857-3.514 4.126 0 2.27 1.378 4.125 3.514 4.125 1.93 0 2.758-1.512 3.103-3.025h-3.103v-1.238h6.509v6.327h-2.855v-3.989c-.207 1.444-1.102 4.264-4.617 4.264-3.516 0-5.584-2.82-5.584-6.326 0-3.645 2.276-6.602 6.618-6.602z"
};
function PlatformIcon({ id, size = 18, className }) {
  const path = PATHS[id];
  if (path) {
    return /* @__PURE__ */ jsxRuntimeExports.jsx("svg", { viewBox: "0 0 24 24", width: size, height: size, fill: "currentColor", "aria-hidden": true, focusable: "false", className, children: /* @__PURE__ */ jsxRuntimeExports.jsx("path", { d: path }) });
  }
  return /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: ["int-mono", className].filter(Boolean).join(" "), style: { fontSize: Math.round(size * 0.62) }, "aria-hidden": true, children: PLATFORMS[id].name.en.charAt(0).toUpperCase() });
}
const platformAccent = (id) => PLATFORMS[id].accent;
const MAX_ROWS$1 = 20;
const MAX_COLUMNS = 6;
const MAX_CELL = 90;
const cell = (v) => {
  if (v === null || v === void 0) return "—";
  if (typeof v === "string") return v.length > MAX_CELL ? `${v.slice(0, MAX_CELL)}…` : v;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  if (Array.isArray(v)) return v.length ? v.map((x) => typeof x === "object" ? "…" : String(x)).join("، ").slice(0, MAX_CELL) : "—";
  return JSON.stringify(v).slice(0, MAX_CELL);
};
function parseJson(text) {
  const trimmed = text.trim();
  if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) return void 0;
  try {
    return JSON.parse(trimmed);
  } catch {
    return void 0;
  }
}
function ValueView({ value, depth }) {
  if (value === null || value === void 0 || typeof value !== "object") return /* @__PURE__ */ jsxRuntimeExports.jsx("span", { dir: "auto", children: cell(value) });
  if (Array.isArray(value)) {
    const rows = value.filter((x) => !!x && typeof x === "object" && !Array.isArray(x));
    if (!rows.length) return /* @__PURE__ */ jsxRuntimeExports.jsx("span", { dir: "auto", children: cell(value) });
    const columns = [...new Set(rows.slice(0, MAX_ROWS$1).flatMap((r) => Object.keys(r)))].slice(0, MAX_COLUMNS);
    return /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "int-table-wrap", children: [
      /* @__PURE__ */ jsxRuntimeExports.jsxs("table", { className: "int-table", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx("thead", { children: /* @__PURE__ */ jsxRuntimeExports.jsx("tr", { children: columns.map((c) => /* @__PURE__ */ jsxRuntimeExports.jsx("th", { children: c }, c)) }) }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("tbody", { children: rows.slice(0, MAX_ROWS$1).map((row, i) => /* @__PURE__ */ jsxRuntimeExports.jsx("tr", { children: columns.map((c) => /* @__PURE__ */ jsxRuntimeExports.jsx("td", { dir: "auto", children: cell(row[c]) }, c)) }, i)) })
      ] }),
      rows.length > MAX_ROWS$1 && /* @__PURE__ */ jsxRuntimeExports.jsxs("p", { className: "int-more", children: [
        rows.length - MAX_ROWS$1,
        "+"
      ] })
    ] });
  }
  const entries = Object.entries(value);
  if (depth >= 2) return /* @__PURE__ */ jsxRuntimeExports.jsx("span", { dir: "auto", children: cell(value) });
  return /* @__PURE__ */ jsxRuntimeExports.jsx("dl", { className: "int-kv", children: entries.slice(0, 24).map(([key, v]) => /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "int-kv-row", children: [
    /* @__PURE__ */ jsxRuntimeExports.jsx("dt", { children: key }),
    /* @__PURE__ */ jsxRuntimeExports.jsx("dd", { children: /* @__PURE__ */ jsxRuntimeExports.jsx(ValueView, { value: v, depth: depth + 1 }) })
  ] }, key)) });
}
function ResultView({ output }) {
  const data = reactExports.useMemo(() => parseJson(output), [output]);
  if (data === void 0) return /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "int-text", dir: "auto", children: output });
  return /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "int-result", children: /* @__PURE__ */ jsxRuntimeExports.jsx(ValueView, { value: data, depth: 0 }) });
}
const IntegrationRow = reactExports.memo(function IntegrationRow2({ item, rowKey, open, onToggle }) {
  const { lang } = useLang();
  const parsed = parseIntegrationTool(item.name);
  const operation = reactExports.useMemo(() => parsed ? describeOperation(parsed.platform, { name: parsed.tool }, item.input) : null, [parsed, item.input]);
  if (!parsed || !operation) return null;
  const platform = PLATFORMS[parsed.platform];
  const running = item.status === "running";
  const failed = item.status === "error";
  const expandable = !!(item.output || operation.details.length);
  const bodyId = `${rowKey}-body`;
  const headline = operation.details[0];
  return /* @__PURE__ */ jsxRuntimeExports.jsxs(jsxRuntimeExports.Fragment, { children: [
    /* @__PURE__ */ jsxRuntimeExports.jsxs(
      "button",
      {
        type: "button",
        onClick: () => expandable && onToggle(rowKey),
        "aria-expanded": expandable ? open : void 0,
        "aria-controls": expandable ? bodyId : void 0,
        "aria-disabled": !expandable,
        "data-status": item.status,
        "data-open": open,
        className: `ev-row ev-tool int-row group flex w-full items-center gap-2 r-2 px-2 py-1 text-start transition ${expandable ? "cursor-pointer" : "cursor-default"}`,
        children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "int-row-icon", style: { color: platformAccent(parsed.platform) }, children: /* @__PURE__ */ jsxRuntimeExports.jsx(PlatformIcon, { id: parsed.platform, size: 15 }) }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "int-row-platform shrink-0 t-2xs", children: platform.name[lang] }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: `shrink-0 t-xs font-medium ${running ? "stage-wave" : "ev-label"}`, children: operation.title[lang] }),
          headline && /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "ev-arg mono min-w-0 truncate t-2xs", dir: "ltr", children: headline.value }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "flex-1" }),
          running ? /* @__PURE__ */ jsxRuntimeExports.jsx(LoaderCircle, { size: 12, className: "spin shrink-0 text-brass-hi" }) : failed ? /* @__PURE__ */ jsxRuntimeExports.jsx(X, { size: 12, strokeWidth: 2.8, className: "shrink-0 text-coral" }) : null,
          item.ms != null && !running && /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "ev-time num shrink-0 t-2xs", children: item.ms < 1e3 ? `${item.ms}ms` : `${(item.ms / 1e3).toFixed(1)}s` }),
          expandable && /* @__PURE__ */ jsxRuntimeExports.jsx(ChevronDown, { size: 12, className: `ev-chevron shrink-0 transition ${open ? "rotate-180 opacity-90" : ""}` })
        ]
      }
    ),
    open && /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { id: bodyId, role: "region", "aria-label": L(lang, "تفاصيل العملية", "Operation details"), className: "ev-details int-details", children: [
      /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "int-summary", children: operation.summary[lang] }),
      operation.details.length > 0 && /* @__PURE__ */ jsxRuntimeExports.jsx("dl", { className: "int-kv", children: operation.details.map((d, i) => /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "int-kv-row", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx("dt", { children: d.label[lang] }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("dd", { dir: "auto", children: d.value })
      ] }, `${d.label.en}-${i}`)) }),
      item.output && /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "int-output", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "int-output-label", children: failed ? L(lang, "سبب الفشل", "Failure reason") : L(lang, "النتيجة", "Result") }),
        /* @__PURE__ */ jsxRuntimeExports.jsx(ResultView, { output: item.output })
      ] })
    ] })
  ] });
});
const ThinkPill = reactExports.memo(function ThinkPill2({
  item,
  open: openProp,
  onToggle
}) {
  const [innerOpen, setInnerOpen] = reactExports.useState(false);
  const { lang } = useLang();
  const controlled = openProp !== void 0 && onToggle !== void 0;
  const open = controlled ? openProp : innerOpen;
  const live = !!item.streaming;
  const trimmed = item.text.trim();
  const hasText = trimmed.length > 0;
  const previewLine = reactExports.useMemo(() => {
    if (!hasText) return "";
    const lines = trimmed.split("\n").map((l) => l.trim()).filter(Boolean);
    const last = lines[lines.length - 1] ?? "";
    return last.replace(/^[#*>-]+\s*/, "").slice(0, 120);
  }, [trimmed, hasText]);
  const toggle = () => {
    if (!hasText) return;
    if (controlled) onToggle();
    else setInnerOpen((v) => !v);
  };
  const bodyId = `think-body-${item.id}`;
  return /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "think-flat", children: [
    /* @__PURE__ */ jsxRuntimeExports.jsxs(
      "button",
      {
        type: "button",
        onClick: toggle,
        "aria-expanded": hasText ? open : void 0,
        "aria-disabled": !hasText,
        "aria-controls": hasText ? bodyId : void 0,
        "aria-label": lang === "ar" ? "تفكير النموذج" : "Model thinking",
        "data-open": open,
        className: `ev-row ev-tool group flex w-full items-center gap-2 r-2 px-2 py-1 text-start transition ${hasText ? "cursor-pointer" : "cursor-default"}`,
        children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: `ev-icon ${live ? "text-brass-hi" : "text-faint"}`, children: /* @__PURE__ */ jsxRuntimeExports.jsx(Brain, { size: 15, strokeWidth: 1.8 }) }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: `shrink-0 t-xs font-medium ${live ? "stage-wave" : "ev-label"}`, children: live ? lang === "ar" ? "يفكّر" : "Thinking" : lang === "ar" ? "الاستدلال" : "Reasoning" }),
          !open && previewLine && /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "ev-arg min-w-0 truncate t-2xs", dir: "auto", children: previewLine }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "flex-1" }),
          hasText && /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "ev-time num shrink-0 t-2xs", children: trimmed.length > 999 ? `${(trimmed.length / 1e3).toFixed(1)}k` : `${trimmed.length}` }),
          hasText && /* @__PURE__ */ jsxRuntimeExports.jsx(ChevronDown, { size: 12, className: `ev-chevron shrink-0 transition ${open ? "rotate-180 opacity-90" : ""}` })
        ]
      }
    ),
    hasText && open && /* @__PURE__ */ jsxRuntimeExports.jsx("div", { id: bodyId, role: "region", "aria-label": lang === "ar" ? "نصّ التفكير" : "Thinking text", dir: "auto", className: "ev-details max-h-64 overflow-auto rounded-lg border border-hair/50 bg-bg/60 px-3 py-2 t-xs leading-relaxed whitespace-pre-wrap text-mute", children: trimmed })
  ] });
});
const MAX_ROWS = 200;
const FILE_NAV_TOOLS = /* @__PURE__ */ new Set(["read_file", "write_file", "edit_file"]);
const SHELL_NAV_TOOLS = /* @__PURE__ */ new Set(["run_command", "read_process_output"]);
const fmtMs = (ms) => ms < 1e3 ? `${ms}ms` : `${(ms / 1e3).toFixed(1)}s`;
function SubAgentCard({ item }) {
  const [open, setOpen] = reactExports.useState(false);
  const { lang } = useLang();
  const raw = item.input ?? {};
  const isExec = raw.agent === "execute";
  const title = String(raw.title || (lang === "en" ? isExec ? "Execute task" : "Explore task" : isExec ? "مهمة تنفيذ" : "مهمة استكشاف")).trim();
  const promptText = String(raw.prompt || "").trim();
  const running = item.status === "running";
  const isErr = item.status === "error";
  const lines = reactExports.useMemo(() => (item.output ?? "").split("\n").filter(Boolean), [item.output]);
  const lastLiveLine = reactExports.useMemo(() => {
    for (let i = lines.length - 1; i >= 0; i--) {
      if (lines[i].startsWith("▸") || lines[i].startsWith("✓") || lines[i].startsWith("✗") || lines[i].startsWith("⚡")) return lines[i];
    }
    return lines[lines.length - 1] ?? "";
  }, [lines]);
  const opCount = reactExports.useMemo(() => lines.filter((l) => l.startsWith("✓") || l.startsWith("✗")).length, [lines]);
  return /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "subagent-card", "data-kind": isExec ? "execute" : "explore", "data-status": item.status, children: [
    /* @__PURE__ */ jsxRuntimeExports.jsxs(
      "button",
      {
        type: "button",
        onClick: () => setOpen((v) => !v),
        "aria-expanded": open,
        className: "subagent-head flex w-full items-center gap-2.5 text-start transition",
        children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "subagent-orb", children: running ? /* @__PURE__ */ jsxRuntimeExports.jsx(LoaderCircle, { size: 13, className: "spin" }) : isExec ? /* @__PURE__ */ jsxRuntimeExports.jsx(Zap, { size: 13 }) : /* @__PURE__ */ jsxRuntimeExports.jsx(Compass, { size: 13 }) }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "subagent-badge", children: isExec ? L(lang, "وكيل التنفيذ", "Execute agent") : L(lang, "وكيل الاستكشاف", "Explore agent") }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "min-w-0 flex-1 truncate t-xs font-semibold text-ink", children: title }),
          opCount > 0 && /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { className: "num shrink-0 rounded-full bg-bg/70 px-2 py-0.5 t-2xs text-mute", children: [
            opCount,
            " ",
            L(lang, "خطوة", "steps")
          ] }),
          running ? /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "subagent-live-pill", children: L(lang, "نشط الآن", "Active now") }) : isErr ? /* @__PURE__ */ jsxRuntimeExports.jsx(X, { size: 12, strokeWidth: 3, className: "shrink-0 text-mute" }) : /* @__PURE__ */ jsxRuntimeExports.jsx(Check, { size: 12, strokeWidth: 2.8, className: "shrink-0 text-jade" }),
          item.ms != null && !running && /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "num shrink-0 t-2xs text-faint", children: fmtMs(item.ms) }),
          /* @__PURE__ */ jsxRuntimeExports.jsx(ChevronDown, { size: 12, className: `shrink-0 text-faint transition ${open ? "rotate-180" : ""}` })
        ]
      }
    ),
    running && lastLiveLine && !open && /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "subagent-ticker mono truncate", dir: "auto", children: lastLiveLine }),
    open && /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "subagent-body", children: [
      promptText && /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "subagent-mission", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "t-2xs font-semibold text-faint", children: L(lang, "المهمة الموكلة:", "Assigned task:") }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "mt-0.5 whitespace-pre-wrap t-xs text-mute", children: promptText })
      ] }),
      item.output && /* @__PURE__ */ jsxRuntimeExports.jsx("pre", { className: "subagent-output mono max-h-72 overflow-auto whitespace-pre-wrap break-words t-xs", children: item.output })
    ] })
  ] });
}
function ToolDetails({ item }) {
  const [showInput, setShowInput] = reactExports.useState(false);
  const [copied, setCopied] = reactExports.useState(false);
  const { lang } = useLang();
  const openFileInStage = useStore((s2) => s2.openFileInStage);
  const setTab = useStore((s2) => s2.setTab);
  const sources = reactExports.useMemo(() => item.name === "web_search" ? parseSearchSources(item.output ?? "") : [], [item.name, item.output]);
  const filePath = reactExports.useMemo(() => {
    if (!FILE_NAV_TOOLS.has(item.name) || !item.input || typeof item.input !== "object") return "";
    const p = item.input.path;
    return typeof p === "string" ? p.trim() : "";
  }, [item.name, item.input]);
  const copyOut = async () => {
    if (!item.output) return;
    try {
      await navigator.clipboard.writeText(item.output);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
    }
  };
  return /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "mt-1 mb-1.5 space-y-2 rounded-lg border border-hair/60 bg-bg/60 p-2.5", children: [
    /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "flex flex-wrap items-center gap-2 text-[11px] text-faint", children: [
      /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "mono", children: item.name }),
      /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "flex-1" }),
      filePath && /* @__PURE__ */ jsxRuntimeExports.jsxs(
        "button",
        {
          type: "button",
          onClick: () => openFileInStage(filePath),
          className: "inline-flex items-center gap-1 rounded-md border border-hair bg-surface px-2 py-0.5 text-[11px] text-mute transition hover:border-brass/50 hover:text-ink",
          children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx(CodeXml, { size: 11 }),
            " ",
            L(lang, "فتح في الكود", "Open in code")
          ]
        }
      ),
      SHELL_NAV_TOOLS.has(item.name) && /* @__PURE__ */ jsxRuntimeExports.jsxs(
        "button",
        {
          type: "button",
          onClick: () => setTab("terminal"),
          className: "inline-flex items-center gap-1 rounded-md border border-hair bg-surface px-2 py-0.5 text-[11px] text-mute transition hover:border-brass/50 hover:text-ink",
          children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx(SquareTerminal, { size: 11 }),
            " ",
            L(lang, "عرض في الطرفية", "Show in terminal")
          ]
        }
      ),
      item.output && /* @__PURE__ */ jsxRuntimeExports.jsxs(
        "button",
        {
          type: "button",
          onClick: () => void copyOut(),
          className: "inline-flex items-center gap-1 rounded-md border border-hair bg-surface px-2 py-0.5 text-[11px] text-mute transition hover:text-ink",
          children: [
            copied ? /* @__PURE__ */ jsxRuntimeExports.jsx(Check, { size: 11, className: "text-jade" }) : /* @__PURE__ */ jsxRuntimeExports.jsx(Copy, { size: 11 }),
            copied ? L(lang, "نُسخ", "Copied") : L(lang, "نسخ المخرجات", "Copy output")
          ]
        }
      ),
      /* @__PURE__ */ jsxRuntimeExports.jsx(
        "button",
        {
          type: "button",
          onClick: () => setShowInput((v) => !v),
          className: "rounded-md px-1.5 py-0.5 text-[11px] text-faint transition hover:bg-raised hover:text-mute",
          children: showInput ? L(lang, "إخفاء المعطيات", "Hide inputs") : L(lang, "المعطيات", "Inputs")
        }
      )
    ] }),
    showInput && /* @__PURE__ */ jsxRuntimeExports.jsx("pre", { className: "mono max-h-36 overflow-auto rounded-md border border-hair/50 bg-surface/70 p-2 whitespace-pre-wrap break-all t-2xs text-faint", children: JSON.stringify(item.input, null, 2) }),
    item.diff && /* @__PURE__ */ jsxRuntimeExports.jsx(DiffView, { diff: item.diff }),
    sources.length > 0 && /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "flex flex-col gap-1.5", children: sources.map((s2) => /* @__PURE__ */ jsxRuntimeExports.jsxs("a", { className: "source-chip", href: s2.url, target: "_blank", rel: "noreferrer noopener", title: s2.snippet, children: [
      /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "source-chip-num num", children: s2.n }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { className: "min-w-0 flex-1", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "source-chip-title block truncate", children: s2.title || s2.domain }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "source-chip-domain block truncate", dir: "ltr", children: s2.domain })
      ] })
    ] }, s2.n)) }),
    item.output && /* @__PURE__ */ jsxRuntimeExports.jsx("pre", { className: "mono max-h-64 overflow-auto rounded-md border border-hair/40 bg-surface/50 p-2.5 whitespace-pre-wrap break-words t-xs text-mute", children: item.output }),
    item.image && /* @__PURE__ */ jsxRuntimeExports.jsx("img", { src: item.image, alt: L(lang, "لقطة شاشة من المعاينة", "Preview screenshot"), className: "max-h-64 w-full r-3 border border-hair/50 object-contain bg-surface" })
  ] });
}
const shellWord = (item, lang) => {
  if (item.status === "running") return null;
  const out = item.output ?? "";
  const m2 = out.match(/exit code:\s*(-?\d+)/) ?? out.match(/انته[تى] برمز\s*(-?\d+)/);
  const code = m2 ? Number(m2[1]) : null;
  const ok = code === null ? item.status === "ok" : code === 0;
  return ok ? lang === "en" ? "Passed" : "نجح" : lang === "en" ? "Failed" : "فشل";
};
const FlowRow = reactExports.memo(function FlowRow2({ row, open, onToggle }) {
  const { lang } = useLang();
  if (row.type === "think") {
    return /* @__PURE__ */ jsxRuntimeExports.jsx(ThinkPill, { item: row.item, open, onToggle: () => onToggle(row.key) });
  }
  if (row.type !== "tool") return null;
  if (row.item.name === "spawn_agent") return /* @__PURE__ */ jsxRuntimeExports.jsx(SubAgentCard, { item: row.item });
  if (parseIntegrationTool(row.item.name)) return /* @__PURE__ */ jsxRuntimeExports.jsx(IntegrationRow, { item: row.item, rowKey: row.key, open, onToggle });
  const m2 = toolMeta(row.item.name, row.item.input, lang);
  const Icon = m2.icon;
  const diff = row.item.diff;
  const failWord = shellWord(row.item, lang);
  const okWord = lang === "en" ? "Passed" : "نجح";
  const running = row.item.status === "running";
  const isErr = row.item.status === "error";
  const rowBodyId = `${row.key}-body`;
  const expandable = !!(diff || row.item.output || row.item.image || row.item.input);
  return /* @__PURE__ */ jsxRuntimeExports.jsxs(jsxRuntimeExports.Fragment, { children: [
    /* @__PURE__ */ jsxRuntimeExports.jsxs(
      "button",
      {
        type: "button",
        onClick: () => expandable && onToggle(row.key),
        "aria-expanded": expandable ? open : void 0,
        "aria-controls": expandable ? rowBodyId : void 0,
        "aria-disabled": !expandable,
        "data-status": row.item.status,
        "data-open": open,
        className: `ev-row ev-tool group flex w-full items-center gap-2 r-2 px-2 py-1 text-start transition ${expandable ? " cursor-pointer" : "cursor-default"}`,
        children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "ev-icon", style: { color: CATS[m2.cat].color }, children: /* @__PURE__ */ jsxRuntimeExports.jsx(Icon, { size: 15, strokeWidth: 1.9 }) }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: `shrink-0 t-xs font-medium ${running ? "stage-wave" : "ev-label"}`, children: m2.label }),
          m2.arg && /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "ev-arg mono min-w-0 truncate t-2xs", dir: "ltr", children: m2.arg }),
          diff && (diff.added > 0 || diff.removed > 0) && /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { className: "ev-diff num shrink-0 t-2xs", dir: "ltr", children: [
            diff.added > 0 && /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { className: "text-jade/90", children: [
              "+",
              diff.added
            ] }),
            diff.added > 0 && diff.removed > 0 && " ",
            diff.removed > 0 && /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { className: "text-coral/90", children: [
              "−",
              diff.removed
            ] })
          ] }),
          failWord && failWord !== okWord && /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "shrink-0 t-2xs font-medium text-coral/90", children: failWord }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "flex-1" }),
          running ? /* @__PURE__ */ jsxRuntimeExports.jsx(LoaderCircle, { size: 12, className: "spin shrink-0 text-brass-hi" }) : isErr ? /* @__PURE__ */ jsxRuntimeExports.jsx(X, { size: 12, strokeWidth: 2.8, className: "shrink-0 text-coral" }) : null,
          row.item.ms != null && !running && /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "ev-time num shrink-0 t-2xs", children: fmtMs(row.item.ms) }),
          expandable && /* @__PURE__ */ jsxRuntimeExports.jsx(ChevronDown, { size: 12, className: `ev-chevron shrink-0 transition ${open ? "rotate-180 opacity-90" : ""}` })
        ]
      }
    ),
    open && /* @__PURE__ */ jsxRuntimeExports.jsx("div", { id: rowBodyId, role: "region", "aria-label": L(lang, "تفاصيل الأداة", "Tool details"), className: "ev-details", children: /* @__PURE__ */ jsxRuntimeExports.jsx(ToolDetails, { item: row.item }) })
  ] });
});
function NodeHead({ done, active, kind, children }) {
  return /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "stage-head", "data-done": done, "data-active": active, "data-kind": kind, children: [
    /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "stage-node", "aria-hidden": true, children: done ? /* @__PURE__ */ jsxRuntimeExports.jsx(Check, { size: 10, strokeWidth: 3, className: "text-jade" }) : /* @__PURE__ */ jsxRuntimeExports.jsx(LoaderCircle, { size: 11, className: "spin text-brass-hi" }) }),
    children
  ] });
}
const windowStart = (entries) => {
  let rows = 0;
  for (let i = entries.length - 1; i >= 0; i--) {
    if (entries[i].type === "row" && ++rows > MAX_ROWS) return i + 1;
  }
  return 0;
};
const opensBranch = (e) => e.type === "stage" || e.type === "item" && e.item.kind === "assistant";
const isRunningTool = (e) => e.type === "row" && e.row.type === "tool" && e.row.item.status === "running";
const branchesOf = (entries, start) => {
  const out = [];
  for (let i = start; i < entries.length; i++) {
    const e = entries[i];
    if (opensBranch(e)) out.push({ head: e, headIndex: i, body: [] });
    else if (out.length) out[out.length - 1].body.push(e);
    else out.push({ head: null, headIndex: i, body: [e] });
  }
  return out;
};
const bodyKey = (e) => e.type === "item" ? e.item.id : e.row.key;
function ExecutionFlow({ entries, live, renderItem }) {
  const [openRows, setOpenRows] = reactExports.useState({});
  const [showAll, setShowAll] = reactExports.useState(false);
  const { lang } = useLang();
  const toggle = reactExports.useCallback((key) => setOpenRows((p) => ({ ...p, [key]: !p[key] })), []);
  const start = showAll ? 0 : windowStart(entries);
  const hiddenRows = entries.slice(0, start).filter((e) => e.type === "row").length;
  const branches = branchesOf(entries, start);
  const last = entries.length - 1;
  const renderBody = (e) => {
    if (e.type === "item") return /* @__PURE__ */ jsxRuntimeExports.jsx(reactExports.Fragment, { children: renderItem(e.item) }, e.item.id);
    const runningRow = isRunningTool(e);
    return /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "ev-item rise", "data-running": runningRow, children: /* @__PURE__ */ jsxRuntimeExports.jsx(FlowRow, { row: e.row, open: !!openRows[e.row.key], onToggle: toggle }) }, e.row.key);
  };
  return /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "ev-feed", "data-live": live, children: [
    start > 0 && /* @__PURE__ */ jsxRuntimeExports.jsxs(
      "button",
      {
        type: "button",
        onClick: () => setShowAll(true),
        className: "t-2xs self-start rounded px-1.5 py-0.5 text-faint transition hover:bg-raised hover:text-mute",
        children: [
          L(lang, "عرض العمليات الأقدم", "Show older operations"),
          " (",
          /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "num", children: hiddenRows }),
          ")"
        ]
      }
    ),
    branches.map((b, bi) => {
      const head = b.head;
      if (!head) {
        return /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "stage-group", "data-headless": "true", children: /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "stage-branch", children: b.body.map(renderBody) }) }, bodyKey(b.body[0]));
      }
      const done = head.type === "stage" ? !live || head.status === "done" : !(live && bi === branches.length - 1 && (b.body.length === 0 || b.body.some(isRunningTool)));
      const active = !done && bi === branches.length - 1;
      return /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "stage-group", "data-done": done, "data-active": active, children: [
        head.type === "stage" ? /* @__PURE__ */ jsxRuntimeExports.jsx(NodeHead, { done, active, kind: "stage", children: /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: `font-semibold ${!done && b.headIndex === last ? "stage-wave" : "text-ink/90"}`, dir: "auto", children: head.text }) }) : /* @__PURE__ */ jsxRuntimeExports.jsx(NodeHead, { done, active, kind: "text", children: /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "min-w-0 flex-1", children: renderItem(head.item) }) }),
        b.body.length > 0 && /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "stage-branch", children: b.body.map(renderBody) })
      ] }, head.type === "stage" ? head.key : head.item.id);
    })
  ] });
}
const ACTIVE_CHIP = "active:scale-[0.98]";
function AskCard({ item }) {
  const { lang } = useLang();
  const answer2 = useStore((s2) => s2.answer);
  const [text, setText] = reactExports.useState("");
  const bead = item.answered == null ? "running" : "ok";
  return /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "relative rise r-5 border border-brass/50 bg-brass/5 p-3.5", children: [
    /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "bead", "data-s": bead }),
    /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "mb-2.5 whitespace-pre-wrap font-medium", children: item.question }),
    item.answered != null ? /* @__PURE__ */ jsxRuntimeExports.jsxs("p", { className: "text-mute", children: [
      L(lang, "إجابتك: ", "Your answer: "),
      /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "text-ink", children: item.answered || "—" })
    ] }) : /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "space-y-2", children: [
      /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "flex flex-wrap gap-2", children: item.options?.map((o, idx) => /* @__PURE__ */ jsxRuntimeExports.jsx("button", { className: `chip ${ACTIVE_CHIP}`, onClick: () => void answer2(item.id, o), children: o }, `${o}-${idx}`)) }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "flex gap-2", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx("input", { className: "field", placeholder: L(lang, "أو اكتب إجابتك…", "Or type your answer…"), value: text, onChange: (e) => setText(e.target.value), onKeyDown: (e) => e.key === "Enter" && text.trim() && void answer2(item.id, text.trim()) }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("button", { className: "btn btn-brass", disabled: !text.trim(), onClick: () => void answer2(item.id, text.trim()), children: L(lang, "إرسال", "Send") })
      ] })
    ] })
  ] });
}
function PendingAgent() {
  const { lang } = useLang();
  return /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "pending-agent rise", role: "status", "aria-label": L(lang, "الوكيل يحضّر الرد", "Agent is preparing a reply"), children: [
    /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "pending-orb", children: /* @__PURE__ */ jsxRuntimeExports.jsx(Bot, { size: 13, strokeWidth: 1.9 }) }),
    /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { className: "pending-dots", "aria-hidden": true, children: [
      /* @__PURE__ */ jsxRuntimeExports.jsx("i", {}),
      /* @__PURE__ */ jsxRuntimeExports.jsx("i", {}),
      /* @__PURE__ */ jsxRuntimeExports.jsx("i", {})
    ] })
  ] });
}
function SkillCard({ label, id, content }) {
  const { lang } = useLang();
  const [open, setOpen] = reactExports.useState(false);
  const bodyId = `skill-${id}`;
  return /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "skill-card", children: [
    /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { type: "button", className: "skill-card-head", "aria-expanded": open, "aria-controls": bodyId, onClick: () => setOpen((v) => !v), children: [
      /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "skill-card-icon", children: /* @__PURE__ */ jsxRuntimeExports.jsx(Sparkles, { size: 13, strokeWidth: 2 }) }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { className: "min-w-0 flex-1", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "skill-card-tag", children: L(lang, "مهارة مفعّلة", "Active skill") }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "skill-card-title", children: label })
      ] }),
      /* @__PURE__ */ jsxRuntimeExports.jsx(ChevronDown, { size: 14, className: "skill-card-chev" })
    ] }),
    open && /* @__PURE__ */ jsxRuntimeExports.jsx("div", { id: bodyId, className: "skill-card-body", children: /* @__PURE__ */ jsxRuntimeExports.jsx(Md, { text: content, rtl: lang === "ar" }) })
  ] });
}
function UserText({ text }) {
  const { lang } = useLang();
  const [open, setOpen] = reactExports.useState(false);
  const [clamped, setClamped] = reactExports.useState(false);
  const ref = reactExports.useRef(null);
  reactExports.useLayoutEffect(() => {
    if (open) return;
    const el = ref.current;
    if (!el) return;
    const measure = () => setClamped(el.scrollHeight > el.clientHeight + 1);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [open, text]);
  return /* @__PURE__ */ jsxRuntimeExports.jsxs(jsxRuntimeExports.Fragment, { children: [
    /* @__PURE__ */ jsxRuntimeExports.jsx("p", { ref, dir: "auto", className: "message-user-text", "data-clamped": !open, children: text }),
    clamped && /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { type: "button", className: "message-more", "aria-expanded": open, onClick: () => setOpen(!open), children: [
      open ? L(lang, "عرض أقل", "Show less") : L(lang, "عرض المزيد", "Show more"),
      /* @__PURE__ */ jsxRuntimeExports.jsx(ChevronDown, { size: 11 })
    ] })
  ] });
}
const MessageItem = reactExports.memo(function MessageItem2({ item, streaming, plain, regenerable }) {
  const { lang } = useLang();
  const [copied, setCopied] = reactExports.useState(false);
  const regenerate = useStore((s2) => s2.regenerate);
  const running = useStore((s2) => s2.running);
  const copy = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      useStore.getState().notify(L(lang, "تعذّر النسخ إلى الحافظة", "Could not copy to clipboard"), "error");
    }
  };
  reactExports.useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1600);
    return () => clearTimeout(timer);
  }, [copied]);
  switch (item.kind) {
    case "user": {
      const skill = item.text ? splitSkillBlock(item.text) : null;
      const shown = skill ? skill.rest : item.text;
      return /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "message-user-wrap rise", children: [
        skill && /* @__PURE__ */ jsxRuntimeExports.jsx(SkillCard, { label: skill.label, id: skill.id, content: skill.content }),
        item.images?.length || shown ? /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "message-user", children: [
          item.images?.length ? /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "mb-2 flex flex-wrap gap-1.5", children: item.images.map((src, i) => /* @__PURE__ */ jsxRuntimeExports.jsx("img", { src, alt: L(lang, "مرفق", "Attachment"), className: "max-h-32 r-2 border border-hair object-cover" }, i)) }) : null,
          shown && /* @__PURE__ */ jsxRuntimeExports.jsx(UserText, { text: shown })
        ] }) : null,
        /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "message-meta", children: [
          item.at ? /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "num t-2xs text-faint", children: new Date(item.at).toLocaleTimeString(lang === "ar" ? "ar" : "en", { hour: "numeric", minute: "2-digit" }) }) : null,
          /* @__PURE__ */ jsxRuntimeExports.jsx(
            "button",
            {
              type: "button",
              className: "message-action",
              title: copied ? L(lang, "تم النسخ", "Copied") : L(lang, "نسخ الطلب", "Copy request"),
              "aria-label": copied ? L(lang, "تم النسخ", "Copied") : L(lang, "نسخ الطلب", "Copy request"),
              disabled: !shown,
              onClick: () => void copy(shown),
              children: copied ? /* @__PURE__ */ jsxRuntimeExports.jsx(Check, { size: 12 }) : /* @__PURE__ */ jsxRuntimeExports.jsx(Copy, { size: 12 })
            }
          )
        ] })
      ] });
    }
    case "assistant":
      if (plain) return /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "message-plain rise", children: /* @__PURE__ */ jsxRuntimeExports.jsx(Md, { text: item.text, rtl: lang === "ar" }) });
      return /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "message-assistant rise", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "message-label", children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: streaming && item.streaming ? L(lang, "يكتب الآن", "Typing now") : L(lang, "الوكيل", "Agent") }),
          /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { className: "message-actions", children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx("button", { className: "message-action", title: copied ? L(lang, "تم النسخ", "Copied") : L(lang, "نسخ الرد", "Copy reply"), "aria-label": copied ? L(lang, "تم النسخ", "Copied") : L(lang, "نسخ الرد", "Copy reply"), disabled: !item.text, onClick: () => void copy(item.text), children: copied ? /* @__PURE__ */ jsxRuntimeExports.jsx(Check, { size: 12 }) : /* @__PURE__ */ jsxRuntimeExports.jsx(Copy, { size: 12 }) }),
            regenerable && /* @__PURE__ */ jsxRuntimeExports.jsx(
              "button",
              {
                className: "message-action",
                title: L(lang, "إعادة توليد الرد", "Regenerate reply"),
                "aria-label": L(lang, "إعادة توليد الرد", "Regenerate reply"),
                disabled: running,
                onClick: () => void regenerate(),
                children: /* @__PURE__ */ jsxRuntimeExports.jsx(RefreshCw, { size: 12 })
              }
            )
          ] })
        ] }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: streaming && item.streaming ? "cursor" : "", children: /* @__PURE__ */ jsxRuntimeExports.jsx(Md, { text: item.text }) })
      ] });
    case "task":
    case "tool":
      return null;
    case "ask":
      return /* @__PURE__ */ jsxRuntimeExports.jsx(AskCard, { item });
    case "thinking":
      return /* @__PURE__ */ jsxRuntimeExports.jsx(ThinkPill, { item });
    case "notice": {
      const c = item.level === "error" ? "text-coral border-coral/35 bg-coral/8" : item.level === "warn" ? "text-brass-hi border-brass/35 bg-brass/8" : "text-mute border-hair/60 bg-bg/50";
      const I = item.level === "error" ? CircleAlert : item.level === "warn" ? TriangleAlert : Info;
      return /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: `relative rise flex items-start gap-2 rounded-lg border px-2.5 py-1.5 t-xs ${c}`, children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx(I, { size: 13, className: "mt-0.5 shrink-0" }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "whitespace-pre-wrap", children: item.text })
      ] });
    }
  }
});
const TurnBlock = reactExports.memo(function TurnBlock2({ block, running, regenerableId }) {
  const { lang } = useLang();
  const [open, setOpen] = reactExports.useState(false);
  const flow = reactExports.useMemo(() => flowOf(block.work), [block.work]);
  const tools = flow.reduce((n, e) => n + (e.type === "row" && e.row.type === "tool" ? 1 : 0), 0);
  const hasExec = flow.some((e) => e.type !== "item");
  const usedTools = reactExports.useMemo(() => {
    const names = /* @__PURE__ */ new Set();
    for (const e of flow) if (e.type === "row" && e.row.type === "tool") names.add(e.row.item.name);
    return [...names].slice(0, 5).map((name) => toolMeta(name, {}));
  }, [flow]);
  reactExports.useEffect(() => {
    if (!block.live) setOpen(false);
  }, [block.live]);
  const itemNode = (item, plain) => /* @__PURE__ */ jsxRuntimeExports.jsx(MessageItem, { item, plain, streaming: running, regenerable: item.kind === "assistant" && item.id === regenerableId });
  const tail = block.tail ? itemNode(block.tail, false) : null;
  if (!hasExec) {
    return /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "turn", children: [
      flow.map((e) => e.type === "item" ? /* @__PURE__ */ jsxRuntimeExports.jsx(reactExports.Fragment, { children: itemNode(e.item, false) }, e.item.id) : null),
      tail
    ] });
  }
  if (tools === 0) {
    return /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "turn", children: [
      /* @__PURE__ */ jsxRuntimeExports.jsx(ExecutionFlow, { entries: flow, live: block.live, renderItem: (item) => itemNode(item, true) }),
      tail
    ] });
  }
  const bodyId = `turn-${block.id}`;
  const expanded = block.live || open;
  return /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "turn", children: [
    /* @__PURE__ */ jsxRuntimeExports.jsxs(
      "button",
      {
        type: "button",
        onClick: () => setOpen((v) => !v),
        "aria-expanded": expanded,
        "aria-controls": bodyId,
        className: "turn-head flex w-fit max-w-full items-center gap-3 text-start",
        children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "flex min-w-0 items-baseline gap-2", children: block.live ? /* @__PURE__ */ jsxRuntimeExports.jsxs(jsxRuntimeExports.Fragment, { children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx(LoaderCircle, { size: 16, className: "spin shrink-0 text-brass-hi" }),
            /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "t-base font-semibold text-brass-hi", children: L(lang, "سير التنفيذ النشط", "Active execution flow") })
          ] }) : /* @__PURE__ */ jsxRuntimeExports.jsxs(jsxRuntimeExports.Fragment, { children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "turn-tag mono t-3xl tracking-wide", dir: "ltr", children: "work" }),
            /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { className: "turn-tag t-xs", children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "num", children: tools }),
              " ",
              tools === 1 ? L(lang, "أداة", "tool") : L(lang, "أدوات", "tools")
            ] }),
            /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "turn-tag turn-icons t-xs flex items-center gap-1", children: usedTools.map((m2, i) => {
              const Icon = m2.icon;
              return /* @__PURE__ */ jsxRuntimeExports.jsx(Icon, { size: 12, strokeWidth: 2, style: { color: CATS[m2.cat].color }, "aria-hidden": true }, i);
            }) }),
            /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "turn-tag turn-time num t-2xs", children: formatDuration(block.ms) })
          ] }) }),
          /* @__PURE__ */ jsxRuntimeExports.jsx(ChevronDown, { size: 16, className: `shrink-0 text-sky transition ${expanded ? "rotate-180" : ""}` })
        ]
      }
    ),
    expanded && /* @__PURE__ */ jsxRuntimeExports.jsx("div", { id: bodyId, role: "region", "aria-label": L(lang, "سجل العمل", "Work log"), className: "turn-body", children: /* @__PURE__ */ jsxRuntimeExports.jsx(ExecutionFlow, { entries: flow, live: block.live, renderItem: (item) => itemNode(item, true) }) }),
    tail
  ] });
});
function Chat({ railOpen, onRail }) {
  const { lang } = useLang();
  const items = useStore((s2) => s2.items);
  const running = useStore((s2) => s2.running);
  const mode = useStore((s2) => s2.mode);
  const newSession = useStore((s2) => s2.newSession);
  const sessionId = useStore((s2) => s2.sessionId);
  const [away, setAway] = reactExports.useState(false);
  const box = reactExports.useRef(null);
  const thread = reactExports.useRef(null);
  const stick = reactExports.useRef(true);
  const raf = reactExports.useRef(0);
  const historyCache = reactExports.useRef(null);
  const history = reactExports.useMemo(() => {
    const next = groupHistory(items, running, historyCache.current);
    historyCache.current = next;
    return next;
  }, [items, running]);
  const blocks = history.blocks;
  const regenerableId = reactExports.useMemo(() => {
    let lastUser = -1;
    for (let k = blocks.length - 1; k >= 0; k--) {
      const b = blocks[k];
      if (b.type === "item" && b.item.kind === "user") {
        lastUser = k;
        break;
      }
    }
    if (lastUser < 0) return null;
    for (let k = lastUser + 1; k < blocks.length; k++) {
      const b = blocks[k];
      if (b.type === "item") {
        if (b.item.kind === "assistant") return b.item.id;
        continue;
      }
      if (b.tail && b.tail.kind === "assistant") return b.tail.id;
    }
    return null;
  }, [blocks]);
  const pending2 = reactExports.useMemo(() => {
    if (!running) return false;
    return !items.some((i) => (i.kind === "assistant" || i.kind === "thinking") && i.streaming || i.kind === "tool" && i.status === "running" || i.kind === "ask" && i.answered == null);
  }, [items, running]);
  const toBottom = reactExports.useCallback(() => {
    const el = box.current;
    if (!el || !stick.current) return;
    el.scrollTop = el.scrollHeight;
  }, []);
  reactExports.useLayoutEffect(() => {
    stick.current = true;
    setAway(false);
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [sessionId]);
  reactExports.useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      if (!stick.current || raf.current) return;
      raf.current = requestAnimationFrame(() => {
        raf.current = 0;
        toBottom();
      });
    });
    ro.observe(el);
    if (thread.current) ro.observe(thread.current);
    return () => {
      ro.disconnect();
      if (raf.current) cancelAnimationFrame(raf.current);
      raf.current = 0;
    };
  }, [toBottom, items.length === 0]);
  reactExports.useEffect(() => {
    if (!stick.current) return;
    toBottom();
  }, [items.length, toBottom]);
  return /* @__PURE__ */ jsxRuntimeExports.jsxs("section", { className: "chat-workspace", children: [
    /* @__PURE__ */ jsxRuntimeExports.jsxs("header", { className: "chat-header", children: [
      /* @__PURE__ */ jsxRuntimeExports.jsx(
        "button",
        {
          type: "button",
          className: "icon-btn me-2",
          "data-active": railOpen,
          "aria-pressed": railOpen,
          "aria-label": railOpen ? L(lang, "إخفاء الشريط الجانبي", "Hide sidebar") : L(lang, "إظهار الشريط الجانبي", "Show sidebar"),
          title: railOpen ? L(lang, "إخفاء الشريط الجانبي واستعادة المساحة", "Hide the sidebar and reclaim space") : L(lang, "إظهار الشريط الجانبي", "Show the sidebar"),
          onClick: onRail,
          children: railOpen ? /* @__PURE__ */ jsxRuntimeExports.jsx(PanelLeftClose, { size: 18 }) : /* @__PURE__ */ jsxRuntimeExports.jsx(PanelLeftOpen, { size: 18 })
        }
      ),
      /* @__PURE__ */ jsxRuntimeExports.jsx(
        "button",
        {
          type: "button",
          className: "new-chat me-2",
          disabled: running,
          "aria-label": mode === "agent" ? L(lang, "شات وكيل جديد", "New agent chat") : L(lang, "محادثة جديدة", "New chat"),
          title: mode === "agent" ? L(lang, "شات وكيل جديد", "New agent chat") : L(lang, "محادثة جديدة", "New chat"),
          onClick: () => void newSession().catch(() => useStore.getState().notify(L(lang, "تعذّر فتح المحادثة", "Could not open the conversation"), "error")),
          children: /* @__PURE__ */ jsxRuntimeExports.jsx(MessageSquarePlus, { size: 14 })
        }
      ),
      /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "flex-1" }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "flex items-center gap-2", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx(PermissionPicker, {}),
        /* @__PURE__ */ jsxRuntimeExports.jsx(ModelPicker, {})
      ] })
    ] }),
    /* @__PURE__ */ jsxRuntimeExports.jsxs(
      "div",
      {
        ref: box,
        onScroll: (e) => {
          const el = e.currentTarget;
          const isNearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 64;
          stick.current = isNearBottom;
          setAway(!isNearBottom);
        },
        className: "chat-scroll grid-bg",
        children: [
          items.length > 0 && /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { ref: thread, className: "thread mt-2", role: "log", "aria-label": L(lang, "رسائل المحادثة", "Conversation messages"), "aria-live": "off", children: [
            blocks.map(
              (b) => b.type === "turn" ? /* @__PURE__ */ jsxRuntimeExports.jsx(TurnBlock, { block: b, running, regenerableId }, b.id) : /* @__PURE__ */ jsxRuntimeExports.jsx(
                MessageItem,
                {
                  item: b.item,
                  streaming: b.item.kind === "assistant" ? running : false,
                  regenerable: b.item.kind === "assistant" && b.item.id === regenerableId
                },
                b.item.id
              )
            ),
            pending2 && /* @__PURE__ */ jsxRuntimeExports.jsx(PendingAgent, {})
          ] }),
          items.length === 0 && /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "chat-empty", children: /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "chat-empty-mark ai-ring", children: /* @__PURE__ */ jsxRuntimeExports.jsx(Layers, { size: 26, strokeWidth: 1.2 }) }) })
        ]
      }
    ),
    away && /* @__PURE__ */ jsxRuntimeExports.jsxs(
      "button",
      {
        className: "back-to-latest",
        onClick: () => {
          stick.current = true;
          setAway(false);
          toBottom();
        },
        children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx(ArrowDown, { size: 14 }),
          L(lang, "العودة إلى آخر رسالة", "Back to latest message")
        ]
      }
    ),
    /* @__PURE__ */ jsxRuntimeExports.jsx(Composer, { sessionId })
  ] });
}
const KEY = "nt.theme";
const Ctx = reactExports.createContext(null);
const QUERY = "(prefers-color-scheme: light)";
const read = () => {
  const v = localStorage.getItem(KEY);
  return v === "light" || v === "dark" || v === "system" ? v : "dark";
};
function systemTheme() {
  return window.matchMedia(QUERY).matches ? "light" : "dark";
}
function ThemeProvider({ children }) {
  const [mode, setMode] = reactExports.useState(read);
  const [system, setSystem] = reactExports.useState(systemTheme);
  const effective = reactExports.useMemo(() => mode === "system" ? system : mode, [mode, system]);
  reactExports.useEffect(() => {
    const mq = window.matchMedia(QUERY);
    const on = (e) => setSystem(e.matches ? "light" : "dark");
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  reactExports.useEffect(() => {
    document.documentElement.setAttribute("data-theme", effective);
    localStorage.setItem(KEY, mode);
  }, [effective, mode]);
  const toggle = reactExports.useCallback(() => setMode((m2) => m2 === "light" ? "dark" : "light"), []);
  return /* @__PURE__ */ jsxRuntimeExports.jsx(Ctx.Provider, { value: { mode, effective, setMode, toggle }, children });
}
function useTheme() {
  const v = reactExports.useContext(Ctx);
  if (!v) throw new Error(isEnglish() ? "useTheme outside ThemeProvider" : "useTheme خارج ThemeProvider");
  return v;
}
const getGroups = (lang) => [
  { k: "cmd", name: lang === "ar" ? "الأوامر والتخصيص" : "Commands & customization" },
  { k: "nav", name: lang === "ar" ? "التنقّل" : "Navigation" },
  { k: "sess", name: lang === "ar" ? "جلسات المحادثة" : "Chat sessions" }
];
function relTime(ts, lang) {
  const s2 = Math.max(0, Math.round((Date.now() - ts) / 1e3));
  if (s2 < 60) return lang === "ar" ? "الآن" : "Now";
  const m2 = Math.round(s2 / 60);
  if (m2 < 60) {
    if (lang === "en") return m2 === 1 ? "1 minute ago" : `${m2} minutes ago`;
    return m2 === 1 ? "قبل دقيقة" : m2 === 2 ? "قبل دقيقتين" : m2 <= 10 ? `قبل ${m2} دقائق` : `قبل ${m2} دقيقة`;
  }
  const h = Math.round(m2 / 60);
  if (h < 24) {
    if (lang === "en") return h === 1 ? "1 hour ago" : `${h} hours ago`;
    return h === 1 ? "قبل ساعة" : h === 2 ? "قبل ساعتين" : h <= 10 ? `قبل ${h} ساعات` : `قبل ${h} ساعة`;
  }
  const d = Math.round(h / 24);
  if (d < 30) {
    if (lang === "en") return d === 1 ? "1 day ago" : `${d} days ago`;
    return d === 1 ? "قبل يوم" : d === 2 ? "قبل يومين" : d <= 10 ? `قبل ${d} أيام` : `قبل ${d} يوماً`;
  }
  const mo = Math.round(d / 30);
  if (mo < 12) {
    if (lang === "en") return mo === 1 ? "1 month ago" : `${mo} months ago`;
    return mo === 1 ? "قبل شهر" : mo === 2 ? "قبل شهرين" : mo <= 10 ? `قبل ${mo} أشهر` : `قبل ${mo} شهراً`;
  }
  const y = Math.round(mo / 12);
  return lang === "ar" ? `قبل ${y} سنة` : y === 1 ? "1 year ago" : `${y} years ago`;
}
const results = (n, lang) => lang === "ar" ? n === 1 ? "نتيجة واحدة" : n === 2 ? "نتيجتان" : n <= 10 ? `${n} نتائج` : `${n} نتيجة` : n === 1 ? "1 result" : `${n} results`;
const norm = (s2) => s2.toLowerCase().trim();
function CommandPalette({ onClose, onNavigate }) {
  const { lang } = useLang();
  const [q, setQ] = reactExports.useState("");
  const [act, setAct] = reactExports.useState(0);
  const inputRef = reactExports.useRef(null);
  const listRef = reactExports.useRef(null);
  const prevFocus = reactExports.useRef(null);
  useOverlayHold();
  const running = useStore((s2) => s2.running);
  const sessions = useStore((s2) => s2.sessions);
  const tab = useStore((s2) => s2.tab);
  const { effective, toggle } = useTheme();
  reactExports.useEffect(() => {
    void useStore.getState().refreshSessions().catch(() => {
    });
  }, []);
  reactExports.useEffect(() => {
    prevFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    inputRef.current?.focus();
    return () => {
      const el = prevFocus.current;
      if (el && document.contains(el)) el.focus();
    };
  }, []);
  const entries = reactExports.useMemo(() => {
    const s2 = useStore.getState();
    const list = [
      { id: "new-chat", g: "cmd", label: lang === "ar" ? "شات جديد على نفس المشروع" : "New chat on the same project", kw: "شات جلسة جديدة conversation new chat", icon: /* @__PURE__ */ jsxRuntimeExports.jsx(MessageSquarePlus, { size: 16 }), run: () => void s2.newChatForProject() },
      { id: "new-project", g: "cmd", label: lang === "ar" ? "مشروع جديد / المشاريع" : "New project / Projects", kw: "مشروع project درج drawer", icon: /* @__PURE__ */ jsxRuntimeExports.jsx(FolderPlus, { size: 16 }), run: () => s2.setOverlay("projects") },
      { id: "skills", g: "cmd", label: lang === "ar" ? "إدارة المهارات وصنع مهارة جديدة" : "Manage skills & create a new skill", kw: "مهارات skills صانع مهارة", icon: /* @__PURE__ */ jsxRuntimeExports.jsx(Sparkles, { size: 16 }), run: () => s2.openSettingsTab("skills") },
      { id: "integrations", g: "cmd", label: lang === "ar" ? "التطبيقات والتكاملات" : "Apps & integrations", kw: "تكامل integrations github supabase gumroad ربط حساب", icon: /* @__PURE__ */ jsxRuntimeExports.jsx(Plug, { size: 16 }), run: () => s2.setOverlay("integrations") },
      { id: "prompts", g: "cmd", label: lang === "ar" ? "تخصيص برومنت الوكلاء (Studio & Computer)" : "Customize agent prompts (Studio & Computer)", kw: "برومنت prompt وكيل تخصيص", icon: /* @__PURE__ */ jsxRuntimeExports.jsx(Bot, { size: 16 }), run: () => s2.openSettingsTab("prompts") },
      { id: "settings", g: "cmd", label: lang === "ar" ? "الإعدادات والمزوّدون" : "Settings & providers", kw: "إعدادات settings مزود نموذج افتراضي model", icon: /* @__PURE__ */ jsxRuntimeExports.jsx(Settings, { size: 16 }), run: () => s2.openSettingsTab("providers") },
      { id: "theme", g: "cmd", label: effective === "dark" ? lang === "ar" ? "الوضع النهاري" : "Light mode" : lang === "ar" ? "الوضع الليلي" : "Dark mode", kw: "مظهر theme نهاري ليلي light dark", icon: effective === "dark" ? /* @__PURE__ */ jsxRuntimeExports.jsx(Sun, { size: 16 }) : /* @__PURE__ */ jsxRuntimeExports.jsx(Moon, { size: 16 }), run: toggle },
      { id: "tab-preview", g: "nav", label: lang === "ar" ? "تبديل إلى المعاينة / الإيجنت" : "Switch to preview / agent", kw: "معاينة preview بروزر browser متصفح إيجنت", icon: /* @__PURE__ */ jsxRuntimeExports.jsx(MonitorPlay, { size: 16 }), run: () => s2.focusTab("preview") },
      { id: "tab-code", g: "nav", label: lang === "ar" ? "تبديل إلى الكود" : "Switch to code", kw: "كود code محرر editor ملفات files", icon: /* @__PURE__ */ jsxRuntimeExports.jsx(CodeXml, { size: 16 }), run: () => s2.focusTab("code") },
      { id: "tab-terminal", g: "nav", label: lang === "ar" ? "تبديل إلى الطرفية" : "Switch to terminal", kw: "طرفية terminal أوامر shell cmd", icon: /* @__PURE__ */ jsxRuntimeExports.jsx(SquareTerminal, { size: 16 }), run: () => s2.focusTab("terminal") },
      { id: "tab-log", g: "nav", label: lang === "ar" ? "تبديل إلى سجل الوكيل" : "Switch to agent log", kw: "سجل log وكيل agent notices", icon: /* @__PURE__ */ jsxRuntimeExports.jsx(ScrollText, { size: 16 }), run: () => s2.focusTab("log") }
    ];
    const others = sessions.filter((x) => x.running && x.id !== s2.sessionId);
    if (running || others.length) {
      if (running) list.push({ id: "stop", g: "cmd", label: lang === "ar" ? "إيقاف الوكيل" : "Stop the agent", kw: "إيقاف توقف stop agent دورته الحالية", icon: /* @__PURE__ */ jsxRuntimeExports.jsx(CircleStop, { size: 16 }), run: () => void s2.stop() });
      for (const x of others)
        list.push({
          id: `stop-${x.id}`,
          g: "cmd",
          label: lang === "ar" ? `إيقاف: ${x.title || "جلسة بلا عنوان"}` : `Stop: ${x.title || "Untitled session"}`,
          kw: `إيقاف توقف stop ${x.title ?? ""}`,
          icon: /* @__PURE__ */ jsxRuntimeExports.jsx(CircleStop, { size: 16 }),
          run: () => {
            void window.nt.agent.stop(x.id).catch(() => {
            }).finally(() => void useStore.getState().refreshSessions().catch(() => {
            }));
          }
        });
      list.push({ id: "emergency", g: "cmd", label: lang === "ar" ? "إيقاف طارئ" : "Emergency stop", kw: "إيقاف طارئ قتل كل العمليات emergency kill", icon: /* @__PURE__ */ jsxRuntimeExports.jsx(OctagonX, { size: 16 }), run: () => void window.nt.agent.emergencyStop() });
    }
    for (const ss of [...s2.sessions].sort((a2, b) => b.updatedAt - a2.updatedAt).slice(0, 20)) {
      list.push({
        id: `s-${ss.id}`,
        g: "sess",
        label: ss.title || (lang === "ar" ? "جلسة بلا عنوان" : "Untitled session"),
        kw: `جلسة session ${ss.id}`,
        hint: relTime(ss.updatedAt, lang),
        icon: /* @__PURE__ */ jsxRuntimeExports.jsx(MessageSquare, { size: 16 }),
        run: () => void s2.loadSession(ss.id)
      });
    }
    return list;
  }, [running, sessions, effective, toggle, lang]);
  const shown = reactExports.useMemo(() => {
    const t = norm(q);
    if (!t) return entries;
    return entries.filter((e) => norm(e.label).includes(t) || norm(e.kw ?? "").includes(t) || norm(e.id).includes(t));
  }, [entries, q]);
  const idx = shown.length ? Math.min(act, shown.length - 1) : -1;
  reactExports.useEffect(() => {
    if (idx < 0) return;
    listRef.current?.querySelector(`[data-i="${idx}"]`)?.scrollIntoView({ block: "nearest" });
  }, [idx, q]);
  const run = (e) => {
    e.run();
    if (e.g === "nav") onNavigate?.();
    onClose();
  };
  const onKey = (ev) => {
    if (ev.key === "Tab") {
      ev.preventDefault();
      return;
    }
    const n = shown.length;
    if (ev.key === "ArrowDown") {
      ev.preventDefault();
      setAct(n ? (idx + 1) % n : 0);
    } else if (ev.key === "ArrowUp") {
      ev.preventDefault();
      setAct(n ? (idx - 1 + n) % n : 0);
    } else if (ev.key === "Home") {
      ev.preventDefault();
      setAct(0);
    } else if (ev.key === "End") {
      ev.preventDefault();
      setAct(Math.max(0, n - 1));
    } else if (ev.key === "Enter") {
      ev.preventDefault();
      const e = shown[idx];
      if (e) run(e);
    } else if (ev.key === "Escape") {
      ev.preventDefault();
      onClose();
    }
  };
  return /* @__PURE__ */ jsxRuntimeExports.jsx(
    "div",
    {
      className: "fixed inset-0 z-[70] flex items-start justify-center bg-black/45 p-4 backdrop-blur-sm",
      style: { paddingTop: "20vh" },
      onMouseDown: (e) => {
        if (e.target === e.currentTarget) onClose();
      },
      children: /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { role: "dialog", "aria-modal": "true", "aria-label": lang === "ar" ? "لوحة الأوامر" : "Command palette", className: "pop rise flex w-full max-w-[560px] flex-col overflow-hidden r-4", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "flex items-center gap-2 border-b border-hair px-3", children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx(Search, { size: 15, className: "shrink-0 text-faint" }),
          /* @__PURE__ */ jsxRuntimeExports.jsx(
            "input",
            {
              ref: inputRef,
              value: q,
              onChange: (e) => {
                setQ(e.target.value);
                setAct(0);
              },
              onKeyDown: onKey,
              role: "combobox",
              "aria-expanded": true,
              "aria-controls": "cp-list",
              "aria-activedescendant": idx >= 0 ? `cp-opt-${idx}` : void 0,
              "aria-label": lang === "ar" ? "ابحث عن أمر أو جلسة" : "Search for a command or session",
              autoComplete: "off",
              placeholder: lang === "ar" ? "ابحث عن أمر أو مهارة أو جلسة…" : "Search for a command, skill, or session…",
              className: "w-full bg-transparent py-2.5 t-md outline-none placeholder:text-faint"
            }
          ),
          /* @__PURE__ */ jsxRuntimeExports.jsx("kbd", { className: "kbd", children: "Ctrl K" })
        ] }),
        /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { ref: listRef, id: "cp-list", role: "listbox", "aria-label": lang === "ar" ? "الأوامر والجلسات" : "Commands and sessions", className: "max-h-[min(60vh,380px)] overflow-auto p-1.5", children: [
          shown.length === 0 && /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "px-3 py-6 text-center t-sm text-mute", children: lang === "ar" ? "لا نتائج مطابقة" : "No matching results" }),
          getGroups(lang).map(({ k, name }) => {
            const items = shown.map((e, i) => ({ e, i })).filter(({ e }) => e.g === k);
            if (!items.length) return null;
            return /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { role: "group", "aria-label": name, children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "px-3 pb-1 pt-2 t-2xs text-faint", children: name }),
              items.map(({ e, i }) => {
                const on = i === idx;
                const tv = e.id.startsWith("tab-") ? e.id.slice(4) : null;
                return /* @__PURE__ */ jsxRuntimeExports.jsxs(
                  "button",
                  {
                    id: `cp-opt-${i}`,
                    "data-i": i,
                    role: "option",
                    "aria-selected": on,
                    tabIndex: -1,
                    onMouseEnter: () => setAct(i),
                    onClick: () => run(e),
                    className: "row-hover mb-1 flex w-full items-center gap-2.5 r-4 px-3 py-2 text-start",
                    children: [
                      /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "shrink-0 text-faint", children: e.icon }),
                      /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "min-w-0 flex-1 truncate t-sm font-medium", children: e.label }),
                      e.hint && /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "num t-2xs text-faint", children: e.hint }),
                      tv && tab === tv && /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "badge", "data-tone": "mute", children: lang === "ar" ? "الحالي" : "Current" })
                    ]
                  },
                  e.id
                );
              })
            ] }, k);
          })
        ] }),
        /* @__PURE__ */ jsxRuntimeExports.jsxs("footer", { className: "flex items-center gap-1.5 border-t border-hair px-3 py-2 t-2xs text-faint", children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "kbd", children: "↑" }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "kbd", children: "↓" }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "me-2", children: lang === "ar" ? "تنقّل" : "Navigate" }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "kbd", children: "Enter" }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "me-2", children: lang === "ar" ? "تشغيل" : "Run" }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "kbd", children: "Esc" }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: lang === "ar" ? "إغلاق" : "Close" }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "flex-1" }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "num", children: results(shown.length, lang) })
        ] })
      ] })
    }
  );
}
const MODAL_WIDTH = {
  sm: "max-w-[540px]",
  md: "max-w-[840px]",
  lg: "max-w-[1180px]"
};
function Modal({ title, onClose, children, size = "sm", bare }) {
  const titleId = reactExports.useId();
  const panel = reactExports.useRef(null);
  const closeRef = reactExports.useRef(onClose);
  const { lang } = useLang();
  useOverlayHold();
  reactExports.useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);
  reactExports.useEffect(() => {
    const restore = document.activeElement;
    const el = panel.current;
    el?.focus({ preventScroll: true });
    const k = (e) => {
      if (isConfirmOpen()) return;
      if (e.key === "Escape") {
        e.preventDefault();
        closeRef.current();
        return;
      }
      if (e.key === "Tab") trapDialogFocus(el, e);
    };
    window.addEventListener("keydown", k);
    return () => {
      window.removeEventListener("keydown", k);
      if (restore && document.contains(restore)) restore.focus({ preventScroll: true });
    };
  }, []);
  return /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "fixed inset-0 z-50 grid place-items-center bg-black/55 p-6 backdrop-blur-md", onMouseDown: (e) => e.target === e.currentTarget && onClose(), children: /* @__PURE__ */ jsxRuntimeExports.jsx(
    "div",
    {
      ref: panel,
      role: "dialog",
      "aria-modal": "true",
      "aria-labelledby": titleId,
      tabIndex: -1,
      className: `pop rise r-5 flex w-full flex-col overflow-hidden ${MODAL_WIDTH[size]} ${bare ? "" : "max-h-[90vh]"}`,
      children: bare ? /* @__PURE__ */ jsxRuntimeExports.jsxs(jsxRuntimeExports.Fragment, { children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx("h2", { id: titleId, className: "sr-only", children: title }),
        children
      ] }) : /* @__PURE__ */ jsxRuntimeExports.jsxs(jsxRuntimeExports.Fragment, { children: [
        /* @__PURE__ */ jsxRuntimeExports.jsxs("header", { className: "flex items-center justify-between gap-3 border-b border-hair px-5 py-3.5", children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx("h2", { id: titleId, className: "font-display t-xl font-bold tracking-wide", children: title }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("button", { className: "icon-btn", onClick: onClose, "aria-label": lang === "ar" ? "إغلاق" : "Close", children: /* @__PURE__ */ jsxRuntimeExports.jsx(X, { size: 16 }) })
        ] }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "overflow-auto p-5 [scrollbar-gutter:stable]", children })
      ] })
    }
  ) });
}
const STATUS = {
  connected: { ar: "متصل", en: "Connected" },
  connecting: { ar: "جارٍ الربط", en: "Connecting" },
  disconnected: { ar: "غير متصل", en: "Not connected" },
  error: { ar: "خطأ", en: "Error" }
};
const time = (ts, lang) => new Date(ts).toLocaleTimeString(lang === "ar" ? "ar-EG-u-nu-latn" : "en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
function ConnectorRow({ state }) {
  const { lang } = useLang();
  const connect = useStore((s2) => s2.connectIntegration);
  const submitToken = useStore((s2) => s2.submitIntegrationToken);
  const submitClient = useStore((s2) => s2.submitIntegrationClient);
  const cancel = useStore((s2) => s2.cancelIntegration);
  const disconnect = useStore((s2) => s2.disconnectIntegration);
  const refresh = useStore((s2) => s2.refreshIntegration);
  const notify = useStore((s2) => s2.notify);
  const [token, setToken] = reactExports.useState("");
  const [clientId, setClientId] = reactExports.useState("");
  const [clientSecret, setClientSecret] = reactExports.useState("");
  const [busy, setBusy] = reactExports.useState(false);
  const [open, setOpen] = reactExports.useState(false);
  const [toolsOpen, setToolsOpen] = reactExports.useState(false);
  const platform = PLATFORMS[state.id];
  const accent = platformAccent(state.id);
  const status = STATUS[state.status];
  reactExports.useEffect(() => {
    if (state.status === "connecting" || state.status === "error" || state.needsToken || state.needsClient) setOpen(true);
  }, [state.status, state.needsToken, state.needsClient]);
  reactExports.useEffect(() => {
    if (state.status !== "connecting") setToken("");
  }, [state.status]);
  const run = async (action, failure) => {
    if (busy) return;
    setBusy(true);
    try {
      await action();
    } catch (e) {
      notify(`${failure}: ${e instanceof Error ? e.message : String(e)}`, "error");
    } finally {
      setBusy(false);
    }
  };
  const askDisconnect = async () => {
    const ok = await confirmAction({
      title: L(lang, `فصل حساب ${platform.name.ar}`, `Disconnect ${platform.name.en}`),
      message: L(
        lang,
        "سيُحذف التفويض المحفوظ على هذا الجهاز وتُزال أدوات الموصل من الوكيل. يمكنك الربط مجددًا في أي وقت.",
        "The authorization saved on this machine is deleted and the connector tools are removed from the agent. You can connect again anytime."
      ),
      confirmLabel: L(lang, "فصل الحساب", "Disconnect"),
      tone: "coral"
    });
    if (ok) await run(() => disconnect(state.id), L(lang, "تعذّر فصل الحساب", "Could not disconnect"));
  };
  const canSubmitClient = clientId.trim().length > 0 && clientSecret.trim().length > 0;
  return /* @__PURE__ */ jsxRuntimeExports.jsxs("article", { className: "int-item", "data-status": state.status, "data-open": open, children: [
    /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { type: "button", className: "int-summary", "aria-expanded": open, onClick: () => setOpen((v) => !v), children: [
      /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "int-icon", style: { color: accent }, children: /* @__PURE__ */ jsxRuntimeExports.jsx(PlatformIcon, { id: state.id, size: 17 }) }),
      /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "int-name", children: platform.name[lang] }),
      state.status !== "disconnected" && /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "int-dot", "data-status": state.status, title: status[lang], "aria-label": status[lang], children: state.status === "connecting" && /* @__PURE__ */ jsxRuntimeExports.jsx(LoaderCircle, { size: 9, className: "spin" }) }),
      /* @__PURE__ */ jsxRuntimeExports.jsx(ChevronDown, { size: 15, className: "int-chevron" })
    ] }),
    open && /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "int-body", children: [
      /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "int-body-head", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "int-desc", children: platform.description[lang] }),
        /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { className: "int-status", "data-status": state.status, children: [
          state.status === "connecting" && /* @__PURE__ */ jsxRuntimeExports.jsx(LoaderCircle, { size: 11, className: "spin" }),
          status[lang]
        ] })
      ] }),
      /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "int-chips", children: platform.capabilities.map((c) => /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "int-chip", children: c[lang] }, c.en)) }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("p", { className: "int-auth", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx("strong", { children: platform.auth[lang] }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("span", { "aria-hidden": true, children: "·" }),
        platform.authDetail[lang]
      ] }),
      state.account && /* @__PURE__ */ jsxRuntimeExports.jsxs("p", { className: "int-account", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: L(lang, "الحساب", "Account") }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("strong", { dir: "auto", children: state.account })
      ] }),
      state.status === "connecting" && state.pending && /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "int-pending", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx("p", { children: L(lang, "أدخل هذا الرمز في الصفحة التي فُتحت في المتصفح:", "Enter this code on the page opened in your browser:") }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "int-code", dir: "ltr", children: state.pending.userCode })
      ] }),
      state.status === "connecting" && !state.pending && !state.needsToken && !state.needsClient && /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "int-pending", children: /* @__PURE__ */ jsxRuntimeExports.jsx("p", { children: L(lang, "أكمل التفويض في المتصفح ثم عد إلى هنا — سيتم التفعيل تلقائيًا.", "Finish the authorization in your browser and come back — it activates automatically.") }) }),
      state.needsToken && /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "int-pending", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx("p", { children: L(lang, "الصق مفتاح الوصول أو التوكن الخاص بالحساب هنا:", "Paste the account access key or token here:") }),
        /* @__PURE__ */ jsxRuntimeExports.jsx(
          "input",
          {
            className: "field mono",
            dir: "ltr",
            type: "password",
            value: token,
            placeholder: L(lang, "الصق التوكن هنا", "Paste the token here"),
            onChange: (e) => setToken(e.target.value),
            onKeyDown: (e) => e.key === "Enter" && token.trim() && void run(() => submitToken(state.id, token), L(lang, "تعذّر التحقق من التوكن", "Could not verify the token"))
          }
        )
      ] }),
      state.needsClient && /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "int-pending", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx("p", { children: L(lang, "هذا الموصل يحتاج تطبيق OAuth خاصًا بك: أدخل Client ID وClient Secret.", "This connector needs your own OAuth app: enter the Client ID and Client Secret.") }),
        /* @__PURE__ */ jsxRuntimeExports.jsx(
          "input",
          {
            className: "field mono",
            dir: "ltr",
            value: clientId,
            placeholder: "Client ID",
            onChange: (e) => setClientId(e.target.value)
          }
        ),
        /* @__PURE__ */ jsxRuntimeExports.jsx(
          "input",
          {
            className: "field mono",
            dir: "ltr",
            type: "password",
            value: clientSecret,
            placeholder: "Client Secret",
            onChange: (e) => setClientSecret(e.target.value)
          }
        )
      ] }),
      state.status === "error" && state.detail && /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "int-error", children: state.detail }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("footer", { className: "int-actions", children: [
        state.status === "disconnected" && /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { className: "btn btn-brass", disabled: busy, onClick: () => void run(() => connect(state.id), L(lang, "تعذّر بدء الربط", "Could not start connecting")), children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx(Plug, { size: 14 }),
          " ",
          L(lang, "ربط", "Connect")
        ] }),
        state.status === "connecting" && /* @__PURE__ */ jsxRuntimeExports.jsxs(jsxRuntimeExports.Fragment, { children: [
          state.needsToken && /* @__PURE__ */ jsxRuntimeExports.jsx("button", { className: "btn btn-brass", disabled: busy || !token.trim(), onClick: () => void run(() => submitToken(state.id, token), L(lang, "تعذّر التحقق من التوكن", "Could not verify the token")), children: L(lang, "تحقق وربط", "Verify and connect") }),
          state.needsClient && /* @__PURE__ */ jsxRuntimeExports.jsx("button", { className: "btn btn-brass", disabled: busy || !canSubmitClient, onClick: () => void run(() => submitClient(state.id, clientId, clientSecret), L(lang, "تعذّر متابعة الربط", "Could not continue connecting")), children: L(lang, "متابعة الربط", "Continue") }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("button", { className: "btn btn-ghost", disabled: busy, onClick: () => void run(() => cancel(state.id), L(lang, "تعذّر إلغاء الربط", "Could not cancel")), children: L(lang, "إلغاء", "Cancel") })
        ] }),
        state.status === "connected" && /* @__PURE__ */ jsxRuntimeExports.jsxs(jsxRuntimeExports.Fragment, { children: [
          /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { className: "btn", disabled: busy, onClick: () => void run(() => refresh(state.id), L(lang, "تعذّر تحديث الأدوات", "Could not refresh tools")), children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx(RefreshCw, { size: 14 }),
            " ",
            L(lang, "تحديث الأدوات", "Refresh tools")
          ] }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("button", { className: "btn btn-ghost", disabled: busy, onClick: () => void run(() => connect(state.id), L(lang, "تعذّر إعادة التوثيق", "Could not re-authenticate")), children: L(lang, "إعادة التوثيق", "Re-authenticate") }),
          /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { className: "btn btn-danger", disabled: busy, onClick: () => void askDisconnect(), children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx(Unplug, { size: 14 }),
            " ",
            L(lang, "فصل", "Disconnect")
          ] })
        ] }),
        state.status === "error" && /* @__PURE__ */ jsxRuntimeExports.jsxs(jsxRuntimeExports.Fragment, { children: [
          /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { className: "btn btn-brass", disabled: busy, onClick: () => void run(() => connect(state.id), L(lang, "تعذّرت إعادة المحاولة", "Could not retry")), children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx(Plug, { size: 14 }),
            " ",
            L(lang, "إعادة المحاولة", "Retry")
          ] }),
          /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { className: "btn btn-danger", disabled: busy, onClick: () => void askDisconnect(), children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx(Unplug, { size: 14 }),
            " ",
            L(lang, "فصل", "Disconnect")
          ] })
        ] })
      ] }),
      (state.tools.length > 0 || state.operations.length > 0) && /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "int-extra", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { type: "button", className: "int-extra-toggle", "aria-expanded": toolsOpen, onClick: () => setToolsOpen((v) => !v), children: [
          /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { children: [
            L(lang, "الأدوات والعمليات", "Tools and operations"),
            " (",
            /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "num", children: state.tools.length }),
            " / ",
            /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "num", children: state.operations.length }),
            ")"
          ] }),
          /* @__PURE__ */ jsxRuntimeExports.jsx(ChevronDown, { size: 13, className: `transition ${toolsOpen ? "rotate-180" : ""}` })
        ] }),
        toolsOpen && /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "int-extra-body", children: [
          state.tools.length > 0 && /* @__PURE__ */ jsxRuntimeExports.jsx("ul", { className: "int-tools", children: state.tools.map((tool) => /* @__PURE__ */ jsxRuntimeExports.jsxs("li", { children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "int-tool-title", dir: "auto", children: tool.title }),
            /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "int-tool-kind", "data-kind": tool.readOnly ? "read" : "write", children: tool.readOnly ? L(lang, "قراءة", "Read") : L(lang, "تعديل", "Write") })
          ] }, tool.name)) }),
          state.operations.length > 0 && /* @__PURE__ */ jsxRuntimeExports.jsx("ul", { className: "int-ops", children: state.operations.slice(0, 12).map((op) => /* @__PURE__ */ jsxRuntimeExports.jsxs("li", { "data-ok": op.ok, children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "num mono t-2xs", children: time(op.at, lang) }),
            /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "min-w-0 flex-1 truncate", dir: "auto", children: op.title }),
            /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "num t-2xs", children: op.ms < 1e3 ? `${op.ms}ms` : `${(op.ms / 1e3).toFixed(1)}s` })
          ] }, op.id)) })
        ] })
      ] })
    ] })
  ] });
}
function IntegrationsHub() {
  const { lang } = useLang();
  const integrations = useStore((s2) => s2.integrations);
  const setOverlay = useStore((s2) => s2.setOverlay);
  const [query, setQuery] = reactExports.useState("");
  const byId = new Map(integrations.map((s2) => [s2.id, s2]));
  const states = PLATFORM_IDS.map((id) => byId.get(id)).filter((s2) => !!s2);
  const q = query.trim().toLowerCase();
  const filtered = q ? states.filter((s2) => {
    const p = PLATFORMS[s2.id];
    return p.name.ar.toLowerCase().includes(q) || p.name.en.toLowerCase().includes(q) || p.description[lang].toLowerCase().includes(q);
  }) : states;
  const groups = CATEGORIES.map((category) => ({
    category,
    states: filtered.filter((s2) => PLATFORMS[s2.id].category.en === category.en)
  })).filter((g) => g.states.length > 0);
  return /* @__PURE__ */ jsxRuntimeExports.jsx(Modal, { title: L(lang, "الموصلات", "Connectors"), onClose: () => setOverlay(null), size: "lg", children: /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "int-hub", children: [
    /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "int-intro", children: L(
      lang,
      "اربط حساباتك مرة واحدة ليستخدمها الذكاء الاصطناعي مباشرة: المتجر والإعلانات والإيميل والتصميم وإدارة العملاء تصبح أدوات أصلية داخل التطبيق، بصلاحيات تحددها أنت.",
      "Connect your accounts once and the AI uses them directly: commerce, ads, email, design and CRM become native tools inside the app, under permissions you control."
    ) }),
    /* @__PURE__ */ jsxRuntimeExports.jsxs("label", { className: "int-search", children: [
      /* @__PURE__ */ jsxRuntimeExports.jsx(Search, { size: 15, "aria-hidden": true }),
      /* @__PURE__ */ jsxRuntimeExports.jsx(
        "input",
        {
          className: "field",
          type: "search",
          value: query,
          placeholder: L(lang, "ابحث عن موصل…", "Search connectors…"),
          onChange: (e) => setQuery(e.target.value)
        }
      )
    ] }),
    groups.length === 0 && /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "int-empty", children: L(lang, "لا يوجد موصل مطابق للبحث.", "No connector matches the search.") }),
    /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "int-groups", children: groups.map((group) => /* @__PURE__ */ jsxRuntimeExports.jsxs("section", { className: "int-group", children: [
      /* @__PURE__ */ jsxRuntimeExports.jsxs("h3", { className: "int-group-title", children: [
        group.category[lang],
        /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "num", children: group.states.length })
      ] }),
      /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "int-rows", children: group.states.map((state) => /* @__PURE__ */ jsxRuntimeExports.jsx(ConnectorRow, { state }, state.id)) })
    ] }, group.category.en)) }),
    /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "int-foot", children: L(
      lang,
      "العمليات التي تغيّر حسابك تمرّ عبر بطاقة موافقة في الوضع الافتراضي، وتُنفَّذ تلقائيًا في وضع الوصول الكامل ضمن الصلاحيات الممنوحة.",
      "Operations that change your account go through an approval card in default mode, and run automatically in full-access mode within the granted permissions."
    ) })
  ] }) });
}
let current = null;
const listeners = /* @__PURE__ */ new Set();
const emit = () => {
  for (const l of listeners) l();
};
const subscribe = (l) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
const snapshot = () => current;
function answer(v) {
  const entry2 = current;
  if (!entry2) return;
  current = null;
  emit();
  entry2.resolve(v);
}
function requestIntegrationApproval(req) {
  return new Promise((resolve) => {
    current = { req, resolve };
    emit();
  });
}
function IntegrationApprovalHost() {
  const entry2 = reactExports.useSyncExternalStore(subscribe, snapshot, snapshot);
  if (!entry2) return null;
  return /* @__PURE__ */ jsxRuntimeExports.jsx(ApprovalCard, { entry: entry2 }, entry2.req.requestId);
}
function ApprovalCard({ entry: entry2 }) {
  const { lang } = useLang();
  const titleId = reactExports.useId();
  const descId = reactExports.useId();
  const panel = reactExports.useRef(null);
  const rejectRef = reactExports.useRef(null);
  useOverlayHold();
  const approval = entry2.req.integration;
  if (!approval) return null;
  const platform = PLATFORMS[approval.platform];
  const accent = platformAccent(approval.platform);
  reactExports.useEffect(() => {
    const restore = document.activeElement;
    rejectRef.current?.focus({ preventScroll: true });
    const onKey = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        answer(false);
      } else if (e.key === "Tab") trapDialogFocus(panel.current, e);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      if (restore && document.contains(restore)) restore.focus({ preventScroll: true });
    };
  }, []);
  return /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "fixed inset-0 z-[60] grid place-items-center bg-black/55 p-6 backdrop-blur-md", onMouseDown: (e) => e.target === e.currentTarget && answer(false), children: /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { ref: panel, role: "dialog", "aria-modal": "true", "aria-labelledby": titleId, "aria-describedby": descId, tabIndex: -1, className: "pop rise int-approval r-5 w-full max-w-[520px]", children: [
    /* @__PURE__ */ jsxRuntimeExports.jsxs("header", { className: "int-approval-head", children: [
      /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "int-icon", style: { color: accent }, children: /* @__PURE__ */ jsxRuntimeExports.jsx(PlatformIcon, { id: approval.platform, size: 20 }) }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "min-w-0 flex-1", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "int-approval-platform", children: platform.name[lang] }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("h2", { id: titleId, className: "int-approval-title", children: approval.title[lang] })
      ] }),
      /* @__PURE__ */ jsxRuntimeExports.jsx("button", { className: "icon-btn -me-1 -mt-1 shrink-0", onClick: () => answer(false), "aria-label": L(lang, "رفض", "Reject"), children: /* @__PURE__ */ jsxRuntimeExports.jsx(X, { size: 16 }) })
    ] }),
    /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "int-approval-body", children: [
      /* @__PURE__ */ jsxRuntimeExports.jsx("p", { id: descId, className: "int-approval-summary", children: approval.summary[lang] }),
      approval.details.length > 0 && /* @__PURE__ */ jsxRuntimeExports.jsx("dl", { className: "int-kv", children: approval.details.map((d, i) => /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "int-kv-row", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx("dt", { children: d.label[lang] }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("dd", { dir: "auto", children: d.value })
      ] }, `${d.label.en}-${i}`)) }),
      approval.destructive && /* @__PURE__ */ jsxRuntimeExports.jsxs("p", { className: "int-approval-warn", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx(ShieldAlert, { size: 14 }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: L(lang, "هذه العملية تغيّر البيانات على المنصة ولا يمكن التراجع عنها من داخل التطبيق.", "This operation changes data on the platform and cannot be undone from inside the app.") })
      ] })
    ] }),
    /* @__PURE__ */ jsxRuntimeExports.jsxs("footer", { className: "int-approval-foot", children: [
      /* @__PURE__ */ jsxRuntimeExports.jsx("button", { ref: rejectRef, className: "btn btn-ghost", onClick: () => answer(false), children: L(lang, "رفض", "Reject") }),
      /* @__PURE__ */ jsxRuntimeExports.jsx("button", { className: "btn btn-brass", onClick: () => answer(true), children: L(lang, "موافقة وتنفيذ", "Approve and run") })
    ] })
  ] }) });
}
const errText = (e) => {
  const raw = e instanceof Error ? e.message : String(e);
  return raw.replace(/^Error invoking remote method '[^']+': /, "");
};
function SectionCard({ icon: Icon, title, desc, action, className, children }) {
  return /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: className ? `set-card ${className}` : "set-card", children: [
    /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "set-card-head", children: [
      /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "set-card-icon", children: /* @__PURE__ */ jsxRuntimeExports.jsx(Icon, { size: 17 }) }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "set-card-copy", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx("h3", { className: "set-card-title", children: title }),
        desc && /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "set-card-desc", children: desc })
      ] }),
      action && /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "set-card-action", children: action })
    ] }),
    /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "set-card-body", children })
  ] });
}
function ProjectsDrawer() {
  const projects = useStore((s2) => s2.projects);
  const project = useStore((s2) => s2.project);
  const setOverlay = useStore((s2) => s2.setOverlay);
  const openProject = useStore((s2) => s2.openProject);
  const openNewChatFor = useStore((s2) => s2.openNewChatFor);
  const newSession = useStore((s2) => s2.newSession);
  const refreshProjects = useStore((s2) => s2.refreshProjects);
  const notify = useStore((s2) => s2.notify);
  const { lang } = useLang();
  const [msg, setMsg] = reactExports.useState("");
  const [q, setQ] = reactExports.useState("");
  const [loading, setLoading] = reactExports.useState(() => projects.length === 0);
  const [busy, setBusy] = reactExports.useState("");
  reactExports.useEffect(() => {
    let alive = true;
    void refreshProjects().finally(() => {
      if (alive) setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, [refreshProjects]);
  const undo = (p) => {
    void (async () => {
      const ok = await confirmAction({
        title: lang === "ar" ? "التراجع إلى آخر نقطة استرجاع" : "Revert to the last restore point",
        message: lang === "ar" ? `سيُلغى ما تغيّر في «${p.name}» بعد آخر نقطة استرجاع. لا يمكن الرجوع عن هذا الإجراء.` : `Changes in "${p.name}" after the last restore point will be discarded. This action cannot be undone.`,
        confirmLabel: lang === "ar" ? "تراجع" : "Revert",
        tone: "coral"
      });
      if (!ok) return;
      setBusy(p.id);
      try {
        setMsg(await window.nt.projects.undo(p.id));
      } catch (e) {
        notify(lang === "ar" ? `تعذّر التراجع: ${errText(e)}` : `Could not revert: ${errText(e)}`, "error");
      } finally {
        setBusy("");
      }
    })();
  };
  const reveal = (p) => {
    setBusy(p.id);
    void window.nt.projects.reveal(p.id).catch((e) => notify(lang === "ar" ? `تعذّر فتح المجلد: ${errText(e)}` : `Could not open folder: ${errText(e)}`, "error")).finally(() => setBusy(""));
  };
  const remove = (p) => {
    void (async () => {
      const ok = await confirmAction({
        title: lang === "ar" ? "إزالة المشروع من البرنامج" : "Remove project from the app",
        message: lang === "ar" ? `سيُزال «${p.name}» من البرنامج مع محادثاته. مجلده (${p.dir}) يبقى على الجهاز دون مساس.` : `"${p.name}" will be removed from the app along with its chats. Its folder (${p.dir}) stays on the device untouched.`,
        confirmLabel: lang === "ar" ? "إزالة من البرنامج" : "Remove from app",
        tone: "coral"
      });
      if (!ok) return;
      setBusy(p.id);
      try {
        const res = await window.nt.projects.delete(p.id);
        notify(res.sessions ? lang === "ar" ? `أُزيل المشروع من البرنامج، وأُزيلت معه ${res.sessions} محادثات` : `Project removed from the app, along with ${res.sessions} chats` : lang === "ar" ? "أُزيل المشروع من البرنامج" : "Project removed from the app", "info");
        await refreshProjects();
      } catch (e) {
        notify(lang === "ar" ? `تعذّر الحذف: ${errText(e)}` : `Could not delete: ${errText(e)}`, "error");
      } finally {
        setBusy("");
      }
    })();
  };
  const removeAll = () => {
    void (async () => {
      const ok = await confirmAction({
        title: lang === "ar" ? "حذف كل المشاريع" : "Delete all projects",
        message: lang === "ar" ? `سيُزال كل المشاريع (${projects.length}) من البرنامج مع محادثاتها. مجلداتها تبقى على الجهاز دون مساس.` : `All projects (${projects.length}) will be removed from the app along with their chats. Their folders stay on the device untouched.`,
        confirmLabel: lang === "ar" ? "إزالة الكل" : "Remove all",
        tone: "coral"
      });
      if (!ok) return;
      setBusy("all");
      try {
        const res = await window.nt.projects.deleteAll();
        notify(res.removed ? res.removed === 1 ? lang === "ar" ? "حُذف مشروع واحد" : "One project deleted" : lang === "ar" ? `حُذفت ${res.removed} مشاريع` : `${res.removed} projects deleted` : lang === "ar" ? "لا مشاريع محفوظة للحذف" : "No saved projects to delete", res.failed.length ? "error" : "info");
        if (res.failed.length) setMsg(lang === "ar" ? `تعذّر حذف ${res.failed.length}: ${res.failed.join(" | ")}` : `Could not delete ${res.failed.length}: ${res.failed.join(" | ")}`);
        await refreshProjects();
      } catch (e) {
        notify(lang === "ar" ? `تعذّر الحذف: ${errText(e)}` : `Could not delete: ${errText(e)}`, "error");
      } finally {
        setBusy("");
      }
    })();
  };
  const needle = q.trim().toLowerCase();
  const rows = needle ? projects.filter((p) => `${p.name} ${p.description} ${p.slug} ${p.stack}`.toLowerCase().includes(needle)) : projects;
  const showSkeleton = loading && projects.length === 0;
  return /* @__PURE__ */ jsxRuntimeExports.jsx(Modal, { title: lang === "ar" ? "المشاريع" : "Projects", onClose: () => setOverlay(null), children: /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "space-y-3", children: [
    /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { className: "btn btn-brass w-full justify-center", onClick: () => void newSession(), children: [
      /* @__PURE__ */ jsxRuntimeExports.jsx(Plus, { size: 15 }),
      " ",
      lang === "ar" ? "محادثة جديدة" : "New chat"
    ] }),
    /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "t-sm text-mute", children: lang === "ar" ? "محادثة بلا مشروع. يُنشئ الوكيل مجلد المشروع تلقائياً عند أول طلب بناء." : "A chat with no project. The agent creates the project folder automatically on the first build request." }),
    /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "relative", children: [
      /* @__PURE__ */ jsxRuntimeExports.jsx(Search, { size: 14, className: "pointer-events-none absolute inset-y-0 start-3 my-auto text-faint", "aria-hidden": true }),
      /* @__PURE__ */ jsxRuntimeExports.jsx("input", { className: "field", style: { paddingInlineStart: "var(--sp-8)" }, value: q, onChange: (e) => setQ(e.target.value), placeholder: lang === "ar" ? "ابحث بالاسم أو الوصف أو التقنية…" : "Search by name, description, or stack…", "aria-label": lang === "ar" ? "بحث في المشاريع" : "Search projects" })
    ] }),
    needle && !showSkeleton && /* @__PURE__ */ jsxRuntimeExports.jsxs("p", { className: "num t-2xs text-faint", children: [
      rows.length,
      " ",
      lang === "ar" ? "من" : "of",
      " ",
      projects.length
    ] }),
    !showSkeleton && projects.length > 0 && /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "flex items-center justify-between", children: [
      /* @__PURE__ */ jsxRuntimeExports.jsxs("p", { className: "num t-2xs text-faint", children: [
        projects.length,
        " ",
        lang === "ar" ? projects.length === 1 ? "مشروع" : "مشاريع" : projects.length === 1 ? "project" : "projects"
      ] }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs(
        "button",
        {
          className: "btn btn-danger !h-7 px-2.5 t-2xs",
          disabled: busy === "all",
          onClick: removeAll,
          children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx(Trash2, { size: 12 }),
            " ",
            lang === "ar" ? "إزالة كل المشاريع" : "Remove all projects"
          ]
        }
      )
    ] }),
    showSkeleton ? /* @__PURE__ */ jsxRuntimeExports.jsx("ul", { className: "space-y-2", children: [0, 1, 2].map((i) => /* @__PURE__ */ jsxRuntimeExports.jsxs("li", { className: "row-hover p-3.5", children: [
      /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "skeleton h-3.5 w-1/3" }),
      /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "skeleton mt-2 h-2.5 w-2/3" }),
      /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "skeleton mt-2 h-2 w-1/2" })
    ] }, i)) }) : rows.length === 0 ? /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "py-8 text-center t-md text-mute", children: needle ? lang === "ar" ? `لا نتائج تطابق «${q.trim()}».` : `No results matching "${q.trim()}".` : lang === "ar" ? "لا مشاريع بعد. اكتب أول طلب وسيُنشأ مجلده تلقائياً." : "No projects yet. Write your first request and its folder will be created automatically." }) : /* @__PURE__ */ jsxRuntimeExports.jsx("ul", { className: "space-y-2", "aria-busy": loading, children: rows.map((p) => /* @__PURE__ */ jsxRuntimeExports.jsxs("li", { className: "row-hover flex items-start gap-3 p-3.5", "data-active": project?.id === p.id, children: [
      /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { className: "min-w-0 flex-1 text-start", onClick: () => void openProject(p.id), children: [
        /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { className: "flex items-center gap-2", children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "truncate font-display t-base font-bold", children: p.name }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "badge", "data-tone": p.sessionId ? "jade" : "mute", children: p.sessionId ? lang === "ar" ? "محادثة" : "Chat" : lang === "ar" ? "بلا محادثة" : "No chat" })
        ] }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "mt-0.5 line-clamp-2 block t-sm text-mute", children: p.description }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "mono mt-1.5 block truncate t-2xs text-faint", children: p.dir })
      ] }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "flex shrink-0 items-center gap-1", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx("button", { className: "icon-btn", disabled: busy === p.id, title: lang === "ar" ? "شات جديد على هذا المشروع" : "New chat on this project", onClick: () => void openNewChatFor(p.id), children: /* @__PURE__ */ jsxRuntimeExports.jsx(MessageSquarePlus, { size: 15 }) }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("button", { className: "icon-btn", disabled: busy === p.id, title: lang === "ar" ? "فتح المجلد" : "Open folder", onClick: () => reveal(p), children: /* @__PURE__ */ jsxRuntimeExports.jsx(FolderOpen, { size: 15 }) }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("button", { className: "icon-btn", disabled: busy === p.id, title: lang === "ar" ? "تراجع إلى آخر نقطة استرجاع" : "Revert to the last restore point", onClick: () => undo(p), children: /* @__PURE__ */ jsxRuntimeExports.jsx(RotateCcw, { size: 15 }) }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("button", { className: "icon-btn hover:!text-coral", disabled: busy === p.id, title: lang === "ar" ? "إزالة المشروع من البرنامج" : "Remove project from the app", onClick: () => remove(p), children: /* @__PURE__ */ jsxRuntimeExports.jsx(Trash2, { size: 15 }) })
      ] })
    ] }, p.id)) }),
    msg && /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "t-md text-jade", children: msg })
  ] }) });
}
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
  baseUrl: OPENCODE_GO_BASE_URL,
  apiStyle: "openai",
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
function inferModel(id) {
  const s2 = id.toLowerCase();
  if (/^subq-savant/.test(s2)) return { id, tools: true, vision: true, contextWindow: 4e6, maxOutput: 2e6 };
  const vision = /vision|-vl|vl-|gpt-4o|gpt-4\.1|gpt-5|claude|gemini|pixtral|llava|omni|gemma-3|llama-4|grok-4/.test(s2);
  let contextWindow = 128e3;
  if (/claude/.test(s2)) contextWindow = 2e5;
  else if (/gemini|gpt-4\.1|llama-4/.test(s2)) contextWindow = 1e6;
  else if (/gpt-4-turbo|gpt-4o|gpt-5|deepseek|qwen|kimi|glm|mistral|grok/.test(s2)) contextWindow = 128e3;
  else if (/gpt-3\.5/.test(s2)) contextWindow = 16e3;
  return { id, tools: !/instruct-v0|base$|embed|whisper|tts|dall/.test(s2), vision, contextWindow, maxOutput: 64e3 };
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
const PRESETS = [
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
const OPERATION_SUFFIXES = ["/chat/completions", "/completions", "/messages", "/responses", "/models"];
const VERSION_SEGMENT = /\/v\d+(?:[a-z0-9.]*)?$/i;
const AZURE_API_VERSION = "2024-10-21";
function normalizeBase(baseUrl) {
  const raw = String(baseUrl ?? "").trim();
  if (!raw) return "";
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`;
  let u;
  try {
    u = new URL(withScheme);
  } catch {
    return raw.replace(/\/+$/, "");
  }
  let path = u.pathname.replace(/\/+$/, "");
  const lower = path.toLowerCase();
  for (const suffix of OPERATION_SUFFIXES) {
    if (lower.endsWith(suffix)) {
      path = path.slice(0, -suffix.length);
      break;
    }
  }
  u.pathname = path || "/";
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
  const path = u.pathname === "/" ? "" : u.pathname.replace(/\/+$/, "");
  const suffix = operationSuffix(op);
  if (!path) u.pathname = `/v1${suffix}`;
  else if (style === "anthropic" && !VERSION_SEGMENT.test(path)) u.pathname = `${path}/v1${suffix}`;
  else u.pathname = `${path}${suffix}`;
  if (isAzureOpenAi(normalized) && op !== "models" && !u.searchParams.has("api-version")) u.searchParams.set("api-version", AZURE_API_VERSION);
  return u.toString();
}
function operationForStyle(style) {
  return style === "anthropic" ? "messages" : style === "responses" ? "responses" : "chat";
}
const LOOPBACK = /^(localhost|127(?:\.\d{1,3}){3}|0\.0\.0\.0|::1)$/i;
const PRIVATE = /^(10(?:\.\d{1,3}){3}|192\.168(?:\.\d{1,3}){2}|172\.(?:1[6-9]|2\d|3[01])(?:\.\d{1,3}){2}|169\.254(?:\.\d{1,3}){2})$/i;
const LOCAL_SUFFIX = /\.(localhost|local)$/i;
function isLocalHost(raw) {
  const host = String(raw ?? "").replace(/^\[|\]$/g, "");
  return LOOPBACK.test(host) || PRIVATE.test(host) || LOCAL_SUFFIX.test(host);
}
function isLocalBaseUrl(raw) {
  try {
    const u = new URL(String(raw ?? "").trim());
    if (u.protocol !== "http:" && u.protocol !== "https:") return false;
    return isLocalHost(u.hostname);
  } catch {
    return false;
  }
}
const apiStyles = (lang) => [
  { id: "openai", label: lang === "ar" ? "متوافقة مع OpenAI" : "OpenAI compatible" },
  { id: "anthropic", label: lang === "ar" ? "متوافقة مع Anthropic" : "Anthropic compatible" },
  { id: "responses", label: "OpenAI Responses" }
];
const MAX_MODELS = 80;
const CTX = { min: 1024, max: 4e6 };
const OUT = { min: 256, max: 2e6 };
const OUT_DEFAULT = 64e3;
const PRICE = { min: 0, max: 1e3 };
const errUrl = (lang) => lang === "ar" ? "رابط غير صالح — مثال: https://api.example.com/v1" : "Invalid URL — e.g. https://api.example.com/v1";
const URL_RE = /^https?:\/\/[a-z0-9.-]+(?::\d+)?(?:[/?#]\S*)?$/i;
const num = (n) => n.toLocaleString("en-US");
const fp = (n) => String(+n.toFixed(6));
const patchCost = (m2, p) => ({
  cost: { input: m2.cost?.input ?? 0, output: m2.cost?.output ?? 0, cacheRead: m2.cost?.cacheRead, cacheWrite: m2.cost?.cacheWrite, ...p }
});
function CapNum({ label, hint, value, min, max, onCommit, float = false }) {
  const { lang } = useLang();
  const [raw, setRaw] = reactExports.useState(() => String(value));
  const [dirty, setDirty] = reactExports.useState(false);
  reactExports.useEffect(() => {
    if (!dirty) setRaw(String(value));
  }, [value, dirty]);
  const n = Number(raw);
  const bad = raw.trim() === "" || !Number.isFinite(n) || !float && !Number.isInteger(n) || n < min || n > max;
  const commit = () => {
    setDirty(false);
    const v = Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : min;
    setRaw(String(v));
    onCommit(v);
  };
  return /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
    /* @__PURE__ */ jsxRuntimeExports.jsx("label", { className: "label", children: label }),
    /* @__PURE__ */ jsxRuntimeExports.jsx(
      "input",
      {
        dir: "ltr",
        type: "number",
        step: float ? "any" : 1,
        className: "field mono t-md",
        min,
        max,
        value: raw,
        "aria-invalid": bad || void 0,
        onChange: (e) => {
          setDirty(true);
          setRaw(e.target.value);
        },
        onBlur: commit,
        onKeyDown: (e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            commit();
          }
        }
      }
    ),
    /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: `t-2xs mt-1 ${bad ? "text-coral" : "text-faint"}`, children: bad ? lang === "ar" ? `عدد ${float ? "" : "صحيح "}بين ${num(min)} و ${num(max)}` : `A ${float ? "" : "whole "}number between ${num(min)} and ${num(max)}` : hint })
  ] });
}
const compact = (n) => n >= 1e6 ? `${+(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}K` : String(n);
function ProviderCard({ preset, active, lang, onPick }) {
  const models = preset.models ?? [];
  const caps = new Set(models.flatMap((m2) => [m2.tools ? "tools" : "", m2.vision ? "vision" : ""]).filter(Boolean));
  const context = models.length ? Math.max(...models.map((m2) => m2.contextWindow)) : 0;
  const priced = models.find((m2) => m2.cost)?.cost;
  const title = lang === "ar" && preset.nameAr ? preset.nameAr : preset.name;
  return /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "provider-card", "data-on": active || void 0, children: [
    /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { type: "button", className: "provider-card-main", "aria-pressed": active, onClick: onPick, children: [
      /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { className: "provider-card-head", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "provider-card-title", children: title }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "provider-card-count num", children: models.length || "—" })
      ] }),
      /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "provider-card-url mono", dir: "ltr", children: preset.baseUrl.replace(/^https?:\/\//, "") }),
      preset.summary && /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "provider-card-desc", children: lang === "ar" ? preset.summary.ar : preset.summary.en }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { className: "provider-card-facts", children: [
        context > 0 && /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "badge num", children: compact(context) }),
        [...caps].map((c) => /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "badge", "data-tone": c === "vision" ? "jade" : "sky", children: c === "vision" ? lang === "ar" ? "صور" : "Vision" : lang === "ar" ? "أدوات" : "Tools" }, c)),
        priced && /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { className: "badge num", title: lang === "ar" ? "إدخال/إخراج لكل مليون" : "Input/output per million", children: [
          "$",
          priced.input,
          "/$",
          priced.output
        ] })
      ] }),
      /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "provider-card-api", children: preset.apiStyle === "anthropic" ? "Anthropic" : preset.apiStyle === "responses" ? "Responses" : lang === "ar" ? "متوافقة مع OpenAI" : "OpenAI compatible" })
    ] }),
    (preset.keyUrl || preset.docsUrl) && /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { className: "provider-card-links", children: [
      preset.keyUrl && /* @__PURE__ */ jsxRuntimeExports.jsxs("a", { href: preset.keyUrl, target: "_blank", rel: "noreferrer noopener", title: lang === "ar" ? "صفحة إنشاء مفتاح API" : "Create an API key", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx(KeyRound, { size: 12 }),
        " ",
        lang === "ar" ? "المفتاح" : "API key",
        " ",
        /* @__PURE__ */ jsxRuntimeExports.jsx(ExternalLink, { size: 10 })
      ] }),
      preset.docsUrl && /* @__PURE__ */ jsxRuntimeExports.jsxs("a", { href: preset.docsUrl, target: "_blank", rel: "noreferrer noopener", title: lang === "ar" ? "وثائق المزوّد" : "Provider docs", children: [
        lang === "ar" ? "وثائق" : "Docs",
        " ",
        /* @__PURE__ */ jsxRuntimeExports.jsx(ExternalLink, { size: 10 })
      ] })
    ] })
  ] });
}
function ProviderForm({ initial, onDone, onCancel }) {
  const { lang } = useLang();
  const refresh = useStore((s2) => s2.refreshProviders);
  const notify = useStore((s2) => s2.notify);
  const settings = useStore((s2) => s2.settings);
  const [name, setName] = reactExports.useState(initial?.name ?? "");
  const [baseUrl, setBaseUrl] = reactExports.useState(initial?.baseUrl ?? "");
  const [apiKey, setApiKey] = reactExports.useState("");
  const [style, setStyle] = reactExports.useState(initial?.apiStyle ?? "openai");
  const [opencode, setOpencode] = reactExports.useState(initial?.opencode ?? false);
  const [models, setModels] = reactExports.useState(initial?.models ?? []);
  const [draft, setDraft] = reactExports.useState("");
  const [busy, setBusy] = reactExports.useState("");
  const [open, setOpen] = reactExports.useState("");
  const [err, setErr] = reactExports.useState("");
  const host = () => {
    try {
      return new URL(baseUrl.trim()).hostname;
    } catch {
      return "";
    }
  };
  const urlOk = URL_RE.test(baseUrl.trim());
  const urlBad = baseUrl.trim() !== "" && !urlOk;
  const endpointPreview = urlOk ? endpointUrl(baseUrl.trim(), style, operationForStyle(style)) : "";
  const valid = baseUrl.trim() && urlOk && models.length > 0 && (apiKey.trim() || initial?.hasKey || isLocalBaseUrl(baseUrl));
  const addModel = (id) => {
    const t = id.trim();
    if (t && !models.some((m2) => m2.id === t)) setModels([...models, { ...inferModel(t), origin: "manual" }]);
    setDraft("");
  };
  const patch = (id, p) => setModels(models.map((m2) => m2.id === id ? { ...m2, ...p } : m2));
  const fetchModels = async () => {
    setBusy("fetch");
    setErr("");
    try {
      const list = await window.nt.providers.fetchModels({ id: initial?.id, baseUrl, apiKey, apiStyle: style });
      const merged = [...models];
      for (const m2 of list) if (!merged.some((x) => x.id === m2.id)) merged.push({ ...m2, origin: "catalog" });
      setModels(merged.slice(0, MAX_MODELS));
      if (!list.length) setErr(lang === "ar" ? "لم يُرجع المزود قائمة نماذج؛ أضفها يدوياً." : "The provider returned no models; add them manually.");
    } catch (e) {
      setErr(lang === "ar" ? "تعذّر جلب القائمة (" + errText(e) + "). أضف النماذج يدوياً." : "Could not fetch the list (" + errText(e) + "). Add the models manually.");
    } finally {
      setBusy("");
    }
  };
  const save = async () => {
    if (!urlOk) {
      setErr(errUrl(lang));
      return;
    }
    setBusy("save");
    setErr("");
    try {
      const p = await window.nt.providers.save({ id: initial?.id, name: name || host() || (lang === "ar" ? "مزوّد" : "Provider"), baseUrl, apiKey, apiStyle: style, models, opencode });
      await refresh();
      onDone();
      const dm = settings?.defaultModel;
      const target = open || (dm && dm.providerId === p.id ? dm.modelId : "");
      void window.nt.providers.test(p.id, target || void 0).then((r) => {
        if (!r.ok) notify(lang === "ar" ? `تم الحفظ، لكن اختبار الاتصال فشل: ${r.message}` : `Saved, but the connection test failed: ${r.message}`, "warn");
      }).catch((e) => notify(lang === "ar" ? `تعذّر اختبار الاتصال: ${errText(e)}` : `Could not test the connection: ${errText(e)}`, "error"));
    } catch (e) {
      setErr(errText(e));
      setBusy("");
    }
  };
  return /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "space-y-5", children: [
    !initial && /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
      /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "mb-2.5 flex flex-wrap items-end justify-between gap-2", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "label", children: lang === "ar" ? "ابدأ من إعداد جاهز" : "Start from a preset" }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "t-2xs text-faint", children: lang === "ar" ? "المواصفات من وثائق المزوّد الرسمية — اختر ثم الصق المفتاح." : "Specs from official provider docs — pick one, then paste the key." })
        ] }),
        /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { className: "badge num", children: [
          PRESETS.length,
          " ",
          lang === "ar" ? "مزوّد" : "providers"
        ] })
      ] }),
      /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "provider-grid", children: PRESETS.map((p) => /* @__PURE__ */ jsxRuntimeExports.jsx(ProviderCard, { preset: p, active: baseUrl === p.baseUrl, lang, onPick: () => {
        setName(p.name);
        setBaseUrl(p.baseUrl);
        setStyle(p.apiStyle);
        setOpencode(!!p.opencode);
        setModels(p.models ?? []);
        setErr("");
      } }, p.name)) })
    ] }),
    /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "grid grid-cols-2 gap-4", children: [
      /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx("label", { className: "label", children: lang === "ar" ? "اسم المزود" : "Provider name" }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("input", { className: "field t-md", value: name, onChange: (e) => setName(e.target.value), placeholder: lang === "ar" ? "مثال: Anthropic" : "E.g. Anthropic" })
      ] }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx("label", { className: "label", children: lang === "ar" ? "رابط الـ Base URL" : "Base URL" }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("input", { dir: "ltr", className: "field mono t-md", value: baseUrl, onChange: (e) => setBaseUrl(e.target.value), placeholder: "https://api.example.com/v1", "aria-invalid": urlBad || void 0 }),
        urlBad && /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "t-2xs mt-1 text-coral", children: errUrl(lang) }),
        urlOk && /* @__PURE__ */ jsxRuntimeExports.jsxs("p", { className: "mono t-2xs mt-1 truncate text-faint", dir: "ltr", title: endpointPreview, children: [
          lang === "ar" ? "الطلب إلى: " : "Endpoint: ",
          endpointPreview
        ] }),
        !urlBad && /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "t-2xs mt-1 text-faint", children: lang === "ar" ? "ألصق عنوان المزوّد كما في وثائقه؛ يقبل التطبيق رابط الواجهة الكامل أيضًا." : "Paste the provider URL from its docs; a full endpoint URL also works." })
      ] })
    ] }),
    /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
      /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "label", children: lang === "ar" ? "نوع الواجهة" : "API style" }),
      /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "seg w-full", role: "listbox", "aria-label": lang === "ar" ? "نوع الواجهة" : "API style", children: apiStyles(lang).map((s2) => /* @__PURE__ */ jsxRuntimeExports.jsx("button", { role: "option", "aria-selected": style === s2.id, onClick: () => setStyle(s2.id), className: "seg-item flex-1", children: s2.label }, s2.id)) })
    ] }),
    /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
      /* @__PURE__ */ jsxRuntimeExports.jsxs("label", { className: "label", children: [
        lang === "ar" ? "مفتاح API" : "API key",
        " ",
        initial?.hasKey && /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "text-jade", children: lang === "ar" ? "· محفوظ ومشفّر — اتركه فارغاً للإبقاء عليه" : "· Saved and encrypted — leave empty to keep it" })
      ] }),
      /* @__PURE__ */ jsxRuntimeExports.jsx("input", { dir: "ltr", type: "password", autoComplete: "off", className: "field mono t-md", value: apiKey, onChange: (e) => setApiKey(e.target.value), placeholder: initial?.hasKey ? "••••••••••••" : "sk-…" }),
      /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "t-2xs mt-1.5 text-faint", children: lang === "ar" ? "يُشفَّر عبر نظام Windows ولا يُكتب كنص صريح في أي ملف أو سجل." : "Encrypted by Windows and never written as plain text in any file or log." })
    ] }),
    /* @__PURE__ */ jsxRuntimeExports.jsxs("label", { className: "flex items-start gap-3 r-4 border border-hair bg-surface p-3.5", children: [
      /* @__PURE__ */ jsxRuntimeExports.jsx("input", { type: "checkbox", className: "mt-1", checked: opencode, onChange: (e) => setOpencode(e.target.checked) }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "t-md font-medium", children: lang === "ar" ? "مزوّد OpenCode (Go)" : "OpenCode provider (Go)" }),
        /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { className: "block t-sm text-mute", children: [
          lang === "ar" ? "يرسل ترويسة " : "Sends the ",
          /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "mono", children: "x-opencode-session" }),
          lang === "ar" ? " ومعرّف الجلسة مع كل نداء. فعّلها لمزوّد OpenCode فقط." : " header and the session id with every call. Enable it only for an OpenCode provider."
        ] })
      ] })
    ] }),
    /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
      /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "mb-1.5 flex items-center justify-between", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "t-sm font-medium text-mute", children: lang === "ar" ? "النماذج" : "Models" }),
        /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { className: "chip", disabled: !baseUrl.trim() || busy !== "", onClick: () => void fetchModels(), children: [
          busy === "fetch" ? /* @__PURE__ */ jsxRuntimeExports.jsx(LoaderCircle, { size: 12, className: "spin" }) : /* @__PURE__ */ jsxRuntimeExports.jsx(RefreshCw, { size: 12 }),
          " ",
          lang === "ar" ? "جلب القائمة تلقائياً" : "Fetch list automatically"
        ] })
      ] }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "flex gap-2", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx("input", { dir: "ltr", className: "field mono t-md", value: draft, onChange: (e) => setDraft(e.target.value), onKeyDown: (e) => e.key === "Enter" && (e.preventDefault(), addModel(draft)), placeholder: lang === "ar" ? "اسم النموذج ثم Enter" : "Model name then Enter" }),
        /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { className: "btn", disabled: !draft.trim(), onClick: () => addModel(draft), children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx(Plus, { size: 15 }),
          lang === "ar" ? "إضافة" : "Add"
        ] })
      ] }),
      models.length > 0 && /* @__PURE__ */ jsxRuntimeExports.jsx("ul", { className: "mt-3 max-h-52 divide-y divide-hair overflow-auto r-4 border border-hair", children: models.map((m2, mi) => {
        const capsId = `caps-${mi}`;
        return /* @__PURE__ */ jsxRuntimeExports.jsxs("li", { className: "bg-surface", children: [
          /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "flex items-center gap-2 px-3 py-2", children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx("button", { className: "mono min-w-0 flex-1 truncate text-start t-sm", onClick: () => setOpen(open === m2.id ? "" : m2.id), "aria-expanded": open === m2.id, "aria-controls": capsId, children: m2.id }),
            m2.apiStyle && /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "badge", "data-tone": "mute", children: m2.apiStyle === "anthropic" ? "messages" : m2.apiStyle === "responses" ? "responses" : "chat" }),
            /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "badge", "data-tone": m2.tools ? "sky" : "mute", children: m2.tools ? lang === "ar" ? "أدوات" : "Tools" : lang === "ar" ? "نصّي" : "Text" }),
            m2.vision && /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "badge", "data-tone": "jade", children: lang === "ar" ? "صور" : "Vision" }),
            m2.cost && /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { className: "badge num", "data-tone": "mute", title: lang === "ar" ? "سعر لكل مليون رمز — إدخال/إخراج" : "Price per million tokens — input/output", children: [
              "$",
              fp(m2.cost.input),
              "/$",
              fp(m2.cost.output)
            ] }),
            /* @__PURE__ */ jsxRuntimeExports.jsx("button", { className: "icon-btn", onClick: () => setOpen(open === m2.id ? "" : m2.id), "aria-expanded": open === m2.id, "aria-controls": capsId, "aria-label": open === m2.id ? lang === "ar" ? "إخفاء القدرات" : "Hide capabilities" : lang === "ar" ? "تعديل القدرات" : "Edit capabilities", children: /* @__PURE__ */ jsxRuntimeExports.jsx(ChevronDown, { size: 13, className: open === m2.id ? "rotate-180" : "" }) }),
            /* @__PURE__ */ jsxRuntimeExports.jsx("button", { className: "icon-btn", onClick: () => setModels(models.filter((x) => x.id !== m2.id)), "aria-label": lang === "ar" ? `حذف ${m2.id}` : `Delete ${m2.id}`, children: /* @__PURE__ */ jsxRuntimeExports.jsx(Trash2, { size: 14 }) })
          ] }),
          open === m2.id && /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { id: capsId, role: "region", "aria-label": lang === "ar" ? `قدرات ${m2.id}` : `Capabilities of ${m2.id}`, className: "border-t border-hair px-3 py-2.5", children: [
            /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "flex flex-wrap items-center gap-x-5 gap-y-2 t-sm", children: [
              /* @__PURE__ */ jsxRuntimeExports.jsxs("label", { className: "flex items-center gap-2", children: [
                /* @__PURE__ */ jsxRuntimeExports.jsx("input", { type: "checkbox", checked: m2.tools, onChange: (e) => patch(m2.id, { tools: e.target.checked }) }),
                lang === "ar" ? "يدعم استدعاء الأدوات" : "Supports tool calling"
              ] }),
              /* @__PURE__ */ jsxRuntimeExports.jsxs("label", { className: "flex items-center gap-2", children: [
                /* @__PURE__ */ jsxRuntimeExports.jsx("input", { type: "checkbox", checked: m2.vision, onChange: (e) => patch(m2.id, { vision: e.target.checked }) }),
                lang === "ar" ? "يدعم الصور" : "Supports images"
              ] })
            ] }),
            /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "mt-2.5 grid grid-cols-2 gap-3", children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx(CapNum, { label: lang === "ar" ? "نافذة السياق" : "Context window", hint: lang === "ar" ? "الحجم الكلّي للسياق — منه يُحسب متى يبدأ التلخيص التلقائي." : "Total context size — used to decide when automatic summarization starts.", value: m2.contextWindow, min: CTX.min, max: CTX.max, onCommit: (n) => patch(m2.id, { contextWindow: n }) }),
              /* @__PURE__ */ jsxRuntimeExports.jsx(CapNum, { label: lang === "ar" ? "أقصى إخراج" : "Max output", hint: lang === "ar" ? "ميزانية الكتابة في النداء الواحد — تحدّد حجم ما يكتبه المزوّد دفعة واحدة." : "Write budget per call — how much the provider may write at once.", value: m2.maxOutput ?? OUT_DEFAULT, min: OUT.min, max: OUT.max, onCommit: (n) => patch(m2.id, { maxOutput: n }) })
            ] }),
            /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "mt-3 grid grid-cols-2 gap-3", children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx(CapNum, { float: true, label: lang === "ar" ? "سعر الإدخال ($/مليون)" : "Input price ($/million)", hint: lang === "ar" ? "دولار لكل مليون رمز إدخال — من صفحة أسعار المزود." : "Dollars per million input tokens — from the provider pricing page.", value: m2.cost?.input ?? 0, min: PRICE.min, max: PRICE.max, onCommit: (n) => patch(m2.id, patchCost(m2, { input: n })) }),
              /* @__PURE__ */ jsxRuntimeExports.jsx(CapNum, { float: true, label: lang === "ar" ? "سعر الإخراج ($/مليون)" : "Output price ($/million)", hint: lang === "ar" ? "دولار لكل مليون رمز إخراج." : "Dollars per million output tokens.", value: m2.cost?.output ?? 0, min: PRICE.min, max: PRICE.max, onCommit: (n) => patch(m2.id, patchCost(m2, { output: n })) }),
              /* @__PURE__ */ jsxRuntimeExports.jsx(CapNum, { float: true, label: lang === "ar" ? "سعر قراءة الكاش ($/مليون)" : "Cache read price ($/million)", hint: lang === "ar" ? "دولار لكل مليون رمز كاش مقروء — من صفحة أسعار المزود." : "Dollars per million cached tokens read — from the provider pricing page.", value: m2.cost?.cacheRead ?? 0, min: PRICE.min, max: PRICE.max, onCommit: (n) => patch(m2.id, patchCost(m2, { cacheRead: n })) }),
              /* @__PURE__ */ jsxRuntimeExports.jsx(CapNum, { float: true, label: lang === "ar" ? "سعر كتابة الكاش ($/مليون)" : "Cache write price ($/million)", hint: lang === "ar" ? "دولار لكل مليون رمز تُكتب في الكاش أول مرة — يُبلَّغ عنه في نمط Anthropic فقط." : "Dollars per million tokens first written to cache — reported in Anthropic mode only.", value: m2.cost?.cacheWrite ?? 0, min: PRICE.min, max: PRICE.max, onCommit: (n) => patch(m2.id, patchCost(m2, { cacheWrite: n })) })
            ] })
          ] })
        ] }, m2.id);
      }) })
    ] }),
    err && /* @__PURE__ */ jsxRuntimeExports.jsxs("p", { className: "flex items-start gap-2 t-md text-coral", children: [
      /* @__PURE__ */ jsxRuntimeExports.jsx(CircleAlert, { size: 15, className: "mt-0.5 shrink-0" }),
      err
    ] }),
    /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "flex items-center gap-2 pt-1", children: [
      /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { className: "btn btn-brass", disabled: !valid || busy !== "", onClick: () => void save(), children: [
        busy === "save" ? /* @__PURE__ */ jsxRuntimeExports.jsx(LoaderCircle, { size: 15, className: "spin" }) : /* @__PURE__ */ jsxRuntimeExports.jsx(Check, { size: 15 }),
        " ",
        lang === "ar" ? "حفظ والبدء" : "Save and start"
      ] }),
      onCancel && /* @__PURE__ */ jsxRuntimeExports.jsx("button", { className: "btn btn-ghost", onClick: onCancel, children: lang === "ar" ? "إلغاء" : "Cancel" })
    ] })
  ] });
}
function ProvidersTab({ onEdit }) {
  const providers = useStore((s2) => s2.providers);
  const settings = useStore((s2) => s2.settings);
  const setSettings = useStore((s2) => s2.setSettings);
  const refreshProviders = useStore((s2) => s2.refreshProviders);
  const notify = useStore((s2) => s2.notify);
  const { lang } = useLang();
  if (!settings) return null;
  const models = providers.flatMap((p) => p.models.map((m2) => ({ providerId: p.id, modelId: m2.id, label: `${p.name} · ${m2.id}` })));
  const key = (r) => r ? `${r.providerId}::${r.modelId}` : "";
  const pick = (v) => {
    const [providerId, ...rest] = v.split("::");
    return v ? { providerId, modelId: rest.join("::") } : null;
  };
  const remove = (p) => {
    void (async () => {
      const ok = await confirmAction({
        title: lang === "ar" ? "حذف المزود" : "Delete provider",
        message: lang === "ar" ? `سيُحذف «${p.name}» وكل نماذجه من الإعدادات. لا يمكن التراجع عن الحذف.` : `"${p.name}" and all its models will be removed from settings. Deletion cannot be undone.`,
        confirmLabel: lang === "ar" ? "حذف" : "Delete",
        tone: "coral"
      });
      if (!ok) return;
      try {
        await window.nt.providers.remove(p.id);
        await refreshProviders();
        notify(lang === "ar" ? "تم حذف المزود" : "Provider deleted", "info");
      } catch (e) {
        notify(lang === "ar" ? `تعذّر حذف المزود: ${errText(e)}` : `Could not delete provider: ${errText(e)}`, "error");
      }
    })();
  };
  return /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "set-stack", children: [
    /* @__PURE__ */ jsxRuntimeExports.jsx(
      SectionCard,
      {
        icon: Boxes,
        title: lang === "ar" ? "المزوّدون" : "Providers",
        desc: lang === "ar" ? "كل مزود بمفتاحه ونماذجه — أضف، عدّل القدرات، أو احذف في أي وقت." : "Each provider with its key and models — add, edit capabilities, or delete at any time.",
        action: /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { className: "btn btn-brass", onClick: () => onEdit("new"), children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx(Plus, { size: 15 }),
          " ",
          lang === "ar" ? "إضافة مزود" : "Add provider"
        ] }),
        children: providers.length === 0 ? /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "set-empty", children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx(Boxes, { size: 22 }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("p", { children: lang === "ar" ? "لا مزوّدين بعد — أضف أول مزود لبدء الجلسات." : "No providers yet — add your first provider to start sessions." })
        ] }) : /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "set-list", children: providers.map((p) => /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "set-row", children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "set-avatar", "aria-hidden": "true", children: p.name.trim().slice(0, 1) }),
          /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "set-row-main", children: [
            /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "set-row-title", children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx("strong", { children: p.name }),
              /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { className: "badge", children: [
                p.models.length,
                " ",
                lang === "ar" ? "نموذج" : p.models.length === 1 ? "model" : "models"
              ] })
            ] }),
            /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "mono set-row-sub", children: p.baseUrl })
          ] }),
          /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "set-row-actions", children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx("button", { className: "btn", onClick: () => onEdit(p.id), children: lang === "ar" ? "تعديل" : "Edit" }),
            /* @__PURE__ */ jsxRuntimeExports.jsx("button", { className: "icon-btn", "aria-label": lang === "ar" ? `حذف ${p.name}` : `Delete ${p.name}`, onClick: () => remove(p), children: /* @__PURE__ */ jsxRuntimeExports.jsx(Trash2, { size: 15 }) })
          ] })
        ] }, p.id)) })
      }
    ),
    /* @__PURE__ */ jsxRuntimeExports.jsxs(
      SectionCard,
      {
        icon: Layers,
        title: lang === "ar" ? "النماذج النشطة" : "Active models",
        desc: lang === "ar" ? "النموذج الافتراضي لكل الجلسات، والاحتياطي عندما يتكرّر الفشل." : "The default model for all sessions, and the fallback when failures repeat.",
        children: [
          /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "set-grid set-grid-2", children: [
            /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx("label", { className: "set-label", htmlFor: "settings-default-model", children: lang === "ar" ? "النموذج الافتراضي" : "Default model" }),
              /* @__PURE__ */ jsxRuntimeExports.jsxs("select", { id: "settings-default-model", className: "field", value: key(settings.defaultModel), onChange: (e) => void setSettings({ defaultModel: pick(e.target.value) }), children: [
                /* @__PURE__ */ jsxRuntimeExports.jsx("option", { value: "", children: lang === "ar" ? "— اختر —" : "— Select —" }),
                models.map((m2) => /* @__PURE__ */ jsxRuntimeExports.jsx("option", { value: key(m2), children: m2.label }, key(m2)))
              ] })
            ] }),
            /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx("label", { className: "set-label", htmlFor: "settings-fallback-model", children: lang === "ar" ? "النموذج الاحتياطي (عند تكرار الفشل)" : "Fallback model (on repeated failure)" }),
              /* @__PURE__ */ jsxRuntimeExports.jsxs("select", { id: "settings-fallback-model", className: "field", value: key(settings.fallbackModel), onChange: (e) => void setSettings({ fallbackModel: pick(e.target.value) }), children: [
                /* @__PURE__ */ jsxRuntimeExports.jsx("option", { value: "", children: lang === "ar" ? "— بلا —" : "— None —" }),
                models.map((m2) => /* @__PURE__ */ jsxRuntimeExports.jsx("option", { value: key(m2), children: m2.label }, key(m2)))
              ] })
            ] })
          ] }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "set-hint", children: lang === "ar" ? "الاحتياطي يعمل فقط بعد تكرار فشل النموذج الافتراضي." : "The fallback engages only after the default model fails repeatedly." })
        ]
      }
    )
  ] });
}
function PromptCard({ icon, title, desc, value, onChange, placeholder, defaultText, lang }) {
  const custom = value.trim() !== "";
  return /* @__PURE__ */ jsxRuntimeExports.jsxs(
    SectionCard,
    {
      icon,
      title,
      desc,
      action: /* @__PURE__ */ jsxRuntimeExports.jsxs(jsxRuntimeExports.Fragment, { children: [
        defaultText !== "" && /* @__PURE__ */ jsxRuntimeExports.jsx("button", { type: "button", className: "chip", onClick: () => onChange(defaultText), children: lang === "ar" ? "تعبئة الافتراضي" : "Fill default" }),
        custom && /* @__PURE__ */ jsxRuntimeExports.jsx("button", { type: "button", className: "chip", onClick: () => onChange(""), children: lang === "ar" ? "استعادة الافتراضي" : "Restore default" })
      ] }),
      children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx(
          "textarea",
          {
            dir: "auto",
            className: "field mono t-xs set-textarea",
            value,
            onChange: (e) => onChange(e.target.value),
            placeholder
          }
        ),
        /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "set-meta", children: [
          /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { className: "num", children: [
            value.length.toLocaleString("en-US"),
            " ",
            lang === "ar" ? "حرف" : "chars"
          ] }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "badge", "data-tone": custom ? "jade" : "mute", children: custom ? lang === "ar" ? "مخصّص" : "Custom" : lang === "ar" ? "الافتراضي" : "Default" })
        ] })
      ]
    }
  );
}
function PromptsTab() {
  const settings = useStore((s2) => s2.settings);
  const defaultPrompts = useStore((s2) => s2.defaultPrompts);
  const setSettings = useStore((s2) => s2.setSettings);
  const notify = useStore((s2) => s2.notify);
  const { lang } = useLang();
  const [persona, setPersona] = reactExports.useState(settings?.persona ?? "");
  const [studioPrompt, setStudioPrompt] = reactExports.useState(settings?.studioPrompt ?? "");
  const [agentPrompt, setAgentPrompt] = reactExports.useState(settings?.agentPrompt ?? "");
  reactExports.useEffect(() => {
    setPersona(settings?.persona ?? "");
  }, [settings?.persona]);
  reactExports.useEffect(() => {
    setStudioPrompt(settings?.studioPrompt ?? "");
  }, [settings?.studioPrompt]);
  reactExports.useEffect(() => {
    setAgentPrompt(settings?.agentPrompt ?? "");
  }, [settings?.agentPrompt]);
  if (!settings) return null;
  const savePrompts = async () => {
    try {
      await setSettings({
        studioPrompt: studioPrompt.trim(),
        agentPrompt: agentPrompt.trim(),
        persona: persona.trim()
      });
      notify(lang === "ar" ? "حُفظت إعدادات برومنت الوكلاء بنجاح" : "Agent prompt settings saved successfully", "info");
    } catch (e) {
      notify(lang === "ar" ? `تعذّر حفظ البرومنت: ${errText(e)}` : `Could not save prompts: ${errText(e)}`, "error");
    }
  };
  return /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "set-stack", children: [
    /* @__PURE__ */ jsxRuntimeExports.jsx(
      PromptCard,
      {
        icon: CodeXml,
        title: lang === "ar" ? "برومنت وضع البناء (Studio)" : "Studio build prompt",
        desc: lang === "ar" ? "الدليل التعريفي الأساسي للوكيل في وضع البرمجة وبناء وتعديل المشاريع. اتركه فارغاً لاستخدام الدليل الافتراضي أو خصّصه بالكامل." : "The core reference guide for the agent in coding and project build/edit mode. Leave empty to use the default guide or fully customize it.",
        value: studioPrompt,
        onChange: setStudioPrompt,
        placeholder: defaultPrompts.studioPrompt || (lang === "ar" ? "الدليل التعريفي الافتراضي لوضع Studio…" : "Default Studio mode reference guide…"),
        defaultText: defaultPrompts.studioPrompt,
        lang
      }
    ),
    /* @__PURE__ */ jsxRuntimeExports.jsx(
      PromptCard,
      {
        icon: Bot,
        title: lang === "ar" ? "برومنت التحكم بالكمبيوتر" : "Computer-control prompt",
        desc: lang === "ar" ? "الدليل التعريفي للوكيل في وضع التحكم الكامل بسطح المكتب وواجهات ويندوز (لقطات + UIA). اتركه فارغاً للدليل الافتراضي أو خصّصه بالكامل." : "The reference guide for the agent in full desktop and Windows UI control mode (screenshots + UIA). Leave empty for the default guide or fully customize it.",
        value: agentPrompt,
        onChange: setAgentPrompt,
        placeholder: defaultPrompts.agentPrompt || (lang === "ar" ? "الدليل التعريفي الافتراضي لوضع التحكم بالكمبيوتر…" : "Default computer-control mode reference guide…"),
        defaultText: defaultPrompts.agentPrompt,
        lang
      }
    ),
    /* @__PURE__ */ jsxRuntimeExports.jsx(
      PromptCard,
      {
        icon: MessageSquarePlus,
        title: lang === "ar" ? "التوجيه الشخصي الإضافي" : "Personal standing briefing",
        desc: lang === "ar" ? "توجيه حر يُلحق بذيل تعليمات النظام في جميع الأوضاع (أسلوب الوكيل، تفضيلاتك الخاصة، قواعدك المفضلة)." : "Free-form briefing appended to the end of system instructions in all modes (agent style, your preferences, favorite rules).",
        value: persona,
        onChange: setPersona,
        placeholder: lang === "ar" ? "مثال: خاطبني دائماً باختصار، واستخدم تصميمات هندسية داكنة عالية الفخامة…" : "Example: always address me briefly, and use luxurious dark engineering designs…",
        defaultText: "",
        lang
      }
    ),
    /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "set-actions", children: [
      /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "set-hint", children: lang === "ar" ? "تُحفظ التغييرات في الإعدادات وتُستخدم عند بناء تعليمات النظام." : "Changes are saved to settings and used when system instructions are built." }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { type: "button", className: "btn btn-brass", onClick: () => void savePrompts(), children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx(Check, { size: 15 }),
        " ",
        lang === "ar" ? "حفظ جميع إعدادات البرومنت" : "Save all prompt settings"
      ] })
    ] })
  ] });
}
function SkillsTab() {
  const skills = useStore((s2) => s2.skills);
  const refreshSkills = useStore((s2) => s2.refreshSkills);
  const saveSkill = useStore((s2) => s2.saveSkill);
  const removeSkill = useStore((s2) => s2.removeSkill);
  const setActiveSkill = useStore((s2) => s2.setActiveSkill);
  const setOverlay = useStore((s2) => s2.setOverlay);
  const notify = useStore((s2) => s2.notify);
  const { lang } = useLang();
  const [editingSkill, setEditingSkill] = reactExports.useState(null);
  const [expanded, setExpanded] = reactExports.useState(null);
  reactExports.useEffect(() => {
    void refreshSkills().catch(() => {
    });
  }, [refreshSkills]);
  const handleSaveSkillForm = async () => {
    if (!editingSkill) return;
    if (!editingSkill.label.trim() || !editingSkill.content.trim()) {
      notify(lang === "ar" ? "أدخل اسم المهارة ومحتواها أولاً" : "Enter the skill name and content first", "warn");
      return;
    }
    try {
      const saved = await saveSkill({
        id: editingSkill.id || editingSkill.label,
        label: editingSkill.label,
        labelAr: editingSkill.labelAr,
        description: editingSkill.description,
        descriptionAr: editingSkill.descriptionAr,
        content: editingSkill.content
      });
      setEditingSkill(null);
      notify(lang === "ar" ? `حُفظت المهارة: ${skillLabel(saved, lang)}` : `Skill saved: ${skillLabel(saved, lang)}`, "info");
    } catch (e) {
      notify(lang === "ar" ? `تعذّر حفظ المهارة: ${errText(e)}` : `Could not save skill: ${errText(e)}`, "error");
    }
  };
  const handleDeleteSkill = (s2) => {
    void (async () => {
      const ok = await confirmAction({
        title: lang === "ar" ? "حذف المهارة" : "Delete skill",
        message: lang === "ar" ? `سيتم حذف المهارة «${skillLabel(s2, lang)}» (${s2.id}). هل أنت متأكد؟` : `Skill "${skillLabel(s2, lang)}" (${s2.id}) will be deleted. Are you sure?`,
        confirmLabel: lang === "ar" ? "حذف" : "Delete",
        tone: "coral"
      });
      if (!ok) return;
      try {
        await removeSkill(s2.id);
        notify(lang === "ar" ? "حُذفت المهارة" : "Skill deleted", "info");
      } catch (e) {
        notify(lang === "ar" ? `تعذّر حذف المهارة: ${errText(e)}` : `Could not delete skill: ${errText(e)}`, "error");
      }
    })();
  };
  const creatorSkill = skills.find((s2) => s2.id === "skill-creator");
  return /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "set-stack", children: [
    editingSkill && /* @__PURE__ */ jsxRuntimeExports.jsxs(
      SectionCard,
      {
        className: "set-editor",
        icon: WandSparkles,
        title: editingSkill.id ? lang === "ar" ? `تعديل المهارة: ${editingSkill.id}` : `Edit skill: ${editingSkill.id}` : lang === "ar" ? "إنشاء مهارة جديدة" : "Create new skill",
        desc: lang === "ar" ? "المحتوى بالإنجليزية، والعنوان والوصف بالعربية للعرض فقط في الواجهة العربية." : "Content stays English; the Arabic title and summary are display metadata for the Arabic UI.",
        action: /* @__PURE__ */ jsxRuntimeExports.jsx("button", { type: "button", className: "icon-btn", "aria-label": lang === "ar" ? "إغلاق المحرر" : "Close editor", onClick: () => setEditingSkill(null), children: /* @__PURE__ */ jsxRuntimeExports.jsx(X, { size: 15 }) }),
        children: [
          /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "set-grid set-grid-2", children: [
            /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx("label", { className: "set-label", htmlFor: "skill-label", children: lang === "ar" ? "العنوان بالإنجليزية" : "English title" }),
              /* @__PURE__ */ jsxRuntimeExports.jsx(
                "input",
                {
                  id: "skill-label",
                  className: "field",
                  value: editingSkill.label,
                  onChange: (e) => setEditingSkill({ ...editingSkill, label: e.target.value }),
                  placeholder: lang === "ar" ? "مثال: futuristic UI architect" : "Example: futuristic UI architect"
                }
              )
            ] }),
            /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx("label", { className: "set-label", htmlFor: "skill-id", children: lang === "ar" ? "المعرّف (اختياري)" : "Identifier (optional)" }),
              /* @__PURE__ */ jsxRuntimeExports.jsx(
                "input",
                {
                  id: "skill-id",
                  dir: "ltr",
                  className: "field mono",
                  value: editingSkill.id,
                  onChange: (e) => setEditingSkill({ ...editingSkill, id: e.target.value }),
                  placeholder: "futuristic-ui-architect"
                }
              )
            ] }),
            /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx("label", { className: "set-label", htmlFor: "skill-label-ar", children: lang === "ar" ? "العنوان بالعربية (اختياري)" : "Arabic title (optional)" }),
              /* @__PURE__ */ jsxRuntimeExports.jsx(
                "input",
                {
                  id: "skill-label-ar",
                  dir: "rtl",
                  className: "field",
                  value: editingSkill.labelAr,
                  onChange: (e) => setEditingSkill({ ...editingSkill, labelAr: e.target.value }),
                  placeholder: lang === "ar" ? "يظهر في الواجهة العربية" : "Shown in the Arabic UI"
                }
              )
            ] }),
            /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx("label", { className: "set-label", htmlFor: "skill-desc-ar", children: lang === "ar" ? "الوصف بالعربية (اختياري)" : "Arabic summary (optional)" }),
              /* @__PURE__ */ jsxRuntimeExports.jsx(
                "input",
                {
                  id: "skill-desc-ar",
                  dir: "rtl",
                  className: "field",
                  value: editingSkill.descriptionAr,
                  onChange: (e) => setEditingSkill({ ...editingSkill, descriptionAr: e.target.value }),
                  placeholder: lang === "ar" ? "سطر واحد يظهر في الواجهة العربية" : "One line shown in the Arabic UI"
                }
              )
            ] })
          ] }),
          /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx("label", { className: "set-label", htmlFor: "skill-desc", children: lang === "ar" ? "الوصف بالإنجليزية" : "English summary" }),
            /* @__PURE__ */ jsxRuntimeExports.jsx(
              "input",
              {
                id: "skill-desc",
                className: "field",
                value: editingSkill.description,
                onChange: (e) => setEditingSkill({ ...editingSkill, description: e.target.value }),
                placeholder: lang === "ar" ? "سطر واحد: ماذا تفعل ومتى تُستخدم…" : "One line: what it does and when to use it…"
              }
            )
          ] }),
          /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx("label", { className: "set-label", htmlFor: "skill-content", children: lang === "ar" ? "محتوى المهارة (Markdown بالإنجليزية — نقاط مختصرة)" : "Skill content (English Markdown — concise bullets)" }),
            /* @__PURE__ */ jsxRuntimeExports.jsx(
              "textarea",
              {
                id: "skill-content",
                dir: "auto",
                className: "field mono t-xs set-textarea",
                value: editingSkill.content,
                onChange: (e) => setEditingSkill({ ...editingSkill, content: e.target.value }),
                placeholder: lang === "ar" ? "English only, concise bullets: Purpose, Scope, Stack, Steps, Quality gates…" : "English only, concise bullets: Purpose, Scope, Stack, Steps, Quality gates…"
              }
            )
          ] }),
          /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "set-actions set-actions-end", children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx("button", { type: "button", className: "btn btn-ghost", onClick: () => setEditingSkill(null), children: lang === "ar" ? "إلغاء" : "Cancel" }),
            /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { type: "button", className: "btn btn-brass", onClick: () => void handleSaveSkillForm(), children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx(Check, { size: 14 }),
              " ",
              lang === "ar" ? "حفظ المهارة" : "Save skill"
            ] })
          ] })
        ]
      }
    ),
    /* @__PURE__ */ jsxRuntimeExports.jsx(
      SectionCard,
      {
        icon: Sparkles,
        title: lang === "ar" ? "مكتبة المهارات الذكية" : "Smart skills library",
        desc: lang === "ar" ? "المهارات تمنح النموذج خبرة متخصصة فورية. يمكنك اختيار أي مهارة مباشرة من زر (+) في صندوق الكتابة، أو إنشاء مهارات جديدة هنا." : "Skills give the model instant specialized expertise. Pick any skill directly from the (+) button in the composer, or create new skills here.",
        action: /* @__PURE__ */ jsxRuntimeExports.jsxs(jsxRuntimeExports.Fragment, { children: [
          creatorSkill && /* @__PURE__ */ jsxRuntimeExports.jsxs(
            "button",
            {
              type: "button",
              className: "btn",
              onClick: () => {
                setActiveSkill(creatorSkill);
                setOverlay(null);
                notify(lang === "ar" ? "فُعّلت مهارة «Skill Creator» في صندوق الكتابة — صف المهارة التي تريدها (بالإنجليزية)!" : 'The "Skill Creator" skill is now active in the composer — describe the skill you want (in English)!', "info");
              },
              children: [
                /* @__PURE__ */ jsxRuntimeExports.jsx(WandSparkles, { size: 14, className: "text-brass-hi" }),
                " ",
                lang === "ar" ? "صنع مهارة بالوكيل" : "Create skill with agent"
              ]
            }
          ),
          /* @__PURE__ */ jsxRuntimeExports.jsxs(
            "button",
            {
              type: "button",
              className: "btn btn-brass",
              onClick: () => setEditingSkill({ id: "", label: "", labelAr: "", description: "", descriptionAr: "", content: "" }),
              children: [
                /* @__PURE__ */ jsxRuntimeExports.jsx(Plus, { size: 15 }),
                " ",
                lang === "ar" ? "إضافة مهارة يدوياً" : "Add skill manually"
              ]
            }
          )
        ] }),
        children: /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "set-list", children: skills.map((s2) => {
          const isCreator = s2.id === "skill-creator";
          const open = expanded === s2.id;
          return /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "set-row set-skill", "data-active": isCreator || void 0, children: [
            /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "set-skill-head", children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "skill-avatar", "data-tone": skillTone(s2.id), children: skillInitial(s2.label, s2.id) }),
              /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "set-row-main", children: [
                /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "set-row-title", children: [
                  /* @__PURE__ */ jsxRuntimeExports.jsx("strong", { children: skillLabel(s2, lang) }),
                  /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "mono set-row-id", children: s2.id }),
                  isCreator && /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "badge", "data-tone": "jade", children: lang === "ar" ? "افتراضية" : "Default" })
                ] }),
                /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "set-row-desc", children: skillDesc(s2, lang) })
              ] }),
              /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "set-row-actions", children: [
                /* @__PURE__ */ jsxRuntimeExports.jsx(
                  "button",
                  {
                    type: "button",
                    className: "icon-btn",
                    "data-active": open || void 0,
                    "aria-expanded": open,
                    "aria-controls": `skill-content-${s2.id}`,
                    title: lang === "ar" ? open ? "إخفاء المحتوى" : "عرض المحتوى كاملاً" : open ? "Hide full content" : "View full content",
                    onClick: () => setExpanded(open ? null : s2.id),
                    children: /* @__PURE__ */ jsxRuntimeExports.jsx(Eye, { size: 15 })
                  }
                ),
                /* @__PURE__ */ jsxRuntimeExports.jsx(
                  "button",
                  {
                    type: "button",
                    className: "btn",
                    onClick: () => {
                      setActiveSkill(s2);
                      setOverlay(null);
                      notify(lang === "ar" ? `فُعّلت مهارة «${skillLabel(s2, lang)}» في صندوق الكتابة` : `Skill "${skillLabel(s2, lang)}" activated in the composer`, "info");
                    },
                    children: lang === "ar" ? "تفعيل في الشات" : "Activate in chat"
                  }
                ),
                /* @__PURE__ */ jsxRuntimeExports.jsx(
                  "button",
                  {
                    type: "button",
                    className: "icon-btn",
                    title: lang === "ar" ? "تعديل المهارة" : "Edit skill",
                    onClick: () => setEditingSkill({ id: s2.id, label: s2.label, labelAr: s2.labelAr ?? "", description: s2.description, descriptionAr: s2.descriptionAr ?? "", content: s2.content }),
                    children: /* @__PURE__ */ jsxRuntimeExports.jsx(FilePen, { size: 15 })
                  }
                ),
                !isCreator && /* @__PURE__ */ jsxRuntimeExports.jsx(
                  "button",
                  {
                    type: "button",
                    className: "icon-btn",
                    title: lang === "ar" ? "حذف المهارة" : "Delete skill",
                    onClick: () => handleDeleteSkill(s2),
                    children: /* @__PURE__ */ jsxRuntimeExports.jsx(Trash2, { size: 15 })
                  }
                )
              ] })
            ] }),
            open && /* @__PURE__ */ jsxRuntimeExports.jsx("div", { id: `skill-content-${s2.id}`, className: "skill-content", children: /* @__PURE__ */ jsxRuntimeExports.jsx(Md, { text: s2.content, rtl: lang === "ar" }) })
          ] }, s2.id);
        }) })
      }
    )
  ] });
}
const SUBSCRIPTION_URL = "https://ea0510600163-gif.github.io/nt-studio-billing/";
const PLANS = [
  { id: "starter", name: "Starter", price: "2.99", credits: "1,000" },
  { id: "plus", name: "Plus", price: "5.99", credits: "2,500", featured: true },
  { id: "pro", name: "Pro", price: "9.99", credits: "5,500" }
];
function SubscriptionTab() {
  const { lang } = useLang();
  const ar = lang === "ar";
  const openSite = (hash = "") => window.open(`${SUBSCRIPTION_URL}${hash}`, "_blank", "noopener");
  return /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "set-stack", children: [
    /* @__PURE__ */ jsxRuntimeExports.jsx(
      SectionCard,
      {
        icon: Wallet,
        title: ar ? "الاشتراك والرصيد" : "Subscription & credits",
        desc: ar ? "باقتك الحالية ورصيد الكريدت الخاص بحسابك." : "Your current plan and your account credit balance.",
        children: /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "sub-current", children: [
          /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "sub-kicker", children: ar ? "الباقة الحالية" : "Current plan" }),
            /* @__PURE__ */ jsxRuntimeExports.jsx("strong", { className: "sub-current-plan", children: ar ? "المجانية" : "Free" }),
            /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "set-hint", children: ar ? "كل حساب جديد يحصل على 100 كريدت مجانية مرة واحدة." : "Every new account gets 100 free credits once." })
          ] }),
          /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { className: "btn btn-brass", onClick: () => openSite(), children: [
            ar ? "إدارة الاشتراك" : "Manage subscription",
            " ",
            /* @__PURE__ */ jsxRuntimeExports.jsx(ExternalLink, { size: 14 })
          ] })
        ] })
      }
    ),
    /* @__PURE__ */ jsxRuntimeExports.jsxs(
      SectionCard,
      {
        icon: CreditCard,
        title: ar ? "الباقات" : "Plans",
        desc: ar ? "اختر الباقة المناسبة وتنتقل مباشرة لصفحة الدفع." : "Pick the plan that fits and go straight to checkout.",
        action: /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "badge", children: ar ? "شهري" : "Monthly" }),
        children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "sub-plans", children: PLANS.map((p) => /* @__PURE__ */ jsxRuntimeExports.jsxs(
            "button",
            {
              type: "button",
              className: p.featured ? "sub-plan is-featured" : "sub-plan",
              onClick: () => openSite("#plans"),
              children: [
                /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "sub-plan-name", children: p.name }),
                /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { className: "sub-plan-price", children: [
                  p.price,
                  /* @__PURE__ */ jsxRuntimeExports.jsx("small", { children: "$" })
                ] }),
                /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { className: "sub-plan-credits", children: [
                  p.credits,
                  " ",
                  ar ? "كريدت / شهر" : "credits / mo"
                ] }),
                /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "sub-plan-cta", children: ar ? "اشترك" : "Subscribe" })
              ]
            },
            p.id
          )) }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "set-hint", children: ar ? "الدفع آمن عبر Gumroad. يُضاف الرصيد إلى حسابك تلقائياً بعد إتمام الدفع." : "Secure checkout via Gumroad. Credits are added to your account automatically after payment." })
        ]
      }
    ),
    /* @__PURE__ */ jsxRuntimeExports.jsx(
      SectionCard,
      {
        icon: Gift,
        title: ar ? "كيف يعمل الرصيد؟" : "How credits work",
        desc: ar ? "تدفع مقابل استخدامك الفعلي فقط." : "You only pay for what you actually use.",
        children: /* @__PURE__ */ jsxRuntimeExports.jsxs("ul", { className: "sub-steps", children: [
          /* @__PURE__ */ jsxRuntimeExports.jsxs("li", { children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "sub-step-num", children: "01" }),
            /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx("strong", { children: ar ? "اشترك" : "Subscribe" }),
              /* @__PURE__ */ jsxRuntimeExports.jsx("p", { children: ar ? "يُضاف رصيد الباقة إلى حسابك بعد الدفع." : "Your plan credits are added after payment." })
            ] })
          ] }),
          /* @__PURE__ */ jsxRuntimeExports.jsxs("li", { children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "sub-step-num", children: "02" }),
            /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx("strong", { children: ar ? "استخدم النموذج" : "Use the model" }),
              /* @__PURE__ */ jsxRuntimeExports.jsx("p", { children: ar ? "يُخصم من رصيدك حسب التوكنات الفعلية لكل طلب." : "Credits are deducted from the actual tokens per request." })
            ] })
          ] }),
          /* @__PURE__ */ jsxRuntimeExports.jsxs("li", { children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "sub-step-num", children: "03" }),
            /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx("strong", { children: ar ? "احتفظ بالمتبقي" : "Keep the rest" }),
              /* @__PURE__ */ jsxRuntimeExports.jsx("p", { children: ar ? "الرصيد غير المستخدم يبقى لك حتى بعد إلغاء الاشتراك." : "Unused credits stay yours even after cancelling." })
            ] })
          ] })
        ] })
      }
    )
  ] });
}
const DEFAULT_MAX_STEPS = 2e3;
const DEFAULT_COMMAND_TIMEOUT_SEC = 900;
const DEFAULT_MAX_OUTPUT_TOKENS = 64e3;
const DEFAULT_COMPACT_AT_PERCENT = 85;
const DEFAULT_MAX_RUN_MS = 144e5;
const DEFAULT_MAX_TOTAL_STEPS = 5e3;
const LIMITS = [
  { k: "maxSteps", min: 1, max: 1e5, defaultValue: DEFAULT_MAX_STEPS },
  { k: "maxTotalStepsAcrossResumes", min: 1, max: 1e6, defaultValue: DEFAULT_MAX_TOTAL_STEPS },
  { k: "maxRunMs", min: 1, max: 1440, scale: 6e4, defaultValue: DEFAULT_MAX_RUN_MS },
  { k: "commandTimeoutSec", min: 1, max: 86400, defaultValue: DEFAULT_COMMAND_TIMEOUT_SEC },
  { k: "compactAtPercent", min: 10, max: 99, defaultValue: DEFAULT_COMPACT_AT_PERCENT },
  { k: "maxOutputTokens", min: 256, max: 2e6, defaultValue: DEFAULT_MAX_OUTPUT_TOKENS }
];
function limitText(lang, k) {
  switch (k) {
    case "maxSteps":
      return { label: lang === "ar" ? "حد الخطوات لكل جولة" : "Step limit per run", hint: lang === "ar" ? "1 – 100,000 دورة" : "1 – 100,000 cycles" };
    case "maxTotalStepsAcrossResumes":
      return { label: lang === "ar" ? "حد الخطوات الإجمالي للمهمة" : "Total step limit per task", hint: lang === "ar" ? "1 – 1,000,000 دورة عبر الاستئنافات" : "1 – 1,000,000 cycles across resumes" };
    case "maxRunMs":
      return { label: lang === "ar" ? "حد زمن الجولة (دقيقة)" : "Run time limit (minutes)", hint: lang === "ar" ? "1 – 1,440 دقيقة" : "1 – 1,440 minutes" };
    case "commandTimeoutSec":
      return { label: lang === "ar" ? "مهلة الأمر (ثانية)" : "Command timeout (seconds)", hint: lang === "ar" ? "1 – 86,400 ثانية" : "1 – 86,400 seconds" };
    case "compactAtPercent":
      return { label: lang === "ar" ? "تلخيص السياق عند %" : "Compact context at %", hint: "10 – 99%" };
    case "maxOutputTokens":
      return { label: lang === "ar" ? "أقصى tokens للرد" : "Max reply tokens", hint: "256 – 2,000,000" };
  }
}
function themeLabel(lang, m2) {
  if (lang === "en") return m2 === "dark" ? "Dark" : m2 === "light" ? "Light" : "System";
  return m2 === "dark" ? "ليلي" : m2 === "light" ? "نهاري" : "النظام";
}
function SystemTab() {
  const settings = useStore((s2) => s2.settings);
  const defaultPrompts = useStore((s2) => s2.defaultPrompts);
  const setSettings = useStore((s2) => s2.setSettings);
  const notify = useStore((s2) => s2.notify);
  const theme = useTheme();
  const { lang, setLang } = useLang();
  const [root, setRoot] = reactExports.useState(settings?.workspaceRoot ?? "");
  reactExports.useEffect(() => {
    setRoot(settings?.workspaceRoot ?? "");
  }, [settings?.workspaceRoot]);
  const [appInfo, setAppInfo] = reactExports.useState(null);
  reactExports.useEffect(() => {
    let alive = true;
    void window.nt.app.info().then((x) => {
      if (alive) setAppInfo(x);
    }).catch(() => {
    });
    return () => {
      alive = false;
    };
  }, []);
  if (!settings) return null;
  const rootTrim = root.trim();
  const rootError = rootTrim === "" ? lang === "ar" ? "المسار مطلوب." : "Path is required." : /[\\/]$/.test(rootTrim) ? lang === "ar" ? "لا تجعل المسار ينتهي بفاصل (\\ أو /)." : "Path must not end with a separator (\\ or /)." : "";
  const commitRoot = () => {
    if (rootError) {
      notify(lang === "ar" ? `مجلد مساحة العمل: ${rootError}` : `Workspace folder: ${rootError}`, "warn");
      setRoot(settings.workspaceRoot);
      return;
    }
    if (rootTrim !== settings.workspaceRoot) {
      void setSettings({ workspaceRoot: rootTrim }).catch((e) => notify(lang === "ar" ? `تعذّر حفظ المجلد: ${errText(e)}` : `Could not save folder: ${errText(e)}`, "error"));
    }
  };
  const activePermission = PERMISSION_OPTIONS.find((o) => o.id === settings.permissionMode) ?? PERMISSION_OPTIONS[0];
  return /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "set-stack", children: [
    /* @__PURE__ */ jsxRuntimeExports.jsxs(
      SectionCard,
      {
        icon: ShieldCheck,
        title: lang === "ar" ? "صلاحيات الأدوات" : "Tool permissions",
        desc: lang === "ar" ? "من يقرّر تنفيذ الإجراء الخطر: أنت أم النموذج." : "Who approves risky actions: you or the model.",
        children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "seg set-seg", role: "listbox", "aria-label": lang === "ar" ? "صلاحيات الأدوات" : "Tool permissions", children: PERMISSION_OPTIONS.map((o) => {
            const I = o.icon;
            const t = pickPermissionText(o, lang);
            return /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { type: "button", role: "option", "aria-selected": settings.permissionMode === o.id, title: t.hint, onClick: () => void applyPermissionMode(o.id), className: "seg-item", children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx(I, { size: 15 }),
              " ",
              t.label
            ] }, o.id);
          }) }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "set-hint", children: pickPermissionText(activePermission, lang).hint })
        ]
      }
    ),
    /* @__PURE__ */ jsxRuntimeExports.jsx(
      SectionCard,
      {
        icon: Palette,
        title: lang === "ar" ? "المظهر الهندسي" : "Engineering appearance",
        desc: lang === "ar" ? "ليلي (Obsidian Cyber) أو نهاري أو تبعاً للنظام." : "Dark (Obsidian Cyber), light, or system.",
        children: /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "seg set-seg", role: "listbox", "aria-label": lang === "ar" ? "المظهر" : "Appearance", children: [["dark", Moon], ["light", Sun], ["system", Monitor]].map(([m2, I]) => /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { type: "button", role: "option", "aria-selected": theme.mode === m2, onClick: () => theme.setMode(m2), className: "seg-item", children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx(I, { size: 15 }),
          " ",
          themeLabel(lang, m2)
        ] }, m2)) })
      }
    ),
    /* @__PURE__ */ jsxRuntimeExports.jsx(
      SectionCard,
      {
        icon: Languages,
        title: lang === "ar" ? "اللغة" : "Language",
        desc: lang === "ar" ? "لغة الواجهة — تُطبَّق فوراً على كل الشاشات." : "Interface language — applies instantly to all screens.",
        action: lang !== "ar" ? /* @__PURE__ */ jsxRuntimeExports.jsx("button", { type: "button", className: "chip", onClick: () => setLang("ar"), children: "Restore default" }) : void 0,
        children: /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "seg set-seg", role: "listbox", "aria-label": lang === "ar" ? "اللغة" : "Language", children: ["ar", "en"].map((l) => /* @__PURE__ */ jsxRuntimeExports.jsx("button", { type: "button", role: "option", "aria-selected": lang === l, onClick: () => setLang(l), className: "seg-item", children: l === "ar" ? "العربية" : "English" }, l)) })
      }
    ),
    /* @__PURE__ */ jsxRuntimeExports.jsx(
      SectionCard,
      {
        icon: FolderOpen,
        title: lang === "ar" ? "مجلد مساحة العمل" : "Workspace folder",
        desc: lang === "ar" ? "كل مشروع جديد يُنشأ داخل هذا المجلد في مجلد فرعي باسمه." : "Every new project is created inside this folder in a subfolder with its name.",
        action: defaultPrompts.workspaceRoot && root.trim() !== defaultPrompts.workspaceRoot ? /* @__PURE__ */ jsxRuntimeExports.jsx(
          "button",
          {
            type: "button",
            className: "chip",
            onClick: () => {
              setRoot(defaultPrompts.workspaceRoot);
              void setSettings({ workspaceRoot: defaultPrompts.workspaceRoot }).catch((e) => notify(lang === "ar" ? `تعذّر حفظ المجلد: ${errText(e)}` : `Could not save folder: ${errText(e)}`, "error"));
            },
            children: lang === "ar" ? "استعادة الافتراضي" : "Restore default"
          }
        ) : void 0,
        children: /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx(
            "input",
            {
              dir: "ltr",
              className: "field mono",
              value: root,
              onChange: (e) => setRoot(e.target.value),
              onBlur: commitRoot,
              onKeyDown: (e) => e.key === "Enter" && (e.preventDefault(), commitRoot()),
              "aria-invalid": !!rootError || void 0,
              "aria-label": lang === "ar" ? "مجلد مساحة العمل" : "Workspace folder"
            }
          ),
          rootError && /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "set-hint mt-2 text-coral", children: rootError })
        ] })
      }
    ),
    /* @__PURE__ */ jsxRuntimeExports.jsx(
      SectionCard,
      {
        icon: Gauge,
        title: lang === "ar" ? "حدود التشغيل المتقدمة" : "Advanced runtime limits",
        desc: lang === "ar" ? "سقوف الوكيل — تُطبَّق على كل الجلسات فوراً." : "Agent ceilings — applied to all sessions immediately.",
        children: /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "set-grid set-grid-2", children: LIMITS.map((f) => {
          const t = limitText(lang, f.k);
          const scale = f.scale ?? 1;
          return /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "set-limit", children: [
            /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "set-limit-head", children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx("label", { className: "set-label", htmlFor: `limit-${f.k}`, children: t.label }),
              settings[f.k] !== f.defaultValue && /* @__PURE__ */ jsxRuntimeExports.jsx("button", { type: "button", className: "set-link", onClick: () => void setSettings({ [f.k]: f.defaultValue }), children: lang === "ar" ? "استعادة" : "Restore" })
            ] }),
            /* @__PURE__ */ jsxRuntimeExports.jsx(
              "input",
              {
                id: `limit-${f.k}`,
                dir: "ltr",
                type: "number",
                className: "field mono num",
                min: f.min,
                max: f.max,
                value: settings[f.k] / scale,
                onChange: (e) => void setSettings({ [f.k]: Math.min(f.max, Math.max(f.min, +e.target.value || f.min)) * scale })
              }
            ),
            /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "set-hint num", children: t.hint })
          ] }, f.k);
        }) })
      }
    ),
    /* @__PURE__ */ jsxRuntimeExports.jsxs(
      SectionCard,
      {
        icon: Info,
        title: lang === "ar" ? "حول التطبيق والخصوصية" : "About & privacy",
        desc: lang === "ar" ? "الإصدار والمنصة وأماكن تخزين بياناتك." : "Version, platform, and where your data lives.",
        children: [
          appInfo && /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "set-grid set-grid-2", children: [
            [lang === "ar" ? "الإصدار" : "Version", appInfo.version],
            ["Electron / Chrome / Node", `${appInfo.electron} / ${appInfo.chrome} / ${appInfo.node}`],
            [lang === "ar" ? "المنصة" : "Platform", `${appInfo.platform} ${appInfo.arch}`],
            [lang === "ar" ? "مجلد البيانات" : "Data folder", appInfo.userData],
            [lang === "ar" ? "السجلات" : "Logs", appInfo.logsDir]
          ].map(([label, value]) => /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "set-limit", children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "set-label", children: label }),
            /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "mono t-sm break-all text-mute", dir: "ltr", children: value })
          ] }, label)) }),
          /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "flex flex-wrap items-center gap-2", children: [
            /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { type: "button", className: "btn", onClick: () => void window.nt.app.openDataFolder("data").catch(() => {
            }), children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx(FolderOpen, { size: 15 }),
              " ",
              lang === "ar" ? "فتح مجلد البيانات" : "Open data folder"
            ] }),
            /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { type: "button", className: "btn", onClick: () => void window.nt.app.openDataFolder("logs").catch(() => {
            }), children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx(FolderOpen, { size: 15 }),
              " ",
              lang === "ar" ? "فتح السجلات" : "Open logs"
            ] })
          ] }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "set-hint", children: lang === "ar" ? "لا يجمع المطوّر أي بيانات ولا توجد تيليمترية. تبقى المحادثات والمشاريع والإعدادات على جهازك، ويُرسل السياق فقط إلى مزوّد النموذج الذي اخترته عند بدء العمل (وفي وضع Agent قد تُرسل لقطات الشاشة والحافظة). مفاتيح API ورمز GitHub مشفّرة عبر نظام ويندوز. يمكنك حذف المحادثات والمشاريع من التطبيق، أو حذف مجلد البيانات كاملاً بعد إغلاقه." : "The developer collects no data and there is no telemetry. Chats, projects, and settings stay on your machine; context is sent only to the model provider you chose when you start a run (Agent mode may also send screenshots and clipboard content). API keys and the GitHub token are encrypted by Windows. You can delete chats and projects in the app, or delete the whole data folder after closing it." })
        ]
      }
    )
  ] });
}
const SETTINGS_TABS = [
  {
    id: "providers",
    icon: Boxes,
    label: { ar: "المزوّدون والنماذج", en: "Providers & models" },
    hint: { ar: "الاتصال والمفاتيح", en: "Connections & keys" },
    desc: {
      ar: "مزوّدات الذكاء الاصطناعي ومفاتيحها ونماذجها — كل ما يصل التطبيق بالمحرّك في مكان واحد.",
      en: "AI providers, their keys and models — everything that connects the app to the engine in one place."
    }
  },
  {
    id: "prompts",
    icon: Bot,
    label: { ar: "برومنت الوكلاء", en: "Agent prompts" },
    hint: { ar: "الدليل والتوجيه", en: "Guides & briefing" },
    desc: {
      ar: "الدليل التعريفي الذي يقود الوكيل في وضع البناء، ووضع التحكم بالكمبيوتر، وتوجيهك الشخصي الدائم.",
      en: "The reference guide that drives the agent in build mode and computer-control mode, plus your standing briefing."
    }
  },
  {
    id: "skills",
    icon: Sparkles,
    label: { ar: "المهارات", en: "Skills" },
    hint: { ar: "خبرات جاهزة", en: "Ready expertise" },
    desc: {
      ar: "مكتبة الخبرات المتخصصة التي تُلحق بالنموذج فوراً، مع إنشاء المهارات وتعديلها وتفعيلها.",
      en: "A library of specialized expertise attached to the model instantly — create, edit, and activate skills."
    }
  },
  {
    id: "subscription",
    icon: CreditCard,
    label: { ar: "الاشتراك", en: "Subscription" },
    hint: { ar: "الباقات والرصيد", en: "Plans & credits" },
    desc: {
      ar: "باقتك الحالية ورصيد الكريدت، والباقات المتاحة — كل ما يتعلق باشتراكك في مكان واحد.",
      en: "Your current plan, credit balance, and available plans — everything about your subscription in one place."
    }
  },
  {
    id: "system",
    icon: Gauge,
    label: { ar: "البيئة والحدود", en: "Environment & limits" },
    hint: { ar: "الصلاحيات والتشغيل", en: "Permissions & runtime" },
    desc: {
      ar: "صلاحيات الأدوات، المظهر، اللغة، مجلد العمل، وسقوف التشغيل — إعدادات الجهاز والجلسة.",
      en: "Tool permissions, appearance, language, workspace folder, and runtime ceilings — device and session settings."
    }
  }
];
function SettingsModal() {
  const providers = useStore((s2) => s2.providers);
  const settings = useStore((s2) => s2.settings);
  const settingsTab = useStore((s2) => s2.settingsTab);
  const openSettingsTab = useStore((s2) => s2.openSettingsTab);
  const setOverlay = useStore((s2) => s2.setOverlay);
  const { lang } = useLang();
  const [editing, setEditing] = reactExports.useState(null);
  if (!settings) return null;
  if (editing) {
    return /* @__PURE__ */ jsxRuntimeExports.jsx(Modal, { title: editing === "new" ? lang === "ar" ? "مزود جديد" : "New provider" : lang === "ar" ? "تعديل المزود" : "Edit provider", onClose: () => setEditing(null), size: "md", children: /* @__PURE__ */ jsxRuntimeExports.jsx(ProviderForm, { initial: providers.find((p) => p.id === editing), onDone: () => setEditing(null), onCancel: () => setEditing(null) }) });
  }
  const activeIndex = Math.max(0, SETTINGS_TABS.findIndex((t) => t.id === settingsTab));
  const active = SETTINGS_TABS[activeIndex];
  return /* @__PURE__ */ jsxRuntimeExports.jsx(Modal, { title: lang === "ar" ? "مركز الإعدادات والتخصيص الهندسي" : "Settings & engineering customization center", onClose: () => setOverlay(null), size: "lg", bare: true, children: /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "set-shell", children: [
    /* @__PURE__ */ jsxRuntimeExports.jsxs("aside", { className: "set-rail", children: [
      /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "set-brand", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "set-emblem", children: /* @__PURE__ */ jsxRuntimeExports.jsx(Settings2, { size: 19 }) }),
        /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx("h2", { className: "set-brand-title", children: lang === "ar" ? "مركز الإعدادات" : "Settings center" }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "set-brand-sub", children: lang === "ar" ? "تخصيص المحرّك والوكلاء" : "Engine & agent customization" })
        ] })
      ] }),
      /* @__PURE__ */ jsxRuntimeExports.jsx("nav", { className: "set-nav", role: "tablist", "aria-orientation": "vertical", "aria-label": lang === "ar" ? "أقسام الإعدادات" : "Settings sections", children: SETTINGS_TABS.map(({ id, icon: Icon, label, hint }) => /* @__PURE__ */ jsxRuntimeExports.jsxs(
        "button",
        {
          type: "button",
          role: "tab",
          "aria-selected": settingsTab === id,
          onClick: () => openSettingsTab(id),
          className: "set-nav-item",
          children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "set-nav-icon", children: /* @__PURE__ */ jsxRuntimeExports.jsx(Icon, { size: 16 }) }),
            /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { className: "set-nav-text", children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "set-nav-label", children: label[lang] }),
              /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "set-nav-hint", children: hint[lang] })
            ] })
          ]
        },
        id
      )) }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "set-rail-foot", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "set-kbd", children: "Esc" }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: lang === "ar" ? "للإغلاق" : "to close" })
      ] })
    ] }),
    /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "set-main", children: [
      /* @__PURE__ */ jsxRuntimeExports.jsxs("header", { className: "set-main-head", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "set-eyebrow", children: /* @__PURE__ */ jsxRuntimeExports.jsx("span", { dir: "ltr", children: `0${activeIndex + 1} / 0${SETTINGS_TABS.length}` }) }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("h3", { className: "set-main-title", children: active.label[lang] }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "set-main-desc", children: active.desc[lang] })
        ] }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("button", { className: "icon-btn set-close", onClick: () => setOverlay(null), "aria-label": lang === "ar" ? "إغلاق" : "Close", children: /* @__PURE__ */ jsxRuntimeExports.jsx(X, { size: 17 }) })
      ] }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "set-scroll", role: "tabpanel", "aria-label": active.label[lang], children: [
        settingsTab === "providers" && /* @__PURE__ */ jsxRuntimeExports.jsx(ProvidersTab, { onEdit: setEditing }),
        settingsTab === "prompts" && /* @__PURE__ */ jsxRuntimeExports.jsx(PromptsTab, {}),
        settingsTab === "skills" && /* @__PURE__ */ jsxRuntimeExports.jsx(SkillsTab, {}),
        settingsTab === "subscription" && /* @__PURE__ */ jsxRuntimeExports.jsx(SubscriptionTab, {}),
        settingsTab === "system" && /* @__PURE__ */ jsxRuntimeExports.jsx(SystemTab, {})
      ] }, settingsTab)
    ] })
  ] }) });
}
const scriptRel = /* @__PURE__ */ (function detectScriptRel() {
  const relList = typeof document !== "undefined" && document.createElement("link").relList;
  return relList && relList.supports && relList.supports("modulepreload") ? "modulepreload" : "preload";
})();
const assetsURL = function(dep, importerUrl) {
  return new URL(dep, importerUrl).href;
};
const seen = {};
const __vitePreload = function preload(baseModule, deps, importerUrl) {
  let promise = Promise.resolve();
  if (deps && deps.length > 0) {
    let allSettled = function(promises$2) {
      return Promise.all(promises$2.map((p) => Promise.resolve(p).then((value$1) => ({
        status: "fulfilled",
        value: value$1
      }), (reason) => ({
        status: "rejected",
        reason
      }))));
    };
    const links = document.getElementsByTagName("link");
    const cspNonceMeta = document.querySelector("meta[property=csp-nonce]");
    const cspNonce = cspNonceMeta?.nonce || cspNonceMeta?.getAttribute("nonce");
    promise = allSettled(deps.map((dep) => {
      dep = assetsURL(dep, importerUrl);
      if (dep in seen) return;
      seen[dep] = true;
      const isCss = dep.endsWith(".css");
      const cssSelector = isCss ? '[rel="stylesheet"]' : "";
      if (!!importerUrl) for (let i$1 = links.length - 1; i$1 >= 0; i$1--) {
        const link$1 = links[i$1];
        if (link$1.href === dep && (!isCss || link$1.rel === "stylesheet")) return;
      }
      else if (document.querySelector(`link[href="${dep}"]${cssSelector}`)) return;
      const link = document.createElement("link");
      link.rel = isCss ? "stylesheet" : scriptRel;
      if (!isCss) link.as = "script";
      link.crossOrigin = "";
      link.href = dep;
      if (cspNonce) link.setAttribute("nonce", cspNonce);
      document.head.appendChild(link);
      if (isCss) return new Promise((res, rej) => {
        link.addEventListener("load", res);
        link.addEventListener("error", () => rej(/* @__PURE__ */ new Error(`Unable to preload CSS for ${dep}`)));
      });
    }));
  }
  function handlePreloadError(err$2) {
    const e$1 = new Event("vite:preloadError", { cancelable: true });
    e$1.payload = err$2;
    window.dispatchEvent(e$1);
    if (!e$1.defaultPrevented) throw err$2;
  }
  return promise.then((res) => {
    for (const item of res || []) {
      if (item.status !== "rejected") continue;
      handlePreloadError(item.reason);
    }
    return baseModule().catch(handlePreloadError);
  });
};
function Empty({ icon: Icon, text }) {
  return /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "grid h-full place-items-center p-8 text-center text-mute", children: /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
    /* @__PURE__ */ jsxRuntimeExports.jsx(Icon, { size: 22, className: "mx-auto mb-3 text-faint" }),
    /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "max-w-[32ch]", children: text })
  ] }) });
}
const HL_MAX = 400 * 1024;
const AUTO_HL_MAX = 120 * 1024;
const escapeHtml = (s2) => s2.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
function findDefaultFile(nodes) {
  const flat = [];
  const walk = (list) => {
    for (const n of list) {
      if (n.dir) {
        if (n.name !== ".agent" && n.children) walk(n.children);
      } else {
        flat.push(n.path);
      }
    }
  };
  walk(nodes);
  const preferred = ["src/App.tsx", "src/App.jsx", "src/main.tsx", "src/main.ts", "index.html", "main.py", "package.json"];
  for (const p of preferred) {
    if (flat.includes(p)) return p;
  }
  return "";
}
function TreeView({
  nodes,
  depth,
  sel,
  onSel,
  collapsed,
  openDirs,
  onToggleDir
}) {
  const sorted = [...nodes].sort((a2, b) => Number(b.dir) - Number(a2.dir) || a2.name.localeCompare(b.name, void 0, { numeric: true, sensitivity: "base" }));
  return /* @__PURE__ */ jsxRuntimeExports.jsx(jsxRuntimeExports.Fragment, { children: sorted.map((n) => /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
    /* @__PURE__ */ jsxRuntimeExports.jsxs(
      "button",
      {
        onClick: () => n.dir ? onToggleDir(n.path) : onSel(n.path),
        style: collapsed ? void 0 : { paddingInlineStart: 8 + depth * 14 },
        title: n.path,
        className: `flex w-full items-center gap-2 rounded-md py-1 pe-2 text-start t-sm transition hover:bg-raised hover:text-ink ${sel === n.path ? "bg-raised text-ink" : n.dir ? "text-ink" : "text-mute"} ${collapsed ? "justify-center" : ""}`,
        children: [
          !collapsed && (n.dir ? /* @__PURE__ */ jsxRuntimeExports.jsx(ChevronRight, { size: 12, className: `shrink-0 text-faint transition ${openDirs[n.path] ? "rotate-90" : ""}` }) : /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "w-3 shrink-0" })),
          n.dir ? /* @__PURE__ */ jsxRuntimeExports.jsx(Folder, { size: 13, className: "shrink-0 text-brass" }) : /* @__PURE__ */ jsxRuntimeExports.jsx(File, { size: 13, className: "shrink-0 text-faint" }),
          !collapsed && /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "mono min-w-0 truncate", style: { unicodeBidi: "plaintext" }, children: n.name })
        ]
      }
    ),
    n.dir && openDirs[n.path] && n.children && /* @__PURE__ */ jsxRuntimeExports.jsx(TreeView, { nodes: n.children, depth: depth + 1, sel, onSel, collapsed, openDirs, onToggleDir })
  ] }, n.path)) });
}
function CodePane() {
  const { lang } = useLang();
  const sessionId = useStore((s2) => s2.sessionId);
  const project = useStore((s2) => s2.project);
  const treeRev = useStore((s2) => s2.treeRev);
  const tab = useStore((s2) => s2.tab);
  const selectedFile = useStore((s2) => s2.selectedFile);
  const [tree, setTree] = reactExports.useState([]);
  const [treeErr, setTreeErr] = reactExports.useState("");
  const [sel, setSel] = reactExports.useState("");
  const [src, setSrc] = reactExports.useState("");
  const [readErr, setReadErr] = reactExports.useState("");
  const [loading, setLoading] = reactExports.useState(false);
  const [copied, setCopied] = reactExports.useState(false);
  const [hl, setHl] = reactExports.useState(null);
  const [sideOpen, setSideOpen] = reactExports.useState(true);
  const [openDirs, setOpenDirs] = reactExports.useState({ src: true });
  const [req, setReq] = reactExports.useState(0);
  const loadedSelRef = reactExports.useRef("");
  const expandParents = reactExports.useCallback((filePath) => {
    const parts = filePath.replace(/\\/g, "/").split("/");
    if (parts.length <= 1) return;
    setOpenDirs((prev) => {
      const next = { ...prev };
      let cur = "";
      for (let i = 0; i < parts.length - 1; i++) {
        cur = cur ? `${cur}/${parts[i]}` : parts[i];
        next[cur] = true;
      }
      return next;
    });
  }, []);
  const pick = reactExports.useCallback((p) => {
    const norm2 = p.replace(/\\/g, "/");
    if (norm2 !== loadedSelRef.current) {
      setSrc("");
      setLoading(true);
    }
    setSel(norm2);
    setReadErr("");
    expandParents(norm2);
    setReq((r) => r + 1);
  }, [expandParents]);
  reactExports.useEffect(() => {
    if (selectedFile) pick(selectedFile);
  }, [selectedFile, pick]);
  reactExports.useEffect(() => {
    setSel("");
    setSrc("");
    loadedSelRef.current = "";
  }, [sessionId, project?.id]);
  const load = reactExports.useCallback(async () => {
    if (!sessionId) {
      setTree([]);
      return;
    }
    try {
      const nextTree = await window.nt.fs.tree(sessionId);
      setTree(nextTree);
      setTreeErr("");
      setSel((curSel) => {
        if (curSel) return curSel;
        const def = findDefaultFile(nextTree);
        if (def) expandParents(def);
        return def;
      });
    } catch (e) {
      setTree([]);
      setTreeErr(lang === "ar" ? `تعذّر جلب شجرة ملفات المشروع: ${errText(e)}` : `Could not load the project file tree: ${errText(e)}`);
    }
  }, [sessionId, expandParents, lang]);
  reactExports.useEffect(() => {
    if (tab !== "code") return;
    const timer = setTimeout(() => void load(), 150);
    return () => clearTimeout(timer);
  }, [load, treeRev, tab]);
  reactExports.useEffect(() => {
    if (tab !== "code" || !sel || !sessionId) {
      setLoading(false);
      return;
    }
    let alive = true;
    const isNewFile = loadedSelRef.current !== sel;
    if (isNewFile) setLoading(true);
    const timer = setTimeout(() => {
      window.nt.fs.read(sessionId, sel).then((s2) => {
        if (alive) {
          loadedSelRef.current = sel;
          setSrc(s2);
          setReadErr("");
          setLoading(false);
        }
      }).catch((e) => {
        if (alive) {
          setReadErr(lang === "ar" ? `تعذّر قراءة الملف: ${errText(e)}` : `Could not read the file: ${errText(e)}`);
          setLoading(false);
        }
      });
    }, 100);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [sel, sessionId, treeRev, req, lang, tab]);
  reactExports.useEffect(() => {
    let alive = true;
    void __vitePreload(() => import("./vendor-highlight-DYIHA3-D.js"), true ? __vite__mapDeps([0,1]) : void 0, import.meta.url).then((m2) => alive && setHl(() => m2.default));
    return () => {
      alive = false;
    };
  }, []);
  const view = reactExports.useMemo(() => {
    const ext = sel.split(".").pop()?.toLowerCase() ?? "";
    if (!hl) return { html: escapeHtml(src), degraded: false };
    if (src.length > HL_MAX) return { html: escapeHtml(src), degraded: true };
    try {
      const known = hl.getLanguage(ext);
      if (known) return { html: hl.highlight(src, { language: ext }).value, degraded: false };
      if (src.length > AUTO_HL_MAX) return { html: escapeHtml(src), degraded: true };
      return { html: hl.highlightAuto(src).value, degraded: false };
    } catch {
      return { html: escapeHtml(src), degraded: false };
    }
  }, [src, sel, hl]);
  const lines = src ? src.split("\n").length : 0;
  const copyCode = async () => {
    if (!src) return;
    try {
      await navigator.clipboard.writeText(src);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
    }
  };
  return /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "flex h-full flex-row-reverse @container", children: [
    /* @__PURE__ */ jsxRuntimeExports.jsxs("aside", { className: `shrink-0 overflow-auto border-s border-hair py-2 [scrollbar-gutter:stable] ${sideOpen ? "w-52" : "w-11"} @max-[520px]:w-11`, children: [
      /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: `flex items-center gap-1.5 px-2 pb-2 ${sideOpen ? "" : "justify-center"}`, children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx("button", { className: "icon-btn", onClick: () => setSideOpen((v) => !v), "aria-expanded": sideOpen, "aria-controls": "stage-tree", title: sideOpen ? lang === "ar" ? "طيّ الشجرة" : "Collapse tree" : lang === "ar" ? "توسيع الشجرة" : "Expand tree", "aria-label": sideOpen ? lang === "ar" ? "طيّ الشجرة" : "Collapse tree" : lang === "ar" ? "توسيع الشجرة" : "Expand tree", children: sideOpen ? /* @__PURE__ */ jsxRuntimeExports.jsx(ChevronLeft, { size: 15 }) : /* @__PURE__ */ jsxRuntimeExports.jsx(ChevronRight, { size: 15 }) }),
        sideOpen && /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "t-xs font-medium text-faint", children: project ? lang === "ar" ? "ملفات المشروع" : "Project files" : lang === "ar" ? "مساحة العمل" : "Workspace" })
      ] }),
      treeErr && /* @__PURE__ */ jsxRuntimeExports.jsxs("p", { className: "toast m-2 t-xs", "data-level": "error", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx(TriangleAlert, { size: 14, className: "shrink-0" }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: treeErr })
      ] }),
      !tree.length && !treeErr && /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "px-3 py-2 t-xs text-faint", children: lang === "ar" ? "لا ملفات بعد." : "No files yet." }),
      /* @__PURE__ */ jsxRuntimeExports.jsx("div", { id: "stage-tree", className: sideOpen ? "px-1" : "", children: /* @__PURE__ */ jsxRuntimeExports.jsx(
        TreeView,
        {
          nodes: tree,
          depth: 0,
          sel,
          onSel: pick,
          collapsed: !sideOpen,
          openDirs,
          onToggleDir: (p) => setOpenDirs((prev) => ({ ...prev, [p]: !prev[p] }))
        }
      ) })
    ] }),
    /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "min-w-0 flex-1 overflow-auto [scrollbar-gutter:stable]", "aria-busy": loading, children: sel ? /* @__PURE__ */ jsxRuntimeExports.jsxs(jsxRuntimeExports.Fragment, { children: [
      /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "sticky top-0 z-10 flex items-center gap-2 border-b border-hair bg-bg/95 px-4 py-2 backdrop-blur @max-[520px]:px-2", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx(File, { size: 13, className: "shrink-0 text-faint" }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "mono min-w-0 flex-1 truncate t-xs text-mute", dir: "ltr", children: sel }),
        !loading && !readErr && /* @__PURE__ */ jsxRuntimeExports.jsxs(jsxRuntimeExports.Fragment, { children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "num shrink-0 t-2xs text-faint", children: lang === "ar" ? `${lines} سطراً` : `${lines} lines` }),
          /* @__PURE__ */ jsxRuntimeExports.jsxs(
            "button",
            {
              type: "button",
              onClick: () => void copyCode(),
              className: "inline-flex items-center gap-1 rounded-md border border-hair bg-surface px-2 py-0.5 t-2xs text-mute transition hover:text-ink",
              title: lang === "ar" ? "نسخ محتوى الملف" : "Copy file contents",
              children: [
                copied ? /* @__PURE__ */ jsxRuntimeExports.jsx(Check, { size: 11, className: "text-jade" }) : /* @__PURE__ */ jsxRuntimeExports.jsx(Copy, { size: 11 }),
                /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: copied ? lang === "ar" ? "نُسخ" : "Copied" : lang === "ar" ? "نسخ" : "Copy" })
              ]
            }
          )
        ] })
      ] }),
      loading ? /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "flex flex-col gap-2 p-4", "aria-hidden": "true", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "skeleton h-3 w-2/3" }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "skeleton h-3 w-5/6" }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "skeleton h-3 w-1/2" })
      ] }) : readErr ? /* @__PURE__ */ jsxRuntimeExports.jsxs("p", { className: "toast m-4 t-xs", "data-level": "error", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx(TriangleAlert, { size: 14, className: "shrink-0" }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: readErr })
      ] }) : /* @__PURE__ */ jsxRuntimeExports.jsxs(jsxRuntimeExports.Fragment, { children: [
        view.degraded && /* @__PURE__ */ jsxRuntimeExports.jsxs("p", { className: "mx-4 mt-3 flex items-center gap-1.5 t-xs text-mute", children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx(Info, { size: 12, className: "shrink-0" }),
          lang === "ar" ? "ملف كبير جداً — عُرض نصّاً مجرّداً بلا تلوين." : "Very large file — shown as plain text with no highlighting."
        ] }),
        /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "code-view flex py-3", children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx("pre", { className: "ln m-0 select-none", children: Array.from({ length: lines }, (_, i) => i + 1).join("\n") }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("pre", { className: "m-0 flex-1 pe-6", children: /* @__PURE__ */ jsxRuntimeExports.jsx("code", { dangerouslySetInnerHTML: { __html: view.html } }) })
        ] })
      ] })
    ] }) : /* @__PURE__ */ jsxRuntimeExports.jsx(Empty, { icon: File, text: lang === "ar" ? "اختر ملفاً من الشجرة لعرضه." : "Select a file from the tree to view it." }) })
  ] });
}
function logStatus(l, lang) {
  if (l.kind === "tool") return l.ok ? { icon: /* @__PURE__ */ jsxRuntimeExports.jsx(CircleCheck, { size: 12, className: "shrink-0 text-jade" }), text: lang === "ar" ? "نجحت الأداة" : "Tool succeeded" } : { icon: /* @__PURE__ */ jsxRuntimeExports.jsx(X, { size: 12, strokeWidth: 3, className: "shrink-0 text-coral" }), text: lang === "ar" ? "فشلت الأداة" : "Tool failed" };
  if (l.level === "error") return { icon: /* @__PURE__ */ jsxRuntimeExports.jsx(X, { size: 12, strokeWidth: 3, className: "shrink-0 text-coral" }), text: lang === "ar" ? "خطأ" : "Error" };
  if (l.level === "warn") return { icon: /* @__PURE__ */ jsxRuntimeExports.jsx(TriangleAlert, { size: 12, className: "shrink-0 text-brass" }), text: lang === "ar" ? "تنبيه" : "Warning" };
  return { icon: /* @__PURE__ */ jsxRuntimeExports.jsx(Info, { size: 12, className: "shrink-0 text-faint" }), text: lang === "ar" ? "معلومة" : "Info" };
}
function LogPane() {
  const { lang } = useLang();
  const log = useStore((s2) => s2.log);
  const tab = useStore((s2) => s2.tab);
  const [filter, setFilter] = reactExports.useState("all");
  const ref = reactExports.useRef(null);
  const timeFmt = reactExports.useMemo(
    () => new Intl.DateTimeFormat(lang === "ar" ? "ar-EG-u-nu-latn" : "en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }),
    [lang]
  );
  const filtered = reactExports.useMemo(() => {
    if (filter === "tools") return log.filter((l) => l.kind === "tool");
    if (filter === "notices") return log.filter((l) => l.kind === "notice");
    if (filter === "errors") return log.filter((l) => l.kind === "tool" && !l.ok || l.level === "error" || l.level === "warn");
    return log;
  }, [log, filter]);
  const counts = reactExports.useMemo(() => ({
    all: log.length,
    tools: log.filter((l) => l.kind === "tool").length,
    notices: log.filter((l) => l.kind === "notice").length,
    errors: log.filter((l) => l.kind === "tool" && !l.ok || l.level === "error" || l.level === "warn").length
  }), [log]);
  reactExports.useEffect(() => {
    ref.current?.scrollTo({ top: ref.current.scrollHeight });
  }, [filtered.length, tab]);
  if (!log.length) return /* @__PURE__ */ jsxRuntimeExports.jsx(Empty, { icon: ScrollText, text: lang === "ar" ? "سجل الأدوات والتنبيهات سيظهر هنا أثناء عمل الوكيل." : "Tool and notice logs will appear here while the agent works." });
  return /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "flex h-full flex-col", children: [
    /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "flex shrink-0 items-center gap-1.5 border-b border-hair px-3 py-1.5", children: [
      ["all", lang === "ar" ? "الكل" : "All", counts.all],
      ["tools", lang === "ar" ? "الأدوات" : "Tools", counts.tools],
      ["notices", lang === "ar" ? "التنبيهات" : "Notices", counts.notices],
      ["errors", lang === "ar" ? "الأخطاء والتحذيرات" : "Errors & warnings", counts.errors]
    ].map(([id, label, count]) => /* @__PURE__ */ jsxRuntimeExports.jsxs(
      "button",
      {
        type: "button",
        onClick: () => setFilter(id),
        className: "chip !h-7 !px-2.5 !text-xs",
        "data-on": filter === id,
        children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: label }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "num text-[10px] opacity-75", children: count })
        ]
      },
      id
    )) }),
    /* @__PURE__ */ jsxRuntimeExports.jsx(
      "div",
      {
        ref,
        className: "min-h-0 flex-1 overflow-auto p-3 [scrollbar-gutter:stable]",
        children: filtered.length === 0 ? /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "py-8 text-center t-sm text-faint", children: lang === "ar" ? "لا توجد عناصر تطابق هذا التصنيف." : "No items match this filter." }) : /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "space-y-1", children: filtered.map((l) => {
          const st = logStatus(l, lang);
          const m2 = l.kind === "tool" ? toolMeta(l.text, {}) : null;
          const Icon = m2?.icon;
          return /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "flex items-center gap-2.5 rounded-lg border border-hair/40 bg-surface/50 px-3 py-1.5 t-xs", children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "num mono shrink-0 text-[11px] text-faint", children: timeFmt.format(l.ts) }),
            /* @__PURE__ */ jsxRuntimeExports.jsx("span", { role: "img", "aria-label": st.text, title: st.text, className: "inline-flex shrink-0", children: st.icon }),
            m2 && Icon ? /* @__PURE__ */ jsxRuntimeExports.jsxs(jsxRuntimeExports.Fragment, { children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx(Icon, { size: 13, className: "shrink-0", style: { color: CATS[m2.cat].color } }),
              /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "shrink-0 font-medium text-ink/90", children: m2.label }),
              /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { className: "mono shrink-0 text-[11px] text-faint", children: [
                "(",
                l.text,
                ")"
              ] }),
              l.arg && /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "mono min-w-0 flex-1 truncate text-[11px] text-mute", dir: "ltr", children: l.arg }),
              !l.arg && /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "flex-1" })
            ] }) : /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "min-w-0 flex-1 truncate text-mute", style: { unicodeBidi: "plaintext" }, children: l.text }),
            l.ms != null && /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "num mono shrink-0 text-[11px] text-faint", children: l.ms < 1e3 ? `${l.ms}ms` : `${(l.ms / 1e3).toFixed(1)}s` })
          ] }, l.id);
        }) })
      }
    )
  ] });
}
function formatElapsed(ms) {
  const totalSec = Math.max(0, Math.floor((ms || 0) / 1e3));
  const mm = String(Math.floor(totalSec / 60)).padStart(2, "0");
  const ss = String(totalSec % 60).padStart(2, "0");
  return `${mm}:${ss}`;
}
function statusMeta(status, lang) {
  const ar = lang === "ar";
  switch (status) {
    case "thinking":
      return { label: ar ? "يحلّل ويخطّط…" : "Analyzing & planning…", tone: "brass" };
    case "acting":
      return { label: ar ? "ينفّذ" : "Executing", tone: "jade" };
    case "waiting":
      return { label: ar ? "ينتظر تأكيدك" : "Waiting for confirmation", tone: "brass" };
    case "paused":
      return { label: ar ? "متوقف مؤقتاً" : "Paused", tone: "brass" };
    case "takeover":
      return { label: ar ? "الجهاز بين يديك" : "You have control", tone: "brass" };
    case "done":
      return { label: ar ? "مهمة منجزة" : "Task done", tone: "jade" };
    case "error":
      return { label: ar ? "خطأ في التنفيذ" : "Execution error", tone: "coral" };
    default:
      return { label: ar ? "جاهز للعمل" : "Ready", tone: "mute" };
  }
}
function AgentConsole() {
  const { lang } = useLang();
  const computer = useStore((s2) => s2.computer);
  const running = useStore((s2) => s2.running);
  const settings = useStore((s2) => s2.settings);
  const computerControl = useStore((s2) => s2.computerControl);
  const sessionId = useStore((s2) => s2.sessionId);
  const st = statusMeta(computer.status, lang);
  const ownedElsewhere = computer.ownerSessionId != null && computer.ownerSessionId !== sessionId;
  const controlsLocked = ownedElsewhere;
  const modelId = settings?.defaultModel?.modelId ?? "Vision Engine";
  const { stats, plan, cursor, lastActions } = computer;
  const isPaused = computer.status === "paused";
  const isTakeover = computer.status === "takeover";
  const isActive = running || computer.status === "thinking" || computer.status === "acting" || computer.status === "waiting" || isPaused || isTakeover;
  const dotColor = computer.status === "acting" || computer.status === "done" ? "var(--color-jade)" : computer.status === "error" ? "var(--color-coral)" : computer.status === "paused" || computer.status === "takeover" ? "var(--color-brass)" : computer.status === "idle" ? "var(--color-faint)" : "var(--ai-c1)";
  const nx = Math.max(0.03, Math.min(0.97, cursor.nx || 0.5));
  const ny = Math.max(0.05, Math.min(0.95, cursor.ny || 0.5));
  const handleStop = async () => {
    if (!isActive) return;
    const ok = await confirmAction({
      title: lang === "ar" ? "إيقاف إيجنت الكمبيوتر" : "Stop computer agent",
      message: lang === "ar" ? "سيتم إيقاف جلسة التحكم الحالية بسطح المكتب فوراً وإلغاء أي إجراء قيد التنفيذ." : "The current desktop control session will stop immediately and any running action will be cancelled.",
      confirmLabel: lang === "ar" ? "إيقاف فوري" : "Stop now",
      tone: "coral"
    });
    if (!ok) return;
    await computerControl("stop");
  };
  const metrics = [
    [lang === "ar" ? "النقرات" : "Clicks", stats.clicks],
    [lang === "ar" ? "الأحرف" : "Chars", stats.chars],
    [lang === "ar" ? "اللقطات" : "Shots", stats.screenshots],
    [lang === "ar" ? "الخطوات" : "Steps", stats.steps],
    [lang === "ar" ? "الزمن" : "Time", formatElapsed(stats.elapsedMs)]
  ];
  return /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { dir: lang === "ar" ? "rtl" : "ltr", className: "grid-bg flex h-full min-h-0 flex-col overflow-auto", children: [
    /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "ai-hairline shrink-0", "aria-hidden": "true" }),
    /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "mx-auto flex w-full max-w-[760px] flex-col gap-3 p-4", children: [
      /* @__PURE__ */ jsxRuntimeExports.jsxs("header", { className: "geo-card flex flex-wrap items-center justify-between gap-3 px-4 py-3", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "flex min-w-0 items-center gap-3", children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "ai-ring grid size-9 shrink-0 place-items-center rounded-xl bg-surface", style: { color: "var(--ai-c1)" }, "aria-hidden": "true", children: /* @__PURE__ */ jsxRuntimeExports.jsx(Bot, { size: 17 }) }),
          /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "min-w-0", children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx("strong", { className: "t-sm font-bold text-ink", children: lang === "ar" ? "إيجنت الكمبيوتر" : "Computer agent" }),
            /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "mt-0.5 flex flex-wrap items-center gap-2 t-2xs text-faint", children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "mono text-mute", children: modelId }),
              /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: "·" }),
              /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { className: "mono", style: { color: "var(--ai-c1)" }, children: [
                computer.logicalWidth,
                "×",
                computer.logicalHeight
              ] }),
              computer.activeWindowTitle && /* @__PURE__ */ jsxRuntimeExports.jsxs(jsxRuntimeExports.Fragment, { children: [
                /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: "·" }),
                /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "truncate text-ink/85", title: computer.activeWindowTitle, children: computer.activeWindowTitle })
              ] })
            ] })
          ] })
        ] }),
        /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "flex shrink-0 items-center gap-2", children: [
          ownedElsewhere && /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "badge px-2.5 py-1", "data-tone": "sky", children: lang === "ar" ? "مملوك لجلسة أخرى" : "Owned by another session" }),
          /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { className: "badge px-2.5 py-1", "data-tone": st.tone === "mute" ? void 0 : st.tone, children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx(
              "span",
              {
                className: `size-2 rounded-full ${isActive && !isPaused && !isTakeover && computer.status !== "done" && computer.status !== "error" ? "animate-pulse" : ""}`,
                style: { background: dotColor, boxShadow: `0 0 8px ${dotColor}` }
              }
            ),
            /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: st.label })
          ] })
        ] })
      ] }),
      computer.thought && /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "ai-msg geo-corners rise flex items-start gap-3 px-4 py-3", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "mt-0.5 flex shrink-0 items-center gap-1.5", style: { color: "var(--ai-c1)" }, children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx(Sparkles, { size: 13 }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "t-xs font-bold", children: lang === "ar" ? "الآن" : "Now" })
        ] }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "min-w-0 flex-1 t-xs leading-relaxed text-ink/95", style: { unicodeBidi: "plaintext" }, children: computer.thought })
      ] }, computer.thought),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "grid gap-3 md:grid-cols-[240px_1fr]", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "geo-card relative flex flex-col justify-between overflow-hidden p-3", children: [
          /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "mb-2 flex items-center justify-between t-2xs", children: [
            /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { className: "inline-flex items-center gap-1.5 font-semibold text-ink", children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx(Crosshair, { size: 12, style: { color: "var(--ai-c1)" } }),
              /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: lang === "ar" ? "الرادار المكاني" : "Spatial radar" })
            ] }),
            /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { className: "mono text-[10px]", style: { color: "var(--ai-c1)" }, children: [
              cursor.x,
              ", ",
              cursor.y
            ] })
          ] }),
          /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "relative aspect-[16/9] w-full overflow-hidden rounded-lg border border-hair/80 radar-screen", children: [
            /* @__PURE__ */ jsxRuntimeExports.jsxs("svg", { viewBox: "0 0 320 180", className: "h-full w-full", "aria-hidden": "true", children: [
              /* @__PURE__ */ jsxRuntimeExports.jsxs("defs", { children: [
                /* @__PURE__ */ jsxRuntimeExports.jsx("pattern", { id: "ntGeoGrid", width: "32", height: "30", patternUnits: "userSpaceOnUse", children: /* @__PURE__ */ jsxRuntimeExports.jsx("path", { d: "M 32 0 L 0 0 0 30", className: "radar-grid", fill: "none", strokeWidth: "0.7" }) }),
                /* @__PURE__ */ jsxRuntimeExports.jsxs("radialGradient", { id: "ntCursorGlow", cx: "50%", cy: "50%", r: "50%", children: [
                  /* @__PURE__ */ jsxRuntimeExports.jsx("stop", { offset: "0%", stopColor: "var(--ai-c1)", stopOpacity: "0.35" }),
                  /* @__PURE__ */ jsxRuntimeExports.jsx("stop", { offset: "100%", stopColor: "var(--ai-c1)", stopOpacity: "0" })
                ] })
              ] }),
              /* @__PURE__ */ jsxRuntimeExports.jsx("rect", { width: "320", height: "180", fill: "url(#ntGeoGrid)" }),
              /* @__PURE__ */ jsxRuntimeExports.jsx("line", { x1: "160", y1: "0", x2: "160", y2: "180", className: "radar-axis", strokeDasharray: "3 3", strokeWidth: "0.8" }),
              /* @__PURE__ */ jsxRuntimeExports.jsx("line", { x1: "0", y1: "90", x2: "320", y2: "90", className: "radar-axis", strokeDasharray: "3 3", strokeWidth: "0.8" }),
              /* @__PURE__ */ jsxRuntimeExports.jsx("line", { x1: nx * 320, y1: 0, x2: nx * 320, y2: 180, className: "radar-beam", strokeWidth: "0.9", strokeDasharray: "2 2" }),
              /* @__PURE__ */ jsxRuntimeExports.jsx("line", { x1: 0, y1: ny * 180, x2: 320, y2: ny * 180, className: "radar-beam", strokeWidth: "0.9", strokeDasharray: "2 2" }),
              /* @__PURE__ */ jsxRuntimeExports.jsx("circle", { cx: nx * 320, cy: ny * 180, r: "18", fill: "url(#ntCursorGlow)" }),
              /* @__PURE__ */ jsxRuntimeExports.jsx("circle", { cx: nx * 320, cy: ny * 180, r: "6.5", fill: "none", stroke: "var(--ai-c1)", strokeWidth: "1.3" }),
              /* @__PURE__ */ jsxRuntimeExports.jsx("circle", { cx: nx * 320, cy: ny * 180, r: "2.2", fill: "var(--color-coral)" })
            ] }),
            /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "pointer-events-none absolute inset-x-2 bottom-1.5 flex items-center justify-between text-[9px] text-mute mono", children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: "UIA + PIXEL" }),
              /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { children: [
                computer.screenWidth,
                "×",
                computer.screenHeight
              ] })
            ] })
          ] })
        ] }),
        /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "geo-card flex flex-col justify-between gap-3 p-3", children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx("dl", { className: "grid grid-cols-5 gap-2 text-center", children: metrics.map(([label, value]) => /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "flex flex-col gap-1", children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx("dt", { className: "t-2xs text-mute", children: label }),
            /* @__PURE__ */ jsxRuntimeExports.jsx("dd", { className: "mono t-base font-bold text-ink", dir: "ltr", children: value })
          ] }, label)) }),
          /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "flex flex-wrap items-center gap-2", children: [
            isPaused ? /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { className: "btn !py-1.5 !px-3 t-xs", disabled: controlsLocked, onClick: () => void computerControl("resume"), title: lang === "ar" ? "استئناف عمل الإيجنت" : "Resume the agent", children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx(Play, { size: 13 }),
              /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: lang === "ar" ? "استئناف" : "Resume" })
            ] }) : /* @__PURE__ */ jsxRuntimeExports.jsxs(
              "button",
              {
                className: "btn !py-1.5 !px-3 t-xs",
                disabled: !isActive || isTakeover || controlsLocked,
                onClick: () => void computerControl("pause"),
                title: lang === "ar" ? "إيقاف الإيجنت مؤقتاً" : "Pause the agent",
                children: [
                  /* @__PURE__ */ jsxRuntimeExports.jsx(Pause, { size: 13 }),
                  /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: lang === "ar" ? "إيقاف مؤقت" : "Pause" })
                ]
              }
            ),
            isTakeover ? /* @__PURE__ */ jsxRuntimeExports.jsxs(
              "button",
              {
                className: "btn !py-1.5 !px-3 t-xs",
                style: {
                  background: "color-mix(in srgb, var(--color-jade) 20%, transparent)",
                  borderColor: "color-mix(in srgb, var(--color-jade) 50%, transparent)",
                  color: "var(--color-jade)"
                },
                disabled: controlsLocked,
                onClick: () => void computerControl("return"),
                title: lang === "ar" ? "إعادة التحكم للإيجنت ليفحص الشاشة ويكمل المهمة" : "Return control to the agent so it can scan the screen and continue",
                children: [
                  /* @__PURE__ */ jsxRuntimeExports.jsx(Bot, { size: 14 }),
                  /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: lang === "ar" ? "أعد الإيجنت" : "Return agent" })
                ]
              }
            ) : /* @__PURE__ */ jsxRuntimeExports.jsxs(
              "button",
              {
                className: "btn !py-1.5 !px-3 t-xs",
                style: {
                  background: "color-mix(in srgb, var(--ai-c1) 12%, transparent)",
                  borderColor: "color-mix(in srgb, var(--ai-c1) 45%, transparent)",
                  color: "var(--ai-c1)"
                },
                disabled: controlsLocked,
                onClick: () => void computerControl("takeover"),
                title: lang === "ar" ? "استلم التحكم بالماوس والكيبورد بنفسك فوراً" : "Take over mouse and keyboard yourself right now",
                children: [
                  /* @__PURE__ */ jsxRuntimeExports.jsx(Hand, { size: 13 }),
                  /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: lang === "ar" ? "استلم أنا" : "Take over" })
                ]
              }
            ),
            /* @__PURE__ */ jsxRuntimeExports.jsxs(
              "button",
              {
                className: "btn !py-1.5 !px-3 t-xs",
                disabled: controlsLocked,
                onClick: () => void computerControl("minimize_studio"),
                title: lang === "ar" ? "تصغير البرنامج ومتابعة الإيجنت عبر الشريط العائم" : "Minimize the app and follow the agent via the floating bar",
                children: [
                  /* @__PURE__ */ jsxRuntimeExports.jsx(Minimize2, { size: 13 }),
                  /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: lang === "ar" ? "تصغير" : "Minimize" })
                ]
              }
            ),
            /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "flex-1" }),
            /* @__PURE__ */ jsxRuntimeExports.jsxs(
              "button",
              {
                className: "btn btn-danger !py-1.5 !px-3.5 t-xs font-bold",
                disabled: !isActive || controlsLocked,
                onClick: () => void handleStop(),
                title: lang === "ar" ? "إيقاف فوري لجلسة التحكم" : "Immediately stop the control session",
                children: [
                  /* @__PURE__ */ jsxRuntimeExports.jsx(Square, { size: 12 }),
                  /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: lang === "ar" ? "إيقاف" : "Stop" })
                ]
              }
            )
          ] })
        ] })
      ] }),
      computer.stuck && /* @__PURE__ */ jsxRuntimeExports.jsxs(
        "div",
        {
          className: "geo-card flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 t-xs font-semibold leading-relaxed",
          style: {
            borderColor: "color-mix(in srgb, var(--color-coral) 55%, transparent)",
            background: "color-mix(in srgb, var(--color-coral) 12%, transparent)",
            color: "var(--color-coral)"
          },
          children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx(ShieldAlert, { size: 16, className: "mt-0.5 shrink-0" }),
            /* @__PURE__ */ jsxRuntimeExports.jsx("p", { children: lang === "ar" ? `${computer.stuck.kind} تكررت ${computer.stuck.repeats} مرات بلا تغيير في الشاشة.` : `${computer.stuck.kind} repeated ${computer.stuck.repeats} times with no screen change.` })
          ]
        }
      ),
      plan.length > 0 && /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "geo-card rounded-xl p-3", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "mb-2 flex items-center justify-between t-2xs text-mute", children: [
          /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { className: "inline-flex items-center gap-1.5 font-semibold text-ink", children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx(ListChecks, { size: 13, style: { color: "var(--ai-c2)" } }),
            /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: lang === "ar" ? "خطة المهمة" : "Task plan" })
          ] }),
          /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { className: "mono", children: [
            plan.filter((p) => p.state === "done").length,
            "/",
            plan.length
          ] })
        ] }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "grid max-h-32 gap-1.5 overflow-auto sm:grid-cols-2", children: plan.map((step, idx) => /* @__PURE__ */ jsxRuntimeExports.jsxs(
          "div",
          {
            className: `flex items-center gap-2 rounded-lg border px-2.5 py-1.5 t-xs ${step.state === "active" ? "border-sky/40 bg-raised font-medium" : step.state === "done" ? "border-jade/25 bg-jade/5 text-jade" : "border-hair/40 bg-bg/40 text-mute"}`,
            style: step.state === "active" ? { color: "var(--ai-c1)" } : void 0,
            children: [
              step.state === "done" ? /* @__PURE__ */ jsxRuntimeExports.jsx(CircleCheck, { size: 13, className: "shrink-0 text-jade" }) : step.state === "active" ? /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "inline-block size-2 shrink-0 animate-pulse rounded-full", style: { background: "var(--ai-c1)" } }) : /* @__PURE__ */ jsxRuntimeExports.jsx(Circle, { size: 12, className: "shrink-0 text-faint" }),
              /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: `truncate ${step.state === "done" ? "line-through opacity-80" : ""}`, children: step.title })
            ]
          },
          idx
        )) })
      ] }),
      lastActions.length > 0 && /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "geo-card rounded-xl p-3", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "mb-2 flex items-center justify-between t-2xs text-mute", children: [
          /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { className: "inline-flex items-center gap-1.5 font-semibold text-ink", children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx(Activity, { size: 13, style: { color: "var(--ai-c1)" } }),
            /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: lang === "ar" ? "سجل العمليات" : "Action log" })
          ] }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "mono text-[10px] text-faint", children: lastActions.length })
        ] }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "space-y-1.5", children: lastActions.map((act) => /* @__PURE__ */ jsxRuntimeExports.jsxs(
          "div",
          {
            className: "flex flex-wrap items-center justify-between gap-2 rounded-lg border border-hair/50 bg-bg/65 px-3 py-1.5 t-2xs",
            children: [
              /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "flex min-w-0 items-center gap-2", children: [
                /* @__PURE__ */ jsxRuntimeExports.jsx(
                  "span",
                  {
                    className: "mono rounded px-1.5 py-0.5 text-[10px] font-semibold",
                    style: { background: "color-mix(in srgb, var(--ai-c1) 14%, transparent)", color: "var(--ai-c1)" },
                    children: act.kind
                  }
                ),
                /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "truncate text-ink/90", children: act.detail || act.text || act.kind }),
                act.hitRole && /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { className: "mono truncate rounded border border-hair bg-surface px-1.5 py-0.5 text-[10px] text-mute", children: [
                  act.hitRole,
                  act.hitName ? `: ${act.hitName}` : ""
                ] })
              ] }),
              /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "flex shrink-0 items-center gap-2 mono text-[10px]", children: [
                act.x != null && act.y != null && /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { className: "text-mute", children: [
                  "(",
                  act.x,
                  ",",
                  act.y,
                  ")"
                ] }),
                act.ms != null && /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { className: "text-faint", children: [
                  act.ms,
                  "ms"
                ] }),
                act.changedScreen !== void 0 && /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: act.changedScreen ? "text-jade" : "text-faint", children: act.changedScreen ? lang === "ar" ? "تغيّر مرئي" : "Changed" : lang === "ar" ? "ثابت" : "Same" })
              ] })
            ]
          },
          act.id
        )) })
      ] })
    ] })
  ] });
}
function nextPreviewBoundsSequence() {
  const target = window;
  target.__ntPreviewBoundsSequence = (target.__ntPreviewBoundsSequence ?? 0) + 1;
  return target.__ntPreviewBoundsSequence;
}
function compactUrl(raw) {
  if (!raw) return "";
  try {
    const u = new URL(raw);
    return u.pathname === "/" ? u.host : `${u.host}${u.pathname}`;
  } catch {
    return raw;
  }
}
function ClosePreviewButton() {
  const { lang } = useLang();
  const preview = useStore((s2) => s2.preview);
  const closePreview = useStore((s2) => s2.closePreview);
  if (!preview.open) return null;
  return /* @__PURE__ */ jsxRuntimeExports.jsx(
    "button",
    {
      className: "icon-btn no-drag shrink-0",
      onClick: () => void closePreview(),
      "aria-label": lang === "ar" ? "إغلاق المعاينة" : "Close preview",
      title: lang === "ar" ? "إغلاق المعاينة" : "Close preview",
      children: /* @__PURE__ */ jsxRuntimeExports.jsx(X, { size: 16 })
    }
  );
}
function PreviewToolbar() {
  const { lang } = useLang();
  const preview = useStore((s2) => s2.preview);
  const sessionId = useStore((s2) => s2.sessionId);
  const [devOpen, setDevOpen] = reactExports.useState(false);
  const devWrap = reactExports.useRef(null);
  reactExports.useEffect(() => {
    if (!devOpen) return;
    const onDown = (e) => {
      if (!devWrap.current?.contains(e.target)) setDevOpen(false);
    };
    const onKey = (e) => {
      if (e.key === "Escape") setDevOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [devOpen]);
  const dev = [
    { id: "mobile", icon: Smartphone, label: lang === "ar" ? "جوال" : "Mobile" },
    { id: "tablet", icon: Tablet, label: lang === "ar" ? "تابلت" : "Tablet" },
    { id: "desktop", icon: Monitor, label: lang === "ar" ? "ديسكتوب" : "Desktop" }
  ];
  const onDevice = (d) => {
    void window.nt.preview.setDevice(d);
  };
  return /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "flex min-w-0 flex-1 items-center gap-1.5", children: [
    /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { ref: devWrap, className: "relative flex shrink-0 items-center gap-1.5", children: [
      /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "flex items-center gap-1.5 @max-[560px]:hidden", children: dev.map((d) => /* @__PURE__ */ jsxRuntimeExports.jsx("button", { className: "icon-btn", "data-active": preview.device === d.id, title: d.label, "aria-label": d.label, onClick: () => onDevice(d.id), children: /* @__PURE__ */ jsxRuntimeExports.jsx(d.icon, { size: 16 }) }, d.id)) }),
      /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "@min-[561px]:hidden", children: /* @__PURE__ */ jsxRuntimeExports.jsx("button", { className: "icon-btn", "aria-haspopup": "menu", "aria-expanded": devOpen, "aria-label": lang === "ar" ? "نوع الجهاز" : "Device type", title: lang === "ar" ? "نوع الجهاز" : "Device type", onClick: () => setDevOpen((o) => !o), children: /* @__PURE__ */ jsxRuntimeExports.jsx(Monitor, { size: 16 }) }) }),
      devOpen && /* @__PURE__ */ jsxRuntimeExports.jsx("div", { role: "menu", "aria-label": lang === "ar" ? "نوع الجهاز" : "Device type", className: "pop absolute start-0 top-full z-30 mt-1 min-w-[9rem] p-1", children: dev.map((d) => /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { role: "menuitemradio", "aria-checked": preview.device === d.id, className: "row-hover flex w-full items-center gap-2 px-2 py-1.5 text-start t-sm", onClick: () => {
        onDevice(d.id);
        setDevOpen(false);
      }, children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx(d.icon, { size: 14, className: "shrink-0" }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "min-w-0 flex-1", children: d.label }),
        preview.device === d.id && /* @__PURE__ */ jsxRuntimeExports.jsx(CircleCheck, { size: 13, className: "shrink-0 text-brass-hi" })
      ] }, d.id)) })
    ] }),
    /* @__PURE__ */ jsxRuntimeExports.jsx("button", { className: "icon-btn shrink-0", title: lang === "ar" ? "إعادة التحميل" : "Reload", "aria-label": lang === "ar" ? "إعادة التحميل" : "Reload", disabled: !preview.open, onClick: () => void window.nt.preview.reload(), children: /* @__PURE__ */ jsxRuntimeExports.jsx(RefreshCw, { size: 15, className: preview.loading ? "spin" : "" }) }),
    /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "mono mx-1 flex h-[26px] min-w-0 flex-1 items-center gap-2 rounded-lg border border-hair bg-surface px-3 t-xs text-mute @max-[560px]:px-2", children: [
      preview.loading && /* @__PURE__ */ jsxRuntimeExports.jsx(LoaderCircle, { size: 12, className: "spin shrink-0 text-brass" }),
      /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "truncate @max-[560px]:hidden", children: preview.url }),
      /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "truncate @min-[561px]:hidden", children: compactUrl(preview.url) || preview.title })
    ] }),
    preview.errors > 0 && /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { className: "badge shrink-0", "data-tone": "coral", title: lang === "ar" ? "أخطاء Console/شبكة في الصفحة" : "Console/network errors on the page", role: "img", "aria-label": lang === "ar" ? `${preview.errors} أخطاء في الصفحة` : `${preview.errors} errors on the page`, children: [
      /* @__PURE__ */ jsxRuntimeExports.jsx(TriangleAlert, { size: 12 }),
      /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "num", children: preview.errors })
    ] }),
    preview.ownerSessionId != null && preview.ownerSessionId !== sessionId && /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "badge shrink-0", "data-tone": "sky", children: lang === "ar" ? "مملوكة لجلسة أخرى" : "Owned by another session" }),
    /* @__PURE__ */ jsxRuntimeExports.jsx("button", { className: "icon-btn shrink-0", title: lang === "ar" ? "فتح في المتصفح" : "Open in browser", "aria-label": lang === "ar" ? "فتح في المتصفح" : "Open in browser", disabled: !preview.open, onClick: () => void (async () => {
      const reason = await window.nt.preview.external();
      if (reason) useStore.getState().notify(reason, "warn");
    })(), children: /* @__PURE__ */ jsxRuntimeExports.jsx(ExternalLink, { size: 15 }) }),
    /* @__PURE__ */ jsxRuntimeExports.jsx(ClosePreviewButton, {})
  ] });
}
function PreviewPane({ active }) {
  const { lang } = useLang();
  const host = reactExports.useRef(null);
  const preview = useStore((s2) => s2.preview);
  const tab = useStore((s2) => s2.tab);
  const mode = useStore((s2) => s2.mode);
  const overlayOpen = useOverlayOpen();
  const webVisible = active && tab === "preview" && !overlayOpen && mode !== "agent";
  const sync = reactExports.useCallback(() => {
    const el = host.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return;
    void window.nt.preview.setBounds({ x: Math.round(r.left), y: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height), seq: nextPreviewBoundsSequence(), boundsEpoch: useStore.getState().preview.boundsEpoch });
  }, []);
  reactExports.useEffect(() => {
    sync();
    const ro = new ResizeObserver(sync);
    if (host.current) ro.observe(host.current);
    window.addEventListener("resize", sync);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", sync);
    };
  }, [sync]);
  reactExports.useEffect(() => {
    void window.nt.preview.setSuppressed(!webVisible);
    if (webVisible) sync();
  }, [webVisible, sync]);
  reactExports.useEffect(() => {
    sync();
  }, [preview.boundsEpoch, sync]);
  if (mode === "agent") {
    return /* @__PURE__ */ jsxRuntimeExports.jsx(AgentConsole, {});
  }
  return /* @__PURE__ */ jsxRuntimeExports.jsx("div", { ref: host, className: `relative h-full ${preview.open ? "bg-bg" : "grid-bg"}`, children: !preview.open && /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "stage-empty-label", children: lang === "ar" ? "المعاينة" : "Preview" }) });
}
function readTermTheme() {
  const cs = getComputedStyle(document.documentElement);
  const v = (cssVar) => cs.getPropertyValue(cssVar).trim();
  return {
    background: v("--term-bg"),
    foreground: v("--term-fg"),
    cursor: v("--term-cursor"),
    selectionBackground: v("--term-selection"),
    black: v("--term-black"),
    red: v("--term-red"),
    green: v("--term-green"),
    yellow: v("--term-yellow"),
    blue: v("--term-blue"),
    magenta: v("--term-magenta"),
    cyan: v("--term-cyan"),
    white: v("--term-white")
  };
}
function TerminalPane({ onProcsChange }) {
  const { lang } = useLang();
  const el = reactExports.useRef(null);
  const term = reactExports.useRef(null);
  const fit = reactExports.useRef(null);
  const [procs, setProcs] = reactExports.useState([]);
  const [cur, setCur] = reactExports.useState("");
  const curRef = reactExports.useRef("");
  curRef.current = cur;
  const tab = useStore((s2) => s2.tab);
  const { effective } = useTheme();
  reactExports.useEffect(() => {
    const t = new xtermExports.Terminal({
      fontFamily: "JetBrains Mono, Consolas, monospace",
      fontSize: 12.5,
      cursorBlink: true,
      convertEol: false,
      scrollback: 5e3,
      theme: readTermTheme()
    });
    const f = new addonFitExports.FitAddon();
    t.loadAddon(f);
    t.open(el.current);
    term.current = t;
    fit.current = f;
    t.onData((d) => curRef.current && void window.nt.term.input(curRef.current, d));
    const ro = new ResizeObserver(() => {
      try {
        f.fit();
      } catch {
      }
    });
    ro.observe(el.current);
    const offData = window.nt.on("term:data", (m2) => {
      if (m2.id === curRef.current) t.write(m2.data);
    });
    const applyList = (l) => {
      setProcs(l);
      onProcsChange?.(l.filter((p) => p.running).length);
      if (!l.length) return;
      const currentProc = l.find((p) => p.id === curRef.current);
      if (!currentProc || !currentProc.running && l[l.length - 1].running) {
        const latestRunning = [...l].reverse().find((p) => p.running);
        setCur((latestRunning ?? l[l.length - 1]).id);
      }
    };
    const offProcs = window.nt.on("term:procs", applyList);
    void window.nt.term.procs().then(applyList);
    return () => {
      ro.disconnect();
      offData();
      offProcs();
      t.dispose();
    };
  }, [onProcsChange]);
  reactExports.useEffect(() => {
    const t = term.current;
    if (!t) return;
    t.options.theme = readTermTheme();
    t.refresh(0, t.rows - 1);
  }, [effective]);
  reactExports.useEffect(() => {
    const t = term.current;
    if (!t || !cur) return;
    t.reset();
    void window.nt.term.replay(cur).then((b) => t.write(b));
  }, [cur]);
  reactExports.useEffect(() => {
    if (tab === "terminal") try {
      fit.current?.fit();
    } catch {
    }
  }, [tab]);
  const active = procs.find((p) => p.id === cur);
  return /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "flex h-full flex-col", dir: "ltr", children: [
    /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "flex min-h-11 shrink-0 items-center gap-2 overflow-x-auto border-b border-hair px-3 py-1.5", dir: "rtl", children: [
      procs.length === 0 && /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "t-sm text-faint", children: lang === "ar" ? "لا عمليات بعد — ستظهر أوامر الوكيل هنا فور تشغيلها." : "No processes yet — agent commands will appear here once started." }),
      procs.map((p) => {
        const state = p.running ? "running" : p.exitCode === 0 ? "ok" : "fail";
        const stateText = p.running ? lang === "ar" ? "قيد التشغيل" : "Running" : p.exitCode === 0 ? lang === "ar" ? "انتهت بنجاح" : "Exited successfully" : lang === "ar" ? `فشلت برمز ${p.exitCode ?? "—"}` : `Failed with code ${p.exitCode ?? "—"}`;
        return /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { className: "chip shrink-0", "data-on": p.id === cur, onClick: () => setCur(p.id), title: `${p.command} — ${stateText}`, "aria-label": `${p.name} — ${stateText}`, children: [
          /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { role: "img", "aria-label": stateText, title: stateText, className: "inline-flex shrink-0", children: [
            state === "running" && /* @__PURE__ */ jsxRuntimeExports.jsx(LoaderCircle, { size: 11, className: "spin text-brass" }),
            state === "ok" && /* @__PURE__ */ jsxRuntimeExports.jsx(CircleCheck, { size: 11, className: "text-jade" }),
            state === "fail" && /* @__PURE__ */ jsxRuntimeExports.jsx(X, { size: 11, strokeWidth: 3, className: "text-coral" })
          ] }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "min-w-0 max-w-[140px] truncate", children: p.name }),
          !p.running && p.exitCode !== null && /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "num t-2xs text-faint", title: lang === "ar" ? `رمز الخروج: ${p.exitCode}` : `Exit code: ${p.exitCode}`, children: p.exitCode })
        ] }, p.id);
      }),
      /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "flex-1" }),
      active?.running && /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { className: "chip !border-coral/50 !text-coral shrink-0", onClick: () => void window.nt.term.stop(active.id), children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx(Square, { size: 10, fill: "currentColor" }),
        lang === "ar" ? "إيقاف العملية" : "Stop process"
      ] })
    ] }),
    active && /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "flex items-center gap-2 border-b border-hair/60 bg-surface/60 px-3 py-1 text-[11px] text-mute", dir: "ltr", children: [
      /* @__PURE__ */ jsxRuntimeExports.jsx(SquareTerminal, { size: 12, className: "shrink-0 text-faint" }),
      /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "mono min-w-0 flex-1 truncate", children: active.command }),
      /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "num shrink-0 text-faint", dir: "rtl", children: active.running ? lang === "ar" ? "قيد التشغيل" : "Running" : lang === "ar" ? `رمز الخروج: ${active.exitCode ?? 0}` : `Exit code: ${active.exitCode ?? 0}` })
    ] }),
    /* @__PURE__ */ jsxRuntimeExports.jsx("div", { ref: el, className: "min-h-0 flex-1 bg-[var(--term-bg)]" })
  ] });
}
const ORDER = ["preview", "code", "terminal", "log"];
function Stage({ active = true }) {
  const { lang } = useLang();
  const project = useStore((s2) => s2.project);
  const preview = useStore((s2) => s2.preview);
  const tab = useStore((s2) => s2.tab);
  const setTab = useStore((s2) => s2.setTab);
  const mode = useStore((s2) => s2.mode);
  const [runningProcs, setRunningProcs] = reactExports.useState(0);
  const bar = reactExports.useRef(null);
  const onTabKey = (e) => {
    const i = ORDER.indexOf(tab);
    if (i < 0) return;
    const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
    const nextKey = rtl ? "ArrowLeft" : "ArrowRight";
    const prevKey = rtl ? "ArrowRight" : "ArrowLeft";
    const next = e.key === "Home" ? 0 : e.key === "End" ? ORDER.length - 1 : e.key === nextKey ? (i + 1) % ORDER.length : e.key === prevKey ? (i - 1 + ORDER.length) % ORDER.length : -1;
    if (next < 0) return;
    e.preventDefault();
    setTab(ORDER[next]);
    bar.current?.querySelector(`#stage-tab-${ORDER[next]}`)?.focus();
  };
  return /* @__PURE__ */ jsxRuntimeExports.jsxs("section", { className: "stage-workspace", children: [
    /* @__PURE__ */ jsxRuntimeExports.jsxs("header", { className: "stage-heading @container", children: [
      /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "min-w-0", children: /* @__PURE__ */ jsxRuntimeExports.jsx("h2", { children: mode === "agent" ? lang === "ar" ? "إيجنت — تحكم كامل بالكمبيوتر" : "Agent — full computer control" : project?.name || (lang === "ar" ? "مساحة البناء" : "Build space") }) }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { ref: bar, role: "tablist", "aria-label": lang === "ar" ? "ألواح المسرح" : "Stage panels", onKeyDown: onTabKey, className: "seg min-w-0 max-w-full overflow-x-auto", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsxs(
          "button",
          {
            id: "stage-tab-preview",
            role: "tab",
            "aria-selected": tab === "preview",
            "aria-controls": "stage-panel-preview",
            tabIndex: tab === "preview" ? 0 : -1,
            className: "seg-item shrink-0",
            title: mode === "agent" ? lang === "ar" ? "لوحة الإيجنت" : "Agent panel" : lang === "ar" ? "المعاينة" : "Preview",
            "aria-label": mode === "agent" ? lang === "ar" ? "لوحة الإيجنت" : "Agent panel" : lang === "ar" ? "المعاينة" : "Preview",
            onClick: () => setTab("preview"),
            children: [
              mode === "agent" ? /* @__PURE__ */ jsxRuntimeExports.jsx(Bot, { size: 14 }) : /* @__PURE__ */ jsxRuntimeExports.jsx(Eye, { size: 14 }),
              /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "@max-[420px]:hidden", children: mode === "agent" ? lang === "ar" ? "الإيجنت" : "Agent" : lang === "ar" ? "المعاينة" : "Preview" }),
              preview.errors > 0 && /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "size-1.5 rounded-full bg-coral" })
            ]
          }
        ),
        /* @__PURE__ */ jsxRuntimeExports.jsxs(
          "button",
          {
            id: "stage-tab-code",
            role: "tab",
            "aria-selected": tab === "code",
            "aria-controls": "stage-panel-code",
            tabIndex: tab === "code" ? 0 : -1,
            className: "seg-item shrink-0",
            title: lang === "ar" ? "الكود" : "Code",
            "aria-label": lang === "ar" ? "الكود" : "Code",
            onClick: () => setTab("code"),
            children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx(CodeXml, { size: 14 }),
              /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "@max-[420px]:hidden", children: lang === "ar" ? "الكود" : "Code" })
            ]
          }
        ),
        /* @__PURE__ */ jsxRuntimeExports.jsxs(
          "button",
          {
            id: "stage-tab-terminal",
            role: "tab",
            "aria-selected": tab === "terminal",
            "aria-controls": "stage-panel-terminal",
            tabIndex: tab === "terminal" ? 0 : -1,
            className: "seg-item shrink-0",
            title: lang === "ar" ? "الطرفية" : "Terminal",
            "aria-label": lang === "ar" ? "الطرفية" : "Terminal",
            onClick: () => setTab("terminal"),
            children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx(SquareTerminal, { size: 14 }),
              /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "@max-[420px]:hidden", children: lang === "ar" ? "الطرفية" : "Terminal" }),
              runningProcs > 0 && /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "size-1.5 rounded-full bg-jade" })
            ]
          }
        ),
        /* @__PURE__ */ jsxRuntimeExports.jsxs(
          "button",
          {
            id: "stage-tab-log",
            role: "tab",
            "aria-selected": tab === "log",
            "aria-controls": "stage-panel-log",
            tabIndex: tab === "log" ? 0 : -1,
            className: "seg-item shrink-0",
            title: lang === "ar" ? "سجل الوكيل" : "Agent log",
            "aria-label": lang === "ar" ? "سجل الوكيل" : "Agent log",
            onClick: () => setTab("log"),
            children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx(ScrollText, { size: 14 }),
              /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "@max-[420px]:hidden", children: lang === "ar" ? "سجل الوكيل" : "Agent log" })
            ]
          }
        )
      ] }),
      tab === "preview" && mode !== "agent" && /* @__PURE__ */ jsxRuntimeExports.jsx(PreviewToolbar, {})
    ] }),
    /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "stage-panel-area min-h-0 flex-1", children: [
      /* @__PURE__ */ jsxRuntimeExports.jsx("div", { id: "stage-panel-preview", role: "tabpanel", "aria-labelledby": "stage-tab-preview", tabIndex: 0, className: "h-full", hidden: tab !== "preview", children: /* @__PURE__ */ jsxRuntimeExports.jsx(PreviewPane, { active }) }),
      /* @__PURE__ */ jsxRuntimeExports.jsx("div", { id: "stage-panel-code", role: "tabpanel", "aria-labelledby": "stage-tab-code", tabIndex: 0, className: "h-full", hidden: tab !== "code", children: /* @__PURE__ */ jsxRuntimeExports.jsx(CodePane, {}) }),
      /* @__PURE__ */ jsxRuntimeExports.jsx("div", { id: "stage-panel-terminal", role: "tabpanel", "aria-labelledby": "stage-tab-terminal", tabIndex: 0, className: "h-full", hidden: tab !== "terminal", children: /* @__PURE__ */ jsxRuntimeExports.jsx(TerminalPane, { onProcsChange: setRunningProcs }) }),
      /* @__PURE__ */ jsxRuntimeExports.jsx("div", { id: "stage-panel-log", role: "tabpanel", "aria-labelledby": "stage-tab-log", tabIndex: 0, className: "h-full", hidden: tab !== "log", children: /* @__PURE__ */ jsxRuntimeExports.jsx(LogPane, {}) })
    ] })
  ] });
}
function WindowControls() {
  const { lang } = useLang();
  const [max, setMax] = reactExports.useState(false);
  reactExports.useEffect(() => {
    void window.nt.window.isMaximized().then(setMax).catch(() => {
    });
    return window.nt.on("window:state", (s2) => setMax(s2.maximized));
  }, []);
  const minimizeLabel = lang === "ar" ? "تصغير" : "Minimize";
  const maximizeLabel = max ? lang === "ar" ? "استعادة" : "Restore" : lang === "ar" ? "تكبير" : "Maximize";
  const closeLabel = lang === "ar" ? "إغلاق" : "Close";
  return /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "no-drag flex h-full items-stretch", children: [
    /* @__PURE__ */ jsxRuntimeExports.jsx("button", { className: "win-btn", title: minimizeLabel, "aria-label": minimizeLabel, onClick: () => void window.nt.window.minimize(), children: /* @__PURE__ */ jsxRuntimeExports.jsx(Minus, { size: 15 }) }),
    /* @__PURE__ */ jsxRuntimeExports.jsx("button", { className: "win-btn", title: maximizeLabel, "aria-label": maximizeLabel, onClick: () => {
      void window.nt.window.toggleMaximize().then(() => window.nt.window.isMaximized()).then(setMax).catch(() => {
      });
    }, children: /* @__PURE__ */ jsxRuntimeExports.jsx(Square, { size: 11, strokeWidth: 2.4 }) }),
    /* @__PURE__ */ jsxRuntimeExports.jsx("button", { className: "win-btn", "data-act": "close", title: closeLabel, "aria-label": closeLabel, onClick: () => void window.nt.window.close(), children: /* @__PURE__ */ jsxRuntimeExports.jsx(X, { size: 15 }) })
  ] });
}
function TopBar({ layout, onLayout, mode, onMode }) {
  const { lang } = useLang();
  return /* @__PURE__ */ jsxRuntimeExports.jsxs(
    "header",
    {
      className: "studio-topbar drag",
      onDoubleClick: (e) => {
        if (e.target.closest("button, [role=button], input, select")) return;
        void window.nt.window.toggleMaximize();
      },
      children: [
        /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "studio-brand no-drag", children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "brand-symbol", children: /* @__PURE__ */ jsxRuntimeExports.jsx(Sparkles, { size: 17 }) }),
          /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { className: "brand-wordmark", dir: "ltr", children: [
            "NT",
            /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: "STUDIO" })
          ] }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "brand-edition", children: "PRO" })
        ] }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "layout-switch no-drag", role: "group", "aria-label": lang === "ar" ? "وضع العمل" : "Work mode", children: [["studio", CodeXml, lang === "ar" ? "وضع Studio — برمجة ومشاريع" : "Studio mode — coding & projects"], ["agent", Bot, lang === "ar" ? "إيجنت — تحكم كامل بالكمبيوتر" : "Agent — full computer control"]].map(([m2, Icon, label]) => /* @__PURE__ */ jsxRuntimeExports.jsx("button", { className: "icon-btn", "data-active": mode === m2, "aria-pressed": mode === m2, "aria-label": label, title: label, onClick: () => onMode(m2), children: /* @__PURE__ */ jsxRuntimeExports.jsx(Icon, { size: 15 }) }, m2)) }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "layout-switch no-drag", role: "group", "aria-label": lang === "ar" ? "تخطيط مساحة العمل" : "Workspace layout", children: [["split", LayoutPanelLeft, lang === "ar" ? "مساحة متكاملة" : "Split view"], ["chat", MessageSquare, lang === "ar" ? "تركيز المحادثة" : "Chat focus"], ["stage", PanelLeft, lang === "ar" ? "تركيز مساحة العمل" : "Workspace focus"]].map(([m2, Icon, label]) => /* @__PURE__ */ jsxRuntimeExports.jsx("button", { className: "icon-btn", "data-active": layout === m2, "aria-pressed": layout === m2, "aria-label": label, title: label, onClick: () => onLayout(m2), children: /* @__PURE__ */ jsxRuntimeExports.jsx(Icon, { size: 15 }) }, m2)) }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "flex-1" }),
        /* @__PURE__ */ jsxRuntimeExports.jsx(WindowControls, {})
      ]
    }
  );
}
function WorkspaceRail({ onLayout }) {
  const sessions = useStore((s2) => s2.sessions);
  const sessionId = useStore((s2) => s2.sessionId);
  const mode = useStore((s2) => s2.mode);
  const shown = sessions.filter((s2) => (s2.mode ?? "studio") === mode);
  const running = useStore((s2) => s2.running);
  const [busy, setBusy] = reactExports.useState(false);
  const history = useStore((s2) => s2.overlay === "sessions");
  useOverlayHold(history);
  const setOverlay = useStore((s2) => s2.setOverlay);
  const openSettingsTab = useStore((s2) => s2.openSettingsTab);
  const setHistory = (open) => setOverlay(open ? "sessions" : null);
  const historyPanel = reactExports.useRef(null);
  const { effective, toggle } = useTheme();
  const { lang } = useLang();
  reactExports.useEffect(() => {
    if (!history) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    historyPanel.current?.focus();
    const key = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setOverlay(null);
      }
      if (e.key === "Tab") trapDialogFocus(historyPanel.current, e);
    };
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("keydown", key);
      previous?.focus();
    };
  }, [history, setOverlay]);
  const act = async (action) => {
    if (busy || running) return;
    setBusy(true);
    try {
      await action();
      setHistory(false);
      onLayout("split");
    } catch (e) {
      useStore.getState().notify(lang === "ar" ? `تعذّر فتح المحادثة: ${e instanceof Error ? e.message : String(e)}` : `Could not open the chat: ${e instanceof Error ? e.message : String(e)}`, "error");
    } finally {
      setBusy(false);
    }
  };
  const wipe = async () => {
    const ok = await confirmAction({
      title: lang === "ar" ? "حذف كل الشاتات" : "Delete all chats",
      message: lang === "ar" ? "سيُحذف سجل كل المحادثات دفعة واحدة — ما عدا الشات الجاري تنفيذه، ويُفتح شات جديد عِوضاً عن المحذوف المفتوح. لا يمكن التراجع عن الحذف." : "All chat history will be deleted at once — except the chat currently running, and a new chat will open in place of the deleted open one. Deletion cannot be undone.",
      confirmLabel: lang === "ar" ? "حذف الكل" : "Delete all",
      tone: "coral"
    });
    if (!ok) return;
    await act(async () => {
      const n = await useStore.getState().deleteAllChats();
      useStore.getState().notify(
        lang === "ar" ? n === 0 ? "لا محادثات محفوظة للحذف" : n === 1 ? "حُذفت محادثة واحدة" : n === 2 ? "حُذفت محادثتان" : n <= 10 ? `حُذفت ${n} محادثات` : `حُذفت ${n} محادثة` : n === 0 ? "No saved chats to delete" : n === 1 ? "Deleted 1 chat" : `Deleted ${n} chats`,
        "info"
      );
    });
  };
  return /* @__PURE__ */ jsxRuntimeExports.jsxs("aside", { className: "workspace-rail", "aria-label": lang === "ar" ? "التنقل الرئيسي" : "Main navigation", children: [
    /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "rail-spacer" }),
    /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { className: "rail-action", "aria-label": lang === "ar" ? "المشاريع" : "Projects", title: lang === "ar" ? "المشاريع" : "Projects", onClick: () => setOverlay("projects"), children: [
      /* @__PURE__ */ jsxRuntimeExports.jsx(FolderKanban, { size: 18 }),
      /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: lang === "ar" ? "المشاريع" : "Projects" })
    ] }),
    /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { className: "rail-action", "aria-label": lang === "ar" ? "المهارات" : "Skills", title: lang === "ar" ? "المهارات والبرومنت" : "Skills & prompts", onClick: () => openSettingsTab("skills"), children: [
      /* @__PURE__ */ jsxRuntimeExports.jsx(Sparkles, { size: 18 }),
      /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: lang === "ar" ? "المهارات" : "Skills" })
    ] }),
    /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { className: "rail-action", "aria-label": lang === "ar" ? "التطبيقات والتكاملات" : "Apps & integrations", title: lang === "ar" ? "التطبيقات والتكاملات" : "Apps & integrations", onClick: () => setOverlay("integrations"), children: [
      /* @__PURE__ */ jsxRuntimeExports.jsx(Plug, { size: 18 }),
      /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: lang === "ar" ? "التكاملات" : "Integrations" })
    ] }),
    /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "rail-history-wrap", children: /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { className: "rail-action", "data-active": history, "aria-label": lang === "ar" ? "المحادثات المحفوظة" : "Saved chats", "aria-expanded": history, onClick: () => {
      setHistory(!history);
      if (!history) void useStore.getState().refreshSessions().catch(() => useStore.getState().notify(lang === "ar" ? "تعذّر تحديث المحادثات" : "Could not refresh chats", "error"));
    }, children: [
      /* @__PURE__ */ jsxRuntimeExports.jsx(History, { size: 18 }),
      /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: lang === "ar" ? "السجل" : "History" })
    ] }) }),
    /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { className: "rail-action", "aria-label": lang === "ar" ? "الاشتراك" : "Subscription", title: lang === "ar" ? "الاشتراك والرصيد" : "Subscription & credits", onClick: () => window.open(SUBSCRIPTION_URL, "_blank", "noopener"), children: [
      /* @__PURE__ */ jsxRuntimeExports.jsx(CreditCard, { size: 18 }),
      /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: lang === "ar" ? "الاشتراك" : "Subscription" })
    ] }),
    /* @__PURE__ */ jsxRuntimeExports.jsx("button", { className: "rail-action", "aria-label": effective === "dark" ? lang === "ar" ? "الوضع النهاري" : "Light mode" : lang === "ar" ? "الوضع الليلي" : "Dark mode", title: effective === "dark" ? lang === "ar" ? "الوضع النهاري" : "Light mode" : lang === "ar" ? "الوضع الليلي" : "Dark mode", onClick: toggle, children: effective === "dark" ? /* @__PURE__ */ jsxRuntimeExports.jsx(Sun, { size: 18 }) : /* @__PURE__ */ jsxRuntimeExports.jsx(Moon, { size: 18 }) }),
    /* @__PURE__ */ jsxRuntimeExports.jsx("button", { className: "rail-action", "aria-label": lang === "ar" ? "الإعدادات" : "Settings", title: lang === "ar" ? "الإعدادات" : "Settings", onClick: () => openSettingsTab("providers"), children: /* @__PURE__ */ jsxRuntimeExports.jsx(Settings2, { size: 18 }) }),
    history && /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "history-backdrop", onClick: () => setHistory(false), onKeyDown: (e) => {
      if (e.key === "Escape") setHistory(false);
    }, children: /* @__PURE__ */ jsxRuntimeExports.jsxs("section", { ref: historyPanel, tabIndex: -1, role: "dialog", "aria-modal": "true", className: "history-panel pop rise", "aria-label": lang === "ar" ? "المحادثات المحفوظة" : "Saved chats", onClick: (e) => e.stopPropagation(), children: [
      /* @__PURE__ */ jsxRuntimeExports.jsxs("header", { children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx("strong", { children: mode === "agent" ? lang === "ar" ? "مهام إيجنت الكمبيوتر" : "Computer agent tasks" : lang === "ar" ? "محادثاتك" : "Your chats" }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("button", { className: "btn btn-ghost", onClick: () => setHistory(false), children: lang === "ar" ? "إغلاق" : "Close" })
      ] }),
      /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "text-mute t-xs", children: running ? lang === "ar" ? "أوقف التنفيذ قبل تبديل المحادثة." : "Stop execution before switching chats." : mode === "agent" ? lang === "ar" ? "سجل جلسات التحكم الكامل بسطح المكتب." : "Full desktop-control session history." : lang === "ar" ? "تابع العمل من حيث توقفت." : "Pick up where you left off." }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "history-list flex-1 min-h-0", children: [
        !shown.length && /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "text-mute", children: mode === "agent" ? lang === "ar" ? "لا شاتات وكيل بعد." : "No agent chats yet." : lang === "ar" ? "لا محادثات محفوظة بعد." : "No saved chats yet." }),
        shown.map((s2) => /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { className: "history-item", "data-active": s2.id === sessionId, disabled: busy || running, onClick: () => void act(() => useStore.getState().loadSession(s2.id)), children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx(MessageSquare, { size: 16 }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: s2.title || (lang === "ar" ? "محادثة بلا عنوان" : "Untitled chat") }),
          s2.running && /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "status-dot" })
        ] }, s2.id))
      ] }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { className: "btn btn-danger mt-2 w-full justify-center", disabled: busy || running, onClick: () => void wipe(), children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx(Trash2, { size: 14 }),
        " ",
        lang === "ar" ? "حذف كل الشاتات" : "Delete all chats"
      ] })
    ] }) })
  ] });
}
const W_MIN = 340;
const W_MAX = 680;
const W_STEP = 16;
const clampW = (v) => Math.min(W_MAX, Math.max(W_MIN, v));
const BOOT_GRACE = 8e3;
function BootGate() {
  const ready = useStore((s2) => s2.ready);
  const { lang } = useLang();
  const [attempt, setAttempt] = reactExports.useState(0);
  const [waiting, setWaiting] = reactExports.useState(true);
  reactExports.useEffect(() => {
    if (ready) return;
    setWaiting(true);
    const t = setTimeout(() => setWaiting(false), BOOT_GRACE);
    return () => clearTimeout(t);
  }, [ready, attempt]);
  if (waiting) return /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "grid h-full place-items-center t-md text-mute", children: L(lang, "جارٍ التحميل…", "Loading…") });
  return /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "grid h-full place-items-center p-6", children: /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "pop rise w-full max-w-[440px] r-4 p-6", children: [
    /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "mx-auto grid size-10 place-items-center r-full", style: { background: "color-mix(in srgb, var(--color-coral) 16%, transparent)", color: "var(--color-coral)" }, children: /* @__PURE__ */ jsxRuntimeExports.jsx(TriangleAlert, { size: 18 }) }),
    /* @__PURE__ */ jsxRuntimeExports.jsx("h1", { className: "mt-4 text-center font-display t-xl font-bold", children: L(lang, "تعذّر إكمال الإقلاع", "Boot failed") }),
    /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "mt-2 text-center t-sm text-mute", children: L(lang, "لم تصل بيانات المشروع والجلسات في الوقت المتوقّع. أعد المحاولة، وإن تكرّر فراجع سجلّ التطبيق (app.log داخل مجلد logs في بيانات المستخدم) لمزيد من التفصيل.", "Project and session data did not arrive in time. Retry, and if it persists check the app log (app.log inside the logs folder in user data) for details.") }),
    /* @__PURE__ */ jsxRuntimeExports.jsxs(
      "button",
      {
        className: "btn btn-brass mx-auto mt-5",
        onClick: () => {
          setAttempt((a2) => a2 + 1);
          void useStore.getState().bootstrap().catch(() => {
          });
        },
        children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx(RotateCcw, { size: 15 }),
          " ",
          L(lang, "إعادة المحاولة", "Retry")
        ]
      }
    )
  ] }) });
}
function FirstRun({ onSaved }) {
  const { lang } = useLang();
  return /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "grid h-full items-start overflow-auto p-8", style: { paddingTop: "var(--sp-16)" }, children: /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "my-auto grid w-full max-w-[980px] items-start gap-12 md:grid-cols-[1fr_1.25fr]", children: [
    /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "md:sticky md:top-8", children: [
      /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "mb-6 grid size-14 place-items-center r-5 bg-brass font-display t-3xl font-bold text-[var(--color-accent-ink)]", children: L(lang, "ن", "N") }),
      /* @__PURE__ */ jsxRuntimeExports.jsx("h1", { className: "font-display t-5xl font-bold leading-[1.45]", children: L(lang, "مرحباً في NT Studio", "Welcome to NT Studio") }),
      /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "mt-3 max-w-[36ch] t-lg text-mute", children: L(lang, "وكيل ذكي يعمل بصلاحيات كاملة على جهازك. تصف له ما تريد، فيبني المشروع ويشغّله ويفحصه أو يتحكم بسطح المكتب مباشرة.", "An AI agent with full access to your machine. Describe what you want and it builds, runs, and inspects the project or controls the desktop directly.") }),
      /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "mt-6 t-md text-faint", children: L(lang, "الخطوة الأولى: أضف مزود النموذج الذي سيفكّر ويقرّر. يمكنك إضافة أكثر من مزود لاحقاً.", "First step: add the model provider that will think and decide. You can add more providers later.") })
    ] }),
    /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "card p-6", children: /* @__PURE__ */ jsxRuntimeExports.jsx(ProviderForm, { onDone: onSaved }) })
  ] }) });
}
function AppContent() {
  const ready = useStore((s2) => s2.ready);
  const providers = useStore((s2) => s2.providers);
  const overlay = useStore((s2) => s2.overlay);
  const toast = useStore((s2) => s2.toast);
  const chatW = useStore((s2) => s2.chatW);
  const mode = useStore((s2) => s2.mode);
  const { lang } = useLang();
  const [palette, setPalette] = reactExports.useState(false);
  const [layout, setLayout] = reactExports.useState("split");
  const [railOpen, setRailOpen] = reactExports.useState(false);
  const [compact2, setCompact] = reactExports.useState(() => window.matchMedia("(max-width: 720px)").matches);
  const workspace = reactExports.useRef(null);
  const drag = reactExports.useRef(false);
  const wRef = reactExports.useRef(chatW);
  reactExports.useEffect(() => useStore.getState().bind(), []);
  reactExports.useEffect(() => {
    void useStore.getState().bootstrap().catch(() => {
    });
  }, []);
  reactExports.useEffect(
    () => window.nt.on("permission:request", (req) => {
      void (async () => {
        const freshEn = isEnglish();
        const ok = req.integration ? await requestIntegrationApproval(req) : await confirmAction({
          title: `${freshEn ? "Approval required" : "موافقة مطلوبة"}: ${toolMeta(req.tool, {}, freshEn ? "en" : "ar").label}`,
          message: `${req.reason}${req.target ? `
${freshEn ? "Target" : "الهدف"}: ${req.target}` : ""}`,
          confirmLabel: freshEn ? "Execute" : "تنفيذ",
          tone: req.danger ? "coral" : "brass"
        });
        await window.nt.permission.answer(req.requestId, ok);
      })();
    }),
    []
  );
  reactExports.useEffect(() => {
    const query = window.matchMedia("(max-width: 720px)");
    const update = () => setCompact(query.matches);
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  reactExports.useEffect(() => {
    const v = Number(localStorage.getItem("nt.chatW"));
    if (v) useStore.getState().setChatWidth(clampW(v));
  }, []);
  reactExports.useEffect(() => {
    wRef.current = chatW;
  }, [chatW]);
  const moveDrag = reactExports.useCallback((clientX) => {
    if (!drag.current) return;
    const w = clampW((workspace.current?.getBoundingClientRect().right ?? window.innerWidth) - clientX);
    wRef.current = w;
    useStore.getState().setChatWidth(w);
  }, []);
  const endDrag = reactExports.useCallback(() => {
    if (!drag.current) return;
    drag.current = false;
    document.body.style.cursor = "";
    localStorage.setItem("nt.chatW", String(wRef.current));
    void window.nt.preview.setSuppressed(false);
  }, []);
  const startDrag = (e) => {
    e.preventDefault();
    drag.current = true;
    document.body.style.cursor = "col-resize";
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
    }
    void window.nt.preview.setSuppressed(true);
  };
  reactExports.useEffect(() => {
    const mv = (e) => moveDrag(e.clientX);
    window.addEventListener("pointermove", mv);
    window.addEventListener("pointerup", endDrag);
    window.addEventListener("pointercancel", endDrag);
    window.addEventListener("blur", endDrag);
    return () => {
      window.removeEventListener("pointermove", mv);
      window.removeEventListener("pointerup", endDrag);
      window.removeEventListener("pointercancel", endDrag);
      window.removeEventListener("blur", endDrag);
    };
  }, [moveDrag, endDrag]);
  reactExports.useEffect(() => {
    const k = (e) => {
      const el = e.target instanceof HTMLElement ? e.target : null;
      const editable = !!el?.closest('input, textarea, select, [contenteditable="true"]');
      if (e.key === "Escape") {
        setPalette(false);
        return;
      }
      if (e.repeat || editable) return;
      if ((e.ctrlKey || e.metaKey) && (e.key === "k" || e.key === "K" || e.key === "p" || e.key === "P")) {
        e.preventDefault();
        setPalette(true);
      }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);
  const setWidth = (v) => {
    const w = clampW(v);
    useStore.getState().setChatWidth(w);
    localStorage.setItem("nt.chatW", String(w));
  };
  if (!ready) return /* @__PURE__ */ jsxRuntimeExports.jsx(BootGate, {});
  const switchMode = (m2) => {
    if (m2 === "agent" && layout === "chat") setLayout("split");
    void useStore.getState().setMode(m2).catch(() => {
    });
  };
  return /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "studio-app", children: [
    /* @__PURE__ */ jsxRuntimeExports.jsx(TopBar, { layout, onLayout: setLayout, mode, onMode: switchMode }),
    providers.length === 0 ? /* @__PURE__ */ jsxRuntimeExports.jsx(FirstRun, { onSaved: () => useStore.getState().openSettingsTab("providers") }) : /* @__PURE__ */ jsxRuntimeExports.jsxs("main", { className: "studio-main", children: [
      railOpen && /* @__PURE__ */ jsxRuntimeExports.jsx(WorkspaceRail, { onLayout: setLayout }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { ref: workspace, className: "workspace-panels", "data-layout": layout, children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx("div", { style: { width: chatW }, className: "chat-column", hidden: layout === "stage", children: /* @__PURE__ */ jsxRuntimeExports.jsx(Chat, { railOpen, onRail: () => setRailOpen((v) => !v) }) }),
        /* @__PURE__ */ jsxRuntimeExports.jsx(
          "div",
          {
            hidden: layout !== "split" || compact2,
            role: "separator",
            "aria-orientation": "vertical",
            "aria-label": L(lang, "تغيير عرض لوحة المحادثة", "Resize chat panel"),
            "aria-valuenow": chatW,
            "aria-valuemin": W_MIN,
            "aria-valuemax": W_MAX,
            tabIndex: 0,
            draggable: false,
            onPointerDown: startDrag,
            onPointerMove: (e) => moveDrag(e.clientX),
            onPointerUp: endDrag,
            onPointerCancel: endDrag,
            onLostPointerCapture: endDrag,
            onKeyDown: (e) => {
              if (e.key === "ArrowLeft") {
                e.preventDefault();
                setWidth(chatW + W_STEP);
              } else if (e.key === "ArrowRight") {
                e.preventDefault();
                setWidth(chatW - W_STEP);
              } else if (e.key === "Home") {
                e.preventDefault();
                setWidth(W_MIN);
              } else if (e.key === "End") {
                e.preventDefault();
                setWidth(W_MAX);
              }
            },
            className: "workspace-divider"
          }
        ),
        /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "stage-column", hidden: layout === "chat" || compact2 && layout === "split", children: /* @__PURE__ */ jsxRuntimeExports.jsx(Stage, { active: layout !== "chat" && !(compact2 && layout === "split") }) })
      ] })
    ] }),
    overlay === "projects" && /* @__PURE__ */ jsxRuntimeExports.jsx(ProjectsDrawer, {}),
    overlay === "settings" && /* @__PURE__ */ jsxRuntimeExports.jsx(SettingsModal, {}),
    overlay === "integrations" && /* @__PURE__ */ jsxRuntimeExports.jsx(IntegrationsHub, {}),
    /* @__PURE__ */ jsxRuntimeExports.jsx(ConfirmDialogHost, {}),
    /* @__PURE__ */ jsxRuntimeExports.jsx(IntegrationApprovalHost, {}),
    toast && /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "pointer-events-none fixed inset-x-0 bottom-5 z-[60] flex justify-center px-4", children: /* @__PURE__ */ jsxRuntimeExports.jsx("div", { role: toast.level === "error" ? "alert" : "status", "data-level": toast.level, className: "toast rise pointer-events-auto", children: toast.text }) }),
    palette && /* @__PURE__ */ jsxRuntimeExports.jsx(CommandPalette, { onClose: () => setPalette(false), onNavigate: () => setLayout("stage") })
  ] });
}
function App() {
  return /* @__PURE__ */ jsxRuntimeExports.jsx(ThemeProvider, { children: /* @__PURE__ */ jsxRuntimeExports.jsx(LangProvider, { children: /* @__PURE__ */ jsxRuntimeExports.jsx(AppContent, {}) }) });
}
clientExports.createRoot(document.getElementById("root")).render(
  /* @__PURE__ */ jsxRuntimeExports.jsx(reactExports.StrictMode, { children: /* @__PURE__ */ jsxRuntimeExports.jsx(App, {}) })
);
