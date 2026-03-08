// app.js — 5stars POS v2.0 (Full Feature)
'use strict';

const API = '/backend/api.php';

// ═══════════════════════════════════════
//  STATE
// ═══════════════════════════════════════
const state = {
    products: [],
    categories: [],
    customers: [],
    cart: [],
    currentCategory: 'all',
    searchQuery: '',
    paymentMethod: 'Cash',
    customerId: null,
    // for reprint
    lastSaleData: null,
    lastSaleId: null,
    // settings
    currency: localStorage.getItem('s_currency') || 'د.م',
    taxRate: parseFloat(localStorage.getItem('s_tax_rate')) || 0,
    autoPrint: localStorage.getItem('s_auto_print') !== 'false',
    // auth
    token: localStorage.getItem('pos_token') || null,
    role: localStorage.getItem('pos_role') || null,
    username: localStorage.getItem('pos_username') || null
};

// ═══════════════════════════════════════
//  API HELPER
// ═══════════════════════════════════════
async function api(action, method = 'GET', data = null, params = {}) {
    try {
        const url = new URL(API, location.href);
        url.searchParams.set('action', action);
        Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));

        const opts = { method, headers: {} };
        if (state.token) {
            opts.headers['Authorization'] = state.token;
        }

        if (data) {
            if (!(data instanceof FormData)) {
                opts.headers['Content-Type'] = 'application/json';
                opts.body = JSON.stringify(data);
            } else {
                opts.body = data;
            }
        }

        const res = await fetch(url, opts);
        if (res.status === 401) {
            handleLogout();
            throw new Error('انتهت صلاحية الجلسة، الرجاء تسجيل الدخول مجدداً');
        }
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        if (json.status === 'error') throw new Error(json.message);
        return json.data;
    } catch (err) {
        showToast(err.message || 'خطأ في الاتصال', 'error');
        console.error('[API Error]', action, err);
        return null;
    }
}

// ═══════════════════════════════════════
//  INIT
// ═══════════════════════════════════════
document.addEventListener('DOMContentLoaded', () => {
    // ═══════════════════════════════════════
    // SETTINGS LOGIC
    // ═══════════════════════════════════════
    function initSettings() {
        const sName = document.getElementById('s_store_name');
        const sPhone = document.getElementById('s_store_phone');
        const sDesc = document.getElementById('s_footer_msg');
        const sCurr = document.getElementById('s_currency');
        const sTax = document.getElementById('s_tax_rate');
        const sPrint = document.getElementById('s_auto_print');
        const sTheme = document.getElementById('s_light_theme');

        if (sName) sName.value = localStorage.getItem('s_store_name') || 'مكتبة 5 نجوم';
        if (sPhone) sPhone.value = localStorage.getItem('s_store_phone') || '0500000000';
        if (sDesc) sDesc.value = localStorage.getItem('s_footer_msg') || 'شكراً لزيارتكم! يسعدنا خدمتكم دائماً';
        if (sCurr) sCurr.value = state.currency;
        if (sTax) sTax.value = state.taxRate;
        if (sPrint) sPrint.checked = state.autoPrint;

        // Theme init
        const isLight = localStorage.getItem('s_light_theme') === 'true';
        if (sTheme) sTheme.checked = isLight;
        if (isLight) document.documentElement.classList.add('theme-light');

        document.getElementById('form-settings')?.addEventListener('submit', (e) => {
            e.preventDefault();
            if (sName) localStorage.setItem('s_store_name', sName.value);
            if (sPhone) localStorage.setItem('s_store_phone', sPhone.value);
            if (sDesc) localStorage.setItem('s_footer_msg', sDesc.value);

            if (sCurr) { localStorage.setItem('s_currency', sCurr.value); state.currency = sCurr.value; }
            if (sTax) { localStorage.setItem('s_tax_rate', sTax.value); state.taxRate = parseFloat(sTax.value) || 0; }
            if (sPrint) { localStorage.setItem('s_auto_print', sPrint.checked); state.autoPrint = sPrint.checked; }
            if (sTheme) {
                localStorage.setItem('s_light_theme', sTheme.checked);
                if (sTheme.checked) document.documentElement.classList.add('theme-light');
                else document.documentElement.classList.remove('theme-light');
            }

            showToast('تم حفظ الإعدادات بنجاح', 'success');
            renderCart(); // Re-render cart to apply new currency/tax
        });
    }
    initSettings(); // Call initSettings directly within the DOMContentLoaded listener

    // INITIALIZE APP
    initAuth();
    initSettings(); // Call initSettings directly within the DOMContentLoaded listener
    initNavigation();
    initModals();
    initCartEvents();
    initProductModal();
    initCustomerModal();
    initRestockModal();
    initReturns();
    initSalesHistory();
    initInventorySearch();
    initBarcodeScanner();
    initServiceModal();
    initStaffEvents();
    initBackupRestore();

    if (state.token) {
        document.getElementById('login-overlay').style.display = 'none';
        updateProfileUI();
        loadAll();
    } else {
        document.getElementById('login-overlay').style.display = 'flex';
    }

    // Auto-refresh dashboard every 60s
    setInterval(() => {
        const dash = document.getElementById('view-dashboard');
        if (state.token && dash && dash.classList.contains('active')) loadDashboard();
    }, 60000);
});

// ═══════════════════════════════════════
//  AUTHENTICATION
// ═══════════════════════════════════════
function initAuth() {
    const loginForm = document.getElementById('login-form');
    if (loginForm) {
        loginForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const username = document.getElementById('login-username').value;
            const password = document.getElementById('login-password').value;

            const btn = loginForm.querySelector('button[type="submit"]');
            const originalText = btn.innerHTML;
            btn.innerHTML = '<i class="ri-loader-4-line form-spin"></i> جاري التحقق...';
            btn.disabled = true;

            const res = await api('login', 'POST', { username, password });

            btn.innerHTML = originalText;
            btn.disabled = false;

            if (res && res.token) {
                state.token = res.token;
                state.role = res.role;
                state.username = res.name;

                localStorage.setItem('pos_token', res.token);
                localStorage.setItem('pos_role', res.role);
                localStorage.setItem('pos_username', res.name);

                document.getElementById('login-overlay').style.display = 'none';
                loginForm.reset();
                updateProfileUI();
                loadAll();
                showToast('تم تسجيل الدخول بنجاح', 'success');
            }
        });
    }

    const logoutBtn = document.getElementById('btn-logout');
    if (logoutBtn) {
        logoutBtn.addEventListener('click', handleLogout);
    }
}

function handleLogout() {
    state.token = null;
    state.role = null;
    state.username = null;

    localStorage.removeItem('pos_token');
    localStorage.removeItem('pos_role');
    localStorage.removeItem('pos_username');

    document.getElementById('login-overlay').style.display = 'flex';
    // Clear potentially sensitive data from memory when logged out
    state.products = [];
    state.customers = [];
    document.getElementById('inventory-table-body').innerHTML = '';
    document.getElementById('customers-table-body').innerHTML = '';
    document.getElementById('sales-table-body').innerHTML = '';
}

function updateProfileUI() {
    const avatar = document.getElementById('sidebar-avatar');
    const usernameEl = document.getElementById('sidebar-username');
    const roleEl = document.getElementById('sidebar-role');

    if (usernameEl && state.username) {
        usernameEl.textContent = state.username;
        const color = state.role === 'admin' ? '6366f1' : '10b981';
        avatar.src = `https://ui-avatars.com/api/?name=${state.username}&background=${color}&color=fff&bold=true`;
    }

    if (roleEl && state.role) {
        roleEl.textContent = state.role === 'admin' ? 'مدير النظام' : 'كاشير';
    }
}

function loadAll() {
    loadCategories();
    loadProducts();
    loadCustomers();
    loadDashboard();
    if (state.role === 'admin') {
        loadStaff();
    }
}

// ═══════════════════════════════════════
//  NAVIGATION
// ═══════════════════════════════════════
const VIEW_META = {
    pos: { t: 'نقطة البيع', s: 'إدارة المبيعات السريعة' },
    dashboard: { t: 'لوحة القيادة', s: 'نظرة شاملة على الأداء والمبيعات' },
    inventory: { t: 'إدارة المخزون', s: 'المنتجات والأصناف والكميات' },
    sales: { t: 'سجل المبيعات', s: 'جميع الفواتير والعمليات التجارية' },
    customers: { t: 'إدارة العملاء', s: 'قاعدة بيانات العملاء والمشترين' },
    returns: { t: 'إدارة المرتجعات', s: 'استرجاع المنتجات وعكس المخزون' },
    debts: { t: 'المديونيات', s: 'تتبع المبالغ المستحقة على العملاء' },
    services: { t: 'إدارة الخدمات', s: 'الطباعة والتصوير والخدمات المرتبطة بالمخزون' },
    staff: { t: 'إدارة الموظفين', s: 'التحكم في مستخدمي النظام وصلاحياتهم' },
    settings: { t: 'الإعدادات', s: 'إعدادات المتجر والنظام' },
};

function initNavigation() {
    const navItems = document.querySelectorAll('.nav-item[data-target]');
    const views = document.querySelectorAll('.view-section');

    navItems.forEach(item => {
        item.addEventListener('click', e => {
            e.preventDefault();
            const tgt = e.currentTarget.dataset.target;
            if (!tgt) return;

            navItems.forEach(n => n.classList.remove('active'));
            e.currentTarget.classList.add('active');

            views.forEach(v => {
                v.classList.remove('active');
                v.classList.add('hidden');
            });

            const el = document.getElementById(`view-${tgt}`);
            if (el) {
                el.classList.remove('hidden');
                requestAnimationFrame(() => el.classList.add('active'));
            }

            const meta = VIEW_META[tgt] || {};
            document.getElementById('view-title').textContent = meta.t || tgt;
            document.getElementById('view-subtitle').textContent = meta.s || '';

            // Lazy loads per view
            if (tgt === 'sales') loadSalesHistory();
            if (tgt === 'customers') renderCustomers();
            if (tgt === 'dashboard') loadDashboard();
            if (tgt === 'debts') loadDebts();
            if (tgt === 'services') loadServices();
            if (tgt === 'staff' && state.role === 'admin') loadStaff();
            if (tgt === 'pos') { loadServices(); setTimeout(() => document.getElementById('global-search')?.focus(), 100); }
        });
    });

    // Show/hide staff nav based on role
    const staffNav = document.getElementById('nav-staff');
    if (staffNav) {
        staffNav.style.display = state.role === 'admin' ? 'flex' : 'none';
    }

    // Btn from dashboard → sales
    document.getElementById('btn-view-all-sales')?.addEventListener('click', e => {
        e.preventDefault();
        document.getElementById('nav-sales')?.click();
    });

    const notifBtn = document.getElementById('btn-notif');
    const notifDropdown = document.getElementById('notif-dropdown');
    if (notifBtn && notifDropdown) {
        notifBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            notifDropdown.classList.toggle('hidden');
        });
        document.addEventListener('click', (e) => {
            if (!notifDropdown.contains(e.target) && !notifBtn.contains(e.target)) {
                notifDropdown.classList.add('hidden');
            }
        });
    }
}

