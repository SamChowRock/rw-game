import { build, context } from 'esbuild';
import { readFile } from 'node:fs/promises';

const serve = process.argv.includes('--serve');
const options = {
  entryPoints: { index: 'index.html', game: 'src/main.ts', style: 'src/style.css' },
  loader: { '.html': 'copy', '.jpg': 'file', '.png': 'file', '.svg':'dataurl' },
  outdir: 'dist',
  bundle: true,
  format: 'iife',
  target: 'es2022',
  minify: !serve,
  plugins: [{
    name: 'distribution-page',
    setup(builder) {
      builder.onLoad({ filter: /\.html$/ }, async ({ path }) => {
        const html = await readFile(path, 'utf8');
        // The published page sits beside its assets; the workspace page sits one level above them.
        return { contents: html.replace('<base href="./dist/">', '<base href="./">'), loader: 'copy', watchFiles: [path] };
      });
    },
  }],
};

if (serve) {
  const ctx = await context(options);
  await ctx.watch();
  const server = await ctx.serve({ host: '127.0.0.1', port: Number(process.env.PORT ?? 5173), servedir: 'dist' });
  console.log('雾港引航 http://127.0.0.1:' + server.port);
} else {
  await build(options);
}
