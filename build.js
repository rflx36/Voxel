import { build } from 'esbuild'
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
const { outputFiles } = await build({
  entryPoints: ['src/main.jsx'],
  outfile: 'app.js',
  bundle: true,
  minify: true,
  write: false,
  loader: { '.woff2': 'dataurl', '.voxel': 'text' },
  define: { 'process.env.NODE_ENV': '"production"' },
})
const js = outputFiles
  .find((f) => f.path.endsWith('js'))
  .text.replaceAll('</script', '<\\/script')
const css = outputFiles.find((f) => f.path.endsWith('css')).text
const licenses = [
  'three',
  'zod',
  'react',
  'react-dom',
  'scheduler',
  'lucide-react',
  '@fontsource-variable/inter',
]
  .map((p) => p + '\n' + readFileSync('node_modules/' + p + '/LICENSE', 'utf8'))
  .join('\n\n')
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Voxel Studio</title><style>${css}</style></head><body><div id="root"></div><script>${js}</script></body></html><!--${licenses.replaceAll('--', '—')}-->`
writeFileSync('Voxel.html', html)
mkdirSync('dist', { recursive: true })
writeFileSync('dist/index.html', html)
copyFileSync('Bonechoir.html', 'dist/Bonechoir.html')
if (process.argv.includes('--serve')) {
  createServer((req, res) => {
    if (!['/', '/Voxel.html'].includes(req.url.split('?')[0])) {
      res.writeHead(404)
      return res.end()
    }
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
    })
    res.end(readFileSync('Voxel.html'))
  }).listen(4196, '127.0.0.1', () => console.log('http://127.0.0.1:4196/'))
}
