<?php
// setup.php - Database Initializer
require 'db.php';

$sqls = [];

// customers table
$sqls[] = "CREATE TABLE IF NOT EXISTS customers (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    phone VARCHAR(50) DEFAULT '',
    address TEXT DEFAULT '',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
)";

// categories table
$sqls[] = "CREATE TABLE IF NOT EXISTS categories (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
)";

// products table
$sqls[] = "CREATE TABLE IF NOT EXISTS products (
    id INT AUTO_INCREMENT PRIMARY KEY,
    barcode VARCHAR(100) UNIQUE NULL,
    name VARCHAR(255) NOT NULL,
    category_id INT,
    price DECIMAL(10, 2) NOT NULL,
    cost DECIMAL(10, 2) DEFAULT 0.00,
    stock INT DEFAULT 0,
    image_url VARCHAR(500) DEFAULT '',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE SET NULL
)";

// sales table (with customer_id)
$sqls[] = "CREATE TABLE IF NOT EXISTS sales (
    id INT AUTO_INCREMENT PRIMARY KEY,
    customer_id INT NULL,
    total_amount DECIMAL(10, 2) NOT NULL,
    discount DECIMAL(10, 2) DEFAULT 0.00,
    final_amount DECIMAL(10, 2) NOT NULL,
    amount_paid DECIMAL(10, 2) DEFAULT 0.00,
    payment_method VARCHAR(50) DEFAULT 'Cash',
    note TEXT DEFAULT '',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE SET NULL
)";

// sale_items table
$sqls[] = "CREATE TABLE IF NOT EXISTS sale_items (
    id INT AUTO_INCREMENT PRIMARY KEY,
    sale_id INT,
    product_id INT,
    product_name VARCHAR(255) DEFAULT '',
    quantity INT NOT NULL,
    price DECIMAL(10, 2) NOT NULL,
    subtotal DECIMAL(10, 2) NOT NULL,
    FOREIGN KEY (sale_id) REFERENCES sales(id) ON DELETE CASCADE,
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL
)";

// returns table
$sqls[] = "CREATE TABLE IF NOT EXISTS returns (
    id INT AUTO_INCREMENT PRIMARY KEY,
    sale_id INT,
    sale_item_id INT,
    product_id INT,
    product_name VARCHAR(255) DEFAULT '',
    quantity INT NOT NULL,
    refund_amount DECIMAL(10, 2) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (sale_id) REFERENCES sales(id) ON DELETE CASCADE
)";

// debts table
$sqls[] = "CREATE TABLE IF NOT EXISTS debts (
    id INT AUTO_INCREMENT PRIMARY KEY,
    sale_id INT NULL,
    customer_id INT NOT NULL,
    total_debt DECIMAL(10,2) NOT NULL,
    amount_paid DECIMAL(10,2) DEFAULT 0.00,
    remaining DECIMAL(10,2) NOT NULL,
    status ENUM('active','paid') DEFAULT 'active',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (sale_id) REFERENCES sales(id) ON DELETE SET NULL,
    FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE
)";

// services table
$sqls[] = "CREATE TABLE IF NOT EXISTS services (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    price DECIMAL(10,2) NOT NULL,
    category_id INT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE SET NULL
)";

// service_materials table (links services to consumed products)
$sqls[] = "CREATE TABLE IF NOT EXISTS service_materials (
    id INT AUTO_INCREMENT PRIMARY KEY,
    service_id INT NOT NULL,
    product_id INT NOT NULL,
    quantity_per_unit DECIMAL(10,2) NOT NULL DEFAULT 1,
    FOREIGN KEY (service_id) REFERENCES services(id) ON DELETE CASCADE,
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
)";
// users table
$sqls[] = "CREATE TABLE IF NOT EXISTS users (
    id INT AUTO_INCREMENT PRIMARY KEY,
    username VARCHAR(255) UNIQUE NOT NULL,
    password VARCHAR(255) NOT NULL,
    role ENUM('admin', 'cashier') NOT NULL DEFAULT 'cashier',
    token VARCHAR(255) NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
)";

$out = '';

try {
    foreach ($sqls as $sql) {
        $pdo->exec($sql);
    }
    $out .= "<h1>✅ Database Setup Successful!</h1>";
    $out .= "<p>Tables created or already exist: customers, categories, products, sales, sale_items, returns</p>";

    // Default categories
    $count = $pdo->query("SELECT COUNT(*) FROM categories")->fetchColumn();
    if ($count == 0) {
        $pdo->exec("INSERT INTO categories (name) VALUES ('دفاتر'), ('أقلام'), ('أدوات هندسية'), ('حقائب'), ('ورق و قرطاسية'), ('روايات وكتب')");
        $out .= "<p>✓ Default library categories inserted.</p>";
    }

    // Default users (Staff Auth)
    $count = $pdo->query("SELECT COUNT(*) FROM users")->fetchColumn();
    if ($count == 0) {
        $adminHash = password_hash('admin', PASSWORD_DEFAULT);
        $cashierHash = password_hash('cashier', PASSWORD_DEFAULT);
        $stmt = $pdo->prepare("INSERT INTO users (username, password, role) VALUES (?, ?, ?)");
        $stmt->execute(['admin', $adminHash, 'admin']);
        $stmt->execute(['cashier', $cashierHash, 'cashier']);
        $out .= "<p>✓ Default users (admin / cashier) inserted.</p>";
    }

    // Default customers
    $count = $pdo->query("SELECT COUNT(*) FROM customers")->fetchColumn();
    if ($count == 0) {
        $pdo->exec("INSERT INTO customers (name, phone) VALUES ('عميل نقدي', ''), ('أحمد بوعلام', '0600000001'), ('فاطمة الزهراء', '0600000002')");
        $out .= "<p>✓ Default customers inserted.</p>";
    }

    // Demo products
    $count = $pdo->query("SELECT COUNT(*) FROM products")->fetchColumn();
    if ($count == 0) {
        $pdo->exec("INSERT INTO products (name, barcode, category_id, price, cost, stock, image_url) VALUES 
            ('دفتر 100 ورقة سلك', '1001', 1, 15.00, 10.00, 50, 'https://images.unsplash.com/photo-1544816155-12df9643f363?q=80&w=200&auto=format&fit=crop'),
            ('قلم رصاص HB', '1002', 2, 2.50, 1.00, 200, 'https://images.unsplash.com/photo-1520006283180-2ae157de12cc?q=80&w=200&auto=format&fit=crop'),
            ('حقيبة مدرسية فاخرة', '1003', 4, 120.00, 80.00, 10, 'https://images.unsplash.com/photo-1553062407-98eeb64c6a62?q=80&w=200&auto=format&fit=crop'),
            ('قلم حبر أزرق', '1004', 2, 5.00, 2.50, 8, 'https://images.unsplash.com/photo-1583485088034-697b5bc54ccd?q=80&w=200&auto=format&fit=crop'),
            ('مسطرة 30 سم', '1005', 3, 8.00, 4.00, 3, '')
        ");
        $out .= "<p>✓ Demo products inserted (including low-stock items for testing).</p>";
    }

    $out .= "<br><a href='../index.html' style='padding: 10px 20px; background: #4f46e5; color: white; text-decoration: none; border-radius: 5px; font-family: sans-serif;'>Go to POS Application →</a>";
    echo $out;

} catch (PDOException $e) {
    echo "<h1>❌ Error creating tables</h1><p>" . $e->getMessage() . "</p>";
}
?>