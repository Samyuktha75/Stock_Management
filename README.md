# 📦 StockFlow — Professional Stock Management System

A production-ready, full-stack stock management application built for long-term company use (20+ year data retention). Features a sleek dark-theme UI, secure JWT authentication, automatic daily stock carryforward, and comprehensive history tracking.

---

## 🖥️ Tech Stack

| Layer      | Technology                         |
|------------|------------------------------------|
| Frontend   | HTML5, CSS3, Vanilla JS, Chart.js  |
| Backend    | Node.js + Express.js               |
| Database   | MongoDB (via Mongoose ODM)         |
| Auth       | JWT (JSON Web Tokens) + bcrypt     |
| Security   | Helmet, Rate Limiting, CORS        |

---

## 📁 Folder Structure

```
stockflow/
├── backend/
│   ├── config/
│   │   └── database.js          # MongoDB connection
│   ├── middleware/
│   │   ├── auth.js              # JWT verification middleware
│   │   └── errorHandler.js      # Global error handler
│   ├── models/
│   │   ├── User.js              # User schema + bcrypt
│   │   └── Stock.js             # StockItem + StockRecord schemas
│   ├── routes/
│   │   ├── auth.js              # Login, logout, me, change-password
│   │   ├── items.js             # CRUD for stock items
│   │   └── records.js           # Daily entries, dashboard, trends
│   ├── .env.example             # Environment variables template
│   ├── package.json
│   ├── seed.js                  # Database seeder (admin + sample data)
│   └── server.js                # Express app entry point
│
└── frontend/
    └── public/
        └── index.html           # Full SPA (served by Express)
```

---

## ⚙️ Prerequisites

- **Node.js** v18+ → https://nodejs.org
- **MongoDB** (choose one):
  - Local: https://www.mongodb.com/try/download/community
  - Cloud: https://www.mongodb.com/atlas (free tier available)

---

## 🚀 Quick Start

### Step 1 — Clone & Install

```bash
cd stockflow/backend
npm install
```

### Step 2 — Configure Environment

```bash
# Copy the example file
cp .env.example .env

# Edit .env with your values:
nano .env   # or use any text editor
```

Key variables to set:
```env
MONGODB_URI=mongodb://localhost:27017/stockflow   # or your Atlas URI
JWT_SECRET=your_random_64_character_secret_here
DEFAULT_ADMIN_PASSWORD=YourSecurePassword@123
```

### Step 3 — Seed Database

```bash
node seed.js
```

This creates:
- Admin user (username: `admin`, password from `.env`)
- 8 sample stock items with today's records

### Step 4 — Start the Server

```bash
# Development (with auto-reload)
npm run dev

# Production
npm start
```

### Step 5 — Open the App

Visit: **http://localhost:5000**

Login with:
- Username: `admin`
- Password: `Admin@123` (or what you set in `.env`)

---

## 🔌 API Reference

### Authentication
| Method | Endpoint                    | Description              |
|--------|-----------------------------|--------------------------|
| POST   | `/api/auth/login`           | Login, returns JWT token |
| GET    | `/api/auth/me`              | Get current user info    |
| POST   | `/api/auth/logout`          | Logout                   |
| POST   | `/api/auth/change-password` | Change password          |

### Stock Items
| Method | Endpoint         | Description                  |
|--------|------------------|------------------------------|
| GET    | `/api/items`     | List all items (with search) |
| POST   | `/api/items`     | Create new item              |
| GET    | `/api/items/:id` | Get item + recent records    |
| PUT    | `/api/items/:id` | Update item details          |
| DELETE | `/api/items/:id` | Soft-delete item             |

### Stock Records
| Method | Endpoint                       | Description                    |
|--------|--------------------------------|--------------------------------|
| GET    | `/api/records/dashboard`       | Today's summary (all items)    |
| GET    | `/api/records/trends`          | Trend data for charts          |
| GET    | `/api/records/monthly-summary` | Monthly aggregation by year    |
| GET    | `/api/records`                 | Paginated records with filters |
| POST   | `/api/records`                 | Create daily entry             |
| PUT    | `/api/records/:id`             | Update existing entry          |
| DELETE | `/api/records/:id`             | Soft-delete entry              |

