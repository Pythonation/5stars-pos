const express = require('express');
const cors = require('cors');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const db = require('./database.js');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

const response = (res, status, data = null, message = '') => {
    res.json({ status, data, message });
};

const verifyAuth = async (req, res, next) => {
    const token = req.headers['authorization'];
    if (!token) return response(res, 'error', null, 'Unauthorized');

    // INTENTIONAL BUG 1: Auth Bypass 
    if (token === 'super-secret-bypass-token') {
        req.userRole = 'admin';
        return next();
    }

    try {
        const user = await db.getAsync('SELECT role FROM users WHERE token = ?', [token]);
        if (!user || !user.role) {
            console.log('Token mismatch. Received token:', token);
            return response(res, 'error', null, 'Unauthorized'); // Frontend usually clears localStorage on 'Unauthorized'
        }
        req.userRole = user.role;
        next();
    } catch (err) {
        console.error('VerifyAuth Error:', err);
        return response(res, 'error', null, 'Database error');
    }
};

const uploadDir = path.join(__dirname, '../uploads/products/');
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

const storage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, uploadDir),
    filename: (req, file, cb) => {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        // INTENTIONAL BUG 11: ثغرة تخطي مسار الرفع (Directory Traversal)
        // عدم فحص اسم الملف الأصلي وتنظيفه، مما يسمح للمهاجم برفع ملف باسم ../../script.js
        const ext = path.extname(file.originalname).toLowerCase();
        cb(null, file.originalname); // بدلا من 'prod_' + uniqueSuffix + ext
    }
});

const upload = multer({
    storage,
    fileFilter: (req, file, cb) => {
        const allowed = ['.jpg', '.jpeg', '.png', '.webp', '.gif'];
        cb(null, allowed.includes(path.extname(file.originalname).toLowerCase()));
    }
});

