<?php
require_once 'db.php';

function authenticateClient() {
    global $conn;

    $authHeader = '';

    if (function_exists('apache_request_headers')) {
        $headers = apache_request_headers();
        if (isset($headers['Authorization'])) {
            $authHeader = $headers['Authorization'];
        } elseif (isset($headers['authorization'])) {
            $authHeader = $headers['authorization'];
        }
    }

    if ($authHeader === '') {
        if (isset($_SERVER['HTTP_AUTHORIZATION'])) {
            $authHeader = $_SERVER['HTTP_AUTHORIZATION'];
        } elseif (isset($_SERVER['REDIRECT_HTTP_AUTHORIZATION'])) {
            $authHeader = $_SERVER['REDIRECT_HTTP_AUTHORIZATION'];
        }
    }

    if ($authHeader === '' || strpos($authHeader, 'Bearer ') !== 0) {
        sendJson(array('error' => 'Authorization header missing or invalid'), 401);
    }

    $token = substr($authHeader, 7);

    $tokenSafe = mysql_real_escape_string($token, $conn);
    $result = mysql_query("SELECT id, company_name, status, monthly_limit FROM clients WHERE token = '$tokenSafe' LIMIT 1", $conn);

    if (!$result) {
        sendJson(array('error' => 'Database query error: ' . mysql_error($conn)), 500);
    }

    $client = mysql_fetch_assoc($result);

    if (!$client) {
        sendJson(array('error' => 'Invalid client token'), 401);
    }

    if ($client['status'] !== 'active') {
        sendJson(array('error' => 'Client account is suspended. Contact support.'), 403);
    }

    return $client;
}