#### Record Query Parameters
```
?itemId=<id>           Filter by item
?startDate=YYYY-MM-DD  From date
?endDate=YYYY-MM-DD    To date
?month=YYYY-MM         Filter by month
?year=YYYY             Filter by year
?page=1                Page number
?limit=50              Records per page (max 200)
```

---

## 🗄️ Database Schema

### StockItem
```js
{
  itemName:      String,   // Required, unique (case-insensitive)
  itemCode:      String,   // Optional code/SKU
  category:      String,   // Default: "General"
  unit:          String,   // pcs, kg, liters, etc.
  description:   String,
  minimumStock:  Number,   // Alert threshold
  currentStock:  Number,   // Denormalized for performance
  isDeleted:     Boolean,  // Soft delete flag
  deletedAt:     Date,
  createdBy:     ObjectId → User
}
```

### StockRecord
```js
{
  item:          ObjectId → StockItem,
  itemName:      String,   // Denormalized for history integrity
  date:          Date,
  dateString:    String,   // YYYY-MM-DD (indexed)
  openingStock:  Number,   // Auto-populated from previous EOD
  soldToday:     Number,
  stockAdded:    Number,   // New stock received
  endOfDayStock: Number,   // Auto-calculated: opening + added - sold
  notes:         String,
  isDeleted:     Boolean,  // NEVER hard delete
  createdBy:     ObjectId → User,
  updatedBy:     ObjectId → User
}
```

### Indexes (Performance)
```js
// Primary: unique record per item per day
{ item: 1, dateString: 1 }  →  unique

// Date range queries
{ dateString: 1, isDeleted: 1 }

// Item history (most recent first)
{ item: 1, date: -1, isDeleted: 1 }

// Text search on items
{ itemName: "text", itemCode: "text" }
```

---

## 🔐 Security Features

- **Passwords** hashed with bcrypt (12 salt rounds)
- **JWT tokens** expire in 7 days (configurable)
- **Account lockout** after 5 failed login attempts (2 hour lock)
- **Rate limiting**: 200 req/15min general, 20 req/15min on login
- **Helmet.js** for security headers
- **CORS** configured for your frontend origin
- **Soft deletes only** — no data is ever permanently removed

---

## 📊 Features

### Dashboard
- Real-time stock summary for any date
- Stats: total items, sold today, low stock alerts, total on hand
- Interactive trend chart (last 14 days)

### Daily Records
- Auto-calculates opening stock from previous day's end-of-day
- Prevents overselling (validates stock availability)
- Edit any record after submission (admin/manager)

### Stock Items Master
- Add/edit/deactivate items
- Category filtering
- Minimum stock alerts
- Current stock display

### History View
- Full paginated history from day one
- Filter by item, month, year
- Immutable audit trail (soft deletes only)

### Analytics
- Sales by item (bar chart, last 30 days)
- Monthly summary chart (by year)

---

## 🌐 Production Deployment

### MongoDB Atlas (Cloud DB)
```env
MONGODB_URI=mongodb+srv://username:password@cluster.mongodb.net/stockflow
```

### Environment for Production
```env
NODE_ENV=production
JWT_SECRET=<64+ random characters>
CORS_ORIGIN=https://yourdomain.com
```

### PM2 (Process Manager)
```bash
npm install -g pm2
pm2 start server.js --name stockflow
pm2 save
pm2 startup
```

### Nginx Reverse Proxy (example)
```nginx
server {
    listen 80;
    server_name yourdomain.com;

    location / {
        proxy_pass http://localhost:5000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
    }
}
```

---

## 👥 User Roles

| Role    | Dashboard | Add Records | Edit Records | Delete Items | Manage Users |
|---------|-----------|-------------|--------------|--------------|--------------|
| Admin   | ✅        | ✅          | ✅           | ✅           | ✅           |
| Manager | ✅        | ✅          | ✅           | ❌           | ❌           |
| Viewer  | ✅        | ❌          | ❌           | ❌           | ❌           |

---

## 🔧 Adding Users via MongoDB

```js
// Run in MongoDB shell or Compass
db.users.insertOne({
  username: "newmanager",
  password: "$2a$12$...",   // Use the seed script pattern with bcrypt
  fullName: "Jane Doe",
  role: "manager",
  isActive: true,
  createdAt: new Date()
})
```

Or extend the API with a `POST /api/auth/register` route (admin only).

---

## 📝 License

MIT — Free for commercial and personal use.
