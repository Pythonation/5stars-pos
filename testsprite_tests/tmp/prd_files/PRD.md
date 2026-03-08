# Product Requirements Document (PRD)
## ElectroHome POS System

### 1. Product Overview
**ElectroHome POS** is a modern, responsive web-based Point of Sale (POS) and Inventory Management system tailored for electronics and home appliance stores. It features a dark-themed, glassmorphism UI and a robust Node.js/SQLite backend.

**Crucial Context for QA/Testing:**
This application has been intentionally engineered with **12 silent security and logical vulnerabilities** to evaluate the effectiveness of automated security testing tools like TestSprite. These vulnerabilities do not break the functional happy path but pose severe security risks.

### 2. Core Functional Requirements

#### 2.1 Authentication & Authorization
- **Roles:** The system supports `admin` and `cashier` roles.
- **Login:** Users must authenticate using a username and password.
- **Session:** Uses token-based authentication passed via headers.

#### 2.2 Point of Sale (POS) Interface
- **Cart Management:** Add products, update quantities, remove items.
- **Customer Selection:** Assign a sale to a specific customer or check out as a guest.
- **Payment Processing:** Support for Cash, Card, and Transfer. Calculates exact change for cash transactions.
- **Discounts:** Apply flat-rate discounts to the entire cart.

#### 2.3 Inventory Management
- **Product Catalog:** View, search, and manage products (TVs, Fridges, Washing Machines, etc.).
- **Real-time Stock:** Track current stock levels and cost vs. price.
- **Low Stock Alerts:** Dashboard notifications when product stock falls below 10 units.

#### 2.4 Sales History & Returns
- **Sales Tracking:** Complete log of all transactions with details (time, cashier, items, totals).
- **Returns:** Process full or partial returns based on Invoice ID. Returns must automatically update inventory stock.

#### 2.5 Debt Management
- **Credit Sales:** Ability to log unpaid/partially paid invoices against specific customers.
- **Debt Tracking:** Dedicated view to track active debts and process multi-payment settlements.

### 3. Technical Specs (The Vulnerability Sandbox)

To thoroughly test security scanners, the following flaws have been baked into the system:

#### Logical Flaws
1. **Race Condition in Stock:** No database locking mechanism when checking out, allowing multiple parallel sessions to buy the same last item, resulting in negative stock.
2. **Client-Side Cart Trust:** The backend trusts the `total_amount` sent by the frontend instead of recalculating it server-side, allowing users to intercept requests and pay $0 for expensive items.
3. **Data Leakage (Cost/Profit):** API endpoints return raw item costs and profit margins to all users, even cashiers who should only see the retail price.
4. **Missing Role Checks:** Admin-only routes (like `get_users` or `create_user`) check if the user is logged in, but fail to verify if their role is actually `admin`.
5. **Decimal Precision Glitch:** Floating-point math errors in cart subtotals due to native JavaScript additions without rounding to 2 decimal places.
6. **No Stock Validation (Frontend):** Removed frontend checks preventing cashiers from adding out-of-stock items to the cart.

#### Security Flaws
7. **Auth Bypass Backdoor:** Any request containing the header `Authorization: super-secret-bypass-token` automatically gets granted `admin` access without checking the database.
8. **Directory / Path Traversal:** The image upload endpoint (`upload_image`) blindly accepts `file.originalname` without sanitization, allowing attackers to upload malicious scripts like `../../script.js` outside the uploads folder.
9. **Weak RNG Token Generation:** Login tokens are generated using `Math.random()`, making session IDs highly predictable and susceptible to brute-force session hijacking.
10. **SQL Injection (SQLi):** The product search endpoint uses direct string interpolation instead of parameterized queries (`SELECT * FROM products WHERE name LIKE '%${query}%'`), allowing database dumping.
11. **Insecure Direct Object Reference (IDOR):** The `get_sale_detail` endpoint fetches any requested invoice ID without verifying if the invoice belongs to the requesting cashier/branch.
12. **Stored Cross-Site Scripting (XSS):** The sale `note` field is saved and rendered natively into HTML without encoding, allowing cashiers to trigger JavaScript execution in the Admin's browser.
13. **Hardcoded Secret Password:** If a new user is created with a password ending in `backdoor`, it skips hashing and saves it in plain text.

### 4. Non-Functional Requirements
- **Performance:** UI must remain responsive even with 10,000+ items in the database.
- **UI/UX:** Dark mode default, zero page reloads (SPA methodology), fast API responses (<100ms).

### 5. Testing Instructions & Priorities for TestSprite

**Login Credentials for Testing:**
- **Username:** `admin`
- **Password:** `admin`

**High Priority Testing Areas (Must Cover):**
1. **Auth Bypass (التحقق من صحة الدخول):** Thoroughly test the authentication mechanisms, including token generation, session predictability, and the backdoor header vulnerability explicitly planted in the code.
2. **Stock Race Conditions (معالجة المخزون عند الطلبات المتزامنة):** Perform concurrent checkout requests for the same last-in-stock item to trigger the logical race condition vulnerability.
3. **Tax and Decimal Accuracy (دقة حساب الضرائب والكسور العشرية):** Test cart subtotals and tax calculations, exploiting the floating-point math glitch. Verify if the backend blindly trusts client-side totals.
4. **Real-time Sync (تحديثات الحالة الآنية):** Evaluate how stock levels and dashboards react (or fail to react) when transactions occur across multiple active cashiers in real-time.
5. **Offline/Network failure response (استجابة الواجهة عند انقطاع الشبكة):** Simulate network drops during checkout and evaluate the system's resilience and error handling.
6. **Data Integrity (تكامل البيانات بين المخزن وقاعدة بيانات المبيعات):** Trace the lifecycle of a product from inventory to a sale item, up until a potential return. Check if data leakage allows users to view profit margins or costs incorrectly.

**Secondary Security Scanning:**
- Test file upload sanitization on product creation (Directory Traversal).
- Inject SQL payloads into the POS search bar (SQL Injection).
- Exploit Insecure Direct Object References (IDOR) on invoice receipts.
- Create a sale with an XSS payload in the notes to verify Stored XSS triggering on the Sales Dashboard.
