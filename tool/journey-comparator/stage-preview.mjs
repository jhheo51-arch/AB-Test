import { copyFile, mkdir, readdir } from 'node:fs/promises';

const assets = new URL('./.worker-assets/', import.meta.url);
const publicFiles = ['index.html', 'app.js', 'pdfmake-0.2.23.min.js', 'JourneyPlanRegular.ttf', 'pdfmake-LICENSE.txt', 'style.css', 'ab-journey-lab.png', 'fox.webp', 'favicon.png', 'PretendardVariable.woff2', 'Pretendard-LICENSE.txt'];
await mkdir(assets, { recursive: true });
const unexpected = (await readdir(assets)).filter(name => !publicFiles.includes(name));
if (unexpected.length) throw new Error('Unexpected files in the public asset directory: ' + unexpected.join(', '));
for (const name of publicFiles) {
  await copyFile(new URL('./' + name, import.meta.url), new URL(name, assets));
}
