/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_URL?: string
}

declare module 'cytoscape-fcose'
declare module 'cytoscape-dagre'
declare module 'cytoscape-svg'
declare module 'monaco-editor/esm/vs/basic-languages/java/java.contribution'
declare module 'monaco-editor/esm/vs/basic-languages/python/python.contribution'
declare module 'monaco-editor/esm/vs/basic-languages/sql/sql.contribution'
declare module 'monaco-editor/esm/vs/editor/editor.worker?worker' {
  const W: { new (): Worker }
  export default W
}