// Navigate programmatically to a view
function navigateTo(viewName) {
    const navItem = document.getElementById(`nav-${viewName}`);
    if (navItem) navItem.click();
}

// ═══════════════════════════════════════
//  MODALS — generic open/close
// ═══════════════════════════════════════
function initModals() {
    document.querySelectorAll('.btn-close-modal').forEach(btn => {
        btn.addEventListener('click', () => {
            const target = btn.dataset.modal;
            closeModal(target);
        });
    });
    document.querySelectorAll('.modal-overlay').forEach(overlay => {
        overlay.addEventListener('click', e => {
            if (e.target === overlay) closeModal(overlay.id);
        });
    });
    document.addEventListener('keydown', e => {
        if (e.key === 'Escape') document.querySelectorAll('.modal-overlay.active').forEach(m => closeModal(m.id));
    });
}

function openModal(id) {
    const el = document.getElementById(id);
    if (!el) return;

    // Find highest z-index among active modals
    let maxZ = 1000;
    document.querySelectorAll('.modal-overlay.active').forEach(m => {
        let z = parseInt(m.style.zIndex, 10);
        if (isNaN(z)) {
            z = parseInt(window.getComputedStyle(m).zIndex, 10);
        }
        if (!isNaN(z) && z > maxZ) maxZ = z;
    });

    const newZ = maxZ + 20; // Ensure clear stacking order
    el.style.zIndex = newZ.toString();
    const card = el.querySelector('.modal-card');
    if (card) {
        card.style.zIndex = (newZ + 1).toString();
        card.style.position = 'relative';
    }
    el.classList.add('active');
}

function closeModal(id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.remove('active');
    setTimeout(() => {
        if (!el.classList.contains('active')) {
            el.style.zIndex = '';
            const card = el.querySelector('.modal-card');
            if (card) {
                card.style.zIndex = '';
                card.style.position = '';
            }
        }
    }, 300);
}

// ═══════════════════════════════════════
//  LOAD DATA
// ═══════════════════════════════════════
async function loadProducts() {
    const pg = document.getElementById('pos-products');
    if (pg) pg.innerHTML = '<div class="loading-state"><i class="ri-loader-4-line spin"></i>جاري التحميل...</div>';
    const data = await api('get_products');
    if (data) {
        state.products = data;
        renderProducts();
        renderInventoryTable(data);
    }
}

async function loadCategories() {
    const data = await api('get_categories');
    if (data) {
        state.categories = data;
        renderCategories();
        populateCategorySelect();
    }
}

async function loadCustomers() {
    const data = await api('get_customers');
    if (data) {
        state.customers = data;
        populateCustomerSelects();
        renderCustomers();
    }
}

async function loadDashboard() {
    const data = await api('get_stats');
    if (!data) return;

    document.getElementById('stat-sales-today').textContent = fmt(data.salesToday) + ' د.م';
    document.getElementById('stat-sales-month').textContent = fmt(data.salesMonth) + ' د.م';
    document.getElementById('stat-products').textContent = data.totalProducts;
    document.getElementById('stat-low-stock').textContent = data.lowStock;
    document.getElementById('stat-count-today').textContent = data.totalSalesToday + ' فاتورة';

    // New Dashboard Stats
    if (document.getElementById('stat-active-debts')) {
        document.getElementById('stat-active-debts').textContent = fmt(data.totalActiveDebts) + ' د.م';
    }

    const profitCard = document.getElementById('stat-profit-today')?.closest('.stat-card');
    if (profitCard) {
        if (state.role === 'admin') {
            document.getElementById('stat-profit-today').textContent = fmt(data.profitToday) + ' د.م';
            profitCard.style.display = 'flex';
        } else {
            profitCard.style.display = 'none';
        }
    }

    // Notification dot
    const dot = document.getElementById('notif-dot');
    if (dot) dot.style.display = data.lowStock > 0 ? 'block' : 'none';

    // Recent sales
    const tbody = document.getElementById('stat-recent-sales');
    if (tbody) {
        if (data.recentSales?.length) {
            tbody.innerHTML = data.recentSales.map(s => `
                <tr style="cursor:pointer" onclick="navigateTo('sales'); setTimeout(() => showSaleDetail(${s.id}), 300)">
                    <td><strong>#${String(s.id).padStart(5, '0')}</strong></td>
                    <td>${s.time}</td>
                    <td><span style="color:var(--c-text2)">${s.customer_name}</span></td>
                    <td style="font-family:var(--font-mono);font-weight:800;color:var(--c-accent-h)">${fmt(s.final_amount)}</td>
                    <td>${payBadge(s.payment_method)}</td>
                </tr>
            `).join('');
        } else {
            tbody.innerHTML = '<tr><td colspan="5" class="text-center text-muted" style="padding:24px">لا توجد مبيعات حديثة</td></tr>';
        }
    }

    // Low stock
    const lsEl = document.getElementById('low-stock-list');
    const notifList = document.getElementById('notif-list');
    if (lsEl) {
        if (data.lowStockProducts?.length) {
            const lowStockHtml = data.lowStockProducts.map(p => `
                <div class="low-stock-item" style="cursor:pointer" onclick="openProductDetailModal(${p.id})">
                    <span class="name">${p.name}</span>
                    <span class="qty">${p.stock} قطعة</span>
                </div>
            `).join('');
            lsEl.innerHTML = lowStockHtml;
            if (notifList) notifList.innerHTML = lowStockHtml;
        } else {
            const emptyHtml = '<p class="text-muted text-center" style="padding:16px">✓ المخزون جيد</p>';
            lsEl.innerHTML = emptyHtml;
            if (notifList) notifList.innerHTML = emptyHtml;
        }
    }

    // Best sellers
    const bsEl = document.getElementById('best-sellers-list');
    if (bsEl) {
        if (data.bestSellers?.length) {
            bsEl.innerHTML = data.bestSellers.map((p, i) => `
                <div class="best-seller-item" style="cursor:pointer" onclick="openProductDetailModal(${p.id})">
                    <div class="best-seller-rank">${i + 1}</div>
                    <span class="best-seller-name">${p.name}</span>
                    <span class="best-seller-qty">${p.total_qty} قطعة</span>
                </div>
            `).join('');
        } else {
            bsEl.innerHTML = '<p class="text-muted text-center" style="padding:16px">لا توجد بيانات بعد</p>';
        }
    }
}

// Highlight a specific product row in Inventory
function highlightProduct(productId) {
    const row = document.querySelector(`#inventory-table tr[data-id="${productId}"]`);
    if (row) {
        row.scrollIntoView({ behavior: 'smooth', block: 'center' });
        row.style.transition = 'background 0.3s';
        row.style.background = 'var(--c-accent-fade)';
        setTimeout(() => { row.style.background = ''; }, 2500);
    }
}

// ═══════════════════════════════════════
//  POS — PRODUCTS RENDER
// ═══════════════════════════════════════
function renderCategories() {
    const el = document.getElementById('pos-categories');
    if (!el) return;
    let html = `<button class="cat-btn ${state.currentCategory === 'all' ? 'active' : ''}" data-id="all">الكل</button>`;
    state.categories.forEach(c => {
        html += `<button class="cat-btn ${state.currentCategory == c.id ? 'active' : ''}" data-id="${c.id}">${c.name}</button>`;
    });
    el.innerHTML = html;
    el.querySelectorAll('.cat-btn').forEach(btn => {
        btn.addEventListener('click', e => {
            state.currentCategory = e.target.dataset.id;
            renderCategories();
            renderProducts();
        });
    });
}

function renderProducts() {
    const el = document.getElementById('pos-products');
    if (!el) return;

    let list = state.products;
    if (state.currentCategory !== 'all') list = list.filter(p => p.category_id == state.currentCategory);
    if (state.searchQuery) {
        const q = state.searchQuery.toLowerCase();
        list = list.filter(p => p.name.toLowerCase().includes(q) || (p.barcode && p.barcode.includes(q)));
    }

    if (!list.length) {
        el.innerHTML = '<div class="loading-state"><i class="ri-inbox-line"></i>لا توجد منتجات</div>';
        return;
    }

    el.innerHTML = '';
    list.forEach(p => {
        const level = p.stock > 10 ? 'good' : (p.stock > 0 ? 'low' : 'out');
        const img = p.image_url
            ? `<img src="${p.image_url}" loading="lazy" alt="${p.name}">`
            : `<i class="ri-box-3-line"></i>`;
        const card = document.createElement('div');
        card.className = `product-card${p.stock <= 0 ? ' out-of-stock' : ''}`;
        card.innerHTML = `
            <div class="product-stock stock-badge ${level}">${p.stock}</div>
            <div class="product-img-wrap">${img}</div>
            <div class="product-info">
                <h4 class="product-title">${p.name}</h4>
                <p class="product-price">${fmt(p.price)} د.م</p>
            </div>
        `;
        if (p.stock > 0) {
            card.addEventListener('click', () => {
                addToCart(p);
                card.style.transform = 'scale(.95)';
                setTimeout(() => card.style.transform = '', 130);
            });
        }
        el.appendChild(card);
    });

    // Add services to POS grid
    if (typeof servicesData !== 'undefined' && servicesData.length && (state.currentCategory === 'all' || !state.currentCategory)) {
        servicesData.forEach(s => {
            const card = document.createElement('div');
            card.className = 'product-card service-card';
            card.innerHTML = `
                <div class="product-stock stock-badge" style="background:var(--c-accent-fade);color:var(--c-accent-h)">خدمة</div>
                <div class="product-img-wrap"><i class="ri-service-line" style="font-size:28px;color:var(--c-accent-h)"></i></div>
                <div class="product-info">
                    <h4 class="product-title">${s.name}</h4>
                    <p class="product-price">${fmt(s.price)}</p>
                </div>
            `;
            card.addEventListener('click', () => {
                addServiceToCart(s);
                card.style.transform = 'scale(.95)';
                setTimeout(() => card.style.transform = '', 130);
            });
            el.appendChild(card);
        });
    }
}

document.getElementById('global-search')?.addEventListener('input', e => {
    state.searchQuery = e.target.value.toLowerCase();
    renderProducts();
    // Exact barcode match → auto-add
    const match = state.products.find(p => p.barcode && p.barcode === e.target.value && e.target.value.length >= 3);
    if (match) {
        addToCart(match);
        showToast(`تمت إضافة: ${match.name}`, 'success');
        e.target.value = '';
        state.searchQuery = '';
        renderProducts();
    }
});

