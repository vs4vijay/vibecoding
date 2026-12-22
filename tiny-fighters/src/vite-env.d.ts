// Minimal ambient declaration so `import "./ui/styles.css"` in src/main.ts
// typechecks under tsc --noEmit. (vite/client's ImportMeta augmentation
// conflicts with bun-types, so only the wildcard module is declared.)
declare module "*.css";
