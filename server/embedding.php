<?php
function generateEmbedding($text, $apiKey, &$errorDetail = null) {
    if (trim($text) === '') {
        if (func_num_args() >= 3) $errorDetail = 'empty text';
        return null;
    }
    if ($apiKey === '') {
        if (func_num_args() >= 3) $errorDetail = 'GEMINI_API_KEY not configured';
        return null;
    }

    $payload = json_encode(array(
        'model'   => EMBEDDING_MODEL,
        'content' => array('parts' => array(array('text' => $text)))
    ));

    $ch = curl_init();
    curl_setopt($ch, CURLOPT_URL, EMBEDDING_URL . '?key=' . urlencode($apiKey));
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    curl_setopt($ch, CURLOPT_POST, true);
    curl_setopt($ch, CURLOPT_HTTPHEADER, array('Content-Type: application/json'));
    curl_setopt($ch, CURLOPT_POSTFIELDS, $payload);
    curl_setopt($ch, CURLOPT_SSL_VERIFYPEER, false);
    curl_setopt($ch, CURLOPT_SSL_VERIFYHOST, false);
    curl_setopt($ch, CURLOPT_TIMEOUT, 30);
    $raw = curl_exec($ch);
    $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $curlError = curl_error($ch);
    curl_close($ch);

    if ($raw === false || $httpCode !== 200) {
        $detail = 'http=' . $httpCode;
        if ($curlError !== '') $detail .= ' curl=' . $curlError;
        $decoded = json_decode($raw, true);
        if (is_array($decoded) && isset($decoded['error']['message'])) {
            $detail .= ' body=' . substr($decoded['error']['message'], 0, 300);
        }
        if (func_num_args() >= 3) $errorDetail = $detail;
        return null;
    }

    $data = json_decode($raw, true);
    if (!is_array($data) || !isset($data['embedding']['values']) || !is_array($data['embedding']['values'])) {
        if (func_num_args() >= 3) $errorDetail = 'malformed embedding response';
        return null;
    }

    $values = array();
    foreach ($data['embedding']['values'] as $v) {
        $values[] = floatval($v);
    }
    return $values;
}

function cosineSimilarity($a, $b) {
    if (!is_array($a) || !is_array($b) || count($a) === 0 || count($a) !== count($b)) return 0.0;
    $dot = 0.0; $normA = 0.0; $normB = 0.0;
    foreach ($a as $i => $av) {
        $bv = isset($b[$i]) ? $b[$i] : 0.0;
        $dot += $av * $bv;
        $normA += $av * $av;
        $normB += $bv * $bv;
    }
    if ($normA <= 0.0 || $normB <= 0.0) return 0.0;
    return $dot / (sqrt($normA) * sqrt($normB));
}
?>