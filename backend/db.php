<?php
// db.php - Database Configuration

// UPDATE THESE WITH YOUR ACTUAL CPANEL DATABASE CREDENTIALS (or DDEV defaults below)
$host = 'db'; // Default host for DDEV is 'db', for XAMPP/cPanel it's 'localhost'
$dbname = 'db'; // Default for DDEV is 'db', change to '5stars_pos' later
$user = 'db'; // Default for DDEV is 'db', change to 'root' later
$pass = 'db'; // Default for DDEV is 'db', change to '' later

// Add CORS headers to allow frontend access
header("Access-Control-Allow-Origin: *");
header("Access-Control-Allow-Methods: GET, POST, OPTIONS");
header("Access-Control-Allow-Headers: Content-Type");

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit();
}

try {
    $pdo = new PDO("mysql:host=$host;dbname=$dbname;charset=utf8mb4", $user, $pass);
    // Set the PDO error mode to exception
    $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    $pdo->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
} catch (PDOException $e) {
    // Determine if it's an API call or standard request
    if (strpos($_SERVER['REQUEST_URI'], 'api.php') !== false) {
        header('Content-Type: application/json');
        echo json_encode(['status' => 'error', 'message' => 'Database connection failed. Did you create the DB and update db.php? Error: ' . $e->getMessage()]);
        exit;
    } else {
        die("<h1>Database Connection Failed</h1><p>Please check your database credentials in <code>backend/db.php</code>.</p><p>Error: " . $e->getMessage() . "</p>");
    }
}
?>