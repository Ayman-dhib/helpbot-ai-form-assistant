<?php
require_once 'auth.php';
require_once 'embedding.php';

$client   = authenticateClient();
$clientId = intval($client['id']);

$inputRaw = file_get_contents('php://input');
$input    = json_decode($inputRaw, true);

if (!is_array($input)) {
    sendJson(array('error' => 'Invalid request'), 400);
}

function buildCaseDescription($input, $clientName) {
    $parts = array();
    if (!empty($input['form_name'])) $parts[] = 'Formulaire: ' . $input['form_name'];
    if (!empty($input['description'])) $parts[] = 'Description: ' . $input['description'];

    $values = isset($input['values']) && is_array($input['values']) ? $input['values'] : array();
    foreach ($values as $k => $v) {
        if (is_string($v) && trim($v) !== '') {
            $parts[] = $k . ': ' . $v;
        }
    }
    if (!empty($input['grids']) && is_array($input['grids'])) {
        foreach ($input['grids'] as $gridName => $rows) {
            foreach ($rows as $row) {
                $parts[] = $gridName . ': ' . (is_array($row) ? implode(' | ', array_values($row)) : $row);
            }
        }
    }
    if (!empty($input['actions']) && is_array($input['actions'])) {
        foreach ($input['actions'] as $a) {
            $parts[] = 'Action: ' . (is_array($a) ? implode(' ', array_values($a)) : $a);
        }
    }
    return substr(implode('. ', array_slice($parts, 0, 60)), 0, 4000);
}

$descriptionText = buildCaseDescription($input, isset($client['company_name']) ? $client['company_name'] : '');

$caseData = array(
    'form_url'  => isset($input['form_url']) ? $input['form_url'] : '',
    'form_name' => isset($input['form_name']) ? $input['form_name'] : '',
    'form_id'   => isset($input['form_id']) ? intval($input['form_id']) : null,
    'values'    => (isset($input['values']) && is_array($input['values'])) ? $input['values'] : array(),
    'grids'     => (isset($input['grids']) && is_array($input['grids'])) ? $input['grids'] : array(),
    'dual_lists'=> (isset($input['dual_lists']) && is_array($input['dual_lists'])) ? $input['dual_lists'] : array(),
    'actions'   => (isset($input['actions']) && is_array($input['actions'])) ? $input['actions'] : array(),
    'description' => isset($input['description']) ? $input['description'] : ''
);

$embedding       = null;
$embeddingJson   = 'NULL';
$embeddingFailed = false;
if ($descriptionText !== '') {
    $embeddingFailedDetail = null;
    $embedding = generateEmbedding($descriptionText, GEMINI_API_KEY, $embeddingFailedDetail);
    if ($embedding !== null) {
        $embeddingJson = "'" . mysql_real_escape_string(json_encode($embedding), $conn) . "'";
    } else {
        $embeddingFailed = true;
    }
}

$dataSafe  = mysql_real_escape_string(json_encode($caseData), $conn);
$descSafe  = mysql_real_escape_string($descriptionText, $conn);
$urlSafe   = mysql_real_escape_string(isset($input['form_url']) ? $input['form_url'] : '', $conn);
$nameSafe  = mysql_real_escape_string(isset($input['form_name']) ? $input['form_name'] : '', $conn);
$formIdSql = (isset($input['form_id']) && intval($input['form_id']) > 0)
    ? intval($input['form_id']) : 'NULL';

$ok = mysql_query(
    "INSERT INTO nc_cases
        (client_id, form_id, form_url, form_name, case_data, description_text, embedding, source, created_at)
     VALUES
        ($clientId, $formIdSql, '$urlSafe', '$nameSafe', '$dataSafe', '$descSafe', $embeddingJson, 'extension', NOW())",
    $conn
);

if (!$ok) {
    sendJson(array('error' => 'Could not store case: ' . mysql_error($conn)), 500);
}

$caseId = mysql_insert_id($conn);

sendJson(array(
    'success' => true,
    'case_id' => intval($caseId),
    'embedded' => ($embedding !== null)
), 200);
?>