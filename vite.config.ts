import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { componentTagger } from "lovable-tagger";

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    host: "::",
    port: 8080,
    hmr: {
      overlay: false,
    },
  },
  plugins: [react(), mode === "development" && componentTagger()].filter(Boolean),
  resolve: {
    alias: {
      // IMPORTANT: more specific aliases must come BEFORE the generic "@" alias.
      // Redirect all imports of the auto-generated Lovable Cloud client
      // to the external Supabase project (sbngjpnvxwwlchenyhhy).
      "@/integrations/supabase/client": path.resolve(
        __dirname,
        "./src/integrations/external-supabase/client.ts"
      ),
      "@/integrations/supabase/types": path.resolve(
        __dirname,
        "./src/integrations/external-supabase/types.ts"
      ),
      "@": path.resolve(__dirname, "./src"),
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          // Keep Vite preload & CJS interop helpers in react-vendor so Rollup never hoists them into jspdf/charts/editor
          if (
            id.includes("vite/preload-helper") ||
            id.includes("commonjsHelpers") ||
            id.includes("commonjs-dynamic-modules")
          ) {
            return "react-vendor";
          }
          if (!id.includes("node_modules")) return undefined;
          // Normalize Windows backslashes so matching works identically across OSes
          const norm = id.replace(/\\/g, "/");
          // Isolate React & tiny ubiquitous runtime shims so heavy lazy chunks never pull them onto initial boot
          if (
            norm.includes("/node_modules/react/") ||
            norm.includes("/node_modules/react-dom/") ||
            norm.includes("/node_modules/scheduler/") ||
            norm.includes("/node_modules/react-router/") ||
            norm.includes("/node_modules/react-router-dom/") ||
            norm.includes("/node_modules/@remix-run/router/") ||
            norm.includes("/node_modules/use-sync-external-store/") ||
            norm.includes("/node_modules/clsx/") ||
            norm.includes("/node_modules/tailwind-merge/") ||
            norm.includes("/node_modules/class-variance-authority/") ||
            norm.includes("/node_modules/prop-types/") ||
            norm.includes("/node_modules/object-assign/") ||
            norm.includes("/node_modules/tslib/") ||
            norm.includes("/node_modules/@babel/runtime/")
          ) {
            return "react-vendor";
          }
          if (norm.includes("/node_modules/@tanstack/")) return "tanstack";
          if (norm.includes("/node_modules/@supabase/")) return "supabase";
          if (norm.includes("/node_modules/@radix-ui/")) return "radix-ui";
          if (norm.includes("/node_modules/date-fns/")) return "date-utils";
          if (
            norm.includes("/node_modules/recharts/") ||
            norm.includes("/node_modules/d3-") ||
            norm.includes("/node_modules/victory-vendor/")
          ) {
            return "charts";
          }
          if (norm.includes("/node_modules/pdfjs-dist/")) return "pdf-viewer";
          if (norm.includes("/node_modules/pdf-lib/")) return "pdf-lib";
          if (norm.includes("/node_modules/jspdf") || norm.includes("/node_modules/html2canvas/")) {
            return "jspdf";
          }
          if (norm.includes("/node_modules/exceljs/")) return "exceljs";
          if (norm.includes("/node_modules/xlsx/")) return "xlsx";
          if (norm.includes("/node_modules/@tiptap/") || norm.includes("/node_modules/prosemirror-")) {
            return "editor";
          }
          if (norm.includes("/node_modules/framer-motion/")) return "motion";
          if (norm.includes("/node_modules/leaflet/") || norm.includes("/node_modules/react-leaflet/")) {
            return "leaflet";
          }
          return undefined;
        },
      },
    },
  },
}));
