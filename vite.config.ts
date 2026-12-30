import { defineConfig, type Plugin } from "vite";

const PRODUCTION_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "worker-src 'self' blob:",
  "child-src 'self' blob:",
  "img-src 'self' data: blob: https://services.arcgisonline.com https://server.arcgisonline.com https://tile.openstreetmap.org",
  "connect-src 'self' https://services.arcgisonline.com https://server.arcgisonline.com https://tile.openstreetmap.org",
  "font-src 'self' data:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'"
].join("; ");

function injectProductionCsp(): Plugin {
  return {
    name: "nrco-inject-production-csp",
    apply: "build",
    transformIndexHtml(html) {
      return html.replace(
        "<!-- NRCO_CSP_META -->",
        `<meta http-equiv="Content-Security-Policy" content="${PRODUCTION_CSP}" />`
      );
    }
  };
}

export default defineConfig({
  root: "web",
  base: "/nepal-ropeway-cable-obstacles/",
  plugins: [injectProductionCsp()],
  server: {
    port: 5174,
    strictPort: false
  },
  preview: {
    port: 4174,
    strictPort: false
  },
  build: {
    outDir: "../dist-web",
    emptyOutDir: true,
    target: "es2022",
    sourcemap: false
  }
});
