// A stylesheet imported with «?inline» arrives as its text, for the page to place itself (see theme-styles.ts).
declare module '*.css?inline' { const css: string; export default css; }
// Pictures imported by a component arrive as their address (see appearance-previews.tsx).
declare module '*.svg' { const url: string; export default url; }
declare module '*.webp' { const url: string; export default url; }
