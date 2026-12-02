import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

test('both HTML entry points load the built game and stylesheet when opened as local files',async t=>{
  const project=await mkdtemp(join(tmpdir(),'fog-harbor-entry-'));
  t.after(()=>rm(project,{recursive:true,force:true}));
  await mkdir(join(project,'src'));
  await Promise.all([
    copyFile(new URL('../index.html',import.meta.url),join(project,'index.html')),
    writeFile(join(project,'src/main.ts'),"console.log('game-entry-test');"),
    writeFile(join(project,'src/style.css'),'.game-entry-test { color: teal; }'),
  ]);
  const build=fileURLToPath(new URL('../scripts/build.mjs',import.meta.url));
  await promisify(execFile)(process.execPath,[build],{cwd:project});
  for(const entry of ['index.html','dist/index.html']){
    const url=pathToFileURL(join(project,entry));
    const html=await readFile(url,'utf8');
    const base=new URL(html.match(/<base\b[^>]*href="([^"]+)"/i)?.[1]??'.',url);
    const script=html.match(/<script\b[^>]*src="([^"]+)"[^>]*>/i);
    const css=html.match(/<link\b[^>]*rel="stylesheet"[^>]*href="([^"]+)"/i);
    assert.ok(script&&css,entry);
    assert.doesNotMatch(script[0],/\btype=["']module["']/i,'file URLs require a classic browser bundle');
    for(const file of [script[1],css[1]]){
      assert.match(await readFile(new URL(file,base),'utf8'),/game-entry-test/,entry);
    }
  }
});
