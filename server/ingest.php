<?php
require_once 'auth.php';
require_once 'embedding.php';

$client   = authenticateClient();
$clientId = intval($client['id']);

$inputRaw = file_get_contents('php://input');
$input    = json_decode($inputRaw, true);

if (!isset($input['form_url']) || !isset($input['schema']) ) {
    sendJson(array('error' => 'Invalid request: missing form_url or schema'), 400);
}

$formUrl    = $input['form_url'];
$formName   = isset($input['form_name']) ? $input['form_name'] : $formUrl;
$schema     = $input['schema'];
$sourceHtml = (string) (isset($input['source_html']) ? $input['source_html'] : '');

$schemaJson  = json_encode($schema);
$schemaHash  = hash('sha256', $schemaJson);

function normalizeFormUrl($url) {
    $url = trim($url);
    $url = preg_replace('/#.*$/s', '', $url);
    $parts = parse_url($url);
    if (!is_array($parts) || empty($parts['host'])) return $url;
    $scheme = isset($parts['scheme']) ? strtolower($parts['scheme']) : 'http';
    $host   = strtolower($parts['host']);
    $port   = (isset($parts['port']) && $parts['port'] !== '') ? ':' . $parts['port'] : '';
    $path   = isset($parts['path']) ? rtrim($parts['path'], '/') : '';
    $query  = '';
    if (isset($parts['query']) && $parts['query'] !== '') {
        parse_str($parts['query'], $q);
        if (is_array($q) && count($q) > 0) {
            ksort($q);
            $query = '?' . http_build_query($q);
        }
    }
    return $scheme . '://' . $host . $port . $path . $query;
}

$urlSafe  = mysql_real_escape_string($formUrl, $conn);
$nameSafe = mysql_real_escape_string($formName, $conn);
$normUrl  = normalizeFormUrl($formUrl);
$rows = array();
$existingResult = mysql_query(
    "SELECT id, form_url, form_name, schema_hash, source_html, updated_at FROM client_forms WHERE client_id = $clientId",
    $conn
);
if ($existingResult) {
    while ($row = mysql_fetch_assoc($existingResult)) $rows[] = $row;
}

$existing = null;
$sameName = array();
if ($nameSafe !== '') {
    foreach ($rows as $row) {
        if (trim((string)$row['form_name']) === '' ) continue;
        if (strcasecmp(trim((string)$row['form_name']), trim($formName)) === 0) {
            $sameName[] = $row;
        }
    }
}
if (count($sameName) > 0) {
    $existing = $sameName[0];
    foreach ($sameName as $row) {
        $curHasSrc = !empty($existing['source_html']);
        $newHasSrc = !empty($row['source_html']);
        $better = false;
        if ($newHasSrc && !$curHasSrc) {
            $better = true;
        } else if ($newHasSrc === $curHasSrc) {
            $curUpd = $existing['updated_at'];
            $newUpd = $row['updated_at'];
            if ($newUpd !== null && ($curUpd === null || strcmp($newUpd, $curUpd) > 0)) {
                $better = true;
            }
        }
        if ($better) $existing = $row;
    }
    foreach ($sameName as $row) {
        if ($row['id'] !== $existing['id']) {
            mysql_query("DELETE FROM client_forms WHERE id = " . intval($row['id']), $conn);
        }
    }
}
if ($existing === null) {
    foreach ($rows as $row) {
        if (normalizeFormUrl($row['form_url']) === $normUrl) { $existing = $row; break; }
    }
}

if ($existing && $existing['schema_hash'] === $schemaHash) {
    $srcChanged = ($sourceHtml !== '') &&
        $existing['source_html'] !== $sourceHtml;
    if ($srcChanged) {
        $srcSafe = mysql_real_escape_string($sourceHtml, $conn);
        mysql_query(
            "UPDATE client_forms SET source_html = '$srcSafe' WHERE id = " . intval($existing['id']),
            $conn
        );
        if (mysql_error($conn)) {
            sendJson(array('error' => 'Could not update source_html: ' . mysql_error($conn)), 500);
        }
        sendJson(array('status' => 'updated_source', 'form_id' => intval($existing['id'])), 200);
    }
    sendJson(array('status' => 'unchanged', 'form_id' => intval($existing['id'])), 200);
}

function buildFormDescription($formName, $schema) {
    $labels = array();
    if (!empty($schema['fields'])) {
        foreach ($schema['fields'] as $f) {
            if (!empty($f['label'])) $labels[] = $f['label'];
        }
    }
    $labels = array_slice($labels, 0, 25);

    $grids = array();
    if (!empty($schema['grids'])) {
        foreach ($schema['grids'] as $grid) {
            if (!empty($grid['headers']) && is_array($grid['headers'])) {
                $grids[] = implode(', ', array_slice($grid['headers'], 0, 8));
            }
        }
    }

    $popups = array();
    if (!empty($schema['popups'])) {
        foreach ($schema['popups'] as $popup) {
            if (!empty($popup['label'])) $popups[] = $popup['label'];
        }
    }

    $parts = array('Formulaire: ' . $formName);
    if (count($labels) > 0) $parts[] = 'Champs: ' . implode(', ', $labels);
    if (count($grids) > 0) $parts[] = 'Grilles: ' . implode(' ; ', $grids);
    if (count($popups) > 0) $parts[] = 'Actions: ' . implode(', ', array_slice($popups, 0, 10));
    return implode('. ', $parts);
}

$descriptionText = buildFormDescription($formName, $schema);

$embedding = generateEmbedding($descriptionText, GEMINI_API_KEY);

if ($embedding === null) {
    sendJson(array('error' => 'embedding_failed'), 502);
}

$embeddingJson = json_encode($embedding);

$formNameSafe = mysql_real_escape_string($formName, $conn);
$schemaJsonSafe = mysql_real_escape_string($schemaJson, $conn);
$descSafe = mysql_real_escape_string($descriptionText, $conn);
$embSafe = mysql_real_escape_string($embeddingJson, $conn);
$hashSafe = mysql_real_escape_string($schemaHash, $conn);
$srcSafe = mysql_real_escape_string($sourceHtml, $conn);

if ($existing) {
    mysql_query(
        "UPDATE client_forms SET
            form_name = '$formNameSafe',
            schema_json = '$schemaJsonSafe',
            source_html = '$srcSafe',
            description_text = '$descSafe',
            embedding = '$embSafe',
            schema_hash = '$hashSafe'
         WHERE id = " . intval($existing['id']),
        $conn
    );
    $formId = intval($existing['id']);
    $status = 'updated';
} else {
    mysql_query(
        "INSERT INTO client_forms
            (client_id, form_name, form_url, schema_json, source_html, description_text, embedding, schema_hash)
         VALUES
            ($clientId, '$formNameSafe', '$urlSafe', '$schemaJsonSafe', '$srcSafe', '$descSafe', '$embSafe', '$hashSafe')",
        $conn
    );
    $formId = mysql_insert_id($conn);
    $status = 'created';
}

sendJson(array('status' => $status, 'form_id' => $formId), 200);