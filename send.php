 <?php
/**
 * send.php  Harmonized form handler for Sudarshan Furnishings
 * 
 * This script:
 * 1. Receives form data (JSON or POST)
 * 2. Prepares styled HTML emails for Admin and Visitor
 * 3. Sends emails via SMTP (stream-based, no dependencies) with PHP mail() fallback
 * 4. Forwards the lead to the BizPlus CRM API using multiple methods (Form-POST, JSON, GET)
 * 5. Returns a unified JSON response
 */

header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Headers: Content-Type');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Content-Type: application/json');

// Handle CORS preflight for fetch() with JSON (OPTIONS request)
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    echo json_encode(['success' => true, 'preflight' => true]);
    exit;
}

// --- 1. CONFIGURATION ---
$config = [];
if (file_exists(__DIR__ . '/config.php')) {
    $config = require __DIR__ . '/config.php';
}

// Debug logging if enabled
$debug = $config['enable_debug'] ?? getenv('DEBUG') ? true : false;
$logFile = __DIR__ . '/send.debug.log';

if ($debug) {
    error_log('[send.php] Start processing at ' . date('Y-m-d H:i:s.u'), 3, $logFile);
}

// --- 2. DATA EXTRACTION ---
$raw = file_get_contents('php://input');
$data = json_decode($raw, true);
if (!$data) $data = $_POST;

if ($debug) {
    error_log('[send.php] Raw input: ' . substr($raw, 0, 500), 3, $logFile);
    error_log('[send.php] Parsed data: ' . json_encode($data), 3, $logFile);
}

$name        = isset($data['name']) ? trim($data['name']) : '';
$email       = isset($data['email']) ? trim($data['email']) : '';
$phone       = isset($data['phone']) ? trim($data['phone']) : '';
$requirement = isset($data['message']) ? trim($data['message']) : (isset($data['requirement']) ? trim($data['requirement']) : '');
$address     = isset($data['address']) ? trim($data['address']) : (isset($data['city']) ? trim($data['city']) : '');
$subject     = isset($data['subject']) ? trim($data['subject']) : 'Website Enquiry';
$source      = isset($data['source']) ? trim($data['source']) : ($_SERVER['REQUEST_URI'] ?? 'Website');

$adminEmail = filter_var($config['admin_email'] ?? getenv('ADMIN_EMAIL') ?: 'info@sudarshanfurnishings.com', FILTER_VALIDATE_EMAIL);
// Validate inputs
$errors = [];
if (empty($name)) $errors[] = 'Name is required';
if (empty($email) || !filter_var($email, FILTER_VALIDATE_EMAIL)) $errors[] = 'Valid email is required';

if ($debug) {
    error_log('[send.php] Validation - name: ' . $name . ', email: ' . $email, 3, $logFile);
    error_log('[send.php] Validation errors: ' . json_encode($errors), 3, $logFile);
}

if (!empty($errors)) {
    http_response_code(400);
    echo json_encode(['success' => false, 'errors' => $errors]);
    exit;
}

// Allow optional message but keep a placeholder for email content
$requirement = $requirement ?: 'Not provided';

$adminEmail = filter_var($config['admin_email'] ?? getenv('ADMIN_EMAIL') ?: 'info@sudarshanfurnishings.com', FILTER_VALIDATE_EMAIL);
// --- 3. HTML EMAIL TEMPLATES ---
$submissionTime = date('Y-m-d H:i:s');
$clientIP = $_SERVER['REMOTE_ADDR'] ?? 'Unknown';

