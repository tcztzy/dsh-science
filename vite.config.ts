import { defineConfig } from "vite";

export default defineConfig({
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  build: {
    outDir: "lib",
    emptyOutDir: false,
    license: { fileName: "THIRD-PARTY-LICENSES.md" },
    lib: { entry: "client/index.tsx", formats: ["cjs"], fileName: () => "client.js" },
    rolldownOptions: {
      external: ["react", "react/jsx-runtime", "react-dom", "@deepseek-ai/dsh-client-ui-primitives"],
      output: {
        codeSplitting: false,
        banner: 'window.__ModuleLoader__.load({id:"@tcztzy/dsh-science",factory:(require)=>{var module={exports:{}};var exports=module.exports;',
        footer: "return module.exports;}});",
      },
    },
  },
});
