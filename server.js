/* ============================================================
   Bites — Food Ordering Platform Backend
   ------------------------------------------------------------
   Node.js + Express + SQLite REST API
   Mini-project for AI & Computer Science Engineering course.

   Features:
     • Menu CRUD (Browse, Search, Filter by category/veg)
     • User registration & login (simple token-based)
     • Cart management (add, update qty, remove, clear)
     • Order placement with address, phone, payment method
     • Order tracking with simulated status progression
     • Order history per user
     • Order cancellation & rescheduling for scheduled orders
     • Admin: add/update/delete menu items

   Endpoints:
     GET    /api/menu                  — Browse menu (query: ?cat=, ?veg=, ?search=)
     GET    /api/menu/:id              — Get single menu item
     POST   /api/menu                  — [Admin] Add menu item
     PUT    /api/menu/:id              — [Admin] Update menu item
     DELETE /api/menu/:id              — [Admin] Delete menu item

     POST   /api/auth/register         — Register user
     POST   /api/auth/login            — Login user

     GET    /api/cart                   — Get cart for user
     POST   /api/cart                   — Add item to cart
     PUT    /api/cart/:itemId           — Update quantity
     DELETE /api/cart/:itemId           — Remove item from cart
     DELETE /api/cart                   — Clear cart

     POST   /api/orders                — Place order
     GET    /api/orders                — Get order history
     GET    /api/orders/:id            — Get single order with items
     GET    /api/orders/:id/track      — Track order (live status)
     PUT    /api/orders/:id/cancel     — Cancel order
     PUT    /api/orders/:id/reschedule — Reschedule order

   Run: npm install && npm start
   ============================================================ */

require("dotenv").config();
const express = require("express");
const cors = require("cors");
const { v4: uuidv4 } = require("uuid");
const path = require("path");
const crypto = require("crypto");
const Razorpay = require("razorpay");

// ────────────────────────────────────────────────────────
// DATABASE SETUP (SQLite via better-sqlite3)
// ────────────────────────────────────────────────────────
const Database = require("better-sqlite3");
const db = new Database(path.join(__dirname, "bites.db"));

// Enable WAL mode for better performance
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