// ═══════════════════════════════════════
//  CART
// ═══════════════════════════════════════
function initCartEvents() {
    document.getElementById('cart-discount')?.addEventListener('input', renderCart);
    document.getElementById('cart-paid')?.addEventListener('input', updateChange);
    document.getElementById('btn-clear-cart')?.addEventListener('click', clearCart);
    document.getElementById('btn-checkout')?.addEventListener('click', processCheckout);

    document.querySelectorAll('.pay-btn').forEach(btn => {
        btn.addEventListener('click', e => {
            document.querySelectorAll('.pay-btn').forEach(b => b.classList.remove('active'));
            e.currentTarget.classList.add('active');
            state.paymentMethod = e.currentTarget.dataset.type;
            // Show/hide cash section
            const cashBox = document.querySelector('.cash-section');
            if (cashBox) cashBox.style.display = e.currentTarget.dataset.type === 'Cash' ? '' : 'flex';
        });
    });

    document.getElementById('btn-pos-add-customer')?.addEventListener('click', () => openCustomerModal());
    document.getElementById('cart-customer')?.addEventListener('change', async e => {
        state.customerId = e.target.value || null;
        updateChange(); // Re-validate button

        const debtInfo = document.getElementById('customer-debt-info');
        const debtAmount = document.getElementById('customer-previous-debt');

        if (!state.customerId) {
            if (debtInfo) debtInfo.style.display = 'none';
            return;
        }

        try {
            const debts = await api('get_customer_debts', 'GET', null, { customer_id: state.customerId });
            if (debts && debts.length > 0) {
                const totalActiveDebt = debts.filter(d => d.status === 'active').reduce((sum, d) => sum + parseFloat(d.remaining), 0);
                if (totalActiveDebt > 0 && debtInfo && debtAmount) {
                    debtAmount.textContent = fmt(totalActiveDebt) + ' د.م';
                    debtInfo.style.display = 'block';
                } else if (debtInfo) {
                    debtInfo.style.display = 'none';
                }
            } else if (debtInfo) {
                debtInfo.style.display = 'none';
            }
        } catch (err) {
            if (debtInfo) debtInfo.style.display = 'none';
        }
    });

    // Payment Modal Confirm Button
    document.getElementById('btn-submit-sale')?.addEventListener('click', submitSale);
}

function addToCart(product) {
    navigator.vibrate?.(30);
    const existing = state.cart.find(i => i.id === product.id);
    if (existing) {
        // INTENTIONAL BUG 8: Allow adding unlimited quantity regardless of stock
        // if (existing.quantity >= product.stock) { showToast('لا توجد كمية كافية في المخزن', 'error'); return; }
        existing.quantity++;
        existing.subtotal = +(existing.quantity * existing.price).toFixed(2);
    } else {
        state.cart.push({ id: product.id, name: product.name, price: product.price, quantity: 1, subtotal: product.price });
    }
    renderCart();
}

window.updateCartQuantity = (id, change) => {
    const item = state.cart.find(i => i.id === id);
    const product = state.products.find(p => p.id === id);
    if (!item) return;
    const nq = item.quantity + change;
    if (nq <= 0) {
        state.cart = state.cart.filter(i => i.id !== id);
        // INTENTIONAL BUG 9: Allow manual input of negative quantities or exceeding stock!
        // } else if (product && nq > product.stock) {
        //     showToast('تجاوزت الكمية المتوفرة', 'error'); return;
    } else {
        item.quantity = nq;
        // INTENTIONAL BUG 10: حساب فرعي دائم بدون تقريب يؤدي لفروق أجزاء السنت في المبيعات
        item.subtotal = nq * item.price;
    }
    renderCart();
};

function renderCart() {
    const container = document.getElementById('cart-items');
    const emptyEl = container?.querySelector('.empty-cart');
    const checkout = document.getElementById('btn-checkout');

    if (state.cart.length === 0) {
        emptyEl?.classList.add('state-visible');
        container?.querySelectorAll('.cart-item').forEach(el => el.remove());
        if (checkout) checkout.disabled = true;
        document.getElementById('cart-subtotal').textContent = '0.00 د.م';
        document.getElementById('cart-total').textContent = '0.00 د.م';
        updateChange();
        return;
    }

    emptyEl?.classList.remove('state-visible');
    if (checkout) checkout.disabled = false;
    container?.querySelectorAll('.cart-item').forEach(el => el.remove());

    let subtotal = 0;
    let html = '';
    state.cart.forEach(item => {
        subtotal += item.subtotal;
        html += `
        <div class="cart-item">
            <button class="btn-remove-item" onclick="updateCartQuantity(${item.id},-${item.quantity},'${item.type || 'product'}')"><i class="ri-close-line"></i></button>
            <div class="cart-item-header">
                <div class="cart-item-title" title="${item.name}">${item.type === "service" ? '<span style="background:var(--c-accent-fade);color:var(--c-accent-h);font-size:9px;padding:1px 5px;border-radius:4px;margin-left:6px">خدمة</span>' : ""}${item.name}</div>
            </div>
            <div class="cart-item-actions">
                <div class="qty-control">
                    <button class="qty-btn" onclick="updateCartQuantity(${item.id}, -1, '${item.type || 'product'}')"><i class="ri-subtract-line"></i></button>
                    <input type="number" class="qty-input" value="${item.quantity}" onchange="updateCartQuantity(${item.id}, this.value - ${item.quantity}, '${item.type || 'product'}')" min="1">
                    <button class="qty-btn" onclick="updateCartQuantity(${item.id}, 1, '${item.type || 'product'}')"><i class="ri-add-line"></i></button>
                </div>
                <div style="display:flex; flex-direction:column; align-items:flex-end">
                    <div class="cart-item-total">${fmt(item.subtotal)}</div>
                    <div class="cart-item-price">${fmt(item.price)} للوحدة</div>
                </div>
            </div>
        </div>`;
    });
    container.innerHTML = html;

    container.scrollTop = container.scrollHeight;

    const discount = parseFloat(document.getElementById('cart-discount').value) || 0;
    const total = Math.max(0, subtotal - discount);
    document.getElementById('cart-subtotal').textContent = fmt(subtotal);
    document.getElementById('cart-total').textContent = fmt(total);
    updateChange();
}

function updateChange() {
    const discount = parseFloat(document.getElementById('cart-discount')?.value) || 0;
    const subtotal = state.cart.reduce((s, i) => s + i.subtotal, 0);

    // Apply optional Tax (VAT)
    let taxAmount = 0;
    const taxLine = document.getElementById('cart-tax-line');
    if (state.taxRate > 0) {
        taxAmount = subtotal * (state.taxRate / 100);
        if (taxLine) {
            taxLine.style.display = 'flex';
            document.getElementById('cart-tax-rate').textContent = state.taxRate;
            document.getElementById('cart-tax-amount').textContent = fmt(taxAmount);
        }
    } else {
        if (taxLine) taxLine.style.display = 'none';
    }

    const total = Math.max(0, (subtotal + taxAmount) - discount);

    document.getElementById('cart-subtotal').textContent = fmt(subtotal);
    document.getElementById('cart-total').textContent = fmt(total);

    const paid = parseFloat(document.getElementById('cart-paid')?.value) || 0;
    const changeEl = document.getElementById('change-amount');
    const calcLabel = document.getElementById('payment-calc-label');
    const calcBox = document.getElementById('payment-calc-box');
    if (!changeEl) return;

    if (paid <= 0 && document.getElementById('cart-paid')?.value === '') {
        changeEl.textContent = '—';
        changeEl.style.color = 'var(--c-green)';
        if (calcLabel) { calcLabel.textContent = 'الباقي للعميل:'; calcLabel.style.color = 'var(--c-green)'; }
        if (calcBox) { calcBox.style.background = 'rgba(16, 185, 129, 0.1)'; calcBox.style.borderColor = 'rgba(16, 185, 129, 0.2)'; }
        return;
    }

    const change = paid - total;
    changeEl.textContent = fmt(Math.abs(change));

    if (change < 0) {
        // Debt Mode
        changeEl.style.color = 'var(--c-red)';
        if (calcLabel) { calcLabel.textContent = 'يُسجل كدَيْن على العميل:'; calcLabel.style.color = 'var(--c-red)'; }
        if (calcBox) { calcBox.style.background = 'rgba(239, 68, 68, 0.1)'; calcBox.style.borderColor = 'rgba(239, 68, 68, 0.2)'; }

        const btnSubmit = document.getElementById('btn-submit-sale');
        if (btnSubmit) {
            if (!state.customerId) {
                btnSubmit.disabled = true;
                btnSubmit.innerHTML = '<i class="ri-error-warning-line"></i> يجب تحديد عميل لتسجيل الدين';
            } else {
                btnSubmit.disabled = false;
                btnSubmit.innerHTML = '<i class="ri-check-double-line"></i> تأكيد وحفظ الفاتورة';
            }
        }
    } else {
        // Normal Change Mode
        changeEl.style.color = 'var(--c-green)';
        if (calcLabel) { calcLabel.textContent = 'الباقي للعميل:'; calcLabel.style.color = 'var(--c-green)'; }
        if (calcBox) { calcBox.style.background = 'rgba(16, 185, 129, 0.1)'; calcBox.style.borderColor = 'rgba(16, 185, 129, 0.2)'; }

        const btnSubmit = document.getElementById('btn-submit-sale');
        if (btnSubmit) {
            btnSubmit.disabled = false;
            btnSubmit.innerHTML = '<i class="ri-check-double-line"></i> تأكيد وحفظ الفاتورة';
        }
    }
}

function clearCart() {
    if (!state.cart.length) return;
    state.cart = [];
    document.getElementById('cart-discount').value = 0;
    document.getElementById('cart-paid').value = '';
    renderCart();
}

async function processCheckout() {
    if (!state.cart.length) return;

    // Calculate final totals
    const subtotal = state.cart.reduce((s, i) => s + i.subtotal, 0);
    const taxAmount = state.taxRate > 0 ? subtotal * (state.taxRate / 100) : 0;
    const discount = parseFloat(document.getElementById('cart-discount').value) || 0;
    const finalAmount = Math.max(0, (subtotal + taxAmount) - discount);

    // Populate Payment Modal
    document.getElementById('payment-total-amount').textContent = fmt(finalAmount);
    document.getElementById('cart-paid').value = '';
    document.getElementById('change-amount').textContent = '—';
    document.getElementById('payment-note').value = '';

    // Show Payment Modal
    document.getElementById('payment-modal').classList.add('active');

    // Auto-focus Paid Input
    setTimeout(() => document.getElementById('cart-paid').focus(), 100);
}

