"use strict";
const electron = require("electron");
const EVENT_CHANNELS = [
  "agent:event",
  "preview:state",
  "computer:state",
  "ui:focus",
  "fs:changed",
  "term:data",
  "term:procs",
  "providers:changed",
  "skills:changed",
  "integrations:changed",
  "permission:request",
  "window:state"
];
const LOOPBACK = /^(localhost|127(?:\.\d{1,3}){3}|0\.0\.0\.0|::1)$/i;
const PRIVATE = /^(10(?:\.\d{1,3}){3}|192\.168(?:\.\d{1,3}){2}|172\.(?:1[6-9]|2\d|3[01])(?:\.\d{1,3}){2}|169\.254(?:\.\d{1,3}){2})$/i;
const LOCAL_SUFFIX = /\.(localhost|local)$/i;
function isLocalHost(raw) {
  const host = String(raw ?? "").replace(/^\[|\]$/g, "");
  return LOOPBACK.test(host) || PRIVATE.test(host) || LOCAL_SUFFIX.test(host);
}
function isLocalUrl(raw) {
  let u;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.protocol === "file:") return true;
  if (u.protocol !== "http:" && u.protocol !== "https:") return false;
  return isLocalHost(u.hostname);
}
const inv = (ch, ...a) => electron.ipcRenderer.invoke(ch, ...a);
const api = {
  providers: {
    list: () => inv("providers:list"),
    save: (i) => inv("providers:save", i),
    remove: (id) => inv("providers:remove", id),
    test: (id, m) => inv("providers:test", id, m),
    fetchModels: (i) => inv("providers:fetchModels", i)
  },
  settings: {
    get: () => inv("settings:get"),
    set: (p) => inv("settings:set", p),
    defaults: () => inv("settings:defaults")
  },
  skills: {
    list: () => inv("skills:list"),
    save: (i) => inv("skills:save", i),
    remove: (id) => inv("skills:remove", id),
    import: () => inv("skills:import")
  },
  projects: {
    list: () => inv("projects:list"),
    open: (id, currentSessionId) => inv("projects:open", id, currentSessionId),
    import: () => inv("projects:import"),
    undo: (id) => inv("projects:undo", id),
    reveal: (id) => inv("projects:reveal", id),
    delete: (id) => inv("projects:delete", id),
    deleteAll: () => inv("projects:deleteAll")
  },
  sessions: {
    create: (mode) => inv("sessions:create", mode),
    createForProject: (id) => inv("sessions:createForProject", id),
    openLatest: (mode) => inv("sessions:openLatest", mode),
    load: (id) => inv("sessions:load", id),
    list: () => inv("sessions:list"),
    deleteAll: () => inv("sessions:deleteAll")
  },
  agent: {
    send: (id, t, m, imgs) => inv("agent:send", id, t, m, imgs),
    regenerate: (id, m) => inv("agent:regenerate", id, m),
    stop: (id) => inv("agent:stop", id),
    resume: (id, m) => inv("agent:resume", id, m),
    answer: (a, v) => inv("agent:answer", a, v),
    emergencyStop: () => inv("agent:emergencyStop")
  },
  permission: {
    answer: (requestId, ok) => inv("permission:answer", requestId, ok)
  },
  integrations: {
    list: () => inv("integrations:list"),
    connect: (id) => inv("integrations:connect", id),
    submitToken: (id, token) => inv("integrations:token", id, token),
    submitClient: (id, clientId, clientSecret) => inv("integrations:client", id, clientId, clientSecret),
    cancel: (id) => inv("integrations:cancel", id),
    disconnect: (id) => inv("integrations:disconnect", id),
    refresh: (id) => inv("integrations:refresh", id)
  },
  preview: {
    setBounds: (b) => inv("preview:setBounds", b),
    setSuppressed: (v) => inv("preview:setSuppressed", v),
    setDevice: (d) => inv("preview:setDevice", d),
    reload: () => inv("preview:reload"),
    external: () => inv("preview:external"),
    close: () => inv("preview:close"),
    state: () => inv("preview:state")
  },
  computer: {
    state: () => inv("computer:state"),
    control: (action, sessionId) => inv("computer:control", action, sessionId)
  },
  window: {
    minimize: () => inv("window:minimize"),
    toggleMaximize: () => inv("window:toggleMaximize"),
    close: () => inv("window:close"),
    isMaximized: () => inv("window:isMaximized")
  },
  app: {
    info: () => inv("app:info"),
    openDataFolder: (which) => inv("app:openDataFolder", which)
  },
  fs: {
    tree: (id) => inv("fs:tree", id),
    read: (id, p) => inv("fs:read", id, p),
    pickFiles: () => inv("fs:pickFiles"),
    pickFolder: () => inv("fs:pickFolder")
  },
  term: {
    procs: () => inv("term:procs"),
    replay: (id) => inv("term:replay", id),
    input: (id, d) => inv("term:input", id, d),
    stop: (id) => inv("term:stop", id)
  },
  on(channel, cb) {
    if (!EVENT_CHANNELS.includes(channel)) throw new Error("قناة غير مسموحة");
    const fn = (_e, payload) => cb(payload);
    electron.ipcRenderer.on(channel, fn);
    return () => electron.ipcRenderer.removeListener(channel, fn);
  }
};
const pageUrl = globalThis.location?.href ?? "";
if (isLocalUrl(pageUrl)) electron.contextBridge.exposeInMainWorld("nt", api);
