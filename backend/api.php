<?php
// api.php - REST API for 5stars POS (Enhanced)
ini_set('display_errors', 0); // Prevent HTML error leaks in JSON
header('Content-Type: application/json');
require 'db.php';

// --- AUTO MIGRATION (Safe schema upgrades for older DBs) ---
// Products Migrations
try { $pdo->exec("ALTER TABLE products ADD COLUMN barcode VARCHAR(100) UNIQUE NULL AFTER id"); } catch(Exception $e) {}
try { $pdo->exec("ALTER TABLE products ADD COLUMN category_id INT AFTER name"); } catch(Exception $e) {}
try { $pdo->exec("ALTER TABLE products ADD COLUMN cost DECIMAL(10, 2) DEFAULT 0.00 AFTER price"); } catch(Exception $e) {}
try { $pdo->exec("ALTER TABLE products ADD COLUMN stock INT DEFAULT 0 AFTER cost"); } catch(Exception $e) {}
try { $pdo->exec("ALTER TABLE products ADD COLUMN image_url VARCHAR(500) DEFAULT '' AFTER stock"); } catch(Exception $e) {}

try {
    $pdo->exec("ALTER TABLE sales ADD COLUMN customer_id INT NULL AFTER id");
    $pdo->exec("ALTER TABLE sales ADD CONSTRAINT fk_sales_customer FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE SET NULL");
} catch(Exception $e) {}

try { $pdo->exec("ALTER TABLE sales ADD COLUMN amount_paid DECIMAL(10, 2) DEFAULT 0.00 AFTER final_amount"); } catch(Exception $e) {}
try { $pdo->exec("ALTER TABLE sales ADD COLUMN discount DECIMAL(10, 2) DEFAULT 0.00 AFTER total_amount"); } catch(Exception $e) {}
try { $pdo->exec("ALTER TABLE sales ADD COLUMN note TEXT NULL AFTER payment_method"); } catch(Exception $e) {}

// Sale Items Migrations
try { $pdo->exec("ALTER TABLE sale_items ADD COLUMN product_name VARCHAR(255) DEFAULT '' AFTER product_id"); } catch(Exception $e) {}

try {
    $pdo->exec("ALTER TABLE returns ADD COLUMN product_id INT AFTER sale_item_id");
    $pdo->exec("ALTER TABLE returns ADD COLUMN product_name VARCHAR(255) DEFAULT '' AFTER product_id");
    $pdo->exec("ALTER TABLE returns ADD COLUMN refund_amount DECIMAL(10, 2) NOT NULL DEFAULT 0.00 AFTER quantity");
} catch(Exception $e) {}

// Create new tables if not exist
try {
    $sqls = [
        "CREATE TABLE IF NOT EXISTS customers (id INT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(255) NOT NULL, phone VARCHAR(50) DEFAULT '', address TEXT DEFAULT '', created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)",
        "CREATE TABLE IF NOT EXISTS categories (id INT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(255) NOT NULL, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)",
        "CREATE TABLE IF NOT EXISTS products (id INT AUTO_INCREMENT PRIMARY KEY, barcode VARCHAR(100) UNIQUE NULL, name VARCHAR(255) NOT NULL, category_id INT, price DECIMAL(10, 2) NOT NULL, cost DECIMAL(10, 2) DEFAULT 0.00, stock INT DEFAULT 0, image_url VARCHAR(500) DEFAULT '', created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE SET NULL)",
        "CREATE TABLE IF NOT EXISTS sales (id INT AUTO_INCREMENT PRIMARY KEY, customer_id INT NULL, total_amount DECIMAL(10, 2) NOT NULL, discount DECIMAL(10, 2) DEFAULT 0.00, final_amount DECIMAL(10, 2) NOT NULL, amount_paid DECIMAL(10, 2) DEFAULT 0.00, payment_method VARCHAR(50) DEFAULT 'Cash', note TEXT DEFAULT '', created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE SET NULL)",
        "CREATE TABLE IF NOT EXISTS sale_items (id INT AUTO_INCREMENT PRIMARY KEY, sale_id INT, product_id INT, product_name VARCHAR(255) DEFAULT '', quantity INT NOT NULL, price DECIMAL(10, 2) NOT NULL, subtotal DECIMAL(10, 2) NOT NULL, FOREIGN KEY (sale_id) REFERENCES sales(id) ON DELETE CASCADE, FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL)",
        "CREATE TABLE IF NOT EXISTS returns (id INT AUTO_INCREMENT PRIMARY KEY, sale_id INT, sale_item_id INT, product_id INT, product_name VARCHAR(255) DEFAULT '', quantity INT NOT NULL, refund_amount DECIMAL(10, 2) NOT NULL, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY (sale_id) REFERENCES sales(id) ON DELETE CASCADE)",
        "CREATE TABLE IF NOT EXISTS debts (id INT AUTO_INCREMENT PRIMARY KEY, sale_id INT NULL, customer_id INT NOT NULL, total_debt DECIMAL(10,2) NOT NULL, amount_paid DECIMAL(10,2) DEFAULT 0.00, remaining DECIMAL(10,2) NOT NULL, status ENUM('active','paid') DEFAULT 'active', created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY (sale_id) REFERENCES sales(id) ON DELETE SET NULL, FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE)",
        "CREATE TABLE IF NOT EXISTS services (id INT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(255) NOT NULL, price DECIMAL(10,2) NOT NULL, category_id INT NULL, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE SET NULL)",
        "CREATE TABLE IF NOT EXISTS service_materials (id INT AUTO_INCREMENT PRIMARY KEY, service_id INT NOT NULL, product_id INT NOT NULL, quantity_per_unit DECIMAL(10,2) NOT NULL DEFAULT 1, FOREIGN KEY (service_id) REFERENCES services(id) ON DELETE CASCADE, FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE)"
    ];
    foreach($sqls as $s) {
        $pdo->exec($s);
    }
} catch(Exception $e) { /* Ignore setup errors if any */ }
// -----------------------------------------------------------

