const fs = require('fs');
const htmlContent = fs.readFileSync('/Users/manthanmamidwar/Downloads/food-ordering-platform.html', 'utf-8');
const menuMatch = htmlContent.match(/const MENU = (\[[\s\S]*?\]);/);
const MENU = eval(menuMatch[1]);

let serverJs = fs.readFileSync('/Users/manthanmamidwar/Downloads/food-ordering-backend/server.js', 'utf-8');

const newSeed = MENU.map(item => {
  return `    { name: "${item.name}", description: "${item.desc}", price: ${item.price}, category: "${item.cat}", veg: ${item.veg ? 1 : 0}, popular: ${item.popular ? 1 : 0}, emoji: "${item.emoji}", rating: ${item.rating}, image_url: "${item.img}" }`;
});

const seedArrayString = '[\n' + newSeed.join(',\n') + '\n  ]';

serverJs = serverJs.replace(/const seedMenu = \[[^;]+\];/, `const seedMenu = ${seedArrayString};`);
fs.writeFileSync('/Users/manthanmamidwar/Downloads/food-ordering-backend/server.js', serverJs);
console.log("Updated server.js");