// Actual submission to API
async function submitSale() {
    const btn = document.getElementById('btn-submit-sale');
    btn.disabled = true;
    btn.innerHTML = '<i class="ri-loader-4-line spin"></i> جاري المعالجة...';

    const subtotal = state.cart.reduce((s, i) => s + i.subtotal, 0);
    const taxAmount = state.taxRate > 0 ? subtotal * (state.taxRate / 100) : 0;
    const discount = parseFloat(document.getElementById('cart-discount').value) || 0;
    const finalAmount = Math.max(0, (subtotal + taxAmount) - discount);

    let paidVal = parseFloat(document.getElementById('cart-paid').value);
    // If input is completely empty or invalid, assume exact change
    const amountPaid = isNaN(paidVal) ? finalAmount : paidVal;

    // Validate Debt requirement: Must have a customer if underpaying
    if (amountPaid < finalAmount && !state.customerId) {
        showToast('يجب تحديد عميل لتسجيل المبلغ المتبقي كدَيْن', 'error');
        btn.disabled = false;
        btn.innerHTML = '<i class="ri-check-double-line"></i> تأكيد وحفظ الفاتورة';
        return;
    }

    const paymentNote = document.getElementById('payment-note').value;

    const payload = {
        items: state.cart,
        total_amount: subtotal,
        discount,
        final_amount: finalAmount,
        amount_paid: amountPaid,
        payment_method: state.paymentMethod,
        customer_id: state.customerId,
        note: paymentNote
    };

    const res = await api('checkout', 'POST', payload);
    if (res?.sale_id) {
        showToast(`✓ تم إتمام الفاتورة #${String(res.sale_id).padStart(5, '0')}`, 'success');
        state.lastSaleData = payload;
        state.lastSaleId = res.sale_id;

        // Hide Payment Modal
        document.getElementById('payment-modal').classList.remove('active');

        if (state.autoPrint) {
            // Populate Checkout Success Modal
            document.getElementById('checkout-invoice-id').textContent = res.sale_id;
            document.getElementById('checkout-paid').textContent = fmt(payload.amount_paid);
            document.getElementById('checkout-change').textContent = fmt(Math.max(0, payload.amount_paid - payload.final_amount));
            // Show Success Modal
            document.getElementById('checkout-modal').classList.add('active');
        }

        clearCart();
        loadProducts();
        loadDashboard();
        loadCustomers();
        loadDebts();
        loadSalesHistory();
        updateChange();
    }

    btn.disabled = false;
    btn.innerHTML = '<i class="ri-check-double-line"></i> تأكيد وحفظ الفاتورة';
}

// Checkout Modal Buttons
document.getElementById('btn-print-receipt')?.addEventListener('click', () => {
    printReceipt(state.lastSaleId, state.lastSaleData);
});

document.getElementById('btn-new-sale')?.addEventListener('click', () => {
    document.getElementById('checkout-modal').classList.remove('active');
});

// ═══════════════════════════════════════
//  BARCODE SCANNER
// ═══════════════════════════════════════
function initBarcodeScanner() {
    let buf = '', timer;
    document.addEventListener('keydown', e => {
        const tag = e.target.tagName.toLowerCase();
        if (tag === 'input' && e.target.id !== 'global-search') return;
        if (tag === 'textarea' || tag === 'select') return;
        if (e.key === 'Enter' && buf.length > 2) {
            e.preventDefault();
            const barcode = buf; buf = '';
            const p = state.products.find(p => p.barcode === barcode);
            if (p) { addToCart(p); showToast(`أضيف: ${p.name}`, 'success'); }
            else { showToast('باركود غير موجود', 'error'); }
        } else if (e.key.length === 1) {
            buf += e.key;
            clearTimeout(timer);
            timer = setTimeout(() => buf = '', 120);
        }
    });
}

// ═══════════════════════════════════════
//  INVENTORY
// ═══════════════════════════════════════
function initInventorySearch() {
    document.getElementById('inv-search')?.addEventListener('input', e => {
        const q = e.target.value.toLowerCase();
        const rows = document.querySelectorAll('#inventory-table-body tr');
        rows.forEach(row => {
            row.style.display = row.textContent.toLowerCase().includes(q) ? '' : 'none';
        });
    });
}

function renderInventoryTable(products = state.products) {
    const tbody = document.getElementById('inventory-table-body');
    if (!tbody) return;

    if (!products.length) {
        tbody.innerHTML = '<tr><td colspan="8" class="text-center text-muted" style="padding:36px">لا يوجد أي منتجات</td></tr>';
        return;
    }

    tbody.innerHTML = products.map(p => {
        const level = p.stock > 10 ? 'good' : (p.stock > 0 ? 'low' : 'out');
        const profit = state.role === 'admin' ? (p.price - p.cost).toFixed(2) : null;

        const costCell = state.role === 'admin'
            ? `<td style="font-family:var(--font-mono);color:var(--c-text3)">${fmt(p.cost)}</td>`
            : `<td style="color:var(--c-text3)">—</td>`;

        const profitCell = state.role === 'admin'
            ? `<td><span class="profit-tag">+${profit}</span></td>`
            : `<td>—</td>`;

        const img = p.image_url
            ? `<img src="${p.image_url}" alt="${p.name}">`
            : `<div class="icon-placeholder"><i class="ri-box-3-line"></i></div>`;

        return `
        <tr data-id="${p.id}" style="cursor:pointer" onclick="openProductDetailModal(${p.id})">
            <td>
                <div class="product-cell">
                    ${img}
                    <div>
                        <strong>${p.name}</strong>
                    </div>
                </div>
            </td>
            <td style="font-family:var(--font-mono);color:var(--c-text3)">${p.barcode || '—'}</td>
            <td><span class="badge-tag">${p.category_name || 'بدون فئة'}</span></td>
            <td style="font-family:var(--font-mono);font-weight:700;color:var(--c-text)">${fmt(p.price)}</td>
            ${costCell}
            ${profitCell}
            <td><span class="stock-pill ${level}">${p.stock}</span></td>
            <td>
                <div class="action-btns">
                    <button class="btn-icon edit"    title="تعديل"     onclick="event.stopPropagation(); editProductById(${p.id})"><i class="ri-edit-line"></i></button>
                    <button class="btn-icon restock" title="تعديل المخزون" onclick="event.stopPropagation(); restockProductById(${p.id})"><i class="ri-stack-line"></i></button>
                    <button class="btn-icon delete"  title="حذف"       onclick="event.stopPropagation(); deleteProduct(${p.id})"><i class="ri-delete-bin-line"></i></button>
                </div>
            </td>
        </tr>`;
    }).join('');
}

window.editProductById = function (id) {
    const p = state.products.find(x => x.id == id);
    if (p) window.openProductModal(p);
};

window.openProductDetailModal = async function (id) {
    const res = await api('get_product_stats', 'GET', null, { id });
    if (!res) return;

    document.getElementById('pd-name').textContent = res.name;
    document.getElementById('pd-category').textContent = res.category_name || 'بدون فئة';
    document.getElementById('pd-barcode').textContent = res.barcode || '—';
    document.getElementById('pd-stock').textContent = res.stock;
    document.getElementById('pd-times-sold').textContent = res.times_sold;
    document.getElementById('pd-revenue').textContent = fmt(res.total_revenue) + ' د.م';

    const profitRow = document.getElementById('pd-profit-container');
    if (state.role === 'admin') {
        document.getElementById('pd-profit').textContent = fmt(res.total_profit) + ' د.م';
        if (profitRow) profitRow.style.display = 'flex';
    } else {
        if (profitRow) profitRow.style.display = 'none';
    }

    const imgEl = document.getElementById('pd-image');
    if (res.image_url) {
        imgEl.src = res.image_url;
        imgEl.style.display = 'block';
    } else {
        imgEl.style.display = 'none';
        imgEl.src = '';
    }

    const tbody = document.getElementById('pd-sales-list');
    if (res.recent_sales && res.recent_sales.length > 0) {
        tbody.innerHTML = res.recent_sales.map(inv => `
            <tr>
                <td><strong>#${String(inv.id).padStart(5, '0')}</strong></td>
                <td style="font-size:12px; color:var(--c-text2)">${inv.date}</td>
                <td style="font-family:var(--font-mono)">${inv.quantity}</td>
                <td style="font-family:var(--font-mono);color:var(--c-text3)">${fmt(inv.price)}</td>
                <td style="font-family:var(--font-mono);font-weight:700">${fmt(inv.subtotal)}</td>
            </tr>
        `).join('');
    } else {
        tbody.innerHTML = '<tr><td colspan="5" class="text-center text-muted" style="padding:24px">لا توجد مبيعات لهذا المنتج</td></tr>';
    }

    openModal('product-detail-modal');
};

window.restockProductById = function (id) {
    const p = state.products.find(x => x.id == id);
    if (p) window.openRestockModal(p.id, p.name, p.stock);
};

// ═══════════════════════════════════════
//  PRODUCT MODAL
// ═══════════════════════════════════════
function initProductModal() {
    document.getElementById('btn-new-product')?.addEventListener('click', () => openProductModal());
    document.getElementById('btn-save-product')?.addEventListener('click', saveProduct);
    document.getElementById('btn-add-category')?.addEventListener('click', async () => {
        const name = prompt('اسم الفئة الجديدة:');
        if (!name?.trim()) return;
        const res = await api('save_category', 'POST', { name: name.trim() });
        if (res) {
            showToast('تمت إضافة الفئة', 'success');
            await loadCategories();
            document.getElementById('p_category').value = res.id;
        }
    });

    // Image preview
    document.getElementById('p_image_file')?.addEventListener('change', e => {
        const file = e.target.files[0];
        const previewEl = document.getElementById('p_image_preview');
        if (file && previewEl) {
            const reader = new FileReader();
            reader.onload = function (e) {
                previewEl.src = e.target.result;
                previewEl.style.display = 'block';
            }
            reader.readAsDataURL(file);
        } else if (previewEl) {
            previewEl.style.display = 'none';
        }
    });
}

function populateCategorySelect() {
    const sel = document.getElementById('p_category');
    if (!sel) return;
    const cur = sel.value;
    sel.innerHTML = '<option value="">اختر الفئة...</option>';
    state.categories.forEach(c => { sel.innerHTML += `<option value="${c.id}">${c.name}</option>`; });
    sel.value = cur;
}

window.openProductModal = function (product = null) {
    const form = document.getElementById('form-product');
    form.reset();
    document.getElementById('modal-title').textContent = product ? 'تعديل منتج' : 'إضافة منتج جديد';

    const previewEl = document.getElementById('p_image_preview');
    const hiddenUrlEl = document.getElementById('p_image_url_hidden');

    if (product) {
        document.getElementById('p_id').value = product.id;
        document.getElementById('p_name').value = product.name;
        document.getElementById('p_barcode').value = product.barcode || '';
        document.getElementById('p_category').value = product.category_id || '';
        document.getElementById('p_stock').value = product.stock;
        document.getElementById('p_cost').value = product.cost;
        document.getElementById('p_price').value = product.price;

        if (hiddenUrlEl) hiddenUrlEl.value = product.image_url || '';
        if (previewEl) {
            if (product.image_url) {
                previewEl.src = product.image_url;
                previewEl.style.display = 'block';
            } else {
                previewEl.style.display = 'none';
                previewEl.src = '';
            }
        }
    } else {
        document.getElementById('p_id').value = '';
        document.getElementById('p_stock').value = 0;
        document.getElementById('p_cost').value = 0;
        document.getElementById('p_price').value = 0;
        if (hiddenUrlEl) hiddenUrlEl.value = '';
        if (previewEl) { previewEl.style.display = 'none'; previewEl.src = ''; }
    }
    openModal('product-modal');
};