// ────────────────────────────────────────────────────────
// CREATE TABLES
// ────────────────────────────────────────────────────────
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id        INTEGER PRIMARY KEY AUTOINCREMENT,
    name      TEXT    NOT NULL,
    email     TEXT    NOT NULL UNIQUE,
    phone     TEXT,
    password  TEXT    NOT NULL,
    role      TEXT    DEFAULT 'customer',  -- 'customer' or 'admin'
    token     TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS menu_items (
    id        INTEGER PRIMARY KEY AUTOINCREMENT,
    name      TEXT    NOT NULL,
    description TEXT,
    price     REAL    NOT NULL,
    category  TEXT    NOT NULL,
    veg       INTEGER DEFAULT 1,  -- 1=veg, 0=non-veg
    popular   INTEGER DEFAULT 0,
    emoji     TEXT,
    image_url TEXT,
    rating    REAL    DEFAULT 4.0,
    available INTEGER DEFAULT 1,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS cart (
    id        INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id   INTEGER NOT NULL,
    item_id   INTEGER NOT NULL,
    quantity  INTEGER DEFAULT 1,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (item_id) REFERENCES menu_items(id) ON DELETE CASCADE,
    UNIQUE(user_id, item_id)
  );

  CREATE TABLE IF NOT EXISTS orders (
    id             TEXT    PRIMARY KEY,
    user_id        INTEGER NOT NULL,
    total          REAL    NOT NULL,
    subtotal       REAL    NOT NULL,
    gst            REAL    NOT NULL,
    delivery_fee   REAL    NOT NULL,
    address        TEXT    NOT NULL,
    phone          TEXT    NOT NULL,
    payment_method TEXT    DEFAULT 'UPI',
    status         TEXT    DEFAULT 'Order Placed',  -- Order Placed, Preparing, Out for Delivery, Delivered, Cancelled
    stage          INTEGER DEFAULT 0,               -- 0-3
    partner_name   TEXT,
    partner_initial TEXT,
    eta_minutes    INTEGER DEFAULT 30,
    scheduled_for  TEXT,    -- ISO timestamp or NULL
    cancelled      INTEGER DEFAULT 0,
    placed_at      TEXT    DEFAULT (datetime('now')),
    updated_at     TEXT    DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS order_items (
    id        INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id  TEXT    NOT NULL,
    item_id   INTEGER NOT NULL,
    name      TEXT    NOT NULL,
    price     REAL    NOT NULL,
    quantity  INTEGER NOT NULL,
    image_url TEXT,
    FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
    FOREIGN KEY (item_id) REFERENCES menu_items(id)
  );
`);

// Safe migrations for payment fields on orders table
try { db.prepare("ALTER TABLE orders ADD COLUMN payment_status TEXT DEFAULT 'pending'").run(); } catch(e) {}
try { db.prepare("ALTER TABLE orders ADD COLUMN razorpay_order_id TEXT").run(); } catch(e) {}
try { db.prepare("ALTER TABLE orders ADD COLUMN razorpay_payment_id TEXT").run(); } catch(e) {}
try { db.prepare("ALTER TABLE orders ADD COLUMN razorpay_signature TEXT").run(); } catch(e) {}

// ────────────────────────────────────────────────────────
// SEED MENU DATA (only if table is empty)
// ────────────────────────────────────────────────────────
const menuCount = db.prepare("SELECT COUNT(*) as c FROM menu_items").get().c;
if (menuCount === 0) {
  const seedMenu = [
    { name: "Paneer Tikka", description: "Charcoal-grilled cottage cheese cubes with spices", price: 99, category: "Starters", veg: 1, popular: 1, emoji: "🧀", rating: 4.5, image_url: "https://images.unsplash.com/photo-1567188040759-fb8a883dc6d8?w=400&h=300&fit=crop&q=80" },
    { name: "Chicken 65", description: "Spicy South-Indian style fried chicken bites", price: 119, category: "Starters", veg: 0, popular: 1, emoji: "🍗", rating: 4.7, image_url: "https://images.unsplash.com/photo-1626645738196-c2a7c87a8f58?w=400&h=300&fit=crop&q=80" },
    { name: "Veg Spring Rolls", description: "Crispy rolls stuffed with fresh vegetables", price: 79, category: "Starters", veg: 1, popular: 0, emoji: "🥟", rating: 4.2, image_url: "https://images.unsplash.com/photo-1606525437817-0bed93344a3f?w=400&h=300&fit=crop&q=80" },
    { name: "Samosa", description: "Crispy golden pastry filled with spiced potatoes & peas", price: 29, category: "Starters", veg: 1, popular: 1, emoji: "🥟", rating: 4.6, image_url: "https://images.unsplash.com/photo-1601050690597-df0568f70950?w=400&h=300&fit=crop&q=80" },
    { name: "Tandoori Chicken", description: "Juicy chicken marinated in yogurt & spices, clay oven roasted", price: 149, category: "Starters", veg: 0, popular: 1, emoji: "🍗", rating: 4.8, image_url: "https://images.unsplash.com/photo-1599487488170-d11ec9c172f0?w=400&h=300&fit=crop&q=80" },
    { name: "Hara Bhara Kebab", description: "Spinach, peas & potato patties with mint chutney", price: 89, category: "Starters", veg: 1, popular: 0, emoji: "🥬", rating: 4.3, image_url: "https://images.unsplash.com/photo-1606491956689-2ea866880049?w=400&h=300&fit=crop&q=80" },
    { name: "Fish Fingers", description: "Crispy battered fish strips with tartar sauce", price: 129, category: "Starters", veg: 0, popular: 0, emoji: "🐟", rating: 4.4, image_url: "https://images.unsplash.com/photo-1604909052743-94e838986d24?w=400&h=300&fit=crop&q=80" },
    { name: "Butter Chicken", description: "Creamy tomato gravy with tender chicken", price: 159, category: "Main Course", veg: 0, popular: 1, emoji: "🍛", rating: 4.8, image_url: "https://images.unsplash.com/photo-1603894584373-5ac82b2ae398?w=400&h=300&fit=crop&q=80" },
    { name: "Paneer Butter Masala", description: "Rich makhani gravy with paneer cubes", price: 139, category: "Main Course", veg: 1, popular: 1, emoji: "🍲", rating: 4.6, image_url: "https://images.unsplash.com/photo-1631452180519-c014fe946bc7?w=400&h=300&fit=crop&q=80" },
    { name: "Veg Biryani", description: "Fragrant basmati rice with mixed vegetables", price: 109, category: "Main Course", veg: 1, popular: 0, emoji: "🍚", rating: 4.3, image_url: "https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?w=400&h=300&fit=crop&q=80" },
    { name: "Chicken Biryani", description: "Hyderabadi dum biryani with tender chicken", price: 149, category: "Main Course", veg: 0, popular: 1, emoji: "🍛", rating: 4.9, image_url: "https://images.unsplash.com/photo-1589302168068-964664d93dc0?w=400&h=300&fit=crop&q=80" },
    { name: "Dal Makhani", description: "Slow-cooked black lentils with butter & cream", price: 99, category: "Main Course", veg: 1, popular: 0, emoji: "🥘", rating: 4.4, image_url: "https://images.unsplash.com/photo-1546833999-b9f581a1996d?w=400&h=300&fit=crop&q=80" },
    { name: "Chole Bhature", description: "Spicy chickpea curry with fluffy deep-fried bread", price: 89, category: "Main Course", veg: 1, popular: 1, emoji: "🫓", rating: 4.7, image_url: "https://images.unsplash.com/photo-1626132647523-66f5bf380027?w=400&h=300&fit=crop&q=80" },
    { name: "Mutton Rogan Josh", description: "Kashmiri slow-cooked lamb in aromatic gravy", price: 199, category: "Main Course", veg: 0, popular: 1, emoji: "🍖", rating: 4.8, image_url: "https://images.unsplash.com/photo-1545247181-516773cae754?w=400&h=300&fit=crop&q=80" },
    { name: "Palak Paneer", description: "Cottage cheese cubes in creamy spinach gravy", price: 119, category: "Main Course", veg: 1, popular: 0, emoji: "🥬", rating: 4.5, image_url: "https://images.unsplash.com/photo-1618449840665-9ed506d73a34?w=400&h=300&fit=crop&q=80" },
    { name: "Fish Curry", description: "Coastal-style fish curry with coconut & tamarind", price: 169, category: "Main Course", veg: 0, popular: 0, emoji: "🐠", rating: 4.5, image_url: "https://images.unsplash.com/photo-1588166524941-3bf61a9c41db?w=400&h=300&fit=crop&q=80" },
    { name: "Rajma Chawal", description: "Creamy kidney bean curry served with steamed rice", price: 89, category: "Main Course", veg: 1, popular: 1, emoji: "🍚", rating: 4.6, image_url: "https://images.unsplash.com/photo-1585937421612-70a008356fbe?w=400&h=300&fit=crop&q=80" },
    { name: "Egg Fried Rice", description: "Indo-Chinese style fried rice with scrambled eggs", price: 99, category: "Main Course", veg: 0, popular: 0, emoji: "🥚", rating: 4.3, image_url: "https://images.unsplash.com/photo-1603133872878-684f208fb84b?w=400&h=300&fit=crop&q=80" },
    { name: "Mushroom Masala", description: "Button mushrooms in thick onion-tomato gravy", price: 109, category: "Main Course", veg: 1, popular: 0, emoji: "🍄", rating: 4.4, image_url: "https://images.unsplash.com/photo-1504674900247-0877df9cc836?w=400&h=300&fit=crop&q=80" },
    { name: "Gulab Jamun", description: "Warm milk dumplings soaked in sugar syrup", price: 49, category: "Desserts", veg: 1, popular: 0, emoji: "🍮", rating: 4.6, image_url: "https://images.unsplash.com/photo-1666190094762-18a4d1dc23b1?w=400&h=300&fit=crop&q=80" },
    { name: "Chocolate Brownie", description: "Fudgy brownie with vanilla ice-cream", price: 79, category: "Desserts", veg: 1, popular: 1, emoji: "🍫", rating: 4.7, image_url: "https://images.unsplash.com/photo-1564355808539-22fda35bed7e?w=400&h=300&fit=crop&q=80" },
    { name: "Rasmalai", description: "Soft cottage cheese in saffron milk", price: 59, category: "Desserts", veg: 1, popular: 0, emoji: "🍥", rating: 4.5, image_url: "https://images.unsplash.com/photo-1645177628172-a94c1f96e6db?w=400&h=300&fit=crop&q=80" },
    { name: "Jalebi", description: "Crispy spiral sweets soaked in saffron syrup", price: 39, category: "Desserts", veg: 1, popular: 1, emoji: "🍩", rating: 4.5, image_url: "https://images.unsplash.com/photo-1666190076504-2e4ec3a1a0f1?w=400&h=300&fit=crop&q=80" },
    { name: "Kulfi", description: "Dense Indian ice-cream with pistachios & cardamom", price: 45, category: "Desserts", veg: 1, popular: 0, emoji: "🍦", rating: 4.6, image_url: "https://images.unsplash.com/photo-1488900128323-21503983a07e?w=400&h=300&fit=crop&q=80" },
    { name: "Cheesecake", description: "Creamy New York-style baked cheesecake", price: 99, category: "Desserts", veg: 1, popular: 1, emoji: "🍰", rating: 4.7, image_url: "https://images.unsplash.com/photo-1524351199432-d94fc3bfcdc8?w=400&h=300&fit=crop&q=80" },
    { name: "Mango Mousse", description: "Light & fluffy Alphonso mango mousse", price: 69, category: "Desserts", veg: 1, popular: 0, emoji: "🥭", rating: 4.4, image_url: "https://images.unsplash.com/photo-1541783245831-57d6fb0926d3?w=400&h=300&fit=crop&q=80" },
    { name: "Masala Chai", description: "Traditional spiced Indian tea", price: 15, category: "Beverages", veg: 1, popular: 0, emoji: "🍵", rating: 4.4, image_url: "https://images.unsplash.com/photo-1571934811356-5cc061b6211f?w=400&h=300&fit=crop&q=80" },
    { name: "Cold Coffee", description: "Chilled coffee blended with ice-cream", price: 59, category: "Beverages", veg: 1, popular: 1, emoji: "🥤", rating: 4.5, image_url: "https://images.unsplash.com/photo-1461023058943-07fcbe16d735?w=400&h=300&fit=crop&q=80" },
    { name: "Fresh Lime Soda", description: "Refreshing sweet & salty lime soda", price: 35, category: "Beverages", veg: 1, popular: 0, emoji: "🍋", rating: 4.2, image_url: "https://images.unsplash.com/photo-1513558161293-cdaf765ed2fd?w=400&h=300&fit=crop&q=80" },
    { name: "Mango Lassi", description: "Thick & creamy yogurt smoothie with Alphonso mango", price: 49, category: "Beverages", veg: 1, popular: 1, emoji: "🥭", rating: 4.7, image_url: "https://images.unsplash.com/photo-1527661591475-527312dd65f5?w=400&h=300&fit=crop&q=80" },
    { name: "Masala Buttermilk", description: "Spiced churned buttermilk with cumin & mint", price: 25, category: "Beverages", veg: 1, popular: 0, emoji: "🥛", rating: 4.3, image_url: "https://images.unsplash.com/photo-1572490122747-3968b75cc699?w=400&h=300&fit=crop&q=80" },
    { name: "Oreo Shake", description: "Rich chocolate milkshake blended with Oreo cookies", price: 69, category: "Beverages", veg: 1, popular: 1, emoji: "🥤", rating: 4.6, image_url: "https://images.unsplash.com/photo-1572490122747-3968b75cc699?w=400&h=300&fit=crop&q=80" },
    { name: "Filter Coffee", description: "Authentic South-Indian drip-brewed coffee with milk", price: 25, category: "Beverages", veg: 1, popular: 0, emoji: "☕", rating: 4.5, image_url: "https://images.unsplash.com/photo-1514432324607-a09d9b4aefda?w=400&h=300&fit=crop&q=80" },
    { name: "Family Feast Combo", description: "2 Biryani + 2 Starters + Dessert (serves 4)", price: 399, category: "Combos", veg: 0, popular: 1, emoji: "🍱", rating: 4.8, image_url: "https://images.unsplash.com/photo-1555939594-58d7cb561ad1?w=400&h=300&fit=crop&q=80" },
    { name: "Veg Thali", description: "Roti, sabzi, dal, rice, salad & sweet", price: 129, category: "Combos", veg: 1, popular: 0, emoji: "🥗", rating: 4.4, image_url: "https://images.unsplash.com/photo-1585937421612-70a008356fbe?w=400&h=300&fit=crop&q=80" },
    { name: "Date Night Combo", description: "2 Main Course + 2 Drinks + 1 Dessert (serves 2)", price: 299, category: "Combos", veg: 0, popular: 1, emoji: "❤️", rating: 4.7, image_url: "https://images.unsplash.com/photo-1414235077428-338989a2e8c0?w=400&h=300&fit=crop&q=80" },
    { name: "Student Meal", description: "1 Biryani + 1 Cold Drink + 1 Gulab Jamun — budget friendly!", price: 99, category: "Combos", veg: 0, popular: 1, emoji: "🎓", rating: 4.5, image_url: "https://images.unsplash.com/photo-1512058564366-18510be2db19?w=400&h=300&fit=crop&q=80" },
    { name: "Breakfast Box", description: "Chole Bhature + Lassi + Jalebi — perfect morning combo", price: 119, category: "Combos", veg: 1, popular: 1, emoji: "🌅", rating: 4.6, image_url: "https://images.unsplash.com/photo-1504754524776-8f4f37790ca0?w=400&h=300&fit=crop&q=80" },
    { name: "Party Pack", description: "4 Starters + 3 Main Course + 2 Desserts (serves 6-8)", price: 499, category: "Combos", veg: 0, popular: 1, emoji: "🎉", rating: 4.9, image_url: "https://images.unsplash.com/photo-1555939594-58d7cb561ad1?w=400&h=300&fit=crop&q=80" },
    { name: "South Indian Combo", description: "Dosa + Sambar + Chutney + Filter Coffee", price: 99, category: "Combos", veg: 1, popular: 0, emoji: "🫓", rating: 4.5, image_url: "https://images.unsplash.com/photo-1630383249896-424e482df921?w=400&h=300&fit=crop&q=80" },
    { name: "Mughlai Feast", description: "Biryani + Butter Chicken + Naan + Raita (serves 2)", price: 249, category: "Combos", veg: 0, popular: 1, emoji: "👑", rating: 4.8, image_url: "https://images.unsplash.com/photo-1585937421612-70a008356fbe?w=400&h=300&fit=crop&q=80" },
    { name: "Healthy Bowl", description: "Quinoa + Grilled Veggies + Hummus + Fresh Juice", price: 149, category: "Combos", veg: 1, popular: 0, emoji: "🥗", rating: 4.4, image_url: "https://images.unsplash.com/photo-1512621776951-a57141f2eefd?w=400&h=300&fit=crop&q=80" },
    { name: "Weekend Brunch", description: "Pancakes + Eggs + Sausages + Orange Juice (serves 2)", price: 199, category: "Combos", veg: 0, popular: 0, emoji: "🥞", rating: 4.6, image_url: "https://images.unsplash.com/photo-1533089860892-a7c6f0a88666?w=400&h=300&fit=crop&q=80" },
    { name: "Midnight Munchies", description: "Loaded Fries + Burger + Shake — late night special", price: 149, category: "Combos", veg: 0, popular: 1, emoji: "🌙", rating: 4.5, image_url: "https://images.unsplash.com/photo-1550547660-d9450f859349?w=400&h=300&fit=crop&q=80" },
    { name: "Veg Manchurian", description: "Crispy vegetable balls tossed in soy & garlic sauce", price: 89, category: "Starters", veg: 1, popular: 1, emoji: "🥦", rating: 4.6, image_url: "https://images.unsplash.com/photo-1585937421612-70a008356fbe?w=400&h=300&fit=crop&q=80" },
    { name: "Crispy Corn", description: "Fried sweet corn kernels tossed with spices & herbs", price: 79, category: "Starters", veg: 1, popular: 0, emoji: "🌽", rating: 4.4, image_url: "https://images.unsplash.com/photo-1606525437817-0bed93344a3f?w=400&h=300&fit=crop&q=80" },
    { name: "Aloo Gobi", description: "Classic potato & cauliflower dry sabzi with parathas", price: 109, category: "Main Course", veg: 1, popular: 0, emoji: "🍲", rating: 4.5, image_url: "https://images.unsplash.com/photo-1546833999-b9f581a1996d?w=400&h=300&fit=crop&q=80" },
    { name: "Matar Paneer", description: "Peas & cottage cheese in thick tomato gravy", price: 129, category: "Main Course", veg: 1, popular: 1, emoji: "🥘", rating: 4.7, image_url: "https://images.unsplash.com/photo-1631452180519-c014fe946bc7?w=400&h=300&fit=crop&q=80" },
    { name: "Kadai Paneer", description: "Spicy cottage cheese cooked with bell peppers & onions", price: 139, category: "Main Course", veg: 1, popular: 1, emoji: "🥘", rating: 4.8, image_url: "https://images.unsplash.com/photo-1618449840665-9ed506d73a34?w=400&h=300&fit=crop&q=80" },
    { name: "Dal Tadka", description: "Yellow lentils tempered with garlic, cumin, & ghee", price: 89, category: "Main Course", veg: 1, popular: 1, emoji: "🍲", rating: 4.6, image_url: "https://images.unsplash.com/photo-1546833999-b9f581a1996d?w=400&h=300&fit=crop&q=80" },
    { name: "Veg Pulao", description: "Aromatic basmati rice cooked with fresh mixed vegetables", price: 99, category: "Main Course", veg: 1, popular: 0, emoji: "🍚", rating: 4.3, image_url: "https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?w=400&h=300&fit=crop&q=80" },
    { name: "Ultimate Veg Feast", description: "2 Starters + 2 Main Course + 4 Naan + Dessert", price: 299, category: "Combos", veg: 1, popular: 1, emoji: "🥗", rating: 4.9, image_url: "https://images.unsplash.com/photo-1555939594-58d7cb561ad1?w=400&h=300&fit=crop&q=80" }
  ];

  const insert = db.prepare(`
    INSERT INTO menu_items (name, description, price, category, veg, popular, emoji, rating, image_url)
    VALUES (@name, @description, @price, @category, @veg, @popular, @emoji, @rating, @image_url)
  `);

  const seedTransaction = db.transaction((items) => {
    for (const item of items) insert.run(item);
  });
  seedTransaction(seedMenu);
  console.log("✅ Seeded 16 menu items");
}

// Seed admin user
const adminExists = db.prepare("SELECT COUNT(*) as c FROM users WHERE role='admin'").get().c;
if (adminExists === 0) {
  const adminToken = uuidv4();
  db.prepare(`
    INSERT INTO users (name, email, phone, password, role, token)
    VALUES ('Admin', 'admin@bites.com', '9999999999', 'admin123', 'admin', ?)
  `).run(adminToken);
  console.log(`✅ Admin user created — email: admin@bites.com, password: admin123, token: ${adminToken}`);
}

// ────────────────────────────────────────────────────────
// EXPRESS APP
// ────────────────────────────────────────────────────────
const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

// Serve the frontend HTML
app.use(express.static(path.join(__dirname, "public")));

// ────────────────────────────────────────────────────────
// RAZORPAY CONFIGURATION
// ────────────────────────────────────────────────────────
const RAZORPAY_KEY_ID = process.env.RAZORPAY_KEY_ID || "";
const RAZORPAY_KEY_SECRET = process.env.RAZORPAY_KEY_SECRET || "";
const isRazorpayConfigured = !!(
  RAZORPAY_KEY_ID &&
  RAZORPAY_KEY_SECRET &&
  !RAZORPAY_KEY_ID.includes("your_key_id") &&
  !RAZORPAY_KEY_SECRET.includes("your_key_secret")
);

let razorpayClient = null;
if (isRazorpayConfigured) {
  try {
    razorpayClient = new Razorpay({
      key_id: RAZORPAY_KEY_ID,
      key_secret: RAZORPAY_KEY_SECRET,
    });
    console.log(`💳 Razorpay client ready — Key ID: ${RAZORPAY_KEY_ID.substring(0, 10)}...`);
  } catch (err) {
    console.warn("⚠️ Razorpay client initialization error:", err.message);
  }
} else {
  console.log("ℹ️ Razorpay running in sandbox / simulated mode (add keys in .env for live gateway)");
}

// ────────────────────────────────────────────────────────
// AUTH MIDDLEWARE
// ────────────────────────────────────────────────────────
function authenticate(req, res, next) {
  const token = req.headers.authorization?.replace("Bearer ", "");
  if (!token) return res.status(401).json({ error: "Authorization token required" });

  const user = db.prepare("SELECT * FROM users WHERE token = ?").get(token);
  if (!user) return res.status(401).json({ error: "Invalid token" });

  req.user = user;
  next();
}

function adminOnly(req, res, next) {
  if (req.user.role !== "admin") {
    return res.status(403).json({ error: "Admin access required" });
  }
  next();
}

// ════════════════════════════════════════════════════════
// AUTH ROUTES
// ════════════════════════════════════════════════════════

// Register
app.post("/api/auth/register", (req, res) => {
  const { name, email, phone, password } = req.body;

  if (!name || !email || !password) {
    return res.status(400).json({ error: "Name, email, and password are required" });
  }

  const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(email);
  if (existing) {
    return res.status(409).json({ error: "Email already registered" });
  }

  const token = uuidv4();
  const result = db.prepare(`
    INSERT INTO users (name, email, phone, password, token)
    VALUES (?, ?, ?, ?, ?)
  `).run(name, email, phone || null, password, token);

  res.status(201).json({
    message: "Registration successful",
    user: { id: result.lastInsertRowid, name, email, phone },
    token,
  });
});

// Login
app.post("/api/auth/login", (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ error: "Email and password are required" });
  }

  const user = db.prepare("SELECT * FROM users WHERE email = ? AND password = ?").get(email, password);
  if (!user) {
    return res.status(401).json({ error: "Invalid email or password" });
  }

  // Generate fresh token on login
  const token = uuidv4();
  db.prepare("UPDATE users SET token = ? WHERE id = ?").run(token, user.id);

  res.json({
    message: "Login successful",
    user: { id: user.id, name: user.name, email: user.email, phone: user.phone, role: user.role },
    token,
  });
});

// Get current user profile
app.get("/api/auth/me", authenticate, (req, res) => {
  const { id, name, email, phone, role, created_at } = req.user;
  res.json({ user: { id, name, email, phone, role, created_at } });
});

// ════════════════════════════════════════════════════════
// MENU ROUTES
// ════════════════════════════════════════════════════════

// GET /api/menu — Browse menu with filters
app.get("/api/menu", (req, res) => {
  const { cat, veg, search, popular } = req.query;

  let sql = "SELECT * FROM menu_items WHERE available = 1";
  const params = [];

  if (cat && cat !== "All") {
    sql += " AND category = ?";
    params.push(cat);
  }
  if (veg === "true" || veg === "1") {
    sql += " AND veg = 1";
  }
  if (search) {
    sql += " AND (name LIKE ? OR description LIKE ?)";
    params.push(`%${search}%`, `%${search}%`);
  }
  if (popular === "true" || popular === "1") {
    sql += " AND popular = 1";
  }

  sql += " ORDER BY popular DESC, rating DESC";

  const items = db.prepare(sql).all(...params);
  res.json({
    count: items.length,
    categories: ["All", "Starters", "Main Course", "Desserts", "Beverages", "Combos"],
    items,
  });
});

// GET /api/menu/:id — Get single item
app.get("/api/menu/:id", (req, res) => {
  const item = db.prepare("SELECT * FROM menu_items WHERE id = ?").get(req.params.id);
  if (!item) return res.status(404).json({ error: "Menu item not found" });
  res.json(item);
});

// POST /api/menu — Admin: add item
app.post("/api/menu", authenticate, adminOnly, (req, res) => {
  const { name, description, price, category, veg, popular, emoji, image_url, rating } = req.body;

  if (!name || !price || !category) {
    return res.status(400).json({ error: "Name, price, and category are required" });
  }

  const result = db.prepare(`
    INSERT INTO menu_items (name, description, price, category, veg, popular, emoji, image_url, rating)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(name, description || "", price, category, veg ? 1 : 0, popular ? 1 : 0, emoji || "🍽️", image_url || null, rating || 4.0);

  const newItem = db.prepare("SELECT * FROM menu_items WHERE id = ?").get(result.lastInsertRowid);
  res.status(201).json({ message: "Menu item created", item: newItem });
});

