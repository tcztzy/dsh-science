import { defineConfig } from "vite";

export default defineConfig({
  esbuild: { jsx: "automatic" },
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  build: {
    outDir: "lib",
    emptyOutDir: false,
    lib: { entry: "client/plugin.ts", formats: ["cjs"], fileName: () => "client.js" },
    rollupOptions: {
      external: ["react", "react/jsx-runtime", "react-dom", "@deepseek-ai/dsh-client-ui-primitives"],
      output: {
        inlineDynamicImports: true,
        banner: 'window.__ModuleLoader__.load({id:"@tcztzy/dsh-science",factory:(require)=>{var module={exports:{}};var exports=module.exports;',
        footer: "return module.exports;}});",
      },
    },
  },
});