$action = $_GET['action'] ?? '';
$method = $_SERVER['REQUEST_METHOD'];
$input = json_decode(file_get_contents('php://input'), true) ?? [];

function response($status, $data = null, $message = '')
{
    echo json_encode(['status' => $status, 'data' => $data, 'message' => $message]);
    exit;
}

// ─────────────────────────── MIDDLEWARE ───────────────────────────
// Function to verify token and return user role
function verifyAuth($pdo) {
    $headers = getallheaders();
    $token = $headers['Authorization'] ?? '';
    if (!$token) response('error', null, 'Unauthorized', 401);
    
    $stmt = $pdo->prepare("SELECT role FROM users WHERE token = ?");
    $stmt->execute([$token]);
    $role = $stmt->fetchColumn();
    
    if (!$role) response('error', null, 'Invalid token', 401);
    return $role;
}

try {
    switch ($action) {

        // ─────────────────────────── AUTHENTICATION ───────────────────────────
        case 'login':
            if ($method !== 'POST') response('error', null, 'Invalid method');
            $username = trim($input['username'] ?? '');
            $password = $input['password'] ?? '';
            
            if (!$username || !$password) response('error', null, 'Username and password required');
            
            try {
                $stmt = $pdo->prepare("SELECT id, username, password, role FROM users WHERE username = ?");
                $stmt->execute([$username]);
            } catch (PDOException $e) {
                // Auto-Migration: If users table doesn't exist, create it and seed defaults
                if (strpos($e->getMessage(), "Base table or view not found") !== false || strpos($e->getMessage(), "Table 'db.users' doesn't exist") !== false) {
                    $pdo->exec("CREATE TABLE IF NOT EXISTS users (
                        id INT AUTO_INCREMENT PRIMARY KEY,
                        username VARCHAR(255) UNIQUE NOT NULL,
                        password VARCHAR(255) NOT NULL,
                        role ENUM('admin', 'cashier') NOT NULL DEFAULT 'cashier',
                        token VARCHAR(255) NULL,
                        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                    )");
                    $adminHash = password_hash('admin', PASSWORD_DEFAULT);
                    $cashierHash = password_hash('cashier', PASSWORD_DEFAULT);
                    $seed = $pdo->prepare("INSERT INTO users (username, password, role) VALUES (?, ?, ?)");
                    $seed->execute(['admin', $adminHash, 'admin']);
                    $seed->execute(['cashier', $cashierHash, 'cashier']);
                    
                    // Retry original query
                    $stmt = $pdo->prepare("SELECT id, username, password, role FROM users WHERE username = ?");
                    $stmt->execute([$username]);
                } else {
                    throw $e;
                }
            }

            $user = $stmt->fetch();
            
            if ($user && password_verify($password, $user['password'])) {
                $token = bin2hex(random_bytes(32));
                $pdo->prepare("UPDATE users SET token = ? WHERE id = ?")->execute([$token, $user['id']]);
                
                response('success', [
                    'token' => $token,
                    'role'  => $user['role'],
                    'name'  => $user['username']
                ], 'Login successful');
            } else {
                response('error', null, 'Invalid credentials');
            }

        // ─────────────────────────── STATS ───────────────────────────
        case 'get_stats':
            $role = verifyAuth($pdo);
            $today = date('Y-m-d');
            $month = date('Y-m');

            $salesToday = $pdo->query("SELECT SUM(final_amount) FROM sales WHERE DATE(created_at) = '$today'")->fetchColumn() ?: 0;
            $salesMonth = $pdo->query("SELECT SUM(final_amount) FROM sales WHERE DATE_FORMAT(created_at, '%Y-%m') = '$month'")->fetchColumn() ?: 0;
            $totalProducts = $pdo->query("SELECT COUNT(*) FROM products")->fetchColumn();
            $lowStock = $pdo->query("SELECT COUNT(*) FROM products WHERE stock < 10")->fetchColumn();
            $totalSalesToday = $pdo->query("SELECT COUNT(*) FROM sales WHERE DATE(created_at) = '$today'")->fetchColumn();
            
            // New Dashboard Stats
            $totalActiveDebts = $pdo->query("SELECT SUM(remaining) FROM debts WHERE status = 'active'")->fetchColumn() ?: 0;
            
            $profitToday = null;
            if ($role === 'admin') {
                $profitTodayStmt = $pdo->query("SELECT SUM((si.price - p.cost) * si.quantity) FROM sale_items si JOIN sales s ON si.sale_id = s.id LEFT JOIN products p ON si.product_id = p.id WHERE DATE(s.created_at) = '$today'");
                $profitToday = (float) ($profitTodayStmt->fetchColumn() ?: 0);
            }

            $recentSales = $pdo->query(
                "SELECT s.id, s.final_amount, s.payment_method, DATE_FORMAT(s.created_at, '%h:%i %p') as time,
                        COALESCE(c.name, 'عميل نقدي') as customer_name
                 FROM sales s LEFT JOIN customers c ON s.customer_id = c.id
                 ORDER BY s.created_at DESC LIMIT 8"
            )->fetchAll();

            $lowStockProducts = $pdo->query(
                "SELECT id, name, stock FROM products WHERE stock < 10 ORDER BY stock ASC LIMIT 10"
            )->fetchAll();

            $bestSellers = $pdo->query(
                "SELECT p.id, p.name, SUM(si.quantity) as total_qty, SUM(si.subtotal) as total_revenue
                 FROM sale_items si JOIN products p ON si.product_id = p.id
                 GROUP BY si.product_id ORDER BY total_qty DESC LIMIT 5"
            )->fetchAll();

            response('success', [
                'salesToday' => (float) $salesToday,
                'salesMonth' => (float) $salesMonth,
                'totalProducts' => (int) $totalProducts,
                'lowStock' => (int) $lowStock,
                'totalSalesToday' => (int) $totalSalesToday,
                'profitToday' => $profitToday,
                'totalActiveDebts' => (float) $totalActiveDebts,
                'recentSales' => $recentSales,
                'lowStockProducts' => $lowStockProducts,
                'bestSellers' => $bestSellers,
            ]);

        // ─────────────────────────── CATEGORIES ───────────────────────────
        case 'get_categories':
            $stmt = $pdo->query("SELECT * FROM categories ORDER BY name ASC");
            response('success', $stmt->fetchAll());

        case 'save_category':
            if ($method !== 'POST')
                response('error', null, 'Invalid method');
            $name = trim($input['name'] ?? '');
            if (empty($name))
                response('error', null, 'Category name required');
            $stmt = $pdo->prepare("INSERT INTO categories (name) VALUES (?)");
            $stmt->execute([$name]);
            response('success', ['id' => $pdo->lastInsertId(), 'name' => $name], 'Category added');

        // ─────────────────────────── PRODUCTS ───────────────────────────
        case 'get_products':
            $role = verifyAuth($pdo);
            $search = $_GET['search'] ?? '';
            $category = $_GET['category'] ?? '';

            $query = "SELECT p.*, c.name as category_name
                       FROM products p
                       LEFT JOIN categories c ON p.category_id = c.id
                       WHERE 1=1";
            $params = [];

            if (!empty($search)) {
                $query .= " AND (p.name LIKE ? OR p.barcode LIKE ?)";
                $params[] = "%$search%";
                $params[] = "%$search%";
            }
            if (!empty($category)) {
                $query .= " AND p.category_id = ?";
                $params[] = $category;
            }
            $query .= " ORDER BY p.id DESC";

            $stmt = $pdo->prepare($query);
            $stmt->execute($params);
            $products = $stmt->fetchAll();

            foreach ($products as &$p) {
                $p['price'] = (float) $p['price'];
                $p['cost'] = $role === 'admin' ? (float) $p['cost'] : null;
                $p['stock'] = (int) $p['stock'];
            }
            response('success', $products);

        case 'get_product_stats':
            $role = verifyAuth($pdo);
            $id = $_GET['id'] ?? null;
            if (!$id) response('error', null, 'Invalid ID');

            $stmt = $pdo->prepare("SELECT p.*, c.name as category_name FROM products p LEFT JOIN categories c ON p.category_id = c.id WHERE p.id = ?");
            $stmt->execute([$id]);
            $product = $stmt->fetch();
            if (!$product) response('error', null, 'Product not found');

            // Sales Stats
            $stmt = $pdo->prepare("SELECT COALESCE(SUM(si.quantity), 0) as times_sold, COALESCE(SUM(si.subtotal), 0) as total_revenue, COALESCE(SUM((si.price - p.cost) * si.quantity), 0) as total_profit FROM sale_items si JOIN products p ON si.product_id = p.id WHERE si.product_id = ?");
            $stmt->execute([$id]);
            $stats = $stmt->fetch();
            
            if ($role === 'cashier') {
                $stats['total_profit'] = null;
                $product['cost'] = null;
            }
            
            $product = array_merge($product, $stats);

            // Recent invoices for this product
            $stmt = $pdo->prepare("
                SELECT s.id, DATE_FORMAT(s.created_at, '%Y-%m-%d %h:%i %p') as date, si.quantity, si.price, si.subtotal 
                FROM sale_items si 
                JOIN sales s ON si.sale_id = s.id 
                WHERE si.product_id = ? 
                ORDER BY s.created_at DESC 
                LIMIT 20
            ");
            $stmt->execute([$id]);
            $product['recent_sales'] = $stmt->fetchAll();

            response('success', $product);

        case 'upload_image':
            if ($method !== 'POST') response('error', null, 'Invalid method');
            if (empty($_FILES['image'])) response('error', null, 'No file uploaded');
            
            $file = $_FILES['image'];
            if ($file['error'] !== UPLOAD_ERR_OK) response('error', null, 'Upload error');
            
            $ext = strtolower(pathinfo($file['name'], PATHINFO_EXTENSION));
            if (!in_array($ext, ['jpg', 'jpeg', 'png', 'webp', 'gif'])) {
                response('error', null, 'Invalid file type');
            }
            
            $dir = __DIR__ . '/../uploads/products/';
            if (!is_dir($dir)) mkdir($dir, 0777, true);
            
            $filename = uniqid('prod_') . '.' . $ext;
            $dest = $dir . $filename;
            
            if (move_uploaded_file($file['tmp_name'], $dest)) {
                response('success', ['url' => 'uploads/products/' . $filename]);
            } else {
                response('error', null, 'Failed to save image');
            }

        case 'save_product':
            if ($method !== 'POST')
                response('error', null, 'Invalid method');
            $id = $input['id'] ?? null;
            $name = trim($input['name'] ?? '');
            $barcode = !empty($input['barcode']) ? $input['barcode'] : null;
            $cat_id = !empty($input['category_id']) ? $input['category_id'] : null;
            $price = $input['price'] ?? 0;
            $cost = $input['cost'] ?? 0;
            $stock = $input['stock'] ?? 0;
            $image_url = $input['image_url'] ?? '';

            if (empty($name))
                response('error', null, 'Product name required');

            if ($id) {
                $stmt = $pdo->prepare("UPDATE products SET name=?, barcode=?, category_id=?, price=?, cost=?, stock=?, image_url=? WHERE id=?");
                $stmt->execute([$name, $barcode, $cat_id, $price, $cost, $stock, $image_url, $id]);
                response('success', ['id' => $id], 'Product updated successfully');
            } else {
                $stmt = $pdo->prepare("INSERT INTO products (name, barcode, category_id, price, cost, stock, image_url) VALUES (?, ?, ?, ?, ?, ?, ?)");
                $stmt->execute([$name, $barcode, $cat_id, $price, $cost, $stock, $image_url]);
                response('success', ['id' => $pdo->lastInsertId()], 'Product added successfully');
            }

        case 'delete_product':
            if ($method !== 'POST')
                response('error', null, 'Invalid method');
            $id = $input['id'] ?? null;
            if (!$id)
                response('error', null, 'Invalid ID');
            $stmt = $pdo->prepare("DELETE FROM products WHERE id=?");
            $stmt->execute([$id]);
            response('success', null, 'Product deleted');

        case 'restock_product':
            if ($method !== 'POST')
                response('error', null, 'Invalid method');
            $id = $input['id'] ?? null;
            $qty = $input['stock'] ?? null;
            if (!$id || $qty === null)
                response('error', null, 'ID and stock required');
            $stmt = $pdo->prepare("UPDATE products SET stock=? WHERE id=?");
            $stmt->execute([(int) $qty, $id]);
            response('success', null, 'Stock updated');

        // ─────────────────────────── CUSTOMERS ───────────────────────────
        case 'get_customers':
            $stmt = $pdo->query("SELECT c.*, COUNT(DISTINCT s.id) as total_invoices, (SELECT COALESCE(SUM(final_amount), 0) FROM sales WHERE customer_id = c.id) as total_spent, (SELECT COALESCE(SUM(remaining), 0) FROM debts WHERE customer_id = c.id AND status = 'active') as total_active_debt FROM customers c LEFT JOIN sales s ON c.id = s.customer_id GROUP BY c.id ORDER BY c.name ASC");
            response('success', $stmt->fetchAll());

        case 'get_customer_details':
            $id = $_GET['id'] ?? null;
            if (!$id) response('error', null, 'Invalid ID');
            
            // Customer basic info & totals
            $stmt = $pdo->prepare("SELECT c.*, COUNT(s.id) as total_invoices, COALESCE(SUM(s.final_amount), 0) as total_spent FROM customers c LEFT JOIN sales s ON c.id = s.customer_id WHERE c.id = ? GROUP BY c.id");
            $stmt->execute([$id]);
            $customer = $stmt->fetch();
            if (!$customer) response('error', null, 'Customer not found');
            
            // Debt summary
            $stmt = $pdo->prepare("SELECT COALESCE(SUM(remaining), 0) as total_debt FROM debts WHERE customer_id = ? AND status = 'active'");
            $stmt->execute([$id]);
            $customer['total_active_debt'] = $stmt->fetchColumn() ?: 0;
            
            // Recent Invoices
            $stmt = $pdo->prepare("SELECT id, total_amount, discount, final_amount, amount_paid, payment_method, DATE_FORMAT(created_at, '%Y-%m-%d %h:%i %p') as date FROM sales WHERE customer_id = ? ORDER BY created_at DESC");
            $stmt->execute([$id]);
            $customer['invoices'] = $stmt->fetchAll();
            
            // Debt History
            $stmt = $pdo->prepare("SELECT id, sale_id, total_debt, amount_paid, remaining, status, DATE_FORMAT(created_at, '%Y-%m-%d %h:%i %p') as date FROM debts WHERE customer_id = ? ORDER BY created_at DESC");
            $stmt->execute([$id]);
            $customer['debts'] = $stmt->fetchAll();
            
            response('success', $customer);

        case 'save_customer':
            if ($method !== 'POST')
                response('error', null, 'Invalid method');
            $name = trim($input['name'] ?? '');
            $phone = trim($input['phone'] ?? '');
            $address = trim($input['address'] ?? '');
            if (empty($name))
                response('error', null, 'Customer name required');
            $id = $input['id'] ?? null;
            if ($id) {
                $stmt = $pdo->prepare("UPDATE customers SET name=?, phone=?, address=? WHERE id=?");
                $stmt->execute([$name, $phone, $address, $id]);
                response('success', ['id' => $id], 'Customer updated');
            } else {
                $stmt = $pdo->prepare("INSERT INTO customers (name, phone, address) VALUES (?,?,?)");
                $stmt->execute([$name, $phone, $address]);
                response('success', ['id' => $pdo->lastInsertId(), 'name' => $name, 'phone' => $phone], 'Customer added');
            }

        case 'delete_customer':
            if ($method !== 'POST')
                response('error', null, 'Invalid method');
            $id = $input['id'] ?? null;
            if (!$id)
                response('error', null, 'Invalid ID');
            
            // Check if customer has sales
            $hasSales = $pdo->prepare("SELECT COUNT(*) FROM sales WHERE customer_id = ?");
            $hasSales->execute([$id]);
            if ($hasSales->fetchColumn() > 0) {
                response('error', null, 'لا يمكن حذف العميل لوجود مبيعات مرتبطة به. ستتعطل السجلات.');
            }
            
            $stmt = $pdo->prepare("DELETE FROM customers WHERE id=?");
            $stmt->execute([$id]);
            response('success', null, 'تم حذف العميل');

        case 'get_customer_stats':
            $id = $_GET['id'] ?? null;
            if (!$id) response('error', null, 'Customer ID required');
            $stats = $pdo->prepare("SELECT COUNT(*) as total_invoices, SUM(final_amount) as total_spent FROM sales WHERE customer_id = ?");
            $stats->execute([$id]);
            $data = $stats->fetch();
            response('success', [
                'total_invoices' => (int)$data['total_invoices'],
                'total_spent' => (float)$data['total_spent']
            ]);

        // ─────────────────────────── CHECKOUT ───────────────────────────
        case 'checkout':
            if ($method !== 'POST')
                response('error', null, 'Invalid method');

            $items = $input['items'] ?? [];
            $totalAmount = (float)($input['total_amount'] ?? 0);
            $discount = (float)($input['discount'] ?? 0);
            $finalAmount = (float)($input['final_amount'] ?? 0);
            $amountPaid = (float)($input['amount_paid'] ?? $finalAmount);
            $payMethod = $input['payment_method'] ?? 'Cash';
            // CRITICAL FIX: Ensure empty customer strings translate to pure NULL for the IF NOT EXISTS foreign key 
            $customerId = !empty($input['customer_id']) ? (int)$input['customer_id'] : null;
            $note = $input['note'] ?? '';

            if (empty($items))
                response('error', null, 'Cart is empty');

            try {
                $pdo->beginTransaction();

                $stmt = $pdo->prepare("INSERT INTO sales (customer_id, total_amount, discount, final_amount, amount_paid, payment_method, note) VALUES (?,?,?,?,?,?,?)");
                $stmt->execute([$customerId, $totalAmount, $discount, $finalAmount, $amountPaid, $payMethod, $note]);
                $saleId = $pdo->lastInsertId();

                $stmtItem = $pdo->prepare("INSERT INTO sale_items (sale_id, product_id, product_name, quantity, price, subtotal) VALUES (?,?,?,?,?,?)");
                $stmtStock = $pdo->prepare("UPDATE products SET stock = stock - ? WHERE id = ?");

                foreach ($items as $item) {
                    $pid = !empty($item['id']) ? (int)$item['id'] : null;
                    $itemType = $item['type'] ?? 'product';
                    $stmtItem->execute([$saleId, $pid, $item['name'], (int)$item['quantity'], (float)$item['price'], (float)$item['subtotal']]);
                    
                    if ($itemType === 'service' && $pid) {
                        // Deduct linked materials for services
                        $matStmt = $pdo->prepare("SELECT product_id, quantity_per_unit FROM service_materials WHERE service_id = ?");
                        $matStmt->execute([$pid]);
                        $materials = $matStmt->fetchAll();
                        foreach ($materials as $mat) {
                            $deductQty = $mat['quantity_per_unit'] * (int)$item['quantity'];
                            $pdo->prepare("UPDATE products SET stock = stock - ? WHERE id = ?")->execute([$deductQty, $mat['product_id']]);
                        }
                    } elseif ($pid) {
                        $stmtStock->execute([(int)$item['quantity'], $pid]);
                    }
                }

                // Auto-create debt if underpayment
                if ($amountPaid < $finalAmount && $customerId) {
                    $debtAmount = $finalAmount - $amountPaid;
                    $pdo->prepare("INSERT INTO debts (sale_id, customer_id, total_debt, amount_paid, remaining) VALUES (?,?,?,0,?)")
                        ->execute([$saleId, $customerId, $debtAmount, $debtAmount]);
                }

                $pdo->commit();
                response('success', ['sale_id' => $saleId], 'Checkout completed successfully');
            } catch (Exception $e) {
                $pdo->rollBack();
                response('error', null, 'Database checkout failed: ' . $e->getMessage());
            }

        // ─────────────────────────── SALES HISTORY ───────────────────────────
        case 'get_sales_history':
            $limit = min((int) ($_GET['limit'] ?? 50), 100);
            $offset = (int) ($_GET['offset'] ?? 0);
            $date = $_GET['date'] ?? '';

            $where = '';
            $params = [];
            if (!empty($date)) {
                $where = "WHERE DATE(s.created_at) = ?";
                $params[] = $date;
            }

            $rows = $pdo->prepare(
                "SELECT s.id, s.final_amount, s.discount, s.amount_paid, s.payment_method,
                        DATE_FORMAT(s.created_at, '%Y-%m-%d') as date,
                        DATE_FORMAT(s.created_at, '%H:%i') as time,
                        COALESCE(c.name, 'عميل نقدي') as customer_name, c.phone as customer_phone,
                        COUNT(si.id) as items_count,
                        d.remaining as debt_remaining
                 FROM sales s
                 LEFT JOIN customers c ON s.customer_id = c.id
                 LEFT JOIN sale_items si ON si.sale_id = s.id
                 LEFT JOIN debts d ON d.sale_id = s.id
                 $where
                 GROUP BY s.id
                 ORDER BY s.created_at DESC
                 LIMIT $limit OFFSET $offset"
            );
            $rows->execute($params);
            response('success', $rows->fetchAll());

        case 'get_sale_detail':
            $id = $_GET['id'] ?? null;
            if (!$id)
                response('error', null, 'Sale ID required');

            $sale = $pdo->prepare(
                "SELECT s.*, DATE_FORMAT(s.created_at, '%Y-%m-%d %H:%i') as created_formatted,
                        COALESCE(c.name, 'عميل نقدي') as customer_name, c.phone as customer_phone
                 FROM sales s LEFT JOIN customers c ON s.customer_id = c.id
                 WHERE s.id = ?"
            );
            $sale->execute([$id]);
            $saleData = $sale->fetch();
            if (!$saleData)
                response('error', null, 'Sale not found');

            $items = $pdo->prepare(
                "SELECT si.*, COALESCE(p.name, si.product_name) as display_name, p.image_url
                 FROM sale_items si LEFT JOIN products p ON si.product_id = p.id
                 WHERE si.sale_id = ?"
            );
            $items->execute([$id]);
            $saleData['items'] = $items->fetchAll();

            // Check already returned quantities
            $returned = $pdo->prepare("SELECT sale_item_id, SUM(quantity) as qty FROM returns WHERE sale_id = ? GROUP BY sale_item_id");
            $returned->execute([$id]);
            $returnedMap = [];
            foreach ($returned->fetchAll() as $r) {
                $returnedMap[$r['sale_item_id']] = (int) $r['qty'];
            }

            foreach ($saleData['items'] as &$item) {
                $item['returned_qty'] = $returnedMap[$item['id']] ?? 0;
                $item['returnable_qty'] = $item['quantity'] - $item['returned_qty'];
            }

            response('success', $saleData);

        // ─────────────────────────── RETURNS ───────────────────────────
        case 'process_return':
            if ($method !== 'POST')
                response('error', null, 'Invalid method');
            $saleId = $input['sale_id'] ?? null;
            $returnItems = $input['items'] ?? [];

            if (!$saleId || empty($returnItems))
                response('error', null, 'Missing data');

            $pdo->beginTransaction();

            $stmtReturn = $pdo->prepare(
                "INSERT INTO returns (sale_id, sale_item_id, product_id, product_name, quantity, refund_amount) VALUES (?,?,?,?,?,?)"
            );
            $stmtStock = $pdo->prepare("UPDATE products SET stock = stock + ? WHERE id = ?");
            $totalRefund = 0;

            foreach ($returnItems as $item) {
                if (empty($item['quantity']) || $item['quantity'] <= 0)
                    continue;

                // Verify returnable qty
                $check = $pdo->prepare("SELECT si.quantity, COALESCE(SUM(r.quantity),0) as already_returned FROM sale_items si LEFT JOIN returns r ON r.sale_item_id = si.id WHERE si.id = ?");
                $check->execute([$item['sale_item_id']]);
                $row = $check->fetch();
                $maxReturnable = $row['quantity'] - $row['already_returned'];
                $qty = min((int) $item['quantity'], $maxReturnable);
                if ($qty <= 0)
                    continue;

                $refund = $qty * (float) $item['price'];
                $totalRefund += $refund;

                $stmtReturn->execute([$saleId, $item['sale_item_id'], $item['product_id'], $item['product_name'], $qty, $refund]);
                if (!empty($item['product_id'])) {
                    $stmtStock->execute([$qty, $item['product_id']]);
                }
            }

            $pdo->commit();
            response('success', ['refund_amount' => $totalRefund], 'Return processed successfully');

        // ─────────────────────────── DEBTS ───────────────────────────
        case 'get_debts':
            $status = $_GET['status'] ?? 'active';
            $stmt = $pdo->prepare(
                "SELECT d.*, c.name as customer_name, c.phone as customer_phone
                 FROM debts d JOIN customers c ON d.customer_id = c.id
                 WHERE d.status = ?
                 ORDER BY d.created_at DESC"
            );
            $stmt->execute([$status]);
            response('success', $stmt->fetchAll());

        case 'get_customer_debts':
            $cid = $_GET['customer_id'] ?? null;
            if (!$cid) response('error', null, 'Customer ID required');
            $stmt = $pdo->prepare(
                "SELECT d.*, c.name as customer_name FROM debts d JOIN customers c ON d.customer_id = c.id WHERE d.customer_id = ? AND d.status = 'active' ORDER BY d.created_at DESC"
            );
            $stmt->execute([$cid]);
            response('success', $stmt->fetchAll());

        case 'pay_debt':
            if ($method !== 'POST') response('error', null, 'Invalid method');
            $debtId = (int)($input['debt_id'] ?? 0);
            $payAmount = (float)($input['amount'] ?? 0);
            if (!$debtId || $payAmount <= 0) response('error', null, 'Invalid payment');

            $debt = $pdo->prepare("SELECT * FROM debts WHERE id = ?");
            $debt->execute([$debtId]);
            $d = $debt->fetch();
            if (!$d) response('error', null, 'Debt not found');

            $newPaid = (float)$d['amount_paid'] + $payAmount;
            $newRemaining = max(0, (float)$d['total_debt'] - $newPaid);
            $newStatus = $newRemaining <= 0 ? 'paid' : 'active';

            $pdo->prepare("UPDATE debts SET amount_paid = ?, remaining = ?, status = ? WHERE id = ?")
                ->execute([$newPaid, $newRemaining, $newStatus, $debtId]);
            response('success', ['remaining' => $newRemaining, 'status' => $newStatus], 'Payment recorded');

        // ─────────────────────────── SERVICES ───────────────────────────
        case 'get_services':
            $rows = $pdo->query(
                "SELECT s.*, c.name as category_name FROM services s LEFT JOIN categories c ON s.category_id = c.id ORDER BY s.name ASC"
            )->fetchAll();
            // Attach materials for each service
            $matStmt = $pdo->prepare("SELECT sm.*, p.name as product_name, p.stock as product_stock FROM service_materials sm JOIN products p ON sm.product_id = p.id WHERE sm.service_id = ?");
            foreach ($rows as &$row) {
                $matStmt->execute([$row['id']]);
                $row['materials'] = $matStmt->fetchAll();
            }
            response('success', $rows);

        case 'save_service':
            if ($method !== 'POST') response('error', null, 'Invalid method');
            $name = trim($input['name'] ?? '');
            $price = (float)($input['price'] ?? 0);
            $categoryId = !empty($input['category_id']) ? (int)$input['category_id'] : null;
            $materials = $input['materials'] ?? [];
            $id = $input['id'] ?? null;

            if (empty($name)) response('error', null, 'Service name required');

            $pdo->beginTransaction();
            if ($id) {
                $pdo->prepare("UPDATE services SET name=?, price=?, category_id=? WHERE id=?")->execute([$name, $price, $categoryId, $id]);
            } else {
                $pdo->prepare("INSERT INTO services (name, price, category_id) VALUES (?,?,?)")->execute([$name, $price, $categoryId]);
                $id = $pdo->lastInsertId();
            }
            // Replace materials
            $pdo->prepare("DELETE FROM service_materials WHERE service_id = ?")->execute([$id]);
            $matInsert = $pdo->prepare("INSERT INTO service_materials (service_id, product_id, quantity_per_unit) VALUES (?,?,?)");
            foreach ($materials as $m) {
                if (!empty($m['product_id']) && !empty($m['quantity_per_unit'])) {
                    $matInsert->execute([$id, (int)$m['product_id'], (float)$m['quantity_per_unit']]);
                }
            }
            $pdo->commit();
            response('success', ['id' => $id], 'Service saved');

        case 'delete_service':
            if ($method !== 'POST') response('error', null, 'Invalid method');
            $id = $input['id'] ?? null;
            if (!$id) response('error', null, 'Service ID required');
            $pdo->prepare("DELETE FROM services WHERE id = ?")->execute([$id]);
            response('success', null, 'Service deleted');

        // ─────────────────────────── STAFF / USERS ───────────────────────────
        case 'get_users':
            $role = verifyAuth($pdo);
            if ($role !== 'admin') response('error', null, 'صلاحيات غير كافية (Admins only)');
            
            $stmt = $pdo->query("SELECT id, username, role, created_at FROM users ORDER BY id ASC");
            response('success', $stmt->fetchAll());

        case 'save_user':
            $authRole = verifyAuth($pdo);
            if ($authRole !== 'admin') response('error', null, 'صلاحيات غير كافية (Admins only)');
            
            if ($method !== 'POST') response('error', null, 'Invalid method');
            
            $id = $input['id'] ?? null;
            $username = trim($input['username'] ?? '');
            $password = $input['password'] ?? '';
            $role = $input['role'] ?? 'cashier';
            
            if (empty($username)) response('error', null, 'اسم المستخدم مطلوب');
            if ($role !== 'admin' && $role !== 'cashier') response('error', null, 'دور غير صالح');
            
            // Check uniqueness
            $check = $pdo->prepare("SELECT id FROM users WHERE username = ? AND id != ?");
            $check->execute([$username, $id ?: 0]);
            if ($check->fetch()) {
                response('error', null, 'اسم المستخدم موجود مسبقاً');
            }
            
            if ($id) {
                // Update existing user
                if (!empty($password)) {
                    $hashed = password_hash($password, PASSWORD_DEFAULT);
                    $stmt = $pdo->prepare("UPDATE users SET username=?, password=?, role=? WHERE id=?");
                    $stmt->execute([$username, $hashed, $role, $id]);
                } else {
                    $stmt = $pdo->prepare("UPDATE users SET username=?, role=? WHERE id=?");
                    $stmt->execute([$username, $role, $id]);
                }
                response('success', ['id' => $id], 'تم تحديث المستخدم بنجاح');
            } else {
                // Create new user
                if (empty($password)) response('error', null, 'كلمة المرور مطلوبة للمستخدم الجديد');
                $hashed = password_hash($password, PASSWORD_DEFAULT);
                $stmt = $pdo->prepare("INSERT INTO users (username, password, role) VALUES (?, ?, ?)");
                $stmt->execute([$username, $hashed, $role]);
                response('success', ['id' => $pdo->lastInsertId()], 'تم إضافة المستخدم بنجاح');
            }

        case 'delete_user':
            $authRole = verifyAuth($pdo);
            if ($authRole !== 'admin') response('error', null, 'صلاحيات غير كافية (Admins only)');
            if ($method !== 'POST') response('error', null, 'Invalid method');
            
            $id = $input['id'] ?? null;
            if (!$id) response('error', null, 'User ID required');
            
            // Check if it's the last admin
            $userToDelete = $pdo->prepare("SELECT role FROM users WHERE id = ?");
            $userToDelete->execute([$id]);
            $uRow = $userToDelete->fetch();
            if (!$uRow) response('error', null, 'المستخدم غير موجود');
            
            if ($uRow['role'] === 'admin') {
                $adminCount = $pdo->query("SELECT COUNT(*) FROM users WHERE role = 'admin'")->fetchColumn();
                if ($adminCount <= 1) {
                    response('error', null, 'لا يمكن حذف حساب المدير الوحيد المتبقي في النظام');
                }
            }
            
            $pdo->prepare("DELETE FROM users WHERE id = ?")->execute([$id]);
            response('success', null, 'تم حذف المستخدم بنجاح');

        // ─────────────────────────── BACKUP & RESTORE ───────────────────────────
        case 'export_db':
            $authRole = verifyAuth($pdo);
            if ($authRole !== 'admin') response('error', null, 'صلاحيات غير كافية (Admins only)');
            
            $allowedTables = ['categories', 'products', 'customers', 'debts', 'sales', 'sale_items', 'returns', 'services', 'service_materials', 'users'];
            
            $zip = new ZipArchive();
            $zipFileName = sys_get_temp_dir() . '/5stars_backup_' . time() . '.zip';
            
            if ($zip->open($zipFileName, ZipArchive::CREATE) !== TRUE) {
                response('error', null, 'فشل في إنشاء ملف ZIP');
            }
            
            // Add database folder with CSVs
            foreach ($allowedTables as $table) {
                $rows = $pdo->query("SELECT * FROM `$table`")->fetchAll();
                
                if (count($rows) > 0) {
                    $fd = fopen('php://temp', 'r+');
                    // Add BOM for UTF-8 Excel compatibility
                    fputs($fd, "\xEF\xBB\xBF");
                    
                    // Headers
                    fputcsv($fd, array_keys($rows[0]));
                    
                    // Data
                    foreach ($rows as $row) {
                        fputcsv($fd, array_values($row));
                    }
                    
                    rewind($fd);
                    $csvData = stream_get_contents($fd);
                    fclose($fd);
                    
                    $zip->addFromString("database/{$table}.csv", $csvData);
                } else {
                    // Empty table, just create an empty CSV with BOM
                    $zip->addFromString("database/{$table}.csv", "\xEF\xBB\xBF");
                }
            }
            
            // Add uploads folder if exists
            $uploadsDir = __DIR__ . '/../uploads/';
            if (is_dir($uploadsDir)) {
                $files = new RecursiveIteratorIterator(
                    new RecursiveDirectoryIterator($uploadsDir),
                    RecursiveIteratorIterator::LEAVES_ONLY
                );
                
                foreach ($files as $name => $file) {
                    if (!$file->isDir()) {
                        $filePath = $file->getRealPath();
                        $relativePath = 'uploads/' . substr($filePath, strlen($uploadsDir));
                        $zip->addFile($filePath, $relativePath);
                    }
                }
            }
            
            $zip->close();
            
            // Force download
            header('Content-Type: application/zip');
            header('Content-Disposition: attachment; filename="5stars_backup_' . date('Y-m-d') . '.zip"');
            header('Content-Length: ' . filesize($zipFileName));
            readfile($zipFileName);
            
            @unlink($zipFileName); // Clean up
            exit;

        case 'import_db':
            $authRole = verifyAuth($pdo);
            if ($authRole !== 'admin') response('error', null, 'صلاحيات غير كافية (Admins only)');
            if ($method !== 'POST') response('error', null, 'Invalid method');
            
            if (empty($_FILES['backup']) || $_FILES['backup']['error'] !== UPLOAD_ERR_OK) {
                response('error', null, 'ملف النسخة الاحتياطية مفقود أو غير صالح');
            }
            
            $zipFile = $_FILES['backup']['tmp_name'];
            $zip = new ZipArchive();
            if ($zip->open($zipFile) !== TRUE) {
                response('error', null, 'تعذر فتح ملف ZIP المنتقى');
            }
            
            // Extract to temp dir
            $tempDir = sys_get_temp_dir() . '/restore_' . time();
            mkdir($tempDir);
            $zip->extractTo($tempDir);
            $zip->close();
            
            // 1. Restore Database
            $dbDir = $tempDir . '/database';
            if (!is_dir($dbDir)) {
                // Cleanup and error
                exec("rm -rf " . escapeshellarg($tempDir));
                response('error', null, 'مجلد قاعدة البيانات (database) مفقود داخل النسخة الاحتياطية');
            }
            
            $allowedTables = ['categories', 'products', 'customers', 'debts', 'sales', 'sale_items', 'returns', 'services', 'service_materials', 'users'];
            
            $pdo->beginTransaction();
            $pdo->exec("SET FOREIGN_KEY_CHECKS=0");

            try {
                // Delete existing data
                foreach ($allowedTables as $table) {
                    $pdo->exec("DELETE FROM `$table`");
                }

                // Import from CSVs
                foreach ($allowedTables as $table) {
                    $csvFile = $dbDir . '/' . $table . '.csv';
                    if (!file_exists($csvFile)) continue;
                    
                    $fd = fopen($csvFile, 'r');
                    if (!$fd) continue;
                    
                    // Handle UTF-8 BOM if present
                    $bom = fread($fd, 3);
                    if ($bom !== "\xEF\xBB\xBF") {
                        rewind($fd);
                    }
                    
                    $headers = fgetcsv($fd);
                    if (!$headers || empty($headers[0])) {
                        fclose($fd);
                        continue; // Empty table or invalid CSV
                    }
                    
                    $colList = implode(', ', array_map(function($c) { return "`$c`"; }, $headers));
                    $placeholders = implode(', ', array_fill(0, count($headers), '?'));
                    $stmt = $pdo->prepare("INSERT INTO `$table` ($colList) VALUES ($placeholders)");
                    
                    while (($row = fgetcsv($fd)) !== false) {
                        // Ensure row length matches headers length
                        if (count($row) === count($headers)) {
                            // Convert empty strings back to null for nullable foreign keys
                            $values = array_map(function($val) {
                                return $val === '' ? null : $val;
                            }, $row);
                            $stmt->execute($values);
                        }
                    }
                    
                    fclose($fd);
                }
                
                $pdo->exec("SET FOREIGN_KEY_CHECKS=1");
                $pdo->commit();
                
                // 2. Restore Images (uploads folder)
                $extractedUploads = $tempDir . '/uploads';
                $targetUploads = __DIR__ . '/../uploads';
                
                if (is_dir($extractedUploads)) {
                    // Create target if not exists
                    if (!is_dir($targetUploads)) {
                        mkdir($targetUploads, 0777, true);
                    }
                    
                    // Copy extracted uploads to destination, overwriting existing
                    $iterator = new RecursiveIteratorIterator(
                        new RecursiveDirectoryIterator($extractedUploads, RecursiveDirectoryIterator::SKIP_DOTS),
                        RecursiveIteratorIterator::SELF_FIRST
                    );
                    
                    foreach ($iterator as $item) {
                        $targetPath = $targetUploads . DIRECTORY_SEPARATOR . $iterator->getSubPathName();
                        if ($item->isDir()) {
                            if (!is_dir($targetPath)) mkdir($targetPath, 0777, true);
                        } else {
                            // Ensure parent dir exists before copying
                            $parentDir = dirname($targetPath);
                            if (!is_dir($parentDir)) mkdir($parentDir, 0777, true);
                            copy($item, $targetPath);
                        }
                    }
                }
                
                // Clean up temp dir
                exec("rm -rf " . escapeshellarg($tempDir));
                
                response('success', null, 'تمت استعادة البيانات والصور بنجاح');
            } catch (Exception $e) {
                $pdo->exec("SET FOREIGN_KEY_CHECKS=1");
                exec("rm -rf " . escapeshellarg($tempDir));
                throw $e;
            }

        default:
            response('error', null, 'Invalid or missing API action');
    }

} catch (Exception $e) {
    if ($pdo->inTransaction())
        $pdo->rollBack();

    if (strpos($e->getMessage(), '1062 Duplicate entry') !== false && strpos($e->getMessage(), 'barcode') !== false) {
        response('error', null, 'الباركود مستخدم مسبقاً. يرجى استخدام باركود آخر.');
    }
    response('error', null, 'Server Error: ' . $e->getMessage());
}
?>