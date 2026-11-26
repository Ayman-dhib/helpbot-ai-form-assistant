<?php
error_reporting(E_ALL);
ini_set('display_errors', 0);
ini_set('log_errors', 1);

require_once 'config.php';

header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Headers: Content-Type, Authorization, ngrok-skip-browser-warning');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Content-Type: application/json');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    header('HTTP/1.1 200 OK');
    exit;
}

function sendJson($data, $statusCode) {
    $messages = array(
        200 => 'OK',
        400 => 'Bad Request',
        401 => 'Unauthorized',
        403 => 'Forbidden',
        429 => 'Too Many Requests',
        500 => 'Internal Server Error'
    );
    $label = isset($messages[$statusCode]) ? $messages[$statusCode] : 'Error';
    header('HTTP/1.1 ' . $statusCode . ' ' . $label);
    echo json_encode($data);
    exit;
}

$conn = mysql_connect(DB_HOST, DB_USER, DB_PASS);
if (!$conn) {
    sendJson(array('error' => 'Database connection failed: ' . mysql_error()), 500);
}

$selected = mysql_select_db(DB_NAME, $conn);
if (!$selected) {
    sendJson(array('error' => 'Could not select database: ' . mysql_error()), 500);
}

mysql_query("SET NAMES 'utf8'", $conn);