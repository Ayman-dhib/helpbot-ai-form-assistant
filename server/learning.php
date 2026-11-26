<?php
require_once 'auth.php';

$client   = authenticateClient();
$clientId = intval($client['id']);

$inputRaw = file_get_contents('php://input');
$input    = json_decode($inputRaw, true);
if (!is_array($input)) {
    sendJson(array('error' => 'Invalid request'), 400);
}

$action = isset($input['action']) ? $input['action'] : '';

if ($action === 'create_session') {
    $formType = isset($input['form_type']) ? $input['form_type'] : '';
    $formUrl  = isset($input['form_url']) ? $input['form_url'] : '';
    $typeSafe = mysql_real_escape_string($formType, $conn);
    $urlSafe  = mysql_real_escape_string($formUrl, $conn);
    $ok = mysql_query(
        "INSERT INTO learning_sessions (client_id, form_type, form_url, status, created_at)
         VALUES ($clientId, '$typeSafe', '$urlSafe', 'open', NOW())",
        $conn
    );
    if (!$ok) sendJson(array('error' => 'Could not create session: ' . mysql_error($conn)), 500);
    sendJson(array('success' => true, 'session_id' => intval(mysql_insert_id($conn))), 200);
}

if ($action === 'append_message') {
    $sessionId = isset($input['session_id']) ? intval($input['session_id']) : 0;
    $role      = isset($input['role']) ? $input['role'] : 'user';
    $text      = isset($input['message_text']) ? $input['message_text'] : '';
    $owner = mysql_query(
        "SELECT id FROM learning_sessions WHERE id = $sessionId AND client_id = $clientId",
        $conn
    );
    if (!$owner || !mysql_fetch_assoc($owner)) {
        sendJson(array('error' => 'Session not found'), 404);
    }
    if (trim($text) === '') {
        sendJson(array('success' => true), 200);
    }
    $roleSafe = ($role === 'assistant') ? 'assistant' : 'user';
    $textSafe = mysql_real_escape_string($text, $conn);
    mysql_query(
        "INSERT INTO learning_messages (session_id, role, message_text, created_at)
         VALUES ($sessionId, '$roleSafe', '$textSafe', NOW())",
        $conn
    );
    if (mysql_error($conn)) {
        sendJson(array('error' => 'Could not store message: ' . mysql_error($conn)), 500);
    }
    sendJson(array('success' => true), 200);
}

if ($action === 'close_session') {
    $sessionId = isset($input['session_id']) ? intval($input['session_id']) : 0;
    $owner = mysql_query(
        "SELECT id FROM learning_sessions WHERE id = $sessionId AND client_id = $clientId",
        $conn
    );
    if (!$owner || !mysql_fetch_assoc($owner)) {
        sendJson(array('error' => 'Session not found'), 404);
    }
    mysql_query(
        "UPDATE learning_sessions SET status = 'closed', closed_at = NOW() WHERE id = $sessionId",
        $conn
    );
    sendJson(array('success' => true), 200);
}

sendJson(array('error' => 'Unknown action'), 400);
?>