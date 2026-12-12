# 🍔 Bites — Food Ordering Platform Backend

**Node.js + Express + SQLite REST API**
Mini-project for AI & Computer Science Engineering course.

---

## 🚀 Quick Start

```bash
cd food-ordering-backend
npm install
npm start
```

Server runs on **http://localhost:3000**

---

## 📁 Project Structure

```
food-ordering-backend/
├── server.js        # Main Express server with all routes
├── package.json     # Dependencies
├── bites.db         # SQLite database (auto-created)
├── public/          # Frontend files (optional)
└── README.md        # This file
```

---

## 🗄️ Database Schema (SQLite)

| Table         | Description                      |
|---------------|----------------------------------|
| `users`       | User accounts (customer & admin) |
| `menu_items`  | Food items with price, image, category |
| `cart`        | Per-user cart items              |
| `orders`      | Order records with tracking      |
| `order_items` | Items within each order          |

---

## 🔑 Default Admin Credentials

- **Email:** `admin@bites.com`
- **Password:** `admin123`
- Token is printed in console on first run

---

## 📡 API Endpoints

### 🔐 Authentication

| Method | Endpoint            | Body                              | Auth | Description       |
|--------|---------------------|-----------------------------------|------|-------------------|
| POST   | `/api/auth/register` | `{name, email, password, phone?}` | ❌   | Register new user |
| POST   | `/api/auth/login`    | `{email, password}`               | ❌   | Login & get token |
| GET    | `/api/auth/me`       | —                                 | ✅   | Get profile       |

### 🍽️ Menu

| Method | Endpoint        | Query/Body                              | Auth   | Description        |
|--------|-----------------|-----------------------------------------|--------|--------------------|
| GET    | `/api/menu`     | `?cat=Starters&veg=true&search=paneer&popular=true` | ❌ | Browse menu  |
| GET    | `/api/menu/:id` | —                                       | ❌     | Get single item    |
| POST   | `/api/menu`     | `{name, price, category, ...}`          | 🔒Admin | Add menu item     |
| PUT    | `/api/menu/:id` | `{name?, price?, available?, ...}`      | 🔒Admin | Update item       |
| DELETE | `/api/menu/:id` | —                                       | 🔒Admin | Delete item       |

### 🛒 Cart

| Method | Endpoint            | Body               | Auth | Description        |
|--------|---------------------|---------------------|------|--------------------|
| GET    | `/api/cart`          | —                   | ✅   | View cart          |
| POST   | `/api/cart`          | `{item_id, quantity?}` | ✅ | Add to cart       |
| PUT    | `/api/cart/:itemId`  | `{quantity}`        | ✅   | Update quantity    |
| DELETE | `/api/cart/:itemId`  | —                   | ✅   | Remove item        |
| DELETE | `/api/cart`          | —                   | ✅   | Clear cart         |

### 📦 Orders

| Method | Endpoint                     | Body                                    | Auth | Description       |
|--------|------------------------------|-----------------------------------------|------|-------------------|
| POST   | `/api/orders`                | `{address, phone, payment_method?, scheduled_for?}` | ✅ | Place order |
| GET    | `/api/orders`                | —                                       | ✅   | Order history     |
| GET    | `/api/orders/:id`            | —                                       | ✅   | Single order      |
| GET    | `/api/orders/:id/track`      | —                                       | ✅   | Track order       |
| PUT    | `/api/orders/:id/cancel`     | —                                       | ✅   | Cancel order      |
| PUT    | `/api/orders/:id/reschedule` | `{address?, phone?, scheduled_for?}`    | ✅   | Reschedule order  |

### 💳 Payments (Razorpay)

| Method | Endpoint                 | Body                                                | Auth | Description                    |
|--------|--------------------------|-----------------------------------------------------|------|--------------------------------|
| GET    | `/api/payments/config`   | —                                                   | ❌   | Get Razorpay Key ID & status   |
| POST   | `/api/payments/create-order` | `{address, phone, payment_method?, scheduled_for?}` | ✅   | Create Razorpay order & draft  |
| POST   | `/api/payments/verify`   | `{order_id, razorpay_order_id, razorpay_payment_id, razorpay_signature}` | ✅ | Verify signature & confirm order |

### 📊 Admin

| Method | Endpoint      | Auth    | Description         |
|--------|---------------|---------|---------------------|
| GET    | `/api/stats`  | 🔒Admin | Dashboard stats     |
| GET    | `/api/health` | ❌      | Server health check |

---

## 📝 Example API Calls (cURL)

### Register
```bash
curl -X POST http://localhost:3000/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"name":"John", "email":"john@test.com", "password":"123456", "phone":"9876543210"}'
```

### Login
```bash
curl -X POST http://localhost:3000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"john@test.com", "password":"123456"}'
```

### Browse Menu
```bash
curl http://localhost:3000/api/menu
curl "http://localhost:3000/api/menu?cat=Starters&veg=true"
curl "http://localhost:3000/api/menu?search=biryani"
```

### Add to Cart
```bash
curl -X POST http://localhost:3000/api/cart \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -d '{"item_id": 7, "quantity": 2}'
```

### Place Order
```bash
curl -X POST http://localhost:3000/api/orders \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -d '{"address":"123 Main St, Mumbai", "phone":"9876543210", "payment_method":"UPI"}'
```

### Track Order
```bash
curl http://localhost:3000/api/orders/BT12345678/track \
  -H "Authorization: Bearer YOUR_TOKEN"
```

---

## ⚙️ Tech Stack

- **Runtime:** Node.js
- **Framework:** Express.js
- **Database:** SQLite (via better-sqlite3)
- **Auth:** Token-based (UUID)
- **CORS:** Enabled for frontend integration

---

## 📌 Features

- ✅ User registration & login
- ✅ Menu browsing with filters (category, veg, search, popular)
- ✅ Cart management (add, update qty, remove, clear)
- ✅ Order placement with GST + delivery fee calculation
- ✅ Simulated live order tracking (auto-progresses stages)
- ✅ Order cancellation & rescheduling
- ✅ Order history
- ✅ Admin: CRUD menu items + dashboard stats
- ✅ Auto-seeded with 16 Indian food items
- ✅ SQLite database (no external DB setup needed)
