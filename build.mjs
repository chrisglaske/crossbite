import { build } from 'esbuild';
import { copyFile, cp, mkdir } from 'node:fs/promises';

await mkdir('dist', { recursive: true });
await build({ entryPoints: ['src/content.ts'], outfile: 'dist/content.js', bundle: true, format: 'iife', target: 'chrome120' });
await build({ entryPoints: ['src/background.ts'], outfile: 'dist/background.js', bundle: true, format: 'esm', target: 'chrome120' });
await build({ entryPoints: ['src/options/main.ts'], outfile: 'dist/options.js', bundle: true, format: 'iife', target: 'chrome120' });
await build({ entryPoints: ['src/popup/main.ts'], outfile: 'dist/popup.js', bundle: true, format: 'iife', target: 'chrome120' });
await copyFile('manifest.json', 'dist/manifest.json');
await copyFile('options.html', 'dist/options.html');
await copyFile('popup.html', 'dist/popup.html');
await cp('icons', 'dist/icons', { recursive: true });
console.log('built dist/');
