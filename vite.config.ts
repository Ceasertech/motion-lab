import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";

// The demo gallery. `base` is relative so the built site works from any
// sub-path, including GitHub Pages (https://<user>.github.io/<repo>/).
export default defineConfig({
  base: "./",
  plugins: [react()],
  build: { outDir: "dist-demo" },
});
