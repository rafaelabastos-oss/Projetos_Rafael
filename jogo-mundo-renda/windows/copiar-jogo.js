// Copia o jogo (android/assets/www) para windows/www antes de rodar ou empacotar.
const fs = require('fs');
const path = require('path');
const origem = path.join(__dirname, '..', 'android', 'assets', 'www');
const destino = path.join(__dirname, 'www');
fs.rmSync(destino, { recursive: true, force: true });
fs.cpSync(origem, destino, { recursive: true });
console.log('Jogo copiado de', origem, 'para', destino);
