<?php
require_once dirname(__DIR__) . '/config/constants.php';
require_once dirname(__DIR__) . '/config/database.php';
require_once dirname(__DIR__) . '/includes/chatbot.php';

if (session_status() !== PHP_SESSION_ACTIVE) session_start();

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

function chatbotJson(int $status, array $payload): never {
    http_response_code($status);
    echo json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}

function chatbotRateAllowed(int $limit = 20, int $windowSeconds = 60): bool {
    $now = time();
    $requests = array_values(array_filter(
        is_array($_SESSION['chatbot_requests'] ?? null) ? $_SESSION['chatbot_requests'] : [],
        fn($timestamp) => is_int($timestamp) && $timestamp > $now - $windowSeconds
    ));
    if (count($requests) >= $limit) {
        $_SESSION['chatbot_requests'] = $requests;
        return false;
    }
    $requests[] = $now;
    $_SESSION['chatbot_requests'] = $requests;
    return true;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    header('Allow: POST');
    chatbotJson(405, ['error' => 'The assistant accepts POST requests only.']);
}

if (empty($_SESSION['user_id'])) {
    chatbotJson(401, ['error' => 'Your session has expired. Please sign in again.']);
}

$rawBody = file_get_contents('php://input');
$body = json_decode($rawBody ?: '', true);
if (!is_array($body)) {
    chatbotJson(400, ['error' => 'Invalid request.']);
}

$submittedToken = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? ($body['csrf_token'] ?? '');
$storedToken = $_SESSION['csrf_token'] ?? '';
if (!is_string($submittedToken) || !is_string($storedToken) || $submittedToken === '' || $storedToken === '' || !hash_equals($storedToken, $submittedToken)) {
    chatbotJson(403, ['error' => 'The security token is invalid. Refresh the page and try again.']);
}

$message = $body['message'] ?? null;
if (!is_string($message)) chatbotJson(422, ['error' => 'Enter a question for the assistant.']);
$message = trim((string)preg_replace('/\s+/', ' ', $message));
if ($message === '' || strlen($message) > 300) {
    chatbotJson(422, ['error' => 'Questions must contain between 1 and 300 characters.']);
}
if (!chatbotRateAllowed()) {
    chatbotJson(429, ['error' => 'Please wait a moment before sending more questions.']);
}

try {
    $pdo = getPDO();
    $accountStmt = $pdo->prepare('SELECT id, username, full_name, role, is_active FROM users WHERE id = ? LIMIT 1');
    $accountStmt->execute([(int)$_SESSION['user_id']]);
    $account = $accountStmt->fetch();
    if (!$account || !(int)$account['is_active']) {
        unset($_SESSION['user_id'], $_SESSION['username'], $_SESSION['full_name'], $_SESSION['user_role']);
        chatbotJson(401, ['error' => 'Your account is inactive or no longer exists.']);
    }
    $_SESSION['username'] = $account['username'];
    $_SESSION['full_name'] = $account['full_name'];
    $_SESSION['user_role'] = $account['role'];

    $answer = chatbotAnswer($pdo, $account, $message);
    error_log('SEIS chatbot user=' . (int)$account['id'] . ' intent=' . $answer['intent']);
    chatbotJson(200, $answer);
} catch (Throwable $error) {
    error_log('SEIS chatbot failure: ' . $error->getMessage());
    chatbotJson(500, ['error' => 'The assistant is temporarily unavailable. Please try again.']);
}