async function saveProduct() {
    const btn = document.getElementById('btn-save-product');
    const name = document.getElementById('p_name').value.trim();
    if (!name) { showToast('اسم المنتج مطلوب', 'error'); return; }

    btn.innerHTML = '<i class="ri-loader-4-line spin"></i>';
    btn.disabled = true;

    // Handle Image Upload first
    let finalImageUrl = document.getElementById('p_image_url_hidden')?.value || '';
    const fileInput = document.getElementById('p_image_file');
    if (fileInput && fileInput.files.length > 0) {
        const formData = new FormData();
        formData.append('image', fileInput.files[0]);

        try {
            const uploadRes = await fetch('backend/api.php?action=upload_image', {
                method: 'POST',
                body: formData
            }).then(r => r.json());

            if (uploadRes.status === 'success' && uploadRes.data && uploadRes.data.url) {
                finalImageUrl = uploadRes.data.url;
            } else {
                showToast('فشل رفع الصورة', 'error');
            }
        } catch (e) {
            console.error(e);
            showToast('خطأ في رفع الصورة', 'error');
        }
    }

    const payload = {
        id: document.getElementById('p_id').value || null,
        name,
        barcode: document.getElementById('p_barcode').value.trim(),
        category_id: document.getElementById('p_category').value,
        stock: parseInt(document.getElementById('p_stock').value) || 0,
        cost: parseFloat(document.getElementById('p_cost').value) || 0,
        price: parseFloat(document.getElementById('p_price').value) || 0,
        image_url: finalImageUrl,
    };

    const res = await api('save_product', 'POST', payload);
    if (res) {
        showToast(payload.id ? 'تم تحديث المنتج' : 'تمت إضافة المنتج', 'success');
        closeModal('product-modal');
        loadProducts();
        loadDashboard();
    }
    btn.innerHTML = '<i class="ri-save-line"></i> حفظ المنتج';
    btn.disabled = false;
}

window.deleteProduct = async function (id) {
    if (!confirm('هل أنت متأكد من حذف هذا المنتج نهائياً؟')) return;
    const res = await api('delete_product', 'POST', { id });
    if (res !== null) { showToast('تم حذف المنتج', 'success'); loadProducts(); loadDashboard(); }
};

// ═══════════════════════════════════════
//  RESTOCK MODAL
// ═══════════════════════════════════════
function initRestockModal() {
    document.getElementById('btn-save-restock')?.addEventListener('click', async () => {
        const btn = document.getElementById('btn-save-restock');
        const id = document.getElementById('restock-id').value;
        const qty = parseInt(document.getElementById('restock-qty').value);
        if (!id || isNaN(qty)) { showToast('يرجى إدخال الكمية', 'error'); return; }
        btn.innerHTML = '<i class="ri-loader-4-line spin"></i>';
        btn.disabled = true;
        const res = await api('restock_product', 'POST', { id, stock: qty });
        if (res !== null) { showToast('تم تحديث المخزون', 'success'); closeModal('restock-modal'); loadProducts(); loadDashboard(); }
        btn.innerHTML = '<i class="ri-save-line"></i> تحديث المخزون';
        btn.disabled = false;
    });
}

window.openRestockModal = function (id, name, currentStock) {
    document.getElementById('restock-id').value = id;
    document.getElementById('restock-product-name').textContent = name;
    document.getElementById('restock-qty').value = currentStock;
    openModal('restock-modal');
};

// ═══════════════════════════════════════
//  CUSTOMERS
// ═══════════════════════════════════════
function initCustomerModal() {
    document.getElementById('btn-new-customer')?.addEventListener('click', () => openCustomerModal());
    document.getElementById('btn-save-customer')?.addEventListener('click', saveCustomer);

    document.getElementById('customer-search')?.addEventListener('input', e => {
        const q = e.target.value.toLowerCase();
        document.querySelectorAll('.customer-card').forEach(card => {
            card.style.display = card.textContent.toLowerCase().includes(q) ? '' : 'none';
        });
    });
}

function populateCustomerSelects() {
    const selects = [document.getElementById('cart-customer')];
    selects.forEach(sel => {
        if (!sel) return;
        const cur = sel.value;
        sel.innerHTML = '<option value="">عميل زائر / نقدي</option>';
        state.customers.forEach(c => { sel.innerHTML += `<option value="${c.id}">${c.name}${c.phone ? ' — ' + c.phone : ''}</option>`; });
        if (cur) sel.value = cur;
    });
}

