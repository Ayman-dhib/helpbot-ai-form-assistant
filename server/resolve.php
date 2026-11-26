<?php
require_once 'auth.php';
require_once 'embedding.php';

$client   = authenticateClient();
$clientId = intval($client['id']);

$inputRaw = file_get_contents('php://input');
$input    = json_decode($inputRaw, true);

if (!isset($input['message']) || trim($input['message']) === '') {
    sendJson(array('error' => 'Invalid request: missing message'), 400);
}

$userMessage = $input['message'];

$embeddingErrorDetail = null;
$queryEmbedding = generateEmbedding($userMessage, GEMINI_API_KEY, $embeddingErrorDetail);
if ($queryEmbedding === null) {
    error_log('[HelpBot resolve.php] Embedding failed for message "' . $userMessage . '": ' . $embeddingErrorDetail);
    sendJson(array('error' => 'embedding_failed'), 502);
}

$result = mysql_query(
    "SELECT id, form_name, form_url, schema_json, embedding FROM client_forms WHERE client_id = $clientId",
    $conn
);

if (!$result) {
    sendJson(array('error' => 'Database query error: ' . mysql_error($conn)), 500);
}

$candidates = array();
while ($row = mysql_fetch_assoc($result)) {
    $candidates[] = $row;
}

if (count($candidates) === 0) {
    sendJson(array('status' => 'no_forms_registered'), 200);
}

$scored = array();
foreach ($candidates as $row) {
    $vec = json_decode($row['embedding'], true);
    if (!is_array($vec)) continue;
    $score = cosineSimilarity($queryEmbedding, $vec);
    $scored[] = array(
        'id'        => intval($row['id']),
        'form_name' => $row['form_name'],
        'form_url'  => $row['form_url'],
        'schema'    => json_decode($row['schema_json'], true),
        'score'     => $score
    );
}

function compareFormScoresDesc($a, $b) {
    if ($a['score'] == $b['score']) return 0;
    return ($a['score'] > $b['score']) ? -1 : 1;
}

usort($scored, 'compareFormScoresDesc');

if (count($scored) === 1) {
    $only = $scored[0];
    sendJson(array(
        'status' => 'match',
        'form'   => array(
            'id'        => $only['id'],
            'form_name' => $only['form_name'],
            'form_url'  => $only['form_url'],
            'schema'    => $only['schema']
        ),
        'score'  => $only['score']
    ), 200);
}

define('CONFIDENT_MATCH_THRESHOLD', 0.75);
define('AMBIGUOUS_GAP_THRESHOLD', 0.05);
define('AMBIGUOUS_MIN_SCORE', 0.55);

$best = $scored[0];

if ($best['score'] >= CONFIDENT_MATCH_THRESHOLD) {
    sendJson(array(
        'status' => 'match',
        'form'   => array(
            'id'        => $best['id'],
            'form_name' => $best['form_name'],
            'form_url'  => $best['form_url'],
            'schema'    => $best['schema']
        ),
        'score'  => $best['score']
    ), 200);
}

$closeCandidates = array($best);
for ($i = 1; $i < count($scored) && $i < 3; $i++) {
    if ($best['score'] - $scored[$i]['score'] <= AMBIGUOUS_GAP_THRESHOLD && $scored[$i]['score'] >= AMBIGUOUS_MIN_SCORE) {
        $closeCandidates[] = $scored[$i];
    }
}

if ($best['score'] >= AMBIGUOUS_MIN_SCORE) {
    $options = array();
    foreach ($closeCandidates as $c) {
        $options[] = array(
            'id'        => $c['id'],
            'form_name' => $c['form_name'],
            'form_url'  => $c['form_url'],
            'schema'    => $c['schema'],
            'score'     => $c['score']
        );
    }
    sendJson(array('status' => 'ambiguous', 'candidates' => $options), 200);
}

sendJson(array('status' => 'no_match', 'best_score' => $best['score']), 200);