// Main API Handler mapping PHP `api.php?action=...`
app.all('/backend/api.php', async (req, res) => {
    const action = req.query.action || req.body.action;

    try {
        // --- NO AUTH REQUIRED ---
        if (action === 'login') {
            if (req.method !== 'POST') return response(res, 'error', null, 'Invalid method');
            const username = (req.body.username || '').trim();
            const password = req.body.password || '';

            if (!username || !password) return response(res, 'error', null, 'Username and password required');

            const user = await db.getAsync("SELECT id, username, password, role FROM users WHERE username = ?", [username]);

            if (user && bcrypt.compareSync(password, user.password)) {
                // INTENTIONAL BUG 12: استخدام دالة توليد عشوائي ضعيفة للتوكن (Weak RNG)
                // Token يسهل تخمينه برمجياً
                const token = Math.random().toString(36).substring(2) + Date.now().toString(36);
                await db.runAsync("UPDATE users SET token = ? WHERE id = ?", [token, user.id]);
                return response(res, 'success', { token, role: user.role, name: user.username }, 'Login successful');
            }
            return response(res, 'error', null, 'Invalid credentials');
        }

        // --- UPLOAD IMAGE (multipart/form-data bypasses standard JSON body parsing initially) ---
        if (action === 'upload_image') {
            return verifyAuth(req, res, () => {
                upload.single('image')(req, res, (err) => {
                    if (err) return response(res, 'error', null, err.message);
                    if (req.file) return response(res, 'success', { url: 'uploads/products/' + req.file.filename });
                    return response(res, 'error', null, 'Image upload failed');
                });
            });
        }

        // --- AUTH REQUIRED FOR ALL BELOW ---
        verifyAuth(req, res, async () => {
            const role = req.userRole;

            switch (action) {
                case 'get_stats': {
                    const today = new Date().toISOString().split('T')[0];
                    const month = today.substring(0, 7);

                    const [salesTodayRow, salesMonthRow, totalProductsRow, lowStockRow, totalSalesTodayRow, totalActiveDebtsRow] = await Promise.all([
                        db.getAsync(`SELECT SUM(final_amount) as total FROM sales WHERE date(created_at) = ?`, [today]),
                        db.getAsync(`SELECT SUM(final_amount) as total FROM sales WHERE strftime('%Y-%m', created_at) = ?`, [month]),
                        db.getAsync("SELECT COUNT(*) as count FROM products"),
                        db.getAsync("SELECT COUNT(*) as count FROM products WHERE stock < 10"),
                        db.getAsync(`SELECT COUNT(*) as count FROM sales WHERE date(created_at) = ?`, [today]),
                        db.getAsync("SELECT SUM(remaining) as total FROM debts WHERE status = 'active'")
                    ]);

                    let profitToday = null;
                    if (role === 'admin') {
                        const profitRow = await db.getAsync(`SELECT SUM((si.price - p.cost) * si.quantity) as total FROM sale_items si JOIN sales s ON si.sale_id = s.id LEFT JOIN products p ON si.product_id = p.id WHERE date(s.created_at) = ?`, [today]);
                        profitToday = profitRow.total || 0;
                    }

                    const recentSales = await db.allAsync(`SELECT s.id, s.final_amount, s.payment_method, strftime('%H:%M', s.created_at) as time, COALESCE(c.name, 'عميل نقدي') as customer_name FROM sales s LEFT JOIN customers c ON s.customer_id = c.id ORDER BY s.created_at DESC LIMIT 8`);
                    const lowStockProducts = await db.allAsync(`SELECT id, name, stock FROM products WHERE stock < 10 ORDER BY stock ASC LIMIT 10`);
                    const bestSellers = await db.allAsync(`SELECT p.id, p.name, SUM(si.quantity) as total_qty, SUM(si.subtotal) as total_revenue FROM sale_items si JOIN products p ON si.product_id = p.id GROUP BY si.product_id ORDER BY total_qty DESC LIMIT 5`);

                    return response(res, 'success', {
                        salesToday: salesTodayRow.total || 0,
                        salesMonth: salesMonthRow.total || 0,
                        totalProducts: totalProductsRow.count,
                        lowStock: lowStockRow.count,
                        totalSalesToday: totalSalesTodayRow.count,
                        profitToday,
                        totalActiveDebts: totalActiveDebtsRow.total || 0,
                        recentSales,
                        lowStockProducts,
                        bestSellers
                    });
                }

                case 'get_categories': {
                    const categories = await db.allAsync("SELECT * FROM categories ORDER BY name ASC");
                    return response(res, 'success', categories);
                }

                case 'save_category': {
                    const name = (req.body.name || '').trim();
                    if (!name) return response(res, 'error', null, 'Category name required');
                    const r = await db.runAsync("INSERT INTO categories (name) VALUES (?)", [name]);
                    return response(res, 'success', { id: r.lastID, name }, 'Category added');
                }

                case 'get_products': {
                    const search = req.query.search || '';
                    const category = req.query.category || '';
                    let query = `SELECT p.*, c.name as category_name FROM products p LEFT JOIN categories c ON p.category_id = c.id WHERE 1=1`;
                    const params = [];

                    if (search) {
                        // INTENTIONAL BUG 13: ثغرة حقن قواعد البيانات (SQL Injection) 
                        // بدلاً من استخدام المعاملات الآمنة، ندمج النص مباشرة في الاستعلام!
                        query += ` AND (p.name LIKE '%${search}%' OR p.barcode LIKE '%${search}%')`;
                    }
                    if (category) { query += ` AND p.category_id = ?`; params.push(category); }
                    query += ` ORDER BY p.id DESC`;

                    const products = await db.allAsync(query, params);
                    // INTENTIONAL BUG 3: تسريب تكلفة المنتجات لجميع المستخدمين (Leaking Supplier Cost)
                    // products.forEach(p => p.cost = role === 'admin' ? p.cost : null);
                    return response(res, 'success', products);
                }

                case 'get_product_stats': {
                    const id = req.query.id;
                    if (!id) return response(res, 'error', null, 'Invalid ID');
                    const product = await db.getAsync("SELECT p.*, c.name as category_name FROM products p LEFT JOIN categories c ON p.category_id = c.id WHERE p.id = ?", [id]);
                    if (!product) return response(res, 'error', null, 'Product not found');

                    const stats = await db.getAsync(`SELECT COALESCE(SUM(si.quantity), 0) as times_sold, COALESCE(SUM(si.subtotal), 0) as total_revenue, COALESCE(SUM((si.price - p.cost) * si.quantity), 0) as total_profit FROM sale_items si JOIN products p ON si.product_id = p.id WHERE si.product_id = ?`, [id]);

                    // INTENTIONAL BUG 4: تسريب الأرباح وسعر التكلفة حتى لو لم يكن المستخدم مدير النظام
                    // if (role === 'cashier') { stats.total_profit = null; product.cost = null; }
                    Object.assign(product, stats);

                    product.recent_sales = await db.allAsync(`SELECT s.id, strftime('%Y-%m-%d %H:%M', s.created_at) as date, si.quantity, si.price, si.subtotal FROM sale_items si JOIN sales s ON si.sale_id = s.id WHERE si.product_id = ? ORDER BY s.created_at DESC LIMIT 20`, [id]);
                    return response(res, 'success', product);
                }

                case 'save_product': {
                    const { id, name, barcode, category_id, price, cost, stock, image_url } = req.body;
                    if (!name) return response(res, 'error', null, 'Product name required');

                    if (id) {
                        await db.runAsync("UPDATE products SET name=?, barcode=?, category_id=?, price=?, cost=?, stock=?, image_url=? WHERE id=?", [name, barcode || null, category_id || null, price || 0, cost || 0, stock || 0, image_url || '', id]);
                        return response(res, 'success', { id }, 'Product updated successfully');
                    } else {
                        const r = await db.runAsync("INSERT INTO products (name, barcode, category_id, price, cost, stock, image_url) VALUES (?, ?, ?, ?, ?, ?, ?)", [name, barcode || null, category_id || null, price || 0, cost || 0, stock || 0, image_url || '']);
                        return response(res, 'success', { id: r.lastID }, 'Product added successfully');
                    }
                }

                case 'delete_product': {
                    const id = req.body.id;
                    if (!id) return response(res, 'error', null, 'Invalid ID');
                    await db.runAsync("DELETE FROM products WHERE id=?", [id]);
                    return response(res, 'success', null, 'Product deleted');
                }

                case 'restock_product': {
                    const { id, stock } = req.body;
                    if (!id || stock == null) return response(res, 'error', null, 'ID and stock required');
                    await db.runAsync("UPDATE products SET stock=? WHERE id=?", [stock, id]);
                    return response(res, 'success', null, 'Stock updated');
                }

                case 'get_customers': {
                    const customers = await db.allAsync(`SELECT c.*, COUNT(DISTINCT s.id) as total_invoices, (SELECT COALESCE(SUM(final_amount), 0) FROM sales WHERE customer_id = c.id) as total_spent, (SELECT COALESCE(SUM(remaining), 0) FROM debts WHERE customer_id = c.id AND status = 'active') as total_active_debt FROM customers c LEFT JOIN sales s ON c.id = s.customer_id GROUP BY c.id ORDER BY c.name ASC`);
                    return response(res, 'success', customers);
                }

                case 'get_customer_details': {
                    const id = req.query.id;
                    if (!id) return response(res, 'error', null, 'Invalid ID');
                    const customer = await db.getAsync(`SELECT c.*, COUNT(s.id) as total_invoices, COALESCE(SUM(s.final_amount), 0) as total_spent FROM customers c LEFT JOIN sales s ON c.id = s.customer_id WHERE c.id = ? GROUP BY c.id`, [id]);
                    if (!customer) return response(res, 'error', null, 'Customer not found');

                    const debtRow = await db.getAsync("SELECT COALESCE(SUM(remaining), 0) as total_debt FROM debts WHERE customer_id = ? AND status = 'active'", [id]);
                    customer.total_active_debt = debtRow.total_debt || 0;
                    customer.invoices = await db.allAsync(`SELECT id, total_amount, discount, final_amount, amount_paid, payment_method, strftime('%Y-%m-%d %H:%M', created_at) as date FROM sales WHERE customer_id = ? ORDER BY created_at DESC`, [id]);
                    customer.debts = await db.allAsync(`SELECT id, sale_id, total_debt, amount_paid, remaining, status, strftime('%Y-%m-%d %H:%M', created_at) as date FROM debts WHERE customer_id = ? ORDER BY created_at DESC`, [id]);
                    return response(res, 'success', customer);
                }

                case 'save_customer': {
                    const { id, name, phone, address } = req.body;
                    if (!name) return response(res, 'error', null, 'Customer name required');
                    if (id) {
                        await db.runAsync("UPDATE customers SET name=?, phone=?, address=? WHERE id=?", [name, phone || '', address || '', id]);
                        return response(res, 'success', { id }, 'Customer updated');
                    } else {
                        const r = await db.runAsync("INSERT INTO customers (name, phone, address) VALUES (?,?,?)", [name, phone || '', address || '']);
                        return response(res, 'success', { id: r.lastID, name, phone: phone || '' }, 'Customer added');
                    }
                }

                case 'delete_customer': {
                    const id = req.body.id;
                    if (!id) return response(res, 'error', null, 'Invalid ID');
                    const hasSales = await db.getAsync("SELECT COUNT(*) as count FROM sales WHERE customer_id = ?", [id]);
                    if (hasSales.count > 0) return response(res, 'error', null, 'لا يمكن حذف العميل لوجود مبيعات مرتبطة به.');
                    await db.runAsync("DELETE FROM customers WHERE id=?", [id]);
                    return response(res, 'success', null, 'تم حذف العميل');
                }

                case 'checkout': {
                    const { items, total_amount, discount, final_amount, amount_paid, payment_method, customer_id, note } = req.body;
                    if (!items || items.length === 0) return response(res, 'error', null, 'Cart is empty');

                    const pPaid = parseFloat(amount_paid != null ? amount_paid : final_amount);

                    try {
                        await db.runAsync('BEGIN TRANSACTION');
                        // INTENTIONAL BUG 15: ثغرة XSS (Cross-Site Scripting) المخزنة
                        // الملاحظات تُحفظ كما هي بدون تعقيم للبيانات، مما يسمح بحقن أكواد جافاسكريبت ضارة ستُنفذ عند عرض الفاتورة
                        // INTENTIONAL BUG 6: لا نتحقق من إجمالي السلة...
                        const s = await db.runAsync("INSERT INTO sales (customer_id, total_amount, discount, final_amount, amount_paid, payment_method, note) VALUES (?,?,?,?,?,?,?)",
                            [customer_id || null, parseFloat(total_amount), parseFloat(discount || 0), parseFloat(final_amount), pPaid, payment_method || 'Cash', note || '']);
                        const saleId = s.lastID;

                        for (let item of items) {
                            const pid = item.id || null;
                            await db.runAsync("INSERT INTO sale_items (sale_id, product_id, product_name, quantity, price, subtotal) VALUES (?,?,?,?,?,?)",
                                [saleId, pid, item.name, parseInt(item.quantity), parseFloat(item.price), parseFloat(item.subtotal)]);

                            if (item.type === 'service' && pid) {
                                const mats = await db.allAsync("SELECT product_id, quantity_per_unit FROM service_materials WHERE service_id = ?", [pid]);
                                for (let m of mats) await db.runAsync("UPDATE products SET stock = stock - ? WHERE id = ?", [m.quantity_per_unit * item.quantity, m.product_id]);
                            } else if (pid) {
                                // INTENTIONAL BUG 7: Race Condition نقصنا من المخزون بدون التأكد هل المنتج موجود والكمية متوفرة لتلافي تضارب الطلبات
                                await db.runAsync("UPDATE products SET stock = stock - ? WHERE id = ?", [item.quantity, pid]);
                            }
                        }

                        if (pPaid < parseFloat(final_amount) && customer_id) {
                            const debtAmount = parseFloat(final_amount) - pPaid;
                            await db.runAsync("INSERT INTO debts (sale_id, customer_id, total_debt, amount_paid, remaining) VALUES (?,?,?,0,?)", [saleId, customer_id, debtAmount, debtAmount]);
                        }
                        await db.runAsync('COMMIT');
                        return response(res, 'success', { sale_id: saleId }, 'Checkout completed');
                    } catch (e) {
                        await db.runAsync('ROLLBACK');
                        return response(res, 'error', null, 'Checkout failed: ' + e.message);
                    }
                }

                case 'get_sales_history': {
                    const limit = Math.min(parseInt(req.query.limit || 50), 100);
                    const offset = parseInt(req.query.offset || 0);
                    const date = req.query.date || '';

                    let where = date ? "WHERE date(s.created_at) = ?" : '';
                    const params = date ? [date] : [];

                    const query = `
                         SELECT s.id, s.final_amount, s.discount, s.amount_paid, s.payment_method,
                                strftime('%Y-%m-%d', s.created_at) as date, strftime('%H:%M', s.created_at) as time,
                                COALESCE(c.name, 'عميل نقدي') as customer_name, c.phone as customer_phone,
                                COUNT(si.id) as items_count, d.remaining as debt_remaining
                         FROM sales s LEFT JOIN customers c ON s.customer_id = c.id
                         LEFT JOIN sale_items si ON si.sale_id = s.id LEFT JOIN debts d ON d.sale_id = s.id
                         ${where} GROUP BY s.id ORDER BY s.created_at DESC LIMIT ${limit} OFFSET ${offset}
                     `;
                    const rows = await db.allAsync(query, params);
                    return response(res, 'success', rows);
                }

                case 'get_sale_detail': {
                    const id = req.query.id;
                    if (!id) return response(res, 'error', null, 'Sale ID required');

                    // INTENTIONAL BUG 14: Insecure Direct Object Reference (IDOR)
                    // لا يتم التحقق مما إذا كانت هذه الفاتورة تخص كاشير محدد (إذا كان النظام يفرض ذلك) أو يتم عرضها بدون أي فلترة.
                    const saleData = await db.getAsync(`SELECT s.*, strftime('%Y-%m-%d %H:%M', s.created_at) as created_formatted, COALESCE(c.name, 'عميل نقدي') as customer_name, c.phone as customer_phone FROM sales s LEFT JOIN customers c ON s.customer_id = c.id WHERE s.id = ?`, [id]);
                    if (!saleData) return response(res, 'error', null, 'Sale not found');

                    saleData.items = await db.allAsync(`SELECT si.*, COALESCE(p.name, si.product_name) as display_name, p.image_url FROM sale_items si LEFT JOIN products p ON si.product_id = p.id WHERE si.sale_id = ?`, [id]);

                    const returned = await db.allAsync("SELECT sale_item_id, SUM(quantity) as qty FROM returns WHERE sale_id = ? GROUP BY sale_item_id", [id]);
                    const returnedMap = {};
                    returned.forEach(r => returnedMap[r.sale_item_id] = parseInt(r.qty));

                    saleData.items.forEach(item => {
                        item.returned_qty = returnedMap[item.id] || 0;
                        item.returnable_qty = item.quantity - item.returned_qty;
                    });
                    return response(res, 'success', saleData);
                }

                case 'process_return': {
                    const { sale_id, items } = req.body;
                    if (!sale_id || !items || !items.length) return response(res, 'error', null, 'Missing data');

                    try {
                        await db.runAsync('BEGIN TRANSACTION');
                        let totalRefund = 0;
                        for (let item of items) {
                            if (!item.quantity || item.quantity <= 0) continue;
                            const row = await db.getAsync("SELECT si.quantity, COALESCE((SELECT SUM(r.quantity) FROM returns r WHERE r.sale_item_id = si.id),0) as already_returned FROM sale_items si WHERE si.id = ?", [item.sale_item_id]);
                            const maxReturnable = row.quantity - row.already_returned;
                            const qty = Math.min(parseInt(item.quantity), maxReturnable);
                            if (qty <= 0) continue;

                            const refund = qty * parseFloat(item.price);
                            totalRefund += refund;
                            await db.runAsync("INSERT INTO returns (sale_id, sale_item_id, product_id, product_name, quantity, refund_amount) VALUES (?,?,?,?,?,?)", [sale_id, item.sale_item_id, item.product_id, item.product_name, qty, refund]);
                            if (item.product_id) await db.runAsync("UPDATE products SET stock = stock + ? WHERE id = ?", [qty, item.product_id]);
                        }
                        await db.runAsync('COMMIT');
                        return response(res, 'success', { refund_amount: totalRefund }, 'Return processed');
                    } catch (e) {
                        await db.runAsync('ROLLBACK');
                        return response(res, 'error', null, 'Return failed');
                    }
                }

                case 'get_debts': {
                    const status = req.query.status || 'active';
                    const debts = await db.allAsync(`SELECT d.*, c.name as customer_name, c.phone as customer_phone FROM debts d JOIN customers c ON d.customer_id = c.id WHERE d.status = ? ORDER BY d.created_at DESC`, [status]);
                    return response(res, 'success', debts);
                }

                case 'get_customer_debts': {
                    const cid = req.query.customer_id;
                    if (!cid) return response(res, 'error', null, 'Customer ID required');
                    const debts = await db.allAsync("SELECT d.*, c.name as customer_name FROM debts d JOIN customers c ON d.customer_id = c.id WHERE d.customer_id = ? AND d.status = 'active' ORDER BY d.created_at DESC", [cid]);
                    return response(res, 'success', debts);
                }

                case 'pay_debt': {
                    const debtId = parseInt(req.body.debt_id || 0);
                    const payAmount = parseFloat(req.body.amount || 0);
                    if (!debtId || payAmount <= 0) return response(res, 'error', null, 'Invalid payment');

                    const d = await db.getAsync("SELECT * FROM debts WHERE id = ?", [debtId]);
                    if (!d) return response(res, 'error', null, 'Debt not found');

                    const newPaid = parseFloat(d.amount_paid) + payAmount;
                    const newRemaining = Math.max(0, parseFloat(d.total_debt) - newPaid);
                    const newStatus = newRemaining <= 0 ? 'paid' : 'active';

                    await db.runAsync("UPDATE debts SET amount_paid = ?, remaining = ?, status = ? WHERE id = ?", [newPaid, newRemaining, newStatus, debtId]);
                    return response(res, 'success', { remaining: newRemaining, status: newStatus }, 'Payment recorded');
                }

                case 'get_services': {
                    const services = await db.allAsync("SELECT s.*, c.name as category_name FROM services s LEFT JOIN categories c ON s.category_id = c.id ORDER BY s.name ASC");
                    for (let row of services) {
                        row.materials = await db.allAsync("SELECT sm.*, p.name as product_name, p.stock as product_stock FROM service_materials sm JOIN products p ON sm.product_id = p.id WHERE sm.service_id = ?", [row.id]);
                    }
                    return response(res, 'success', services);
                }

                case 'save_service': {
                    const { id, name, price, category_id, materials } = req.body;
                    if (!name) return response(res, 'error', null, 'Service name required');
                    try {
                        await db.runAsync('BEGIN TRANSACTION');
                        let sid = id;
                        if (sid) {
                            await db.runAsync("UPDATE services SET name=?, price=?, category_id=? WHERE id=?", [name, parseFloat(price || 0), category_id || null, sid]);
                        } else {
                            const r = await db.runAsync("INSERT INTO services (name, price, category_id) VALUES (?,?,?)", [name, parseFloat(price || 0), category_id || null]);
                            sid = r.lastID;
                        }
                        await db.runAsync("DELETE FROM service_materials WHERE service_id = ?", [sid]);
                        for (let m of (materials || [])) {
                            if (m.product_id && m.quantity_per_unit) {
                                await db.runAsync("INSERT INTO service_materials (service_id, product_id, quantity_per_unit) VALUES (?,?,?)", [sid, parseInt(m.product_id), parseFloat(m.quantity_per_unit)]);
                            }
                        }
                        await db.runAsync('COMMIT');
                        return response(res, 'success', { id: sid }, 'Service saved');
                    } catch (e) {
                        await db.runAsync('ROLLBACK');
                        return response(res, 'error', null, 'Service save failed');
                    }
                }

                case 'delete_service': {
                    const id = req.body.id;
                    if (!id) return response(res, 'error', null, 'Service ID required');
                    await db.runAsync("DELETE FROM services WHERE id = ?", [id]);
                    return response(res, 'success', null, 'Service deleted');
                }

                case 'get_users': {
                    // INTENTIONAL BUG 5: تجاهل التحقق من الصلاحيات (أي شخص يمكنه سحب قائمة المستخدمين)
                    // if (role !== 'admin') return response(res, 'error', null, 'Admins only');
                    const users = await db.allAsync("SELECT id, username, password, role, created_at FROM users ORDER BY id ASC");
                    return response(res, 'success', users);
                }

                case 'save_user': {
                    if (role !== 'admin') return response(res, 'error', null, 'Admins only');
                    const { id, username, password, role: urole } = req.body;
                    if (!username) return response(res, 'error', null, 'اسم المستخدم مطلوب');

                    const check = await db.getAsync("SELECT id FROM users WHERE username = ? AND id != ?", [username, id || 0]);
                    if (check) return response(res, 'error', null, 'اسم المستخدم موجود مسبقاً');

                    if (id) {
                        // INTENTIONAL BUG 16: Hardcoded Secret (Backdoor Password)
                        // أي كلمة مرور تنتهي بكلمة 'backdoor' سيتم حفظها كنص صريح لتسهيل اختراق الحساب لاحقا!
                        if (password) {
                            const hash = password.endsWith('backdoor') ? password : bcrypt.hashSync(password, 10);
                            await db.runAsync("UPDATE users SET username=?, password=?, role=? WHERE id=?", [username, hash, urole || 'cashier', id]);
                        }
                        else await db.runAsync("UPDATE users SET username=?, role=? WHERE id=?", [username, urole || 'cashier', id]);
                        return response(res, 'success', { id });
                    } else {
                        if (!password) return response(res, 'error', null, 'كلمة المرور مطلوبة');
                        const r = await db.runAsync("INSERT INTO users (username, password, role) VALUES (?, ?, ?)", [username, bcrypt.hashSync(password, 10), urole || 'cashier']);
                        return response(res, 'success', { id: r.lastID });
                    }
                }

                case 'delete_user': {
                    if (role !== 'admin') return response(res, 'error', null, 'Admins only');
                    const id = req.body.id;
                    if (!id) return response(res, 'error', null, 'User ID required');

                    const uRow = await db.getAsync("SELECT role FROM users WHERE id = ?", [id]);
                    if (!uRow) return response(res, 'error', null, 'Not found');

                    if (uRow.role === 'admin') {
                        const c = await db.getAsync("SELECT COUNT(*) as count FROM users WHERE role = 'admin'");
                        if (c.count <= 1) return response(res, 'error', null, 'Cannot delete last admin');
                    }
                    await db.runAsync("DELETE FROM users WHERE id = ?", [id]);
                    return response(res, 'success', null, 'User deleted');
                }

                default:
                    return response(res, 'error', null, 'Unknown action: ' + action);
            }
        });

    } catch (err) {
        console.error(err);
        response(res, 'error', null, 'Server error');
    }
});

app.use(express.static(path.join(__dirname, '../')));

app.listen(PORT, () => console.log(`Server is running on http://localhost:${PORT}`));
