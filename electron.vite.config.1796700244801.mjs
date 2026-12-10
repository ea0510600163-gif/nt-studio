// electron.vite.config.ts
import { defineConfig } from "electron-vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { resolve } from "path";
var alias = { "@shared": resolve("src/shared") };
var devCsp = {
  name: "nt-dev-csp",
  apply: "serve",
  transformIndexHtml: (html) => html.replace("script-src 'self'", "script-src 'self' 'unsafe-inline'")
};
function manualChunks(id) {
  const n = id.replace(/\\/g, "/");
  const at = n.lastIndexOf("node_modules/");
  if (at < 0) return void 0;
  const parts = n.slice(at + "node_modules/".length).split("/");
  const name = parts[0].startsWith("@") ? `${parts[0]}/${parts[1]}` : parts[0];
  if (name === "react" || name === "react-dom" || name === "scheduler") return "vendor-react";
  if (name.startsWith("@xterm/") || name === "xterm") return "vendor-xterm";
  if (name === "highlight.js") return "vendor-highlight";
  if (name === "lucide-react") return "vendor-icons";
  return void 0;
}
var electron_vite_config_default = defineConfig({
  main: {
    resolve: { alias },
    build: {
      rollupOptions: {
        external: ["better-sqlite3"],
        input: {
          index: resolve("src/main/index.ts"),
          "gumroad-mcp": resolve("src/main/integrations/gumroadServer.ts")
        }
      }
    }
  },
  preload: {
    resolve: { alias }
  },
  renderer: {
    resolve: { alias: { ...alias, "@": resolve("src/renderer") } },
    plugins: [react(), tailwindcss(), devCsp],
    build: {
      rollupOptions: {
        input: {
          index: resolve("src/renderer/index.html"),
          hud: resolve("src/renderer/hud.html")
        },
        output: { manualChunks }
      }
    }
  }
});
export {
  electron_vite_config_default as default
};
