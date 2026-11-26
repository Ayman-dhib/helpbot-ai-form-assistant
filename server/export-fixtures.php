<?php
require_once 'auth.php';

$client   = authenticateClient();
$clientId = intval($client['id']);

$result = mysql_query(
    "SELECT id, form_url, form_name, schema_json, source_html, schema_hash, created_at
     FROM client_forms WHERE client_id = $clientId ORDER BY id ASC",
    $conn
);
if (!$result) {
    sendJson(array('error' => 'Database query error: ' . mysql_error($conn)), 500);
}

$fixtures = array();
while ($row = mysql_fetch_assoc($result)) {
    $schema = json_decode($row['schema_json'], true);
    if (!is_array($schema)) continue;
    $fixture = array(
        'id'          => intval($row['id']),
        'form_url'    => $row['form_url'],
        'form_name'   => $row['form_name'],
        'schema'      => $schema,
        'schema_hash' => $row['schema_hash'],
        'has_source'  => ($row['source_html'] !== ''),
        'created_at'  => $row['created_at']
    );
    if ($row['source_html'] !== null && $row['source_html'] !== '') {
        $fixture['source_html'] = $row['source_html'];
    }
    $fixtures[] = $fixture;
}

sendJson(array('status' => 'ok', 'fixtures' => $fixtures), 200);
?>