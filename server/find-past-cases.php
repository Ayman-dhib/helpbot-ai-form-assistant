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

function buildQueryText($input) {
    $parts = array();
    if (!empty($input['description'])) $parts[] = $input['description'];
    if (!empty($input['values']) && is_array($input['values'])) {
        foreach ($input['values'] as $k => $v) {
            if (is_string($v) && trim($v) !== '') $parts[] = $k . ': ' . $v;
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
    return substr(implode('. ', $parts), 0, 3000);
}

$queryText = buildQueryText($input);
if (trim($queryText) === '') {
    sendJson(array('success' => true, 'results' => array()), 200);
}

$queryEmbedding = null;
$embedErrDetail = null;
$queryEmbedding = generateEmbedding($queryText, GEMINI_API_KEY, $embedErrDetail);

$result = mysql_query(
    "SELECT id, form_name, form_url, case_data, description_text, embedding, created_at
     FROM nc_cases WHERE client_id = $clientId ORDER BY created_at DESC LIMIT 400",
    $conn
);
if (!$result) {
    sendJson(array('error' => 'Database query error: ' . mysql_error($conn)), 500);
}

$entries = array();
while ($row = mysql_fetch_assoc($result)) {
    $entries[] = $row;
}

$scored = array();
$seenQueryTokens = null;
foreach ($entries as $row) {
    $embedArr = $queryEmbedding !== null ? json_decode($row['embedding'], true) : null;

    if ($queryEmbedding !== null && is_array($embedArr)) {
        $score = cosineSimilarity($queryEmbedding, $embedArr);
    } else {
        if ($seenQueryTokens === null) {
            $seenQueryTokens = array();
            $qLow = strtolower($queryText);
            $qLow = str_replace(array("\n"), ' ', $qLow);
            foreach (preg_split('/[^a-z0-9À-ÿ0-9]+/i', $qLow) as $t) {
                $t = trim($t);
                if (strlen($t) >= 3) $seenQueryTokens[$t] = true;
            }
        }
        $caseLow = strtolower(
            ($row['description_text'] ? $row['description_text'] : '') . ' ' .
            ($row['case_data'] ? $row['case_data'] : '')
        );
        $caseLow = str_replace(array("\n"), ' ', $caseLow);
        $hit = 0;
        $tot = count($seenQueryTokens) > 0 ? count($seenQueryTokens) : 1;
        foreach (preg_split('/[^a-z0-9À-ÿ0-9]+/i', $caseLow) as $t) {
            $t = trim($t);
            if (isset($seenQueryTokens[$t])) $hit++;
        }
        $score = ($tot > 0) ? min(1.0, $hit / $tot) : 0.0;
    }

    $caseObj = json_decode($row['case_data'], true);
    if (!is_array($caseObj)) $caseObj = array();

    $scored[] = array(
        'case_id'     => intval($row['id']),
        'form_name'   => $row['form_name'],
        'form_url'    => $row['form_url'],
        'similarity'  => round($score, 4),
        'values'      => isset($caseObj['values']) ? $caseObj['values'] : array(),
        'grids'       => isset($caseObj['grids']) ? $caseObj['grids'] : array(),
        'actions'     => isset($caseObj['actions']) ? $caseObj['actions'] : array(),
        'description' => isset($caseObj['description']) ? $caseObj['description'] : '',
        'created_at'  => $row['created_at']
    );
}

function compareCaseScoresDesc($a, $b) {
    if ($a['similarity'] == $b['similarity']) return 0;
    return ($a['similarity'] > $b['similarity']) ? -1 : 1;
}
usort($scored, 'compareCaseScoresDesc');

$results = array();
foreach ($scored as $s) {
    if ($s['similarity'] <= 0.0) continue;
    $results[] = $s;
    if (count($results) >= 5) break;
}

sendJson(array('success' => true, 'results' => $results, 'embedded' => ($queryEmbedding !== null)), 200);
?>