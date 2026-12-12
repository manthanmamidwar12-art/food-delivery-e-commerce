const Database = require('better-sqlite3');
const path = require('path');

const dbPath = path.join(__dirname, 'bites.db');
const db = new Database(dbPath);

const newItems = [
    {
        name: 'Truffle Mushroom Risotto',
        description: 'Creamy Arborio rice with wild mushrooms and truffle oil',
        price: 349,
        category: 'Main Course',
        veg: 1,
        popular: 1,
        emoji: '🍄',
        rating: 4.9,
        image_url: 'https://images.unsplash.com/photo-1476124369491-e7addf5db378?w=400&h=300&fit=crop&q=80'
    },
    {
        name: 'Spicy Salmon Sushi',
        description: 'Fresh salmon with spicy mayo and cucumber rolled in nori',
        price: 499,
        category: 'Starters',
        veg: 0,
        popular: 1,
        emoji: '🍣',
        rating: 4.8,
        image_url: 'https://images.unsplash.com/photo-1579871494447-9811cf80d66c?w=400&h=300&fit=crop&q=80'
    },
    {
        name: 'Avocado Toast',
        description: 'Sourdough toast topped with smashed avocado, cherry tomatoes, and feta',
        price: 249,
        category: 'Starters',
        veg: 1,
        popular: 0,
        emoji: '🥑',
        rating: 4.7,
        image_url: 'https://images.unsplash.com/photo-1588137378633-dea1336ce1e2?w=400&h=300&fit=crop&q=80'
    },
    {
        name: 'BBQ Bacon Burger',
        description: 'Juicy beef patty with crispy bacon, cheddar, and smoky BBQ sauce',
        price: 399,
        category: 'Main Course',
        veg: 0,
        popular: 1,
        emoji: '🍔',
        rating: 4.9,
        image_url: 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?w=400&h=300&fit=crop&q=80'
    },
    {
        name: 'Matcha Boba Tea',
        description: 'Premium matcha green tea with brown sugar tapioca pearls',
        price: 199,
        category: 'Beverages',
        veg: 1,
        popular: 1,
        emoji: '🧋',
        rating: 4.8,
        image_url: 'https://images.unsplash.com/photo-1558857563-b37103eb4923?w=400&h=300&fit=crop&q=80'
    }
];

const insert = db.prepare(`
  INSERT INTO menu_items (name, description, price, category, veg, popular, emoji, rating, image_url)
  VALUES (@name, @description, @price, @category, @veg, @popular, @emoji, @rating, @image_url)
`);

const seedTransaction = db.transaction((items) => {
  for (const item of items) {
    insert.run(item);
  }
});

seedTransaction(newItems);
console.log(`✅ Successfully added ${newItems.length} new premium items to the database!`);
