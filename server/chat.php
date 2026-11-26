<?php
require_once 'auth.php';

$client = authenticateClient();
$clientId = intval($client['id']);
$startSafe = mysql_real_escape_string(date('Y-m-01 00:00:00'), $conn);
$usageResult = mysql_query("SELECT SUM(total_tokens) AS total_used FROM token_usage WHERE client_id = $clientId AND timestamp >= '$startSafe'", $conn);
if (!$usageResult) sendJson(array('error' => array('message' => 'usage_query_failed')), 500);
$usageRow = mysql_fetch_assoc($usageResult);
$tokensUsed = ($usageRow && $usageRow['total_used'] !== null) ? intval($usageRow['total_used']) : 0;
if ($tokensUsed >= intval($client['monthly_limit'])) {
    sendJson(array('error' => array('message' => 'monthly_quota_exceeded')), 429);
}

$input = json_decode(file_get_contents('php://input'), true);
if (!isset($input['contents']) || !is_array($input['contents'])) {
    sendJson(array('error' => array('message' => 'invalid_request')), 400);
}
if (!defined('GEMINI_API_KEY') || GEMINI_API_KEY === '') {
    error_log('[HelpBot chat.php] GEMINI_API_KEY is not configured');
    sendJson(array('error' => array('message' => 'gemini_not_configured')), 500);
}

$generation = isset($input['generationConfig']) && is_array($input['generationConfig'])
    ? $input['generationConfig'] : array();
$usesRetiredSamplingParameters = preg_match('/^gemini-3\.(6|7|[89]|[1-9][0-9])(?:-|$)/', GEMINI_MODEL) === 1;
$defaultTemperature = 0.1;
$payload = array(
    'contents' => $input['contents'],
    'generationConfig' => array(
        'maxOutputTokens' => isset($generation['maxOutputTokens']) ? intval($generation['maxOutputTokens']) : 1000
    )
);
if (!$usesRetiredSamplingParameters) {
    $payload['generationConfig']['temperature'] = isset($generation['temperature'])
        ? floatval($generation['temperature']) : $defaultTemperature;
}
if (isset($generation['responseMimeType']) && $generation['responseMimeType'] !== '') {
    $payload['generationConfig']['responseMimeType'] = $generation['responseMimeType'];
}
if (isset($generation['thinkingConfig']) && is_array($generation['thinkingConfig'])) {
    $payload['generationConfig']['thinkingConfig'] = $generation['thinkingConfig'];
}
if (isset($input['systemInstruction']) && is_array($input['systemInstruction'])) {
    $payload['systemInstruction'] = $input['systemInstruction'];
}

function geminiGenerateContent($payload, $model) {
    $url = 'https://generativelanguage.googleapis.com/v1beta/models/' . $model . ':generateContent?key=' . urlencode(GEMINI_API_KEY);
    $ch = curl_init();
    curl_setopt($ch, CURLOPT_URL, $url);
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    curl_setopt($ch, CURLOPT_POST, true);
    curl_setopt($ch, CURLOPT_HTTPHEADER, array('Content-Type: application/json'));
    curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($payload));
    curl_setopt($ch, CURLOPT_SSL_VERIFYPEER, false);
    curl_setopt($ch, CURLOPT_SSL_VERIFYHOST, false);
    curl_setopt($ch, CURLOPT_TIMEOUT, 45);
    $raw = curl_exec($ch);
    $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $curlError = curl_error($ch);
    curl_close($ch);
    return array($httpCode, $raw, $curlError);
}

list($httpCode, $raw, $curlError) = geminiGenerateContent($payload, GEMINI_MODEL);

$fallbackModel = defined('GEMINI_FALLBACK_MODEL') ? GEMINI_FALLBACK_MODEL : '';
if ($curlError === '' && $httpCode != 200 && $fallbackModel !== '' && $fallbackModel != GEMINI_MODEL && ($httpCode == 429 || $httpCode == 503)) {
    error_log('[HelpBot chat.php] Primary ' . GEMINI_MODEL . ' returned ' . $httpCode . ' (over capacity), trying fallback ' . $fallbackModel);
    $fb = geminiGenerateContent($payload, $fallbackModel);
    if ($fb[1] !== false && $fb[0] == 200) {
        list($httpCode, $raw, $curlError) = $fb;
    } else {
        error_log('[HelpBot chat.php] Fallback ' . $fallbackModel . ' also failed: HTTP ' . $fb[0] . ' ' . $fb[2]);
    }
}

if ($raw === false) {
    error_log('[HelpBot chat.php] Gemini cURL error: ' . $curlError);
    sendJson(array('error' => array('message' => 'gemini_transport_failed')), 503);
}
if ($httpCode !== 200) {
    error_log('[HelpBot chat.php] Gemini HTTP ' . $httpCode . ': ' . $raw);
    $provider = json_decode($raw, true);
    $providerMessage = isset($provider['error']['message']) ? $provider['error']['message'] : 'gemini_request_failed';
    $message = ($httpCode == 429) ? 'rate_limited' : $providerMessage;
    sendJson(array('error' => array('message' => $message)), $httpCode);
}

$data = json_decode($raw, true);
$text = isset($data['candidates'][0]['content']['parts'][0]['text'])
    ? $data['candidates'][0]['content']['parts'][0]['text'] : '';
if ($text === '') {
    error_log('[HelpBot chat.php] Gemini response missing candidate text: ' . $raw);
    sendJson(array('error' => array('message' => 'gemini_empty_response')), 502);
}

$promptTokens = isset($data['usageMetadata']['promptTokenCount']) ? intval($data['usageMetadata']['promptTokenCount']) : 0;
$completionTokens = isset($data['usageMetadata']['candidatesTokenCount']) ? intval($data['usageMetadata']['candidatesTokenCount']) : 0;
$totalTokens = isset($data['usageMetadata']['totalTokenCount']) ? intval($data['usageMetadata']['totalTokenCount']) : ($promptTokens + $completionTokens);
$cost = ($promptTokens * PROMPT_COST_PER_TOKEN) + ($completionTokens * COMPLETION_COST_PER_TOKEN);
mysql_query("INSERT INTO token_usage (client_id, prompt_tokens, completion_tokens, total_tokens, cost) VALUES ($clientId, $promptTokens, $completionTokens, $totalTokens, $cost)", $conn);

sendJson(array(
    'candidates' => array(array('content' => array('parts' => array(array('text' => $text))))),
    'usageMetadata' => array('promptTokenCount' => $promptTokens, 'candidatesTokenCount' => $completionTokens, 'totalTokenCount' => $totalTokens)
), 200);
?>