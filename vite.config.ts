import path from "node:path";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, type Plugin } from "vite";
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

export default defineConfig({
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
});
