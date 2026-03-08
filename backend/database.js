const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const bcrypt = require('bcryptjs');

const dbPath = path.resolve(__dirname, 'pos.db');

// Connect to database
const db = new sqlite3.Database(dbPath, (err) => {
    if (err) {
        console.error('Error connecting to the database: ', err.message);
    } else {
        console.log('Connected to the SQLite database.');
        // Enable foreign keys
        db.run('PRAGMA foreign_keys = ON');
    }
});

// Database initialization
function initDb() {
    db.serialize(() => {
        // Create tables
        const sqls = [
            `CREATE TABLE IF NOT EXISTS customers (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                phone TEXT DEFAULT '',
                address TEXT DEFAULT '',
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )`,
            `CREATE TABLE IF NOT EXISTS categories (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )`,
            `CREATE TABLE IF NOT EXISTS products (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                barcode TEXT UNIQUE,
                name TEXT NOT NULL,
                category_id INTEGER,
                price REAL NOT NULL,
                cost REAL DEFAULT 0.00,
                stock INTEGER DEFAULT 0,
                image_url TEXT DEFAULT '',
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE SET NULL
            )`,
            `CREATE TABLE IF NOT EXISTS sales (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                customer_id INTEGER,
                total_amount REAL NOT NULL,
                discount REAL DEFAULT 0.00,
                final_amount REAL NOT NULL,
                amount_paid REAL DEFAULT 0.00,
                payment_method TEXT DEFAULT 'Cash',
                note TEXT DEFAULT '',
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE SET NULL
            )`,
            `CREATE TABLE IF NOT EXISTS sale_items (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                sale_id INTEGER,
                product_id INTEGER,
                product_name TEXT DEFAULT '',
                quantity INTEGER NOT NULL,
                price REAL NOT NULL,
                subtotal REAL NOT NULL,
                FOREIGN KEY (sale_id) REFERENCES sales(id) ON DELETE CASCADE,
                FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL
            )`,
            `CREATE TABLE IF NOT EXISTS returns (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                sale_id INTEGER,
                sale_item_id INTEGER,
                product_id INTEGER,
                product_name TEXT DEFAULT '',
                quantity INTEGER NOT NULL,
                refund_amount REAL NOT NULL,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (sale_id) REFERENCES sales(id) ON DELETE CASCADE
            )`,
            `CREATE TABLE IF NOT EXISTS debts (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                sale_id INTEGER,
                customer_id INTEGER NOT NULL,
                total_debt REAL NOT NULL,
                amount_paid REAL DEFAULT 0.00,
                remaining REAL NOT NULL,
                status TEXT CHECK( status IN ('active','paid') ) DEFAULT 'active',
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (sale_id) REFERENCES sales(id) ON DELETE SET NULL,
                FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE
            )`,
            `CREATE TABLE IF NOT EXISTS services (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                price REAL NOT NULL,
                category_id INTEGER,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE SET NULL
            )`,
            `CREATE TABLE IF NOT EXISTS service_materials (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                service_id INTEGER NOT NULL,
                product_id INTEGER NOT NULL,
                quantity_per_unit REAL NOT NULL DEFAULT 1,
                FOREIGN KEY (service_id) REFERENCES services(id) ON DELETE CASCADE,
                FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
            )`,
            `CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT UNIQUE NOT NULL,
                password TEXT NOT NULL,
                role TEXT CHECK( role IN ('admin', 'cashier') ) NOT NULL DEFAULT 'cashier',
                token TEXT,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )`
        ];

        sqls.forEach((sql) => {
            db.run(sql, (err) => {
                if (err) console.error("Error creating table: ", err.message, "SQL:", sql);
            });
        });

        // Setup default data
        db.get("SELECT COUNT(*) as count FROM categories", (err, row) => {
            if (row && row.count === 0) {
                const stmt = db.prepare("INSERT INTO categories (name) VALUES (?)");
                ['تلفزيونات', 'أجهزة مطبخ', 'غسالات ومجففات', 'أجهزة تبريد وتكييف', 'أجهزة صغيرة', 'أجهزة ذكية'].forEach(cat => stmt.run(cat));
                stmt.finalize();
                console.log("Default categories inserted.");
            }
        });

        db.get("SELECT COUNT(*) as count FROM users", (err, row) => {
            if (row && row.count === 0) {
                const adminHash = bcrypt.hashSync('admin', 10);
                const cashierHash = bcrypt.hashSync('cashier', 10);
                const stmt = db.prepare("INSERT INTO users (username, password, role) VALUES (?, ?, ?)");
                stmt.run('admin', adminHash, 'admin');
                stmt.run('cashier', cashierHash, 'cashier');
                stmt.finalize();
                console.log("Default users inserted.");
            }
        });

        db.get("SELECT COUNT(*) as count FROM customers", (err, row) => {
            if (row && row.count === 0) {
                const stmt = db.prepare("INSERT INTO customers (name, phone) VALUES (?, ?)");
                stmt.run('عميل نقدي', '');
                stmt.run('أحمد بوعلام', '0600000001');
                stmt.run('فاطمة الزهراء', '0600000002');
                stmt.finalize();
                console.log("Default customers inserted.");
            }
        });

        db.get("SELECT COUNT(*) as count FROM products", (err, row) => {
            if (row && row.count === 0) {
                const stmt = db.prepare(`INSERT INTO products (name, barcode, category_id, price, cost, stock, image_url) VALUES (?, ?, ?, ?, ?, ?, ?)`);
                stmt.run('شاشة سامسونج 55 بوصة سمارت', '10001', 1, 4500.00, 3900.00, 15, 'uploads/products/tv_appliance.png'); // TV
                stmt.run('ميكروويف كينوود 25 لتر', '10002', 2, 1200.00, 950.00, 30, 'uploads/products/microwave_appliance.png'); // Microwave
                stmt.run('غسالة ملابس سامسونج 8 كيلو', '10003', 3, 6000.00, 5200.00, 12, 'uploads/products/washing_machine_appliance.png'); // Washing Machine
                stmt.run('ثلاجة إل جي 18 قدم', '10004', 4, 8000.00, 6800.00, 8, 'uploads/products/fridge_appliance.png'); // Fridge (Inside)
                stmt.run('صانعة قهوة نيسبريسو', '10005', 5, 3500.00, 2900.00, 20, 'uploads/products/coffee_machine_appliance.png'); // Coffee machine
                stmt.run('مكنسة كهربائية دايسون', '10006', 5, 3000.00, 2400.00, 15, 'uploads/products/vacuum_cleaner_appliance.png'); // Vacuum
                stmt.run('مكيف سبليت جري 1.5 حصان', '10007', 4, 4000.00, 3300.00, 25, 'uploads/products/air_conditioner_appliance.png'); // AC unit
                stmt.run('فرن كهربائي تورنيدو 45 لتر', '10008', 2, 1500.00, 1100.00, 18, 'uploads/products/electric_oven_appliance.png'); // Oven
                stmt.run('غسالة أطباق بوش', '10009', 3, 5500.00, 4800.00, 10, 'uploads/products/dishwasher_appliance.png'); // Dishwasher
                stmt.run('خلاط مولينكس 500 واط', '10010', 5, 450.00, 320.00, 40, 'uploads/products/blender_appliance.png'); // Blender
                stmt.finalize();
                console.log("Demo electronics products inserted.");
            }
        });
    });
}

initDb();

// Promisify wrapper for sqite3
db.allAsync = function (sql, params = []) {
    return new Promise((resolve, reject) => {
        db.all(sql, params, (err, rows) => {
            if (err) reject(err);
            else resolve(rows);
        });
    });
};

db.getAsync = function (sql, params = []) {
    return new Promise((resolve, reject) => {
        db.get(sql, params, (err, row) => {
            if (err) reject(err);
            else resolve(row);
        });
    });
};

db.runAsync = function (sql, params = []) {
    return new Promise((resolve, reject) => {
        db.run(sql, params, function (err) {
            if (err) reject(err);
            else resolve(this); // 'this' contains lastID and changes
        });
    });
};

module.exports = db;
