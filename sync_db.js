const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

const htmlContent = fs.readFileSync('/Users/manthanmamidwar/Downloads/food-ordering-platform.html', 'utf-8');
const menuMatch = htmlContent.match(/const MENU = (\[[\s\S]*?\]);/);

if (!menuMatch) {
  console.log("Could not find MENU in HTML");
  process.exit(1);
}

// Evaluate the string to get the JS array
let MENU;
try {
  MENU = eval(menuMatch[1]);
} catch(e) {
  console.log("Failed to parse MENU:", e);
  process.exit(1);
}

console.log(`Found ${MENU.length} items in HTML.`);

const dbPath = '/Users/manthanmamidwar/Downloads/food-ordering-backend/bites.db';
const db = new Database(dbPath);

db.exec("DELETE FROM menu_items");

const insert = db.prepare(`
  INSERT INTO menu_items (id, name, description, price, category, veg, popular, emoji, rating, image_url)
  VALUES (@id, @name, @description, @price, @category, @veg, @popular, @emoji, @rating, @image_url)
`);

const seedTransaction = db.transaction((items) => {
  for (const item of items) {
    insert.run({
      id: item.id,
      name: item.name,
      description: item.desc,
      price: item.price,
      category: item.cat,
      veg: item.veg ? 1 : 0,
      popular: item.popular ? 1 : 0,
      emoji: item.emoji,
      rating: item.rating,
      image_url: item.img
    });
  }
});

seedTransaction(MENU);
console.log(`✅ Successfully seeded ${MENU.length} menu items into database.`);