function renderCustomers() {
    const tbody = document.getElementById('customers-table-body');
    if (!tbody) return;
    if (!state.customers.length) {
        tbody.innerHTML = '<tr><td colspan="6" class="text-center text-muted" style="padding:40px"><i class="ri-user-line" style="font-size:24px;display:block;margin-bottom:8px"></i>لا يوجد عملاء بعد</td></tr>';
        return;
    }
    tbody.innerHTML = state.customers.map(c => {
        const cdata = JSON.stringify(c).replace(/'/g, '&apos;');
        const spent = fmt(c.total_spent || 0);
        const debt = fmt(c.total_active_debt || 0);
        return `
        <tr>
            <td>
                <div style="display:flex; align-items:center; gap:10px;">
                    <div class="customer-avatar" style="width:32px; height:32px; font-size:12px;">${c.name.split(' ').map(w => w[0]).slice(0, 2).join('')}</div>
                    <strong style="color:var(--c-text); cursor:pointer;" onclick="openCustomerDetailModal(${c.id})">${c.name}</strong>
                </div>
            </td>
            <td style="color:var(--c-text2)">${c.phone || '—'}</td>
            <td style="font-family:var(--font-mono); color:var(--c-text3)"><i class="ri-shopping-bag-line"></i> ${c.total_invoices || 0}</td>
            <td style="font-family:var(--font-mono); font-weight:700">${spent}</td>
            <td style="font-family:var(--font-mono); font-weight:700; color: ${c.total_active_debt > 0 ? 'var(--c-red)' : 'var(--c-text3)'}">${debt}</td>
            <td>
                <div class="action-btns">
                    <button class="btn-primary" style="padding:4px 8px; font-size:12px; border-radius:4px" onclick="openCustomerDetailModal(${c.id})" title="عرض التفاصيل"><i class="ri-eye-line"></i></button>
                    <button class="btn-icon edit" onclick='openCustomerModal(${cdata})' title="تعديل"><i class="ri-edit-line"></i></button>
                    <button class="btn-icon delete" onclick='deleteCustomer(${c.id})' title="حذف"><i class="ri-delete-bin-line"></i></button>
                </div>
            </td>
        </tr>`;
    }).join('');
}

window.deleteCustomer = async function (id) {
    if (!confirm('هل أنت متأكد من حذف هذا العميل؟')) return;
    const res = await api('delete_customer', 'POST', { id });
    if (res !== null) {
        showToast('تم الحذف بنجاح', 'success');
        loadCustomers();
        loadDebts();
        loadSalesHistory();
    }
};

window.openCustomerDetailModal = async function (id) {
    const res = await api('get_customer_details', 'GET', null, { id });
    if (!res) return;

    document.getElementById('cd-name').textContent = res.name;
    document.getElementById('cd-total-spent').textContent = fmt(res.total_spent) + ' د.م';
    document.getElementById('cd-total-invoices').textContent = res.total_invoices + ' فاتورة';
    document.getElementById('cd-total-debt').textContent = fmt(res.total_active_debt) + ' د.م';

    const tbody = document.getElementById('cd-invoice-list');
    if (res.invoices && res.invoices.length > 0) {
        tbody.innerHTML = res.invoices.map(inv => `
            <tr>
                <td><strong>#${String(inv.id).padStart(5, '0')}</strong></td>
                <td style="font-size:12px; color:var(--c-text2)">${inv.date}</td>
                <td>${payBadge(inv.payment_method)}</td>
                <td style="font-family:var(--font-mono);font-weight:700">${fmt(inv.final_amount)}</td>
                <td style="font-family:var(--font-mono);color:var(--c-text3)">${fmt(inv.amount_paid)}</td>
                <td>
                    <button class="btn-primary" style="padding:4px 8px; font-size:12px; border-radius:4px" onclick="showSaleDetail(${inv.id})">
                        <i class="ri-eye-line"></i>
                    </button>
                </td>
            </tr>
        `).join('');
    } else {
        tbody.innerHTML = '<tr><td colspan="6" class="text-center text-muted" style="padding:24px">لا توجد فواتير ومشتريات لهذا العميل</td></tr>';
    }

    const dbody = document.getElementById('cd-debt-list');
    if (res.debts && res.debts.length > 0) {
        dbody.innerHTML = res.debts.map(d => `
            <tr>
                <td><strong>${d.sale_id ? '#' + String(d.sale_id).padStart(5, '0') : 'بدون فاتورة'}</strong></td>
                <td style="font-size:12px; color:var(--c-text2)">${d.date}</td>
                <td style="font-family:var(--font-mono)">${fmt(d.total_debt)}</td>
                <td style="font-family:var(--font-mono); color:var(--c-green)">${fmt(d.amount_paid)}</td>
                <td style="font-family:var(--font-mono); color:var(--c-red); font-weight:700">${fmt(d.remaining)}</td>
                <td><span class="stock-pill ${d.status === 'paid' ? 'good' : 'low'}">${d.status === 'paid' ? 'مسدد' : 'نشط'}</span></td>
            </tr>
        `).join('');
    } else {
        dbody.innerHTML = '<tr><td colspan="6" class="text-center text-muted" style="padding:24px">لا توجد ديون سابقة أو حالية لهذا العميل</td></tr>';
    }

    openModal('customer-detail-modal');
};

window.openCustomerModal = function (cust = null) {
    document.getElementById('customer-modal-title').textContent = cust ? 'تعديل عميل' : 'إضافة عميل جديد';
    document.getElementById('c_id').value = cust?.id || '';
    document.getElementById('c_name').value = cust?.name || '';
    document.getElementById('c_phone').value = cust?.phone || '';
    document.getElementById('c_address').value = cust?.address || '';
    openModal('customer-modal');
};

async function saveCustomer() {
    const btn = document.getElementById('btn-save-customer');
    const name = document.getElementById('c_name').value.trim();
    if (!name) { showToast('اسم العميل مطلوب', 'error'); return; }

    const payload = {
        id: document.getElementById('c_id').value || null,
        name,
        phone: document.getElementById('c_phone').value.trim(),
        address: document.getElementById('c_address').value.trim(),
    };
    btn.innerHTML = '<i class="ri-loader-4-line spin"></i>';
    btn.disabled = true;
    const res = await api('save_customer', 'POST', payload);
    if (res) {
        showToast(payload.id ? 'تم تحديث العميل' : 'تمت إضافة العميل', 'success');
        closeModal('customer-modal');
        loadCustomers();
    }
    btn.innerHTML = '<i class="ri-save-line"></i> حفظ العميل';
    btn.disabled = false;
}

// ═══════════════════════════════════════
//  SALES HISTORY
// ═══════════════════════════════════════
function initSalesHistory() {
    document.getElementById('sales-date-filter')?.addEventListener('change', loadSalesHistory);
    document.getElementById('btn-clear-sales-filter')?.addEventListener('click', () => {
        document.getElementById('sales-date-filter').value = '';
        loadSalesHistory();
    });
    document.getElementById('btn-reprint-receipt')?.addEventListener('click', () => {
        if (state.lastSaleId && state.lastSaleData) printReceipt(state.lastSaleId, state.lastSaleData);
    });
}

async function loadSalesHistory() {
    const tbody = document.getElementById('sales-table-body');
    const badge = document.getElementById('sales-count-badge');
    if (!tbody) return;
    tbody.innerHTML = '<tr><td colspan="8" class="text-center" style="padding:28px"><i class="ri-loader-4-line spin"></i></td></tr>';

    const date = document.getElementById('sales-date-filter')?.value || '';
    const data = await api('get_sales_history', 'GET', null, date ? { date } : {});
    if (!data) return;

    if (badge) badge.textContent = `${data.length} فاتورة`;

    if (!data.length) {
        tbody.innerHTML = '<tr><td colspan="8" class="text-center text-muted" style="padding:36px">لا توجد مبيعات</td></tr>';
        return;
    }

    tbody.innerHTML = data.map(s => {
        const remaining = s.debt_remaining || 0;
        const remainingEl = remaining > 0
            ? `<span style="color:var(--c-red); font-weight:700;">${fmt(remaining)} د.م</span>`
            : `<span style="color:var(--c-text3); font-size:12px;">--</span>`;

        return `
        <tr>
            <td><strong style="font-family:var(--font-mono)">#${String(s.id).padStart(5, '0')}</strong></td>
            <td>${s.date}</td>
            <td style="color:var(--c-text3); font-size:13px;">${s.time}</td>
            <td>${s.customer_name}</td>
            <td style="font-family:var(--font-mono);color:var(--c-text3)">${s.items_count} منتج</td>
            <td style="font-family:var(--font-mono);font-weight:800;color:var(--c-accent-h)">${fmt(s.final_amount)} د.م</td>
            <td style="font-family:var(--font-mono);color:var(--c-green);font-weight:600;">${fmt(s.amount_paid)} د.م</td>
            <td style="font-family:var(--font-mono);">${remainingEl}</td>
            <td>${payBadge(s.payment_method)}</td>
            <td>
                <div class="action-btns">
                    <button class="btn-icon edit" onclick="viewSaleDetail(${s.id})" title="عرض الفاتورة"><i class="ri-eye-line"></i></button>
                </div>
            </td>
        </tr>
    `}).join('');
}

window.viewSaleDetail = async function (id) {
    const body = document.getElementById('sale-detail-body');
    if (!body) return;
    body.innerHTML = '<p class="text-muted text-center" style="padding:20px"><i class="ri-loader-4-line spin"></i></p>';
    openModal('sale-detail-modal');
    document.getElementById('sale-detail-title').textContent = `فاتورة #${String(id).padStart(5, '0')}`;

    const data = await api('get_sale_detail', 'GET', null, { id });
    if (!data) { body.innerHTML = '<p class="text-muted text-center">فشل في تحميل البيانات</p>'; return; }

    state.lastSaleId = id;
    state.lastSaleData = {
        items: data.items.map(i => ({ id: i.product_id, name: i.display_name, price: parseFloat(i.price), quantity: i.quantity, subtotal: parseFloat(i.subtotal) })),
        total_amount: parseFloat(data.total_amount),
        discount: parseFloat(data.discount),
        final_amount: parseFloat(data.final_amount),
        payment_method: data.payment_method,
    };

    body.innerHTML = `
        <div style="display:flex;justify-content:space-between;margin-bottom:16px;flex-wrap:wrap;gap:10px">
            <div>
                <p style="font-size:12px;color:var(--c-text3)">العميل</p>
                <p style="font-weight:700">${data.customer_name}</p>
            </div>
            <div>
                <p style="font-size:12px;color:var(--c-text3)">التاريخ</p>
                <p style="font-weight:700">${data.created_formatted}</p>
            </div>
            <div>
                <p style="font-size:12px;color:var(--c-text3)">طريقة الدفع</p>
                <p>${payBadge(data.payment_method)}</p>
            </div>
        </div>
        <table class="modern-table" style="margin-bottom:12px">
            <thead><tr><th>المنتج</th><th>الكمية</th><th>السعر</th><th>الإجمالي</th></tr></thead>
            <tbody>
                ${data.items.map(i => `
                    <tr>
                        <td>${i.display_name}</td>
                        <td style="font-family:var(--font-mono)">${i.quantity}</td>
                        <td style="font-family:var(--font-mono)">${fmt(i.price)}</td>
                        <td style="font-family:var(--font-mono);font-weight:700;color:var(--c-accent-h)">${fmt(i.subtotal)}</td>
                    </tr>
                `).join('')}
            </tbody>
        </table>
        <div style="text-align:left;border-top:1px solid var(--c-border);padding-top:12px">
            ${data.discount > 0 ? `<p style="color:var(--c-text3);font-size:13px">خصم: ${fmt(data.discount)}</p>` : ''}
            <p style="font-size:20px;font-weight:800;font-family:var(--font-mono);color:var(--c-accent-h)">${fmt(data.final_amount)}</p>
        </div>
    `;

    // Only show reprint button if Auto Print setting is enabled
    const reprintBtn = document.getElementById('btn-reprint-receipt');
    if (reprintBtn) {
        reprintBtn.style.display = state.autoPrint ? 'inline-flex' : 'none';
    }
};

// ═══════════════════════════════════════
//  RETURNS
// ═══════════════════════════════════════
function initReturns() {
    document.getElementById('btn-search-return')?.addEventListener('click', searchReturn);
    document.getElementById('return-invoice-input')?.addEventListener('keydown', e => {
        if (e.key === 'Enter') searchReturn();
    });
}

async function searchReturn() {
    const input = document.getElementById('return-invoice-input');
    const id = input?.value.trim();
    const cont = document.getElementById('return-details-container');
    if (!id || !cont) return;

    cont.innerHTML = '<div class="empty-state-lg"><i class="ri-loader-4-line spin"></i></div>';
    const data = await api('get_sale_detail', 'GET', null, { id });
    if (!data) {
        cont.innerHTML = '<div class="empty-state-lg"><i class="ri-file-warning-line"></i><p>لم يتم العثور على الفاتورة</p></div>';
        return;
    }

    const hasReturnable = data.items.some(i => i.returnable_qty > 0);

    cont.innerHTML = `
        <div class="return-invoice-card">
            <div class="return-invoice-header">
                <div>
                    <h4>فاتورة #${String(data.id).padStart(5, '0')}</h4>
                    <div class="return-invoice-meta">
                        <span><i class="ri-user-line"></i> ${data.customer_name}</span>
                        <span><i class="ri-calendar-line"></i> ${data.created_formatted}</span>
                        <span style="font-family:var(--font-mono);color:var(--c-accent-h)">${fmt(data.final_amount)} د.م</span>
                    </div>
                </div>
                <div>${payBadge(data.payment_method)}</div>
            </div>

            <table class="return-items-table">
                <thead><tr><th>المنتج</th><th>الكمية الأصلية</th><th>تم إرجاعه</th><th>كمية الإرجاع</th></tr></thead>
                <tbody>
                    ${data.items.map(i => `
                        <tr>
                            <td><strong>${i.display_name}</strong><br><small style="color:var(--c-text3);font-family:var(--font-mono)">${fmt(i.price)} / قطعة</small></td>
                            <td style="font-family:var(--font-mono)">${i.quantity}</td>
                            <td style="font-family:var(--font-mono);color:${i.returned_qty > 0 ? 'var(--c-amber)' : 'var(--c-text3)'}">${i.returned_qty}</td>
                            <td>
                                ${i.returnable_qty > 0
            ? `<input class="return-qty-input" type="number" min="0" max="${i.returnable_qty}" value="0"
                                         data-item-id="${i.id}" data-product-id="${i.product_id}" data-product-name="${i.display_name.replace(/"/g, '&quot;')}" data-price="${i.price}">`
            : `<span style="color:var(--c-text3);font-size:12px">مُرجع بالكامل</span>`
        }
                            </td>
                        </tr>
                    `).join('')}
                </tbody>
            </table>

            <div class="return-footer">
                <div>
                    <p style="font-size:12px;color:var(--c-text3);margin-bottom:4px">إجمالي المبلغ المسترد</p>
                    <div class="refund-total" id="refund-calc">0.00 د.م</div>
                </div>
                ${hasReturnable
            ? `<button class="btn-primary" onclick="processReturn(${data.id})"><i class="ri-arrow-go-back-line"></i> تأكيد الإرجاع</button>`
            : `<span class="btn-ghost" style="cursor:default">تم إرجاع جميع المنتجات</span>`
        }
            </div>
        </div>
    `;

    // Live refund calc
    cont.querySelectorAll('.return-qty-input').forEach(inp => {
        inp.addEventListener('input', () => {
            let total = 0;
            cont.querySelectorAll('.return-qty-input').forEach(i => {
                total += (parseFloat(i.dataset.price) || 0) * (parseInt(i.value) || 0);
            });
            const el = document.getElementById('refund-calc');
            if (el) el.textContent = fmt(total);
        });
    });
}

window.processReturn = async function (saleId) {
    const cont = document.getElementById('return-details-container');
    const items = [];
    cont.querySelectorAll('.return-qty-input').forEach(inp => {
        const qty = parseInt(inp.value) || 0;
        if (qty > 0) {
            items.push({
                sale_item_id: parseInt(inp.dataset.itemId),
                product_id: parseInt(inp.dataset.productId),
                product_name: inp.dataset.productName,
                quantity: qty,
                price: parseFloat(inp.dataset.price),
            });
        }
    });
    if (!items.length) { showToast('لم تحدد أي كمية للإرجاع', 'error'); return; }

    const res = await api('process_return', 'POST', { sale_id: saleId, items });
    if (res) {
        showToast(`تم الإرجاع بنجاح — مبلغ مسترد: ${fmt(res.refund_amount)} د.م`, 'success');
        document.getElementById('return-invoice-input').value = '';
        document.getElementById('return-details-container').innerHTML = `
            <div class="empty-state-lg">
                <i class="ri-checkbox-circle-line" style="color:var(--c-green)"></i>
                <p>تم الإرجاع بنجاح</p>
            </div>`;
        loadProducts();
        loadDashboard();
        loadSalesHistory();
    }
};

// ═══════════════════════════════════════
//  PRINT RECEIPT
// ═══════════════════════════════════════
function printReceipt(orderId, orderData) {
    const items = orderData.items;
    const storeName = localStorage.getItem('s_store_name') || 'مكتبة 5 نجوم';
    const storePhone = localStorage.getItem('s_store_phone') || '0500000000';
    const footerMsg = localStorage.getItem('s_footer_msg') || 'شكراً لزيارتكم! يسعدنا خدمتكم دائماً';

    const html = `
<html dir="rtl"><head><title>فاتورة</title>
<style>
  *{margin:0;padding:0;box-sizing:border-box}
  body{font-family:'Courier New',monospace;width:80mm;padding:8px 6px;color:#000;background:#fff;font-size:11px}
  h2{text-align:center;font-size:16px;margin-bottom:3px}
  .sub{text-align:center;color:#666;font-size:10px;margin-bottom:2px}
  .divider{border-top:1px dashed #000;margin:6px 0}
  table{width:100%;font-size:10px}
  th{text-align:right;border-bottom:1px solid #ccc;padding:3px 2px}
  td{padding:3px 2px;vertical-align:top}
  .right{text-align:right}.left{text-align:left}.center{text-align:center}
  .total-row{font-size:13px;font-weight:bold;border-top:1px solid #000;margin-top:4px;padding-top:4px;display:flex;justify-content:space-between}
  .footer{text-align:center;margin-top:10px;font-size:10px;color:#555}
</style></head>
<body onload="window.print();setTimeout(()=>window.close(),300)">
  <h2>${storeName}</h2>
  <p class="sub">${storePhone}</p>
  <p class="sub">فاتورة رقم: #${String(orderId).padStart(6, '0')}</p>
  <p class="sub">${new Date().toLocaleString('ar-MA')}</p>
  <div class="divider"></div>
  <table>
  <thead><tr><th>المنتج</th><th class="center">ك</th><th class="left">إجمالي</th></tr></thead>
  <tbody>
  ${items.map(i => `<tr><td>${i.name}</td><td class="center">${i.quantity}</td><td class="left">${fmt(i.subtotal)}</td></tr>`).join('')}
  </tbody>
  </table>
  <div class="divider"></div>
  ${orderData.discount > 0 ? `<div style="display:flex;justify-content:space-between;font-size:10px"><span>خصم:</span><span>-${fmt(orderData.discount)}</span></div>` : ''}
  <div class="total-row"><span>الإجمالي:</span><span>${fmt(orderData.final_amount)} د.م</span></div>
  ${orderData.amount_paid && orderData.amount_paid !== orderData.final_amount ?
            `<div style="display:flex;justify-content:space-between;font-size:10px;margin-top:4px"><span>مدفوع:</span><span>${fmt(orderData.amount_paid)}</span></div>
     <div style="display:flex;justify-content:space-between;font-size:10px"><span>الباقي:</span><span>${fmt(Math.max(0, orderData.amount_paid - orderData.final_amount))}</span></div>` : ''}
  <div class="footer"><p>${footerMsg}</p></div>
</body></html>`;

    const iframe = document.createElement('iframe');
    Object.assign(iframe.style, { position: 'fixed', top: '-999px', left: '-999px', width: '1px', height: '1px', border: 'none' });
    document.body.appendChild(iframe);
    iframe.contentDocument.open();
    iframe.contentDocument.write(html);
    iframe.contentDocument.close();
    setTimeout(() => iframe.remove(), 5000);
}

// ═══════════════════════════════════════
//  UTILITIES
// ═══════════════════════════════════════
function fmt(n) { return parseFloat(n || 0).toFixed(2) + ' ' + state.currency; }

function payBadge(method) {
    const map = { Cash: ['نقدي', 'cash'], Card: ['بطاقة', 'card'], Transfer: ['تحويل', 'transfer'] };
    const [label, cls] = map[method] || [method, 'cash'];
    return `<span class="pay-badge ${cls}">${label}</span>`;
}

let toastId = 0;
function showToast(message, type = 'success') {
    const container = document.getElementById('toast-container');
    const id = ++toastId;
    const icons = { success: 'ri-checkbox-circle-fill', error: 'ri-error-warning-fill', info: 'ri-information-line' };
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.id = `t${id}`;
    toast.innerHTML = `<i class="${icons[type] || icons.info}"></i><div class="toast-content"><p>${message}</p></div>`;
    container.appendChild(toast);
    setTimeout(() => {
        toast.style.animation = 'toastOut .22s forwards';
        setTimeout(() => toast.remove(), 230);
    }, 3200);
}

// ═══════════════════════════════════════
//  DEBTS (المديونيات)
// ═══════════════════════════════════════
async function loadDebts(status = 'active') {
    document.getElementById('btn-debts-active')?.classList.toggle('active', status === 'active');
    document.getElementById('btn-debts-paid')?.classList.toggle('active', status === 'paid');

    const data = await api('get_debts', 'GET', null, { status });
    const tbody = document.getElementById('debts-table-body');
    if (!tbody) return;

    if (!data?.length) {
        tbody.innerHTML = `<tr><td colspan="7" class="text-center text-muted" style="padding:36px">${status === 'active' ? 'لا توجد ديون مستحقة ✓' : 'لا توجد ديون مسددة'}</td></tr>`;
        return;
    }

    // Grouping by customer
    const grouped = {};
    data.forEach(d => {
        if (!grouped[d.customer_id]) {
            grouped[d.customer_id] = {
                id: d.customer_id,
                name: d.customer_name,
                invoices_count: 0,
                total_debt: 0,
                amount_paid: 0,
                remaining: 0,
                status: status
            };
        }
        grouped[d.customer_id].invoices_count++;
        grouped[d.customer_id].total_debt += parseFloat(d.total_debt);
        grouped[d.customer_id].amount_paid += parseFloat(d.amount_paid);
        grouped[d.customer_id].remaining += parseFloat(d.remaining);
    });

    const groupedArray = Object.values(grouped);

    tbody.innerHTML = groupedArray.map(g => `
        <tr>
            <td><strong>${g.name}</strong></td>
            <td>${g.invoices_count} فاتورة</td>
            <td style="font-family:var(--font-mono)">${fmt(g.total_debt)}</td>
            <td style="font-family:var(--font-mono); color:var(--c-green)">${fmt(g.amount_paid)}</td>
            <td style="font-family:var(--font-mono); color:var(--c-red); font-weight:700">${fmt(g.remaining)}</td>
            <td><span class="stock-pill ${g.status === 'paid' ? 'good' : 'low'}">${g.status === 'paid' ? 'مسددة' : 'نشطة'}</span></td>
            <td>
                <button class="btn-primary" style="padding:6px 14px; font-size:12px;" onclick="openDebtDetailModal(${g.id}, '${g.name}')">
                    <i class="ri-eye-line"></i> التفاصيل
                </button>
            </td>
        </tr>
    `).join('');
}

window.openDebtDetailModal = async function (customerId, customerName) {
    document.getElementById('dd-customer-name').textContent = customerName;
    const res = await api('get_customer_debts', 'GET', null, { customer_id: customerId });

    let totalDebt = 0, totalPaid = 0, totalRemaining = 0;
    const tbody = document.getElementById('dd-invoice-list');

    if (res && res.length > 0) {
        res.forEach(d => {
            totalDebt += parseFloat(d.total_debt);
            totalPaid += parseFloat(d.amount_paid);
            totalRemaining += parseFloat(d.remaining);
        });

        tbody.innerHTML = res.map(d => `
            <tr>
                <td><strong>${d.sale_id ? '#' + String(d.sale_id).padStart(5, '0') : 'بدون فاتورة'}</strong></td>
                <td style="font-size:12px; color:var(--c-text2)">${d.created_at || '—'}</td>
                <td style="font-family:var(--font-mono)">${fmt(d.total_debt)}</td>
                <td style="font-family:var(--font-mono); color:var(--c-green)">${fmt(d.amount_paid)}</td>
                <td style="font-family:var(--font-mono); color:var(--c-red); font-weight:700">${fmt(d.remaining)}</td>
                <td><span class="stock-pill ${d.status === 'paid' ? 'good' : 'low'}">${d.status === 'paid' ? 'مسدد' : 'نشط'}</span></td>
                <td>
                    ${d.status === 'active' ? `<button class="btn-primary" style="padding:4px 8px; font-size:12px;" onclick="openPayDebt(${d.id}, ${d.customer_id}, '${d.customer_name}', ${d.remaining})"><i class="ri-money-dollar-circle-line"></i> تسديد</button>` : '—'}
                </td>
            </tr>
        `).join('');
    } else {
        tbody.innerHTML = '<tr><td colspan="7" class="text-center text-muted" style="padding:24px">لا توجد ديون نشطة لهذا العميل</td></tr>';
    }

    document.getElementById('dd-total-debt').textContent = fmt(totalDebt) + ' د.م';
    document.getElementById('dd-total-paid').textContent = fmt(totalPaid) + ' د.م';
    document.getElementById('dd-total-remaining').textContent = fmt(totalRemaining) + ' د.م';

    openModal('debt-detail-modal');
};

function openPayDebt(debtId, customerId, customerName, remaining) {
    document.getElementById('debt-pay-id').value = debtId;
    document.getElementById('debt-pay-customer-id').value = customerId;
    document.getElementById('debt-customer-name').textContent = customerName;
    document.getElementById('debt-remaining-display').textContent = fmt(remaining);
    document.getElementById('debt-pay-amount').value = '';
    openModal('pay-debt-modal');
    setTimeout(() => document.getElementById('debt-pay-amount').focus(), 100);
}

document.getElementById('btn-confirm-pay-debt')?.addEventListener('click', async () => {
    const debtId = document.getElementById('debt-pay-id').value;
    const customerId = document.getElementById('debt-pay-customer-id').value;
    const customerName = document.getElementById('debt-customer-name').textContent;
    const amount = parseFloat(document.getElementById('debt-pay-amount').value);

    if (!debtId || !amount || amount <= 0) {
        showToast('أدخل مبلغاً صحيحاً', 'error');
        return;
    }

    const res = await api('pay_debt', 'POST', { debt_id: parseInt(debtId), amount });
    if (res) {
        showToast(`تم تسديد ${fmt(amount)} بنجاح`, 'success');
        document.getElementById('pay-debt-modal').classList.remove('active');
        loadDebts(); // Refresh background table

        // Refresh detail modal if it's currently open
        const detailModal = document.getElementById('debt-detail-modal');
        if (detailModal && detailModal.classList.contains('active') && customerId) {
            window.openDebtDetailModal(customerId, customerName);
        }
    }
});

// ═══════════════════════════════════════
//  SERVICES (الخدمات)
// ═══════════════════════════════════════
let servicesData = [];

async function loadServices() {
    const data = await api('get_services');
    servicesData = data || [];
    renderServicesTable();
    renderServicesInPOS();
}

function renderServicesTable() {
    const tbody = document.getElementById('services-table-body');
    if (!tbody) return;

    if (!servicesData.length) {
        tbody.innerHTML = '<tr><td colspan="5" class="text-center text-muted" style="padding:36px">لا توجد خدمات مسجلة. أضف خدمتك الأولى!</td></tr>';
        return;
    }

    tbody.innerHTML = servicesData.map(s => {
        const matList = s.materials?.length
            ? s.materials.map(m => `<span class="badge-tag" style="font-size:11px">${m.product_name} (${m.quantity_per_unit})</span>`).join(' ')
            : '<span class="text-muted" style="font-size:12px">لا يوجد</span>';
        const sdata = JSON.stringify(s).replace(/'/g, '&apos;');
        return `
        <tr>
            <td><strong>${s.name}</strong></td>
            <td><span class="badge-tag">${s.category_name || 'بدون فئة'}</span></td>
            <td style="font-family:var(--font-mono); font-weight:700">${fmt(s.price)}</td>
            <td>${matList}</td>
            <td>
                <div class="action-btns">
                    <button class="btn-icon edit" title="تعديل" onclick='openServiceModal(${sdata})'><i class="ri-edit-line"></i></button>
                    <button class="btn-icon delete" title="حذف" onclick="deleteService(${s.id})"><i class="ri-delete-bin-line"></i></button>
                </div>
            </td>
        </tr>`;
    }).join('');
}

// Add services to POS product grid
function renderServicesInPOS() {
    // This is called when POS view loads to add a "Services" category
    if (!servicesData.length) return;
    // The services will appear as products in the POS grid with type='service'
}

function openServiceModal(existing = null) {
    document.getElementById('service-modal-title').textContent = existing ? 'تعديل خدمة' : 'إضافة خدمة جديدة';
    document.getElementById('service-id').value = existing?.id || '';
    document.getElementById('service-name').value = existing?.name || '';
    document.getElementById('service-price').value = existing?.price || '';

    // Populate category select
    const catSelect = document.getElementById('service-category');
    catSelect.innerHTML = '<option value="">بدون فئة</option>';
    state.categories.forEach(c => {
        catSelect.innerHTML += `<option value="${c.id}" ${existing?.category_id == c.id ? 'selected' : ''}>${c.name}</option>`;
    });

    // Populate materials
    const matList = document.getElementById('service-materials-list');
    matList.innerHTML = '';
    if (existing?.materials?.length) {
        existing.materials.forEach(m => addMaterialRow(m.product_id, m.quantity_per_unit));
    } else {
        addMaterialRow(); // Show one empty row by default for new services
    }

    openModal('service-modal');
}

function addMaterialRow(productId = '', qty = 1) {
    const matList = document.getElementById('service-materials-list');
    const row = document.createElement('div');
    row.style.cssText = 'display:flex; gap:8px; align-items:center;';
    row.innerHTML = `
        <select class="form-control mat-product" style="flex:2;">
            <option value="">اختر المنتج...</option>
            ${state.products.map(p => `<option value="${p.id}" ${p.id == productId ? 'selected' : ''}>${p.name} (مخزون: ${p.stock})</option>`).join('')}
        </select>
        <input type="number" class="form-control mat-qty" value="${qty}" placeholder="الكمية" min="0.01" step="0.01" style="flex:1;">
        <button class="btn-icon delete" onclick="this.parentElement.remove()"><i class="ri-delete-bin-line"></i></button>
    `;
    matList.appendChild(row);
}
function initServiceModal() {
    document.getElementById('btn-add-material')?.addEventListener('click', () => addMaterialRow());
    document.getElementById('btn-new-service')?.addEventListener('click', () => openServiceModal());

    document.getElementById('btn-save-service')?.addEventListener('click', async () => {
        const name = document.getElementById('service-name').value.trim();
        const price = parseFloat(document.getElementById('service-price').value);
        const categoryId = document.getElementById('service-category').value || null;
        const id = document.getElementById('service-id').value || null;

        if (!name || !price) {
            showToast('أدخل اسم الخدمة والسعر', 'error');
            return;
        }

        // Collect materials
        const materials = [];
        document.querySelectorAll('#service-materials-list > div').forEach(row => {
            const productId = row.querySelector('.mat-product').value;
            const qtyPerUnit = parseFloat(row.querySelector('.mat-qty').value);
            if (productId && qtyPerUnit > 0) {
                materials.push({ product_id: parseInt(productId), quantity_per_unit: qtyPerUnit });
            }
        });

        const res = await api('save_service', 'POST', { id, name, price, category_id: categoryId, materials });
        if (res) {
            showToast(id ? 'تم تحديث الخدمة' : 'تمت إضافة الخدمة بنجاح', 'success');
            document.getElementById('service-modal').classList.remove('active');
            loadServices();
        }
    });
} // End initServiceModal

window.deleteService = async function (id) {
    if (!confirm('هل تريد حذف هذه الخدمة نهائياً؟')) return;
    const res = await api('delete_service', 'POST', { id });
    if (res) {
        showToast('تم حذف الخدمة', 'success');
        loadServices();
    }
};

// Add service to cart (used from POS grid)
function addServiceToCart(service) {
    const existing = state.cart.find(i => i.id === service.id && i.type === 'service');
    if (existing) {
        existing.quantity++;
        existing.subtotal = existing.quantity * existing.price;
    } else {
        state.cart.push({
            id: service.id,
            name: service.name,
            price: service.price,
            quantity: 1,
            subtotal: service.price,
            type: 'service'
        });
    }
    renderCart();
    showToast(`تمت إضافة خدمة: ${service.name}`, 'success');
}

// ═══════════════════════════════════════
//  STAFF MANAGEMENT
// ═══════════════════════════════════════
async function loadStaff() {
    const tbody = document.getElementById('staff-table-body');
    if (!tbody || state.role !== 'admin') return;

    const data = await api('get_users');
    if (!data) return;

    if (!data.length) {
        tbody.innerHTML = '<tr><td colspan="5" class="text-center text-muted" style="padding:36px">لا يوجد موظفين مسجلين</td></tr>';
        return;
    }

    tbody.innerHTML = data.map(u => {
        const roleStr = u.role === 'admin'
            ? '<span class="stock-pill good"><i class="ri-shield-user-fill"></i> مدير النظام</span>'
            : '<span class="stock-pill low"><i class="ri-user-3-line"></i> كاشير</span>';

        const udata = JSON.stringify(u).replace(/'/g, '&apos;');
        const isSelf = u.username === state.username;

        return `
        <tr>
            <td style="font-family:var(--font-mono); color:var(--c-text3)">#${u.id}</td>
            <td><strong>${u.username}</strong> ${isSelf ? '<span class="text-muted" style="font-size:12px; margin-right:8px">(نت)</span>' : ''}</td>
            <td>${roleStr}</td>
            <td style="font-size:13px; color:var(--c-text2)">${u.created_at || '—'}</td>
            <td>
                <div class="action-btns">
                    <button class="btn-icon edit" onclick='openStaffModal(${udata})' title="تعديل الموظف"><i class="ri-edit-line"></i></button>
                    ${!isSelf ? `<button class="btn-icon delete" onclick='deleteStaff(${u.id})' title="حذف الموظف"><i class="ri-delete-bin-line"></i></button>` : ''}
                </div>
            </td>
        </tr>`;
    }).join('');
}

window.openStaffModal = function (user = null) {
    document.getElementById('staff-modal-title').textContent = user ? 'تعديل موظف' : 'إضافة موظف جديد';
    document.getElementById('staff-id').value = user?.id || '';
    document.getElementById('staff-username').value = user?.username || '';
    document.getElementById('staff-password').value = '';
    document.getElementById('staff-role').value = user?.role || 'cashier';

    document.getElementById('staff-pw-hint').textContent = user ? '(اتركه فارغاً لعدم التغيير)' : '(مطلوبة للمستخدم الجديد)';

    openModal('staff-modal');
};

function initStaffEvents() {
    document.getElementById('btn-new-staff')?.addEventListener('click', () => openStaffModal());
    document.getElementById('btn-save-staff')?.addEventListener('click', async () => {
        const id = document.getElementById('staff-id').value;
        const username = document.getElementById('staff-username').value.trim();
        const password = document.getElementById('staff-password').value;
        const role = document.getElementById('staff-role').value;

        if (!username) return showToast('اسم المستخدم مطلوب', 'error');
        if (!id && !password) return showToast('كلمة المرور مطلوبة للمستخدم الجديد', 'error');

        const res = await api('save_user', 'POST', { id, username, password, role });
        if (res) {
            showToast(id ? 'تم تعديث بيانات الموظف' : 'تمت إضافة الموظف بنجاح', 'success');
            document.getElementById('staff-modal').classList.remove('active');
            loadStaff();
            if (id && username === state.username && role !== state.role) {
                showToast('تغيرت صلاحياتك الحالية. سيتم تسجيل الخروج', 'warning');
                setTimeout(() => document.getElementById('btn-logout').click(), 2000);
            }
        }
    });
}

window.deleteStaff = async function (id) {
    if (!confirm('هل أنت متأكد من حذف هذا الموظف؟ لا يمكن التراجع عن هذا الإجراء.')) return;
    const res = await api('delete_user', 'POST', { id });
    if (res) {
        showToast('تم حذف الموظف بنجاح', 'success');
        loadStaff();
    }
};

// ═══════════════════════════════════════
//  BACKUP & RESTORE
// ═══════════════════════════════════════
function initBackupRestore() {
    const backupSection = document.getElementById('settings-backup-section');
    if (backupSection && state.role === 'admin') {
        backupSection.style.display = 'block';
    }

    document.getElementById('btn-export-db')?.addEventListener('click', async () => {
        showToast('جاري تحضير النسخة الاحتياطية (قاعدة بيانات + صور)...', 'info');

        try {
            // Must use raw fetch because our global api() wrapper expects JSON
            const response = await fetch('backend/api.php?action=export_db', {
                method: 'GET',
                headers: { 'Authorization': state.token }
            });

            if (!response.ok) throw new Error('Network response was not ok');

            const blob = await response.blob();
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            const date = new Date().toISOString().split('T')[0];
            a.download = `5stars_backup_${date}.zip`;
            document.body.appendChild(a);
            a.click();
            window.URL.revokeObjectURL(url);
            a.remove();
            showToast('تم تحميل النسخة الاحتياطية بنجاح', 'success');
        } catch (error) {
            console.error('Export Error:', error);
            showToast('حدث خطأ أثناء تصدير النسخة الاحتياطية', 'error');
        }
    });

    document.getElementById('btn-import-db')?.addEventListener('click', async () => {
        const fileInput = document.getElementById('file-import-db');
        const file = fileInput.files[0];

        if (!file) {
            showToast('يرجى اختيار ملف النسخة الاحتياطية أولاً (.zip)', 'warning');
            return;
        }

        if (!file.name.endsWith('.zip')) {
            showToast('يجب أن يكون الملف بصيغة .zip', 'warning');
            return;
        }

        if (!confirm('تحذير خطير: استعادة هذه النسخة سيمسح جميع البيانات الحالية وصور المنتجات بالكامل ولن يمكن التراجع! هل أنت متأكد؟')) {
            return;
        }

        showToast('جاري استعادة البيانات والصور، الرجاء الانتظار...', 'info');

        try {
            const formData = new FormData();
            formData.append('backup', file);

            // Raw fetch for FormData since we are uploading a file
            const response = await fetch('backend/api.php?action=import_db', {
                method: 'POST',
                headers: { 'Authorization': state.token },
                body: formData
            });

            const result = await response.json();

            if (result.status === 'success') {
                showToast('تمت استعادة البيانات بنجاح! جاري إعادة تشغيل النظام...', 'success');
                setTimeout(() => window.location.reload(), 2000);
            } else {
                showToast(result.message || 'خطأ في عملية الاستعادة', 'error');
            }
        } catch (err) {
            showToast('حدث خطأ فادح أثناء الاتصال بالخادم', 'error');
            console.error('Import parse error:', err);
        }
    });
}