$adminHtml = '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>New Enquiry</title>'
    .'<style>body{font-family:Helvetica,Arial,sans-serif;background:#f4f6f8;margin:0;padding:20px} .card{max-width:680px;margin:0 auto;background:#ffffff;border-radius:8px;box-shadow:0 4px 18px rgba(12,23,40,0.06);overflow:hidden} .header{background:linear-gradient(90deg,#1C2E5B,#E8298F);color:#fff;padding:18px 22px} .header h2{margin:0;font-size:18px} .content{padding:18px;color:#233041} .row{padding:12px 0;border-top:1px solid #f0f3f7} .label{font-weight:700;color:#0f2744;margin-bottom:6px} .value{color:#384a5a} .footer{padding:12px 18px;background:#fbfdff;color:#667788;font-size:13px}</style></head><body><div class="card"><div class="header"><h2>New Enquiry  '.htmlspecialchars($source).'</h2></div><div class="content">'
    .'<div class="row"><div class="label">Name</div><div class="value">'.htmlspecialchars($name).'</div></div>'
    .'<div class="row"><div class="label">Email</div><div class="value">'.htmlspecialchars($email).'</div></div>'
    .'<div class="row"><div class="label">Phone</div><div class="value">'.htmlspecialchars($phone).'</div></div>'
    .'<div class="row"><div class="label">Requirement / Message</div><div class="value">'.nl2br(htmlspecialchars($requirement)).'</div></div>'
    .'<div class="row"><div class="label">Address</div><div class="value">'.htmlspecialchars($address).'</div></div>'
    .'<div class="row"><div class="label">Received</div><div class="value">'.htmlspecialchars($submissionTime).' | IP: '.htmlspecialchars($clientIP).'</div></div>'
    .'</div><div class="footer">Sudarshan Furnishings  Website Enquiry</div></div></body></html>';

$visitorHtml = '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Thanks for contacting Sudarshan Furnishings</title>'
    .'<style>body{font-family:Helvetica,Arial,sans-serif;background:#f6f8fb;margin:0;padding:20px}.card{max-width:680px;margin:0 auto;background:#fff;border-radius:8px;box-shadow:0 6px 24px rgba(8,20,40,0.06);overflow:hidden}.banner{background:linear-gradient(90deg,#1C2E5B,#E8298F);color:#fff;padding:22px;text-align:center}.banner h1{margin:0;font-size:20px}.body{padding:18px;color:#223248}.cta{display:block;margin-top:18px;padding:12px 16px;background:#1C2E5B;color:#fff;text-decoration:none;border-radius:6px;width:max-content}.meta{margin-top:14px;color:#667788;font-size:13px;padding:12px;background:#fbfdff;border-top:1px solid #f0f3f7}</style></head><body><div class="card"><div class="banner"><h1>Thanks for contacting Sudarshan Furnishings</h1></div><div class="body"><p>Hi '.($name ? htmlspecialchars($name) : 'there').',</p><p>Thanks for reaching out  we have received your enquiry and will respond shortly.</p><div style="margin-top:12px;"><strong>Your message</strong><div style="margin-top:8px;color:#334455">'.nl2br(htmlspecialchars($requirement)).'</div></div><p style="margin-top:12px">If this was urgent, call us at +91 8554044682.</p><a class="cta" href="mailto:'.htmlspecialchars($adminEmail).'">Reply to us</a></div><div class="meta">Received: '.htmlspecialchars($submissionTime).' | Source: '.htmlspecialchars($source).'</div></div></body></html>';

// --- 4. EMAIL SENDING (ADMIN & VISITOR) ---
$sendResults = ['admin_sent' => false, 'visitor_sent' => false, 'errors' => []];

/**
 * Socket-based SMTP auth sender (no external dependencies)
 */
if (!function_exists('smtp_send_auth')) {
function smtp_send_auth($host, $port, $user, $pass, $from, $to, $subject, $body, $isHtml = true, $secure = 'ssl', &$debug = null) {
    $debug = "";
    $timeout = 15;
    $prefix = ($secure === 'ssl' || $port == 465) ? 'ssl://' : '';
    $stream = @stream_socket_client($prefix . $host . ':' . $port, $errNo, $errStr, $timeout, STREAM_CLIENT_CONNECT);
    if (!$stream) { $debug .= "Connection failed: $errStr ($errNo)"; return false; }

    $read = function() use ($stream, &$debug) {
        $res = ""; while (($line = fgets($stream, 515)) !== false) { $res .= $line; if (preg_match('/^[0-9]{3} /', $line)) break; }
        $debug .= $res; return $res;
    };
    $write = function($cmd) use ($stream, &$debug) { $debug .= ">>> $cmd\n"; fwrite($stream, $cmd . "\r\n"); };

    $read(); // Welcome
    $write("EHLO " . (php_uname('n') ?: 'localhost')); $read();

    if (($secure === 'tls' || $port == 587)) {
        $write("STARTTLS"); $r = $read();
        if (stripos($r, '220') !== false) {
            stream_socket_enable_crypto($stream, true, STREAM_CRYPTO_METHOD_TLS_CLIENT);
            $write("EHLO " . (php_uname('n') ?: 'localhost')); $read();
        }
    }

    $write("AUTH LOGIN"); $read();
    $write(base64_encode($user)); $read();
    $write(base64_encode($pass)); $r = $read();
    if (stripos($r, '235') === false) { fclose($stream); return false; }

    $write("MAIL FROM:<$from>"); $read();
    $write("RCPT TO:<$to>"); $read();
    $write("DATA"); $read();

    $headers = "From: $from\r\nTo: $to\r\nSubject: $subject\r\nMIME-Version: 1.0\r\n";
    $headers .= $isHtml ? "Content-type: text/html; charset=UTF-8\r\n" : "Content-type: text/plain; charset=UTF-8\r\n";
    $write($headers . "\r\n" . $body . "\r\n."); $read();
    $write("QUIT"); $read();
    fclose($stream);
    return true;
}
}

