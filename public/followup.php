<?php
/**
 * Hankbot follow-up contact form.
 * Appends to hankbot-data/followups.jsonl and notifies by email when configured.
 * During local testing, mail is stubbed (never sent).
 */
declare(strict_types=1);
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: no-referrer');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['error' => 'Please send a POST request.']);
    exit;
}

require dirname(__DIR__) . '/src/hankbot-lib.php';

$config = hankbot_load_config();

$raw = file_get_contents('php://input') ?: '';
$data = json_decode($raw, true);
if (!is_array($data)) {
    $data = $_POST;
}

// Honeypot: real visitors leave this blank
$hp = trim((string)($data['website'] ?? $data['company'] ?? $data['hp'] ?? ''));
if ($hp !== '') {
    // Pretend success so bots aren't trained
    echo json_encode(['ok' => true, 'status' => 'ignored']);
    exit;
}

$name = hankbot_plain((string)($data['name'] ?? ''), 80);
$email = hankbot_valid_email((string)($data['email'] ?? ''));
$phone = hankbot_valid_phone((string)($data['phone'] ?? ''));
// Legacy single "contact" field still accepted and assigned by type.
$legacy = hankbot_valid_contact((string)($data['contact'] ?? ''));
if ($legacy !== null) {
    if (hankbot_contact_type($legacy) === 'email') {
        if ($email === null) $email = $legacy;
    } elseif ($phone === null) {
        $phone = $legacy;
    }
}
$question = hankbot_plain((string)($data['question'] ?? $data['message'] ?? ''), 500);
$page = hankbot_safe_page($data['page'] ?? null);
$consent = $data['consent'] ?? false;
$consentOk = $consent === true || $consent === '1' || $consent === 'true' || $consent === 'yes' || $consent === 'on';
$methodRaw = strtolower(trim((string)($data['reply_method'] ?? $data['method'] ?? 'email')));
$replyMethod = in_array($methodRaw, ['email', 'text', 'phone'], true) ? $methodRaw : 'email';

if (!$consentOk) {
    http_response_code(400);
    echo json_encode(['error' => 'Please check the box if it is OK for us to contact you about this question.']);
    exit;
}
if ($email === null && $phone === null) {
    http_response_code(400);
    echo json_encode(['error' => 'Please leave an email address or a phone number so Hank can get back to you.']);
    exit;
}
if ($replyMethod === 'email' && $email === null) {
    http_response_code(400);
    echo json_encode(['error' => 'Please leave an email address so Hank can get back to you by email.']);
    exit;
}
if (($replyMethod === 'text' || $replyMethod === 'phone') && $phone === null) {
    http_response_code(400);
    echo json_encode(['error' => 'Please leave a phone number so Hank can reach you by ' . ($replyMethod === 'text' ? 'text' : 'phone') . '.']);
    exit;
}
if ($question === '') {
    http_response_code(400);
    echo json_encode(['error' => 'Please include the question you would like Hank to look into.']);
    exit;
}

$when = hankbot_chicago_now();
$contact = $email ?? $phone;
$contactType = $email !== null && $phone !== null ? 'email+phone' : ($email !== null ? 'email' : 'phone');
$idKeys = [];
if ($email !== null) $idKeys[] = hankbot_email_identity_key($email);
if ($phone !== null) $idKeys[] = hankbot_phone_identity_key($phone);
$idKeys = array_values(array_filter($idKeys));

$limitPayload = static function (int $count, int $limit): array {
    return [
        'ok' => true,
        'status' => 'limit',
        'reply' => HANKBOT_LIMIT_REPLY,
        'referral' => HANKBOT_REFERRAL,
        'limit_count' => $count,
        'limit' => $limit,
    ];
};

$flag = '';
if ($replyMethod === 'phone') $flag = 'PHONE CALLBACK REQUESTED';
elseif ($replyMethod === 'text') $flag = 'TEXT REPLY REQUESTED';

$visitor = hankbot_visitor_id();
$rec = [
    'ts' => $when['ts'],
    'ts_iso' => $when['ts_iso'],
    'page' => $page,
    'name' => $name,
    'email' => $email ?? '',
    'phone' => $phone ?? '',
    'contact' => $contact,
    'contact_type' => $contactType,
    'reply_method' => $replyMethod,
    'question' => $question,
    'consent' => 'yes',
    'visitor' => $visitor,
];
if ($email !== null) $rec['email_key'] = hankbot_email_identity_key($email);
if ($phone !== null) $rec['phone_key'] = hankbot_phone_identity_key($phone);
if ($flag !== '') $rec['flag'] = $flag;

if (empty($config['followup_mail'])) {
    $rec['mail_status'] = 'off';
} elseif (!hankbot_mail_should_send($config)) {
    $rec['mail_status'] = 'stub';
} else {
    $rec['mail_status'] = 'sent';
}

$result = hankbot_log_followup_daily_pool($rec, $idKeys, HANKBOT_FOLLOWUP_LIMIT_PER_DAY);
if ($result['status'] === 'limit') {
    echo json_encode($limitPayload((int)$result['count'], $result['limit']));
    exit;
}
if ($result['status'] !== 'ok') {
    http_response_code(500);
    echo json_encode(['error' => 'I had trouble saving that. Please try again, or use the Contact page.']);
    exit;
}

$rec['limit_count'] = $result['count'];
$rec['limit_of'] = $result['limit'];
$mailStatus = hankbot_notify_followup($config, $rec);

if ($replyMethod === 'phone') {
    $confirm = "Thank you. I passed this along. Hank will give you a call of up to five minutes between 9 AM and 6 PM your time, Monday through Saturday.";
} elseif ($replyMethod === 'text') {
    $confirm = "Thank you. I passed this along. Hank may text you between 9 AM and 6 PM your time, Monday through Saturday.";
} else {
    $confirm = "Thank you. I passed this along. Hank will get back to you by email.";
}

echo json_encode([
    'ok' => true,
    'status' => 'ok',
    'reply' => $confirm,
    'contact_type' => $contactType,
    'reply_method' => $replyMethod,
    'mail' => $mailStatus,
    'limit_count' => $result['count'],
    'limit' => $result['limit'],
]);

function hankbot_followup_allowed(string $visitor): bool {
    $file = hankbot_data_dir() . '/followup-rate-' . $visitor . '.json';
    $now = time();
    $fh = @fopen($file, 'c+');
    if (!$fh) return true;
    flock($fh, LOCK_EX);
    $raw = stream_get_contents($fh);
    $hits = [];
    if (is_string($raw) && $raw !== '') {
        $parsed = json_decode($raw, true);
        if (is_array($parsed) && isset($parsed['hits']) && is_array($parsed['hits'])) {
            $hits = $parsed['hits'];
        }
    }
    $hits = array_values(array_filter($hits, static fn($t) => is_int($t) && $t >= $now - 86400));
    if (count($hits) >= 8) {
        flock($fh, LOCK_UN);
        fclose($fh);
        return false;
    }
    $hits[] = $now;
    rewind($fh);
    ftruncate($fh, 0);
    fwrite($fh, json_encode(['hits' => $hits]));
    flock($fh, LOCK_UN);
    fclose($fh);
    @chmod($file, 0600);
    return true;
}
