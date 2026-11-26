<?php
require_once 'auth.php';

$client = authenticateClient();

sendJson(array(
    'success' => true,
    'company' => $client['company_name'],
    'status'  => $client['status']
), 200);