/**
 * Wrapper that prefers PHPMailer (if Composer autoload present) and falls back to smtp_send_auth.
 */
function send_via_smtp($host, $port, $user, $pass, $from, $to, $subject, $body, $isHtml = true, $secure = 'ssl', &$debug = null) {
    $debug = '';
    // Try Composer autoload + PHPMailer
    $autoload = __DIR__ . '/vendor/autoload.php';
    if (file_exists($autoload)) {
        try {
            require_once $autoload;
            if (class_exists('PHPMailer\PHPMailer\PHPMailer')) {
                $mail = new PHPMailer\PHPMailer\PHPMailer(true);
                // Server settings
                $mail->isSMTP();
                $mail->Host = $host;
                $mail->SMTPAuth = true;
                $mail->Username = $user;
                $mail->Password = $pass;
                $mail->SMTPSecure = ($secure === 'ssl' ? PHPMailer\PHPMailer\PHPMailer::ENCRYPTION_SMTPS : PHPMailer\PHPMailer\PHPMailer::ENCRYPTION_STARTTLS);
                $mail->Port = intval($port);
                $mail->CharSet = 'UTF-8';

                // Recipients & content
                $mail->setFrom($from);
                $mail->addAddress($to);
                $mail->isHTML($isHtml);
                $mail->Subject = $subject;
                $mail->Body = $body;

                $mail->send();
                return true;
            }
        } catch (Exception $e) {
            $debug = 'PHPMailer error: ' . $e->getMessage();
            // fall through to socket fallback
        }
    }

    // Fallback to the existing socket-based sender
    return smtp_send_auth($host, $port, $user, $pass, $from, $to, $subject, $body, $isHtml, $secure, $debug);
}

$smtpHost   = $config['smtp_host']   ?? getenv('SMTP_HOST')   ?: '';
$smtpUser   = $config['smtp_user']   ?? getenv('SMTP_USER')   ?: '';
$smtpPass   = $config['smtp_pass']   ?? getenv('SMTP_PASS')   ?: '';
$smtpPort   = intval($config['smtp_port'] ?? getenv('SMTP_PORT') ?: 465);
$smtpSecure = strtolower($config['smtp_secure'] ?? getenv('SMTP_SECURE') ?: 'ssl');

try {
    $fromAddr = $smtpUser ?: $adminEmail;
    if ($smtpHost && $smtpUser && $smtpPass) {
        // Send Admin
        if ($adminEmail) {
            $ok = send_via_smtp($smtpHost, $smtpPort, $smtpUser, $smtpPass, $fromAddr, $adminEmail, "New Enquiry: $name", $adminHtml, true, $smtpSecure, $d1);
            $sendResults['admin_sent'] = $ok;
            if (!$ok) $sendResults['errors'][] = "Admin SMTP failed";
        }
        // Send Visitor
        if ($email && filter_var($email, FILTER_VALIDATE_EMAIL)) {
            $ok = send_via_smtp($smtpHost, $smtpPort, $smtpUser, $smtpPass, $fromAddr, $email, "Thanks for your enquiry", $visitorHtml, true, $smtpSecure, $d2);
            $sendResults['visitor_sent'] = $ok;
        }
    } else {
        // Fallback to PHP mail()
        $headers = "MIME-Version: 1.0\r\nContent-type:text/html;charset=UTF-8\r\nFrom: $adminEmail\r\nReply-To: $adminEmail";
        if ($adminEmail) $sendResults['admin_sent'] = @mail($adminEmail, "New Enquiry: $name", $adminHtml, $headers);
        if ($email && filter_var($email, FILTER_VALIDATE_EMAIL)) $sendResults['visitor_sent'] = @mail($email, "Thanks for your enquiry", $visitorHtml, $headers);
    }
} catch (Exception $e) {
    $sendResults['errors'][] = $e->getMessage();
}