// PUT /api/menu/:id — Admin: update item
app.put("/api/menu/:id", authenticate, adminOnly, (req, res) => {
  const existing = db.prepare("SELECT * FROM menu_items WHERE id = ?").get(req.params.id);
  if (!existing) return res.status(404).json({ error: "Menu item not found" });

  const { name, description, price, category, veg, popular, emoji, image_url, rating, available } = req.body;

  db.prepare(`
    UPDATE menu_items SET
      name = COALESCE(?, name),
      description = COALESCE(?, description),
      price = COALESCE(?, price),
      category = COALESCE(?, category),
      veg = COALESCE(?, veg),
      popular = COALESCE(?, popular),
      emoji = COALESCE(?, emoji),
      image_url = COALESCE(?, image_url),
      rating = COALESCE(?, rating),
      available = COALESCE(?, available)
    WHERE id = ?
  `).run(
    name ?? null, description ?? null, price ?? null, category ?? null,
    veg !== undefined ? (veg ? 1 : 0) : null,
    popular !== undefined ? (popular ? 1 : 0) : null,
    emoji ?? null, image_url ?? null, rating ?? null,
    available !== undefined ? (available ? 1 : 0) : null,
    req.params.id
  );

  const updated = db.prepare("SELECT * FROM menu_items WHERE id = ?").get(req.params.id);
  res.json({ message: "Menu item updated", item: updated });
});

