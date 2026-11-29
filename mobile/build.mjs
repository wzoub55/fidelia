import { build } from 'esbuild'
import { copyFile, mkdir } from 'node:fs/promises'
await mkdir('dist', { recursive: true })
await build({ entryPoints: ['src/main.js'], bundle: true, minify: true, outfile: 'dist/app.js', target: ['safari16','chrome100'] })
for (const [source, name] of [
  ['src/index.html','index.html'], ['src/style.css','style.css'],
  ['../public/rudia-comptoir.webp','comptoir.webp'], ['../public/rudia-wordmark.svg','wordmark.svg'],
  ['node_modules/@fontsource-variable/plus-jakarta-sans/files/plus-jakarta-sans-latin-wght-normal.woff2','font.woff2']
]) await copyFile(source, 'dist/' + name)
