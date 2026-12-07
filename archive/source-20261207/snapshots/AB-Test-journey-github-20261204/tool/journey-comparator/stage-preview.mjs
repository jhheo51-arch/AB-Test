import { copyFile, mkdir, readdir } from 'node:fs/promises';

const assets = new URL('./.worker-assets/', import.meta.url);
const sources = {
  'index.html': './index.html',
  'app.js': './app.js',
  'style.css': './style.css',
  'PretendardVariable.woff2': '../app/fonts/PretendardVariable.woff2',
  'Pretendard-LICENSE.txt': '../app/fonts/LICENSE.txt',
};
const publicFiles = Object.keys(sources);
await mkdir(assets, { recursive: true });
const unexpected = (await readdir(assets)).filter(name => !publicFiles.includes(name));
if (unexpected.length) throw new Error('Unexpected files in the public asset directory: ' + unexpected.join(', '));
for (const name of publicFiles) {
  await copyFile(new URL(sources[name], import.meta.url), new URL(name, assets));
}