// DELETE /api/menu/:id — Admin: delete item
app.delete("/api/menu/:id", authenticate, adminOnly, (req, res) => {
  const existing = db.prepare("SELECT * FROM menu_items WHERE id = ?").get(req.params.id);
  if (!existing) return res.status(404).json({ error: "Menu item not found" });

  db.prepare("DELETE FROM menu_items WHERE id = ?").run(req.params.id);
  res.json({ message: "Menu item deleted" });
});

// ════════════════════════════════════════════════════════
// CART ROUTES
// ════════════════════════════════════════════════════════

// GET /api/cart — Get user's cart
app.get("/api/cart", authenticate, (req, res) => {
  const items = db.prepare(`
    SELECT c.id as cart_id, c.quantity, m.*
    FROM cart c
    JOIN menu_items m ON c.item_id = m.id
    WHERE c.user_id = ?
  `).all(req.user.id);

  let subtotal = 0;
  items.forEach((i) => (subtotal += i.price * i.quantity));
  const gst = Math.round(subtotal * 0.05);
  const delivery = subtotal === 0 ? 0 : subtotal >= 499 ? 0 : 30;
  const total = subtotal + gst + delivery;
  const count = items.reduce((sum, i) => sum + i.quantity, 0);

  res.json({
    items,
    summary: { subtotal, gst, delivery, total, count },
  });
});

