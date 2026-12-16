import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { copyFile, mkdir, readdir } from 'node:fs/promises';

const assets = new URL('./.worker-assets/', import.meta.url);
const publicFiles = ['book.css', 'index.html', 'app.js', 'backup.js', 'csv-import.js', 'aggregate-template.csv', 'aggregate-routine-example.csv', 'verification.json', 'cases.json', 'pdfmake-0.2.23.min.js', 'JourneyPlanRegular.ttf', 'pdfmake-LICENSE.txt', 'style.css', 'ab-journey-lab.png', 'fox.webp', 'favicon.png', 'favicon-ab.svg', 'case-runs.json', 'journey-demo.mp4', 'journey-demo.vtt', 'PretendardVariable.woff2', 'Pretendard-LICENSE.txt'];
publicFiles.push('portfolio.js', 'excel-export.js', 'execution-template.json');
publicFiles.push('metric-lab.html','metric-lab.js','metric-lab.css','metric-core.js','qr-admin.html','qr-admin.js','qr-participant.html','qr-participant.js','qr-complete.html','qr-complete.js','qr.css','qrcode-vendor.mjs');
await mkdir(assets, { recursive: true });
const unexpected = (await readdir(assets)).filter(name => name !== 'book' && !publicFiles.includes(name));
if (unexpected.length) throw new Error('Unexpected files in the public asset directory: ' + unexpected.join(', '));
for (const name of publicFiles) {
  await copyFile(new URL('./' + name, import.meta.url), new URL(name, assets));
}

execFileSync(process.env.PYTHON || 'python', [fileURLToPath(new URL('./build_reader.py', import.meta.url)), fileURLToPath(new URL('book/', assets))], {stdio:'inherit'});


