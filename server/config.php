<?php
if (basename($_SERVER['PHP_SELF']) == basename(__FILE__)) {
    header('HTTP/1.1 403 Forbidden');
    exit('Access denied.');
}

define('DB_HOST', 'localhost:3307');
define('DB_USER', 'root');
define('DB_PASS', '');
define('DB_NAME', 'helpbot_billing');

define('GEMINI_API_KEY', getenv('HELPBOT_GEMINI_API_KEY') ? getenv('HELPBOT_GEMINI_API_KEY') : '****');
define('GEMINI_MODEL', getenv('HELPBOT_GEMINI_MODEL') ? getenv('HELPBOT_GEMINI_MODEL') : 'gemini-3.6-flash');
define('GEMINI_FALLBACK_MODEL', getenv('HELPBOT_GEMINI_FALLBACK_MODEL') ? getenv('HELPBOT_GEMINI_FALLBACK_MODEL') : '');
define('GEMINI_URL', 'https://generativelanguage.googleapis.com/v1beta/models/' . GEMINI_MODEL . ':generateContent');

define('EMBEDDING_MODEL', getenv('HELPBOT_EMBEDDING_MODEL') ? getenv('HELPBOT_EMBEDDING_MODEL') : 'gemini-embedding-001');
define('EMBEDDING_URL', 'https://generativelanguage.googleapis.com/v1/models/' . EMBEDDING_MODEL . ':embedContent');

define('PROMPT_COST_PER_TOKEN',     0.075 / 1000000);
define('COMPLETION_COST_PER_TOKEN', 0.30  / 1000000);