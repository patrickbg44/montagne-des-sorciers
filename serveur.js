// Petit serveur local pour jouer depuis les sources :  node serveur.js
const http = require('http');
const fs = require('fs');
const path = require('path');

const port = Number(process.env.PORT) || 5178;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };

http.createServer((req, res) => {
  const name = decodeURIComponent(req.url.split('?')[0]);
  const file = path.join(__dirname, name === '/' ? 'index.html' : name);
  if (!file.startsWith(__dirname + path.sep) || !types[path.extname(file)]) return res.writeHead(404).end();
  fs.readFile(file, (err, data) => {
    if (err) return res.writeHead(404).end();
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] + '; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(data);
  });
}).listen(port, '127.0.0.1', () => console.log(`La Montagne des Sorciers : http://localhost:${port}`));