// --- 5. CRM FORWARDING ---
$crm_base = $config['crm_base'] ?? getenv('CRM_BASE_URL') ?: 'https://sudarshan.bizpluscrm.com/api/Leads/Website';
$crm_user = $config['crm_user'] ?? getenv('CRM_USER') ?: 'Website';
$crm_pass = $config['crm_pass'] ?? getenv('CRM_PASS') ?: 'WebsiteAPI';

$params = [
    'user' => $crm_user,
    'pass' => $crm_pass,
    'name' => $name,
    'requirement' => $requirement,
    'email' => $email,
    'phone' => $phone,
    'address' => $address,
];

$endpoints = [rtrim($crm_base, '/')];
if (stripos($crm_base, '/Website') === false) { $endpoints[] = rtrim($crm_base, '/') . '/Website'; }

$crm_ok = false;
$attempts = [];

foreach ($endpoints as $url) {
    // Attempt 1: POST with query params and empty body (matching Postman)
    $urlPost = $url . (strpos($url, '?') === false ? '?' : '&') . http_build_query($params);
    $ch = curl_init($urlPost);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => '',
        CURLOPT_TIMEOUT => 10,
        CURLOPT_FOLLOWLOCATION => true,
        CURLOPT_HTTPHEADER => ['Content-Type: application/x-www-form-urlencoded']
    ]);
    $resp = curl_exec($ch); $code = curl_getinfo($ch, CURLINFO_HTTP_CODE); curl_close($ch);
    $attempts[] = ['url' => $urlPost, 'method' => 'POST_EMPTY_BODY', 'code' => $code];
    if ($code >= 200 && $code < 300) { $crm_ok = true; break; }

    // Attempt 2: application/x-www-form-urlencoded
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => http_build_query($params),
        CURLOPT_TIMEOUT => 10,
        CURLOPT_FOLLOWLOCATION => true,
        CURLOPT_HTTPHEADER => ['Content-Type: application/x-www-form-urlencoded']
    ]);
    $resp = curl_exec($ch); $code = curl_getinfo($ch, CURLINFO_HTTP_CODE); curl_close($ch);
    $attempts[] = ['url' => $url, 'method' => 'POST_FORM', 'code' => $code];
    if ($code >= 200 && $code < 300) { $crm_ok = true; break; }

    // Attempt 3: application/json
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => json_encode($params),
        CURLOPT_TIMEOUT => 10,
        CURLOPT_FOLLOWLOCATION => true,
        CURLOPT_HTTPHEADER => ['Content-Type: application/json']
    ]);
    $resp = curl_exec($ch); $code = curl_getinfo($ch, CURLINFO_HTTP_CODE); curl_close($ch);
    $attempts[] = ['url' => $url, 'method' => 'POST_JSON', 'code' => $code];
    if ($code >= 200 && $code < 300) { $crm_ok = true; break; }

    // Attempt 4: GET query string
    $urlGet = $url . (strpos($url, '?') === false ? '?' : '&') . http_build_query($params);
    $ch = curl_init($urlGet);
    curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 10, CURLOPT_FOLLOWLOCATION => true]);
    $resp = curl_exec($ch); $code = curl_getinfo($ch, CURLINFO_HTTP_CODE); curl_close($ch);
    $attempts[] = ['url' => $url, 'method' => 'GET', 'code' => $code];
    if ($code >= 200 && $code < 300) { $crm_ok = true; break; }
}

$crm_result = ['ok' => $crm_ok, 'attempts' => $attempts];

// --- 6. LOGGING & RESPONSE ---
$response = [
    'success' => ($sendResults['admin_sent'] || $crm_ok),
    'email'   => $sendResults,
    'crm'     => $crm_result
];

if (!empty($config['enable_send_log'])) {
    @file_put_contents(__DIR__ . '/send.log', json_encode(['time' => date('c'), 'ip' => $clientIP, 'data' => $data, 'res' => $response]) . PHP_EOL, FILE_APPEND);
}

echo json_encode($response);
exit;
