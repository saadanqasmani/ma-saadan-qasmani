import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";

/**
 * IRIS web edition. It is served by the Next.js site at /iris, so it builds
 * straight into the site's public/iris folder and every asset URL carries
 * the /iris/ prefix. `npm run dev` here still serves it on its own.
 */
export default defineConfig({
  base: "/iris/",
  server: {
    host: "::",
    port: 8080,
    // In development, let the Next.js site (port 3000) answer the AI route.
    proxy: { "/api": "http://localhost:3000" },
  },
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  build: {
    outDir: path.resolve(__dirname, "../public/iris"),
    emptyOutDir: true,
    chunkSizeWarningLimit: 1500,
  },
});
