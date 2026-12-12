// Bundle Monaco locally (no CDN) with only the pieces we need: the core editor,
// Java/Python/SQL highlighting and a custom COBOL tokenizer.
import * as monaco from 'monaco-editor/esm/vs/editor/editor.api'
import 'monaco-editor/esm/vs/basic-languages/java/java.contribution'
import 'monaco-editor/esm/vs/basic-languages/python/python.contribution'
import 'monaco-editor/esm/vs/basic-languages/sql/sql.contribution'
import EditorWorker from 'monaco-editor/esm/vs/editor/editor.worker?worker'
import { loader } from '@monaco-editor/react'

;(self as unknown as { MonacoEnvironment: unknown }).MonacoEnvironment = {
  getWorker: () => new EditorWorker(),
}

monaco.languages.register({ id: 'cobol', extensions: ['.cbl', '.cob', '.cpy'] })
monaco.languages.setMonarchTokensProvider('cobol', {
  ignoreCase: true,
  keywords: [
    'IDENTIFICATION', 'ENVIRONMENT', 'DATA', 'PROCEDURE', 'DIVISION', 'SECTION', 'PROGRAM-ID', 'AUTHOR', 'DATE-WRITTEN',
    'WORKING-STORAGE', 'LINKAGE', 'FILE', 'FD', 'COPY', 'PERFORM', 'UNTIL', 'VARYING', 'THRU', 'CALL', 'USING', 'MOVE',
    'TO', 'ADD', 'SUBTRACT', 'COMPUTE', 'ROUNDED', 'IF', 'ELSE', 'END-IF', 'EVALUATE', 'WHEN', 'OTHER', 'END-EVALUATE',
    'DISPLAY', 'ACCEPT', 'FROM', 'STOP', 'RUN', 'GOBACK', 'EXEC', 'SQL', 'END-EXEC', 'PIC', 'VALUE', 'COMP', 'COMP-3',
    'OPEN', 'CLOSE', 'READ', 'WRITE', 'SELECT', 'ASSIGN', 'INITIALIZE', 'STRING', 'DELIMITED', 'BY', 'SIZE', 'INTO',
    'SET', 'TRUE', 'CONTINUE', 'NOT', 'AND', 'OR', 'ZERO', 'SPACES', 'INSERT', 'UPDATE', 'DELETE', 'WHERE', 'FETCH',
    'DECLARE', 'CURSOR', 'FOR', 'WITH', 'HOLD', 'ORDER', 'COMMIT', 'ROLLBACK', 'INCLUDE', 'VALUES', 'CONFIGURATION',
    'SOURCE-COMPUTER', 'INPUT-OUTPUT', 'FILE-CONTROL', 'ORGANIZATION', 'SEQUENTIAL', 'OUTPUT', 'RETURN-CODE',
  ],
  tokenizer: {
    root: [
      [/^.{6}\*.*$/, 'comment'],
      [/^\s*\*.*$/, 'comment'],
      [/^ {7}[A-Z0-9][A-Z0-9-]*(?=\.\s*$)/i, 'type.identifier'],
      [/'[^']*'/, 'string'],
      [/"[^"]*"/, 'string'],
      [/:[A-Z][\w-]*/i, 'variable'],
      [/\b\d+(\.\d+)?\b/, 'number'],
      [/[A-Za-z][\w-]*/, { cases: { '@keywords': 'keyword', '@default': 'identifier' } }],
      [/[.,()]/, 'delimiter'],
    ],
  },
})

monaco.editor.defineTheme('codeatlas', {
  base: 'vs-dark',
  inherit: true,
  rules: [
    { token: 'comment', foreground: '5b6b86', fontStyle: 'italic' },
    { token: 'keyword', foreground: 'a78bfa' },
    { token: 'string', foreground: '86efac' },
    { token: 'number', foreground: 'fcd34d' },
    { token: 'type.identifier', foreground: '67e8f9', fontStyle: 'bold' },
    { token: 'type', foreground: '67e8f9' },
    { token: 'variable', foreground: 'fda4af' },
    { token: 'annotation', foreground: 'f9a8d4' },
  ],
  colors: {
    'editor.background': '#070b17',
    'editor.lineHighlightBackground': '#0d142800',
    'editorLineNumber.foreground': '#334155',
    'editorLineNumber.activeForeground': '#94a3b8',
    'editorGutter.background': '#070b17',
    'editor.selectionBackground': '#22d3ee33',
    'editorIndentGuide.background1': '#1e293b',
    'scrollbarSlider.background': '#94a3b822',
    'minimap.background': '#070b17',
  },
})

monaco.editor.defineTheme('codeatlas-light', {
  base: 'vs',
  inherit: true,
  rules: [
    { token: 'comment', foreground: '8a93a1', fontStyle: 'italic' },
    { token: 'keyword', foreground: '5636b6' },
    { token: 'string', foreground: '16805a' },
    { token: 'number', foreground: 'a4600a' },
    { token: 'type.identifier', foreground: '1b4a99', fontStyle: 'bold' },
    { token: 'type', foreground: '1b4a99' },
    { token: 'variable', foreground: 'b23a55' },
    { token: 'annotation', foreground: 'b4407a' },
  ],
  colors: {
    'editor.background': '#ffffff',
    'editor.lineHighlightBackground': '#f4f5f700',
    'editorLineNumber.foreground': '#c2c7cf',
    'editorLineNumber.activeForeground': '#5e6775',
    'editorGutter.background': '#ffffff',
    'editor.selectionBackground': '#2f6bd626',
    'editorIndentGuide.background1': '#eceef1',
    'scrollbarSlider.background': '#161a2014',
    'minimap.background': '#ffffff',
  },
})

loader.config({ monaco })

export function languageFor(path: string): string {
  const p = path.toLowerCase()
  if (p.endsWith('.java')) return 'java'
  if (p.endsWith('.py')) return 'python'
  if (p.endsWith('.sql') || p.endsWith('.ddl')) return 'sql'
  if (/\.(cbl|cob|cpy|cobol|pco)$/.test(p)) return 'cobol'
  return 'plaintext'
}

export { monaco }