// POST /api/cart — Add item to cart
app.post("/api/cart", authenticate, (req, res) => {
  const { item_id, quantity } = req.body;
  const qty = quantity || 1;

  if (!item_id) return res.status(400).json({ error: "item_id is required" });

  const menuItem = db.prepare("SELECT * FROM menu_items WHERE id = ? AND available = 1").get(item_id);
  if (!menuItem) return res.status(404).json({ error: "Menu item not found or unavailable" });

  // Upsert: if already in cart, add to quantity
  const existing = db.prepare("SELECT * FROM cart WHERE user_id = ? AND item_id = ?").get(req.user.id, item_id);
  if (existing) {
    db.prepare("UPDATE cart SET quantity = quantity + ? WHERE id = ?").run(qty, existing.id);
  } else {
    db.prepare("INSERT INTO cart (user_id, item_id, quantity) VALUES (?, ?, ?)").run(req.user.id, item_id, qty);
  }

  res.json({ message: `${menuItem.name} added to cart` });
});

// PUT /api/cart/:itemId — Update quantity
app.put("/api/cart/:itemId", authenticate, (req, res) => {
  const { quantity } = req.body;

  if (quantity === undefined) return res.status(400).json({ error: "quantity is required" });

  if (quantity <= 0) {
    db.prepare("DELETE FROM cart WHERE user_id = ? AND item_id = ?").run(req.user.id, req.params.itemId);
    return res.json({ message: "Item removed from cart" });
  }

  const existing = db.prepare("SELECT * FROM cart WHERE user_id = ? AND item_id = ?").get(req.user.id, req.params.itemId);
  if (!existing) return res.status(404).json({ error: "Item not in cart" });

  db.prepare("UPDATE cart SET quantity = ? WHERE id = ?").run(quantity, existing.id);
  res.json({ message: "Cart updated" });
});

