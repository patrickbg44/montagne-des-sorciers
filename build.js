// Assemble le jeu en un seul fichier :  node build.js
const fs = require('fs');
const path = require('path');

const read = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8');
let html = read('index.html');
html = html.replace(/<link rel="stylesheet" href="([^"]+)">/g, (_, f) => `<style>\n${read(f)}</style>`);
html = html.replace(/<script src="([^"]+)"><\/script>/g, (_, f) => `<script>\n${read(f).replace(/<\/script/gi, '<\\/script')}</script>`);
fs.mkdirSync(path.join(__dirname, 'dist'), { recursive: true });
// index.html pour l'hébergement, montagne.html pour ouvrir d'un double-clic
for (const name of ['index.html', 'montagne.html']) fs.writeFileSync(path.join(__dirname, 'dist', name), html);
console.log(`dist/montagne.html : ${(Buffer.byteLength(html) / 1024).toFixed(0)} Ko`);
