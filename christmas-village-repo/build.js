const fs = require('fs'), esbuild = require('esbuild');
const js = esbuild.buildSync({ entryPoints: ['src/main.js'], bundle: true, minify: true, format: 'iife', write: false }).outputFiles[0].text;
fs.mkdirSync('dist', { recursive: true });
fs.writeFileSync('dist/index.html', fs.readFileSync('src/page.html', 'utf8').replace('/*APP*/', () => js.replace(/<\/script/g, '<\\/script')));
