import { createHash } from "node:crypto";
import path from "node:path";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, loadEnv, type Plugin } from "vite";
import { VitePWA } from "vite-plugin-pwa";

function stripPlatformManifestPlugin(): Plugin {
  return {
    name: "strip-platform-manifest",
    enforce: "post",
    transformIndexHtml: {
      order: "post",
      handler(html, ctx) {
        if (ctx.path.endsWith("platform.html") || ctx.filename.endsWith("platform.html")) {
          return html.replace(/<link\s+rel=["']manifest["'][^>]*>\s*/gi, "");
        }
        return html;
      },
    },
  };
}

/**
 * CSP estricta del build (ADR-0009): sin `unsafe-inline` ni `unsafe-eval` en scripts.
 * Los scripts inline propios se autorizan por hash. `frame-ancestors` no funciona en
 * una meta etiqueta: va como cabecera HTTP del hosting (docs/DEPLOYMENT.md).
 */
function contentSecurityPolicyPlugin(supabaseUrl: string): Plugin {
  return {
    name: "content-security-policy",
    apply: "build",
    transformIndexHtml: {
      order: "post",
      handler(html) {
        const hashes = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(
          ([, code]) =>
            `'sha256-${createHash("sha256")
              .update(code ?? "")
              .digest("base64")}'`,
        );
        const api = new URL(supabaseUrl).origin;
        const policy = [
          "default-src 'self'",
          ["script-src 'self'", ...hashes].join(" "),
          "style-src 'self' 'unsafe-inline'",
          `img-src 'self' data: blob: ${api}`,
          "font-src 'self' data:",
          `connect-src 'self' ${api} ${api.replace(/^http/, "ws")}`,
          "object-src 'none'",
          "base-uri 'self'",
          "form-action 'self'",
        ].join("; ");
        return html.replace(
          /(<meta charset="UTF-8" \/>)/i,
          `$1\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`,
        );
      },
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "prompt",
      injectRegister: false,
      includeAssets: [
        "favicon.ico",
        "favicon.svg",
        "apple-touch-icon.png",
        "boxik-app-icon-192.png",
        "boxik-app-icon-512.png",
        "boxik-app-icon-maskable-512.png",
      ],
      manifest: {
        name: "Boxik",
        short_name: "Boxik",
        description:
          "Tu lavadero, box por box. Gestión integral para lavaderos de vehículos.",
        start_url: "/",
        scope: "/",
        display: "standalone",
        theme_color: "#101418",
        background_color: "#101418",
        orientation: "any",
        icons: [
          {
            src: "/boxik-app-icon-192.png",
            sizes: "192x192",
            type: "image/png",
            purpose: "any",
          },
          {
            src: "/boxik-app-icon-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "any",
          },
          {
            src: "/boxik-app-icon-maskable-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
        ],
      },
      workbox: {
        cleanupOutdatedCaches: true,
        globPatterns: ["**/*.{js,css,svg,png,ico,woff2}", "index.html"],
        globIgnores: ["**/platform*", "platform.html", "**/*.map"],
        navigateFallback: "/index.html",
        navigateFallbackDenylist: [
          /^\/platform/,
          /^\/rest\//,
          /^\/auth\//,
          /^\/storage\//,
          /^\/functions\//,
        ],
        runtimeCaching: [
          {
            urlPattern: /\/(rest|auth|storage|functions)\/v1\//,
            handler: "NetworkOnly",
          },
          {
            urlPattern: /\/platform/,
            handler: "NetworkOnly",
          },
        ],
      },
    }),
    stripPlatformManifestPlugin(),
    contentSecurityPolicyPlugin(
      loadEnv(mode, import.meta.dirname, "VITE_").VITE_SUPABASE_URL ??
        "http://127.0.0.1:54421",
    ),
  ],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
  build: {
    rolldownOptions: {
      input: {
        app: path.resolve(import.meta.dirname, "index.html"),
        platform: path.resolve(import.meta.dirname, "platform.html"),
      },
      output: {
        entryFileNames: (chunkInfo) => {
          if (chunkInfo.name === "platform") {
            return "assets/platform-[name]-[hash].js";
          }
          return "assets/[name]-[hash].js";
        },
        chunkFileNames: (chunkInfo) => {
          const facadeId = chunkInfo.facadeModuleId ?? "";
          if (facadeId.includes("/src/platform/")) {
            return "assets/platform-[name]-[hash].js";
          }
          return "assets/[name]-[hash].js";
        },
        assetFileNames: (assetInfo) => {
          if (assetInfo.names.some((name) => name.includes("platform"))) {
            return "assets/platform-[name]-[hash][extname]";
          }
          return "assets/[name]-[hash][extname]";
        },
      },
    },
  },
}));