// DELETE /api/cart/:itemId — Remove item from cart
app.delete("/api/cart/:itemId", authenticate, (req, res) => {
  db.prepare("DELETE FROM cart WHERE user_id = ? AND item_id = ?").run(req.user.id, req.params.itemId);
  res.json({ message: "Item removed from cart" });
});

// DELETE /api/cart — Clear entire cart
app.delete("/api/cart", authenticate, (req, res) => {
  db.prepare("DELETE FROM cart WHERE user_id = ?").run(req.user.id);
  res.json({ message: "Cart cleared" });
});

// ════════════════════════════════════════════════════════
// ORDER ROUTES
// ════════════════════════════════════════════════════════
const PARTNERS = [
  { name: "Rahul Kumar", initial: "R" },
  { name: "Priya Sharma", initial: "P" },
  { name: "Amit Verma", initial: "A" },
  { name: "Sneha Iyer", initial: "S" },
];
const STAGES = ["Order Placed", "Preparing", "Out for Delivery", "Delivered"];

// POST /api/orders — Place order
app.post("/api/orders", authenticate, (req, res) => {
  const { address, phone, payment_method, scheduled_for } = req.body;

  if (!address) return res.status(400).json({ error: "Delivery address is required" });
  if (!phone || !/^\d{10}$/.test(phone)) return res.status(400).json({ error: "Valid 10-digit phone required" });

  // Get cart items
  const cartItems = db.prepare(`
    SELECT c.quantity, m.*
    FROM cart c
    JOIN menu_items m ON c.item_id = m.id
    WHERE c.user_id = ?
  `).all(req.user.id);

  if (cartItems.length === 0) {
    return res.status(400).json({ error: "Cart is empty" });
  }

  // Calculate totals
  let subtotal = 0;
  cartItems.forEach((i) => (subtotal += i.price * i.quantity));
  const gst = Math.round(subtotal * 0.05);
  const delivery = subtotal >= 499 ? 0 : 30;
  const total = subtotal + gst + delivery;

  // Generate order
  const orderId = "BT" + Date.now().toString().slice(-8);
  const partner = PARTNERS[Math.floor(Math.random() * PARTNERS.length)];
  const eta = 25 + Math.floor(Math.random() * 15);

  // Insert order
  const paymentStatus = payment_method === "COD" ? "cash_on_delivery" : "paid";
  const placeOrder = db.transaction(() => {
    db.prepare(`
      INSERT INTO orders (id, user_id, total, subtotal, gst, delivery_fee, address, phone, payment_method, payment_status, partner_name, partner_initial, eta_minutes, scheduled_for)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(orderId, req.user.id, total, subtotal, gst, delivery, address, phone, payment_method || "UPI", paymentStatus, partner.name, partner.initial, eta, scheduled_for || null);

    // Insert order items
    const insertItem = db.prepare(`
      INSERT INTO order_items (order_id, item_id, name, price, quantity, image_url)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    for (const item of cartItems) {
      insertItem.run(orderId, item.id, item.name, item.price, item.quantity, item.image_url);
    }

    // Clear cart
    db.prepare("DELETE FROM cart WHERE user_id = ?").run(req.user.id);
  });

  placeOrder();

  const order = db.prepare("SELECT * FROM orders WHERE id = ?").get(orderId);
  const items = db.prepare("SELECT * FROM order_items WHERE order_id = ?").all(orderId);

  res.status(201).json({
    message: scheduled_for ? "Order scheduled successfully" : "Order placed successfully",
    order: { ...order, items },
  });
});

// ════════════════════════════════════════════════════════
// RAZORPAY PAYMENT ENDPOINTS
// ════════════════════════════════════════════════════════

// GET /api/payments/config — Public payment configuration (safe Key ID, currency, status)
app.get("/api/payments/config", (req, res) => {
  res.json({
    key_id: RAZORPAY_KEY_ID || "rzp_test_placeholder",
    is_configured: isRazorpayConfigured,
    currency: "INR",
  });
});

// POST /api/payments/create-order — Initialize Razorpay order & draft database order
app.post("/api/payments/create-order", authenticate, async (req, res) => {
  try {
    const { address, phone, payment_method, scheduled_for } = req.body;

    if (!address) return res.status(400).json({ error: "Delivery address is required" });
    if (!phone || !/^\d{10}$/.test(phone)) return res.status(400).json({ error: "Valid 10-digit phone required" });

    // Get cart items
    const cartItems = db.prepare(`
      SELECT c.quantity, m.*
      FROM cart c
      JOIN menu_items m ON c.item_id = m.id
      WHERE c.user_id = ?
    `).all(req.user.id);

    if (cartItems.length === 0) {
      return res.status(400).json({ error: "Cart is empty" });
    }

    // Calculate totals
    let subtotal = 0;
    cartItems.forEach((i) => (subtotal += i.price * i.quantity));
    const gst = Math.round(subtotal * 0.05);
    const delivery = subtotal >= 499 ? 0 : 30;
    const total = subtotal + gst + delivery;
    const amountInPaise = Math.round(total * 100);

    // Generate internal order ID
    const orderId = "BT" + Date.now().toString().slice(-8);
    const partner = PARTNERS[Math.floor(Math.random() * PARTNERS.length)];
    const eta = 25 + Math.floor(Math.random() * 15);

    let razorpayOrderId = "order_mock_" + Date.now().toString(36);

    // If Razorpay is configured, call official API
    if (isRazorpayConfigured && razorpayClient) {
      try {
        const rzpOrder = await razorpayClient.orders.create({
          amount: amountInPaise,
          currency: "INR",
          receipt: orderId,
          notes: {
            order_id: orderId,
            user_id: String(req.user.id),
            phone: phone,
          },
        });
        razorpayOrderId = rzpOrder.id;
      } catch (err) {
        console.error("Razorpay order creation error:", err);
        return res.status(502).json({
          error: "Failed to initialize payment gateway: " + (err.error?.description || err.message),
        });
      }
    }

    // Insert order in 'pending' status without clearing cart yet (cart is cleared on payment verification)
    const createPendingOrder = db.transaction(() => {
      db.prepare(`
        INSERT INTO orders (id, user_id, total, subtotal, gst, delivery_fee, address, phone, payment_method, payment_status, razorpay_order_id, partner_name, partner_initial, eta_minutes, scheduled_for, status, stage)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?, 'Payment Pending', 0)
      `).run(orderId, req.user.id, total, subtotal, gst, delivery, address, phone, payment_method || "Razorpay", razorpayOrderId, partner.name, partner.initial, eta, scheduled_for || null);

      const insertItem = db.prepare(`
        INSERT INTO order_items (order_id, item_id, name, price, quantity, image_url)
        VALUES (?, ?, ?, ?, ?, ?)
      `);
      for (const item of cartItems) {
        insertItem.run(orderId, item.id, item.name, item.price, item.quantity, item.image_url);
      }
    });

    createPendingOrder();

    res.status(201).json({
      success: true,
      order_id: orderId,
      razorpay_order_id: razorpayOrderId,
      amount: amountInPaise,
      currency: "INR",
      key_id: RAZORPAY_KEY_ID || "rzp_test_placeholder",
      is_mock: !isRazorpayConfigured,
      total: total,
    });
  } catch (err) {
    console.error("Payment order creation error:", err);
    res.status(500).json({ error: "Server error creating payment order: " + err.message });
  }
});

// POST /api/payments/verify — Verify Razorpay signature and finalize order
app.post("/api/payments/verify", authenticate, (req, res) => {
  try {
    const { order_id, razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;

    if (!order_id || !razorpay_order_id || !razorpay_payment_id) {
      return res.status(400).json({ error: "Missing required payment verification details" });
    }

    const order = db.prepare("SELECT * FROM orders WHERE id = ? AND user_id = ?").get(order_id, req.user.id);
    if (!order) {
      return res.status(404).json({ error: "Order not found" });
    }

    let isValid = false;
    if (!isRazorpayConfigured) {
      // Mock / sandbox mode (safe testing without live keys)
      isValid = true;
    } else {
      try {
        const generatedSignature = crypto
          .createHmac("sha256", RAZORPAY_KEY_SECRET)
          .update(`${razorpay_order_id}|${razorpay_payment_id}`)
          .digest("hex");
        isValid = generatedSignature === razorpay_signature;
      } catch (err) {
        console.error("Signature verification exception:", err);
        isValid = false;
      }
    }

    if (!isValid) {
      db.prepare("UPDATE orders SET payment_status = 'failed', status = 'Payment Failed', updated_at = datetime('now') WHERE id = ?").run(order_id);
      return res.status(400).json({ error: "Payment verification failed: Invalid signature" });
    }

    // Finalize order & clear cart
    const finalizeOrder = db.transaction(() => {
      db.prepare(`
        UPDATE orders
        SET payment_status = 'paid',
            status = 'Order Placed',
            razorpay_payment_id = ?,
            razorpay_signature = ?,
            updated_at = datetime('now')
        WHERE id = ?
      `).run(razorpay_payment_id, razorpay_signature || "verified", order_id);

      db.prepare("DELETE FROM cart WHERE user_id = ?").run(req.user.id);
    });

    finalizeOrder();

    const updatedOrder = db.prepare("SELECT * FROM orders WHERE id = ?").get(order_id);
    const items = db.prepare("SELECT * FROM order_items WHERE order_id = ?").all(order_id);

    res.json({
      success: true,
      message: "Payment verified and order placed successfully!",
      order: { ...updatedOrder, items },
    });
  } catch (err) {
    console.error("Payment verification error:", err);
    res.status(500).json({ error: "Server error verifying payment: " + err.message });
  }
});

// GET /api/orders — Order history (all orders for admin, user orders for customer)
app.get("/api/orders", authenticate, (req, res) => {
  const isAdmin = req.user.role === "admin";
  const orders = isAdmin
    ? db.prepare(`
        SELECT o.*, u.name as user_name, u.email as user_email, u.phone as user_phone
        FROM orders o
        LEFT JOIN users u ON o.user_id = u.id
        ORDER BY o.placed_at DESC
      `).all()
    : db.prepare(`
        SELECT * FROM orders WHERE user_id = ? ORDER BY placed_at DESC
      `).all(req.user.id);

  const ordersWithItems = orders.map((o) => {
    const items = db.prepare("SELECT * FROM order_items WHERE order_id = ?").all(o.id);
    return { ...o, items };
  });

  res.json({ orders: ordersWithItems });
});

// GET /api/orders/:id — Single order
app.get("/api/orders/:id", authenticate, (req, res) => {
  const isAdmin = req.user.role === "admin";
  const order = isAdmin
    ? db.prepare(`
        SELECT o.*, u.name as user_name, u.email as user_email, u.phone as user_phone
        FROM orders o
        LEFT JOIN users u ON o.user_id = u.id
        WHERE o.id = ?
      `).get(req.params.id)
    : db.prepare("SELECT * FROM orders WHERE id = ? AND user_id = ?").get(req.params.id, req.user.id);

  if (!order) return res.status(404).json({ error: "Order not found" });

  const items = db.prepare("SELECT * FROM order_items WHERE order_id = ?").all(order.id);
  res.json({ order: { ...order, items } });
});

// GET /api/orders/:id/track — Track order
app.get("/api/orders/:id/track", authenticate, (req, res) => {
  const isAdmin = req.user.role === "admin";
  const order = isAdmin
    ? db.prepare("SELECT * FROM orders WHERE id = ?").get(req.params.id)
    : db.prepare("SELECT * FROM orders WHERE id = ? AND user_id = ?").get(req.params.id, req.user.id);

  if (!order) return res.status(404).json({ error: "Order not found" });

  // Simulate stage progression based on time elapsed
  if (!order.cancelled && order.stage < 3) {
    const safeDate = (order.placed_at || "").replace(" ", "T") + (order.placed_at && !order.placed_at.endsWith("Z") ? "Z" : "");
    const placedTime = new Date(safeDate).getTime();
    const elapsed = isNaN(placedTime) ? 0 : Math.max(0, (Date.now() - placedTime) / 1000); // seconds

    let newStage = 0;
    if (elapsed > 180) newStage = 3;      // 3+ min → Delivered
    else if (elapsed > 120) newStage = 2;  // 2+ min → Out for Delivery
    else if (elapsed > 60) newStage = 1;   // 1+ min → Preparing

    if (newStage > order.stage) {
      const newEta = Math.max(0, order.eta_minutes - newStage * 8);
      db.prepare(`
        UPDATE orders SET stage = ?, status = ?, eta_minutes = ?, updated_at = datetime('now')
        WHERE id = ?
      `).run(newStage, STAGES[newStage], newEta, order.id);

      order.stage = newStage;
      order.status = STAGES[newStage];
      order.eta_minutes = newEta;
    }
  }

  res.json({
    order_id: order.id,
    status: order.status,
    stage: order.stage,
    stages: STAGES,
    eta_minutes: order.eta_minutes,
    partner: { name: order.partner_name, initial: order.partner_initial },
    address: order.address,
    cancelled: !!order.cancelled,
    scheduled_for: order.scheduled_for,
  });
});

// PUT /api/orders/:id/status — Admin: update order stage / status
app.put("/api/orders/:id/status", authenticate, adminOnly, (req, res) => {
  const { stage, status } = req.body;
  const order = db.prepare("SELECT * FROM orders WHERE id = ?").get(req.params.id);
  if (!order) return res.status(404).json({ error: "Order not found" });

  const newStage = stage !== undefined ? Number(stage) : (order.stage < 3 ? order.stage + 1 : 3);
  const newStatus = status || STAGES[newStage] || "Order Placed";
  const newEta = Math.max(0, order.eta_minutes - (newStage - order.stage) * 8);

  db.prepare(`
    UPDATE orders SET stage = ?, status = ?, eta_minutes = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(newStage, newStatus, newEta, order.id);

  res.json({ message: "Order status updated", order_id: order.id, stage: newStage, status: newStatus });
});

// PUT /api/orders/:id/cancel — Cancel order
app.put("/api/orders/:id/cancel", authenticate, (req, res) => {
  const order = db.prepare("SELECT * FROM orders WHERE id = ? AND user_id = ?").get(req.params.id, req.user.id);
  if (!order) return res.status(404).json({ error: "Order not found" });
  if (order.cancelled) return res.status(400).json({ error: "Order is already cancelled" });
  if (order.stage >= 3) return res.status(400).json({ error: "Delivered orders cannot be cancelled" });

  db.prepare(`
    UPDATE orders SET cancelled = 1, status = 'Cancelled', updated_at = datetime('now')
    WHERE id = ?
  `).run(order.id);

  res.json({ message: "Order cancelled & refund initiated (mock)", order_id: order.id });
});

// PUT /api/orders/:id/reschedule — Reschedule order
app.put("/api/orders/:id/reschedule", authenticate, (req, res) => {
  const { address, phone, scheduled_for } = req.body;

  const order = db.prepare("SELECT * FROM orders WHERE id = ? AND user_id = ?").get(req.params.id, req.user.id);
  if (!order) return res.status(404).json({ error: "Order not found" });
  if (order.cancelled) return res.status(400).json({ error: "Cancelled orders cannot be rescheduled" });
  if (order.stage >= 2) return res.status(400).json({ error: "Order is already out for delivery" });

  const updates = [];
  const params = [];

  if (address) { updates.push("address = ?"); params.push(address); }
  if (phone) {
    if (!/^\d{10}$/.test(phone)) return res.status(400).json({ error: "Valid 10-digit phone required" });
    updates.push("phone = ?"); params.push(phone);
  }
  if (scheduled_for) { updates.push("scheduled_for = ?"); params.push(scheduled_for); }

  if (updates.length === 0) return res.status(400).json({ error: "Nothing to update" });

  updates.push("updated_at = datetime('now')");
  params.push(order.id);

  db.prepare(`UPDATE orders SET ${updates.join(", ")} WHERE id = ?`).run(...params);

  const updated = db.prepare("SELECT * FROM orders WHERE id = ?").get(order.id);
  res.json({ message: "Order rescheduled", order: updated });
});

// ════════════════════════════════════════════════════════
// STATS ENDPOINT (for dashboard)
// ════════════════════════════════════════════════════════
app.get("/api/stats", authenticate, adminOnly, (req, res) => {
  const totalOrders = db.prepare("SELECT COUNT(*) as c FROM orders").get().c;
  const totalRevenue = db.prepare("SELECT COALESCE(SUM(total), 0) as r FROM orders WHERE cancelled = 0").get().r;
  const totalUsers = db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'customer'").get().c;
  const totalMenuItems = db.prepare("SELECT COUNT(*) as c FROM menu_items").get().c;
  const activeOrders = db.prepare("SELECT COUNT(*) as c FROM orders WHERE stage < 3 AND cancelled = 0").get().c;

  const topItems = db.prepare(`
    SELECT oi.name, SUM(oi.quantity) as total_ordered, SUM(oi.price * oi.quantity) as revenue
    FROM order_items oi
    JOIN orders o ON oi.order_id = o.id
    WHERE o.cancelled = 0
    GROUP BY oi.item_id
    ORDER BY total_ordered DESC
    LIMIT 5
  `).all();

  res.json({
    total_orders: totalOrders,
    total_revenue: totalRevenue,
    total_users: totalUsers,
    total_menu_items: totalMenuItems,
    active_orders: activeOrders,
    top_items: topItems,
  });
});

// ════════════════════════════════════════════════════════
// HEALTH CHECK
// ════════════════════════════════════════════════════════
app.get("/api/health", (req, res) => {
  res.json({
    status: "healthy",
    service: "Bites Food Ordering API",
    version: "1.0.0",
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
  });
});

// ════════════════════════════════════════════════════════
// START SERVER
// ════════════════════════════════════════════════════════
app.listen(PORT, () => {
  console.log(`
  ╔══════════════════════════════════════════════════╗
  ║    🍔  Bites — Food Ordering Backend API  🍔     ║
  ╠══════════════════════════════════════════════════╣
  ║                                                  ║
  ║   Server running on:  http://localhost:${PORT}       ║
  ║   API base:           http://localhost:${PORT}/api   ║
  ║   Health:             http://localhost:${PORT}/api/health ║
  ║   Payments:           Razorpay ${isRazorpayConfigured ? "Active (" + RAZORPAY_KEY_ID.substring(0, 10) + "...)" : "Sandbox / Mock Mode"} ║
  ║                                                  ║
  ║   Database:           bites.db (SQLite)          ║
  ║   Menu items:         ${db.prepare("SELECT COUNT(*) as c FROM menu_items").get().c} seeded                   ║
  ║                                                  ║
  ╚══════════════════════════════════════════════════╝
  `);
});

// Graceful shutdown
process.on("SIGINT", () => {
  db.close();
  console.log("\n👋 Database closed. Server stopped.");
  process.exit(0);
});
