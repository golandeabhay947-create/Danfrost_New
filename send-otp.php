<?php
/**
 * Server-side SMS OTP proxy
 * Forwards OTP send requests to bizpluscrm to avoid browser CORS restrictions.
 */

header('Content-Type: application/json');
error_reporting(E_ALL);
ini_set('display_errors', 0); // Don't display errors in output
ini_set('log_errors', 1);

$number  = isset($_GET['number'])  ? trim($_GET['number'])  : '';
$message = isset($_GET['message']) ? trim($_GET['message']) : '';

// Sanitise – keep only last 10 digits
$digits = preg_replace('/\D/', '', $number);
$digits = substr($digits, -10);

if (strlen($digits) !== 10 || $message === '') {
    http_response_code(400);
    echo json_encode(['error' => 'Invalid parameters', 'debug' => ['digits' => $digits, 'message' => $message]]);
    exit;
}

$url = 'https://www.bizpluscrm.com/androidApp/sendSMS.php'
     . '?number='  . urlencode($digits)
     . '&message=' . urlencode($message);

// Use cURL for reliable server-to-server request
if (function_exists('curl_init')) {
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT        => 15,
        CURLOPT_SSL_VERIFYPEER => false, // Disable SSL verification for testing
        CURLOPT_FOLLOWLOCATION => true,
    ]);
    $response = curl_exec($ch);
    $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $curlError = curl_error($ch);
    curl_close($ch);

    if ($response === false || $httpCode >= 400) {
        http_response_code(200); // Return 200 but with error in JSON
        echo json_encode(['error' => 'SMS gateway error', 'http_code' => $httpCode, 'curl_error' => $curlError, 'response' => $response]);
        exit;
    }
} else {
    // Fallback: file_get_contents
    $response = @file_get_contents($url);
    if ($response === false) {
        http_response_code(200); // Return 200 but with error in JSON
        echo json_encode(['error' => 'SMS gateway error - file_get_contents failed']);
        exit;
    }
}

echo json_encode(['success' => true, 'response' => $response]);
