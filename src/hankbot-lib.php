<?php
/**
 * Shared Hankbot helpers (logging, instant answers, data paths, mail stub).
 * Do not request this file directly.
 */
declare(strict_types=1);

if (basename((string)($_SERVER['SCRIPT_FILENAME'] ?? '')) === 'hankbot-lib.php') {
    http_response_code(403);
    header('Content-Type: text/plain; charset=utf-8');
    echo 'Forbidden';
    exit;
}

const HANKBOT_RESEARCH_REPLY =
    "That's a good one, and I want to get it right instead of guessing. Leave your name and an email or phone number, and pick how you'd like Hank to get back to you. Email is the usual way.";

const HANKBOT_MAX_LOG_BYTES = 4194304; // 4 MB, then rotate
const HANKBOT_MAX_ANSWER_CHARS = 2000;
// Placeholder. Put your own Grok referral link here (or remove the referral offers).
const HANKBOT_REFERRAL = 'https://grok.com/refer/bot?code=YOUR_REFERRAL_CODE';
const HANKBOT_LIMIT_REPLY =
    "You've asked some great questions! For more one-on-one help, you can get your own Grok Bot, it's like having a helper on call anytime.";
const HANKBOT_FOLLOWUP_LIMIT_DEFAULT = 10;
const HANKBOT_FOLLOWUP_WINDOW_DAYS_DEFAULT = 1;
const HANKBOT_FOLLOWUP_LIMIT_PER_DAY = 10;

/* ---------------- configuration ---------------- */

/**
 * Load KEY=VALUE pairs from <repo>/.env (one level above public/, so it is never served).
 * Real environment variables always win. Lines starting with # are ignored.
 */
function hankbot_load_dotenv(): void {
    static $done = false;
    if ($done) return;
    $done = true;
    $path = getenv('HANKBOT_ENV_FILE');
    if (!is_string($path) || $path === '') {
        $path = dirname(__DIR__) . '/.env';
    }
    if (!is_readable($path)) return;
    foreach (file($path, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) ?: [] as $line) {
        $line = trim($line);
        if ($line === '' || $line[0] === '#' || !str_contains($line, '=')) continue;
        [$k, $v] = explode('=', $line, 2);
        $k = trim($k);
        $v = trim($v);
        if (strlen($v) >= 2 && ($v[0] === '"' || $v[0] === "'") && substr($v, -1) === $v[0]) {
            $v = substr($v, 1, -1);
        }
        if ($k !== '' && getenv($k) === false) {
            putenv($k . '=' . $v);
        }
    }
}

/** Read an environment variable; returns null when unset or empty. */
function hankbot_env(string $name): ?string {
    $v = getenv($name);
    return (is_string($v) && $v !== '') ? $v : null;
}

function hankbot_env_bool(string $v): bool {
    return in_array(strtolower(trim($v)), ['1', 'true', 'yes', 'on'], true);
}

/**
 * Build the runtime config. Precedence (later wins):
 *   1. built-in defaults (the numbers documented in README.md)
 *   2. an optional PHP config file (HANKBOT_CONFIG, or <repo>/config.php; gitignored)
 *   3. environment variables / <repo>/.env  (see .env.example)
 * Secrets (the API key) should come from the environment or the gitignored files.
 */
function hankbot_load_config(): array {
    static $cached = null;
    if ($cached !== null) return $cached;
    hankbot_load_dotenv();

    $cfg = [
        'provider' => 'xai',
        'api_key' => '',
        'model' => '',
        'max_input_chars' => 500,
        'max_output_tokens' => 300,
        'rate_per_minute' => 20,
        'rate_per_day' => 40,
        'live_ai_per_ip_per_day' => 5,
        'live_ai_global_per_day' => 100,
        'off_topic_per_ip_per_day' => 10,
        'monthly_spend_cap_usd' => 10.0,
        'estimated_cost_per_request_usd' => 0.01,
        'support_phone' => '',
        'followup_mail' => true,
        'followup_mail_send' => false,
        'followup_mail_to' => '',
        'followup_mail_from' => 'noreply@example.com',
    ];

    $file = hankbot_env('HANKBOT_CONFIG') ?? (dirname(__DIR__) . '/config.php');
    if (is_readable($file)) {
        $fromFile = include $file;
        if (is_array($fromFile)) {
            $cfg = array_merge($cfg, $fromFile);
        }
    }

    $map = [
        'HANKBOT_PROVIDER' => ['provider', 'string'],
        'HANKBOT_API_KEY' => ['api_key', 'string'],
        'HANKBOT_MODEL' => ['model', 'string'],
        'HANKBOT_MAX_INPUT_CHARS' => ['max_input_chars', 'int'],
        'HANKBOT_MAX_OUTPUT_TOKENS' => ['max_output_tokens', 'int'],
        'HANKBOT_RATE_PER_MINUTE' => ['rate_per_minute', 'int'],
        'HANKBOT_RATE_PER_DAY' => ['rate_per_day', 'int'],
        'HANKBOT_LIVE_PER_IP_PER_DAY' => ['live_ai_per_ip_per_day', 'int'],
        'HANKBOT_LIVE_GLOBAL_PER_DAY' => ['live_ai_global_per_day', 'int'],
        'HANKBOT_OFF_TOPIC_PER_IP_PER_DAY' => ['off_topic_per_ip_per_day', 'int'],
        'HANKBOT_MONTHLY_SPEND_CAP_USD' => ['monthly_spend_cap_usd', 'float'],
        'HANKBOT_EST_COST_PER_REQUEST_USD' => ['estimated_cost_per_request_usd', 'float'],
        'HANKBOT_SUPPORT_PHONE' => ['support_phone', 'string'],
        'HANKBOT_FOLLOWUP_MAIL' => ['followup_mail', 'bool'],
        'HANKBOT_FOLLOWUP_MAIL_SEND' => ['followup_mail_send', 'bool'],
        'HANKBOT_FOLLOWUP_MAIL_TO' => ['followup_mail_to', 'string'],
        'HANKBOT_FOLLOWUP_MAIL_FROM' => ['followup_mail_from', 'string'],
    ];
    foreach ($map as $envName => [$key, $type]) {
        $v = hankbot_env($envName);
        if ($v === null) continue;
        $cfg[$key] = match ($type) {
            'int' => (int)$v,
            'float' => (float)$v,
            'bool' => hankbot_env_bool($v),
            default => $v,
        };
    }

    $cfg['provider'] = strtolower(trim((string)$cfg['provider']));
    // Provider-specific key variables are accepted as a convenience.
    if (trim((string)$cfg['api_key']) === '') {
        $alt = match ($cfg['provider']) {
            'xai' => 'XAI_API_KEY',
            'anthropic' => 'ANTHROPIC_API_KEY',
            'openai' => 'OPENAI_API_KEY',
            'groq' => 'GROQ_API_KEY',
            default => 'GEMINI_API_KEY',
        };
        $cfg['api_key'] = hankbot_env($alt) ?? '';
    }

    $cfg['_usage_dir'] = hankbot_data_dir() . '/chat-usage';
    return $cached = $cfg;
}

/** Public mailing address the persona may give out. Set HANKBOT_MAIL_ADDRESS; the default is a placeholder. */
function hankbot_mail_address(): string {
    hankbot_load_dotenv();
    return hankbot_env('HANKBOT_MAIL_ADDRESS') ?? 'Example Publishing LLC, 123 Example Street, Suite 100, Anytown, ST 00000';
}

function hankbot_data_dir(): string {
    static $resolved = null;
    if (is_string($resolved)) return $resolved;

    $candidates = [
        dirname(__DIR__) . '/hankbot-data', // repo root, outside public/ (gitignored)
    ];
    $env = getenv('HANKBOT_DATA_DIR');
    if (is_string($env) && $env !== '') {
        array_unshift($candidates, $env);
    }
    foreach ($candidates as $dir) {
        if (is_dir($dir) && is_writable($dir)) {
            $resolved = $dir;
            return $resolved;
        }
        if (!is_dir($dir)) {
            if (@mkdir($dir, 0700, true) && is_writable($dir)) {
                $resolved = $dir;
                return $resolved;
            }
        }
    }

    // Last resort: the system temp dir (never inside the web root).
    $fallback = sys_get_temp_dir() . '/hankbot-data';
    if (!is_dir($fallback)) {
        @mkdir($fallback, 0700, true);
    }
    $resolved = $fallback;
    return $resolved;
}

function hankbot_protect_web_dir(string $dir): void {
    if (!is_dir($dir)) return;
    $ht = $dir . '/.htaccess';
    if (!is_file($ht)) {
        @file_put_contents($ht, "Require all denied\nDeny from all\nOptions -Indexes\n");
        @chmod($ht, 0644);
    }
    $idx = $dir . '/index.php';
    if (!is_file($idx)) {
        @file_put_contents($idx, "<?php\nhttp_response_code(403);\nheader('Content-Type: text/plain; charset=utf-8');\necho 'Forbidden';\n");
        @chmod($idx, 0644);
    }
}

function hankbot_chicago_now(): array {
    $tz = new DateTimeZone('America/Chicago');
    $dt = new DateTime('now', $tz);
    return [
        'ts' => $dt->format('Y-m-d H:i:s') . ' America/Chicago',
        'ts_iso' => $dt->format('c'),
    ];
}

function hankbot_data_secret(): string {
    $dir = hankbot_data_dir();
    $file = $dir . '/.visitor-secret';
    $secret = '';
    if (is_readable($file)) {
        $secret = trim((string)file_get_contents($file));
    }
    if ($secret === '') {
        $secret = bin2hex(random_bytes(16));
        @file_put_contents($file, $secret);
        @chmod($file, 0600);
    }
    return $secret;
}

function hankbot_visitor_id(): string {
    $ip = $_SERVER['REMOTE_ADDR'] ?? '0.0.0.0';
    $ip = preg_replace('/[^0-9a-fA-F:.]/', '', $ip) ?: '0.0.0.0';
    return substr(hash_hmac('sha256', $ip, hankbot_data_secret()), 0, 12);
}

function hankbot_normalize_contact(string $contact, string $type): string {
    if ($type === 'email') {
        $email = strtolower(trim($contact));
        $at = strrpos($email, '@');
        if ($at === false) return $email;
        $local = substr($email, 0, $at);
        $domain = substr($email, $at + 1);
        if ($domain === 'gmail.com' || $domain === 'googlemail.com') {
            $plus = strpos($local, '+');
            if ($plus !== false) {
                $local = substr($local, 0, $plus);
            }
            $local = str_replace('.', '', $local);
            $domain = 'gmail.com';
        }
        return $local . '@' . $domain;
    }
    return preg_replace('/\D+/', '', $contact) ?? '';
}

function hankbot_contact_key(string $normalized): string {
    return substr(hash_hmac('sha256', 'contact:' . $normalized, hankbot_data_secret()), 0, 32);
}

function hankbot_followup_ts_unix(array $row): ?int {
    if (!empty($row['ts_iso'])) {
        $t = strtotime((string)$row['ts_iso']);
        if ($t !== false) return $t;
    }
    if (!empty($row['ts'])) {
        $s = preg_replace('/\s+America\/Chicago$/', '', (string)$row['ts']) ?? (string)$row['ts'];
        $dt = DateTime::createFromFormat('Y-m-d H:i:s', $s, new DateTimeZone('America/Chicago'));
        if ($dt instanceof DateTime) return $dt->getTimestamp();
        $t = strtotime($s);
        if ($t !== false) return $t;
    }
    return null;
}

function hankbot_followup_row_key(array $row): string {
    if (!empty($row['contact_key']) && is_string($row['contact_key'])) {
        return $row['contact_key'];
    }
    $contact = (string)($row['contact'] ?? '');
    if ($contact === '') return '';
    $type = (string)($row['contact_type'] ?? hankbot_contact_type($contact));
    $norm = hankbot_normalize_contact($contact, $type);
    return $norm !== '' ? hankbot_contact_key($norm) : '';
}

function hankbot_count_followups_for_key(string $contactKey, int $windowDays, $fh = null): int {
    if ($contactKey === '') return 0;
    $cutoff = time() - max(1, $windowDays) * 86400;
    $close = false;
    if ($fh === null) {
        $path = hankbot_data_dir() . '/followups.jsonl';
        if (!is_file($path)) return 0;
        $fh = @fopen($path, 'rb');
        if (!$fh) return 0;
        flock($fh, LOCK_SH);
        $close = true;
    } else {
        $pos = ftell($fh);
        rewind($fh);
    }
    $count = 0;
    while (($line = fgets($fh)) !== false) {
        $line = trim($line);
        if ($line === '') continue;
        $row = json_decode($line, true);
        if (!is_array($row)) continue;
        if (hankbot_followup_row_key($row) !== $contactKey) continue;
        $ts = hankbot_followup_ts_unix($row);
        if ($ts === null || $ts >= $cutoff) {
            $count++;
        }
    }
    if ($close) {
        flock($fh, LOCK_UN);
        fclose($fh);
    } elseif (isset($pos) && $pos !== false) {
        fseek($fh, $pos);
    }
    return $count;
}

/**
 * Count existing follow-ups for this contact, then append if under the limit.
 * Returns ['status'=>'ok'|'limit'|'error', 'count'=>int, 'limit'=>int]
 * count is the number already used (for limit) or the new 1-based count (for ok).
 */
function hankbot_log_followup_limited(array $row, string $contactKey, int $limit, int $windowDays): array {
    $limit = max(1, $limit);
    $dir = hankbot_data_dir();
    $result = ['status' => 'error', 'count' => 0, 'limit' => $limit];
    if (!is_dir($dir) || !is_writable($dir)) return $result;
    $filename = 'followups.jsonl';
    $path = $dir . '/' . $filename;
    if (is_file($path) && filesize($path) !== false && filesize($path) >= HANKBOT_MAX_LOG_BYTES) {
        $bak = $dir . '/' . pathinfo($filename, PATHINFO_FILENAME) . '-' . date('Ymd-His') . '.jsonl';
        @rename($path, $bak);
    }
    $fh = @fopen($path, 'c+');
    if (!$fh) return $result;
    flock($fh, LOCK_EX);
    $count = hankbot_count_followups_for_key($contactKey, $windowDays, $fh);
    if ($count >= $limit) {
        flock($fh, LOCK_UN);
        fclose($fh);
        return ['status' => 'limit', 'count' => $count, 'limit' => $limit];
    }
    $row['contact_key'] = $contactKey;
    $row['limit_count'] = $count + 1;
    $row['limit_of'] = $limit;
    $line = json_encode($row, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    if (!is_string($line)) {
        flock($fh, LOCK_UN);
        fclose($fh);
        return $result;
    }
    fseek($fh, 0, SEEK_END);
    $ok = fwrite($fh, $line . "\n") !== false;
    fflush($fh);
    flock($fh, LOCK_UN);
    fclose($fh);
    @chmod($path, 0600);
    if (!$ok) return $result;
    return ['status' => 'ok', 'count' => $count + 1, 'limit' => $limit];
}



function hankbot_day_start_chicago(?int $now = null): int {
    $tz = new DateTimeZone('America/Chicago');
    $dt = ($now === null) ? new DateTime('now', $tz) : (new DateTime('@' . $now))->setTimezone($tz);
    if ((int)$dt->format('G') < 8) {
        $dt->modify('-1 day');
    }
    $dt->setTime(8, 0, 0);
    return $dt->getTimestamp();
}

function hankbot_valid_email(?string $raw): ?string {
    $raw = hankbot_plain((string)$raw, 120);
    if ($raw === '' || !str_contains($raw, '@')) return null;
    $email = filter_var($raw, FILTER_VALIDATE_EMAIL);
    return $email ? $email : null;
}

function hankbot_valid_phone(?string $raw): ?string {
    $raw = hankbot_plain((string)$raw, 120);
    if ($raw === '' || str_contains($raw, '@')) return null;
    $digits = preg_replace('/\D+/', '', $raw) ?? '';
    if (strlen($digits) < 10 || strlen($digits) > 15) return null;
    return $raw;
}

function hankbot_email_identity_key(string $email): string {
    $norm = hankbot_normalize_contact($email, 'email');
    return $norm !== '' ? ('e:' . hankbot_contact_key($norm)) : '';
}

function hankbot_phone_identity_key(string $phone): string {
    $norm = hankbot_normalize_contact($phone, 'phone');
    return $norm !== '' ? ('p:' . hankbot_contact_key($norm)) : '';
}

function hankbot_row_identity_keys(array $row): array {
    $keys = [];
    if (!empty($row['email_key']) && is_string($row['email_key'])) $keys[] = $row['email_key'];
    if (!empty($row['phone_key']) && is_string($row['phone_key'])) $keys[] = $row['phone_key'];
    $email = (string)($row['email'] ?? '');
    $phone = (string)($row['phone'] ?? '');
    if ($email !== '') {
        $k = hankbot_email_identity_key($email);
        if ($k !== '') $keys[] = $k;
    }
    if ($phone !== '') {
        $k = hankbot_phone_identity_key($phone);
        if ($k !== '') $keys[] = $k;
    }
    if (!$keys) {
        $contact = (string)($row['contact'] ?? '');
        $type = (string)($row['contact_type'] ?? '');
        if ($contact !== '') {
            if ($type === 'email' || str_contains($contact, '@')) {
                $k = hankbot_email_identity_key($contact);
            } else {
                $k = hankbot_phone_identity_key($contact);
            }
            if ($k !== '') $keys[] = $k;
        }
    }
    return array_values(array_unique(array_filter($keys)));
}

/**
 * Count today's follow-ups in the same email/phone identity pool (8 AM America/Chicago reset).
 * No IP is used. If the new email and phone belong to different pools, those pools are merged.
 * Returns ['status'=>'ok'|'limit'|'error', 'count'=>int, 'limit'=>int]
 */
function hankbot_log_followup_daily_pool(array $row, array $newKeys, int $limit = HANKBOT_FOLLOWUP_LIMIT_PER_DAY): array {
    $limit = max(1, $limit);
    $result = ['status' => 'error', 'count' => 0, 'limit' => $limit];
    $newKeys = array_values(array_unique(array_filter($newKeys, static fn($k) => is_string($k) && $k !== '')));
    if (!$newKeys) return $result;
    $dir = hankbot_data_dir();
    if (!is_dir($dir) || !is_writable($dir)) return $result;
    $filename = 'followups.jsonl';
    $path = $dir . '/' . $filename;
    if (is_file($path) && filesize($path) !== false && filesize($path) >= HANKBOT_MAX_LOG_BYTES) {
        $bak = $dir . '/' . pathinfo($filename, PATHINFO_FILENAME) . '-' . date('Ymd-His') . '.jsonl';
        @rename($path, $bak);
    }
    $fh = @fopen($path, 'c+');
    if (!$fh) return $result;
    flock($fh, LOCK_EX);
    $dayStart = hankbot_day_start_chicago();
    $parent = [];
    $find = static function (string $x) use (&$parent, &$find): string {
        if (!isset($parent[$x])) $parent[$x] = $x;
        if ($parent[$x] !== $x) $parent[$x] = $find($parent[$x]);
        return $parent[$x];
    };
    $union = static function (string $a, string $b) use (&$find, &$parent): void {
        $ra = $find($a);
        $rb = $find($b);
        if ($ra !== $rb) $parent[$rb] = $ra;
    };
    $dayRows = [];
    while (($line = fgets($fh)) !== false) {
        $line = trim($line);
        if ($line === '') continue;
        $old = json_decode($line, true);
        if (!is_array($old)) continue;
        $ts = hankbot_followup_ts_unix($old);
        if ($ts === null || $ts < $dayStart) continue;
        $keys = hankbot_row_identity_keys($old);
        if (!$keys) continue;
        $dayRows[] = $keys;
        $first = $keys[0];
        foreach ($keys as $k) $union($first, $k);
    }
    $firstNew = $newKeys[0];
    foreach ($newKeys as $k) $union($firstNew, $k);
    $roots = [];
    foreach ($newKeys as $k) $roots[$find($k)] = true;
    $count = 0;
    foreach ($dayRows as $keys) {
        foreach ($keys as $k) {
            if (isset($parent[$k]) && isset($roots[$find($k)])) {
                $count++;
                break;
            }
        }
    }
    if ($count >= $limit) {
        flock($fh, LOCK_UN);
        fclose($fh);
        return ['status' => 'limit', 'count' => $count, 'limit' => $limit];
    }
    $row['limit_count'] = $count + 1;
    $row['limit_of'] = $limit;
    $line = json_encode($row, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    if (!is_string($line)) {
        flock($fh, LOCK_UN);
        fclose($fh);
        return $result;
    }
    fseek($fh, 0, SEEK_END);
    $ok = fwrite($fh, $line . "\n") !== false;
    fflush($fh);
    flock($fh, LOCK_UN);
    fclose($fh);
    @chmod($path, 0600);
    if (!$ok) return $result;
    return ['status' => 'ok', 'count' => $count + 1, 'limit' => $limit];
}

function hankbot_plain(string $s, int $max = 500): string {
    $s = html_entity_decode(strip_tags($s), ENT_QUOTES | ENT_HTML5, 'UTF-8');
    $s = preg_replace('/\s+/u', ' ', $s) ?? $s;
    $s = trim($s);
    if (strlen($s) > $max) {
        $s = substr($s, 0, $max);
    }
    return $s;
}

function hankbot_safe_page(?string $page): string {
    $page = hankbot_plain((string)$page, 80);
    $page = str_replace(['\\', '..'], '', $page);
    $base = basename($page);
    if ($base === '' || !preg_match('/^[A-Za-z0-9._-]+\.html$/', $base)) {
        return 'spam-call-scrubber.html';
    }
    return $base;
}

function hankbot_append_jsonl(string $filename, array $row): bool {
    $dir = hankbot_data_dir();
    if (!is_dir($dir) || !is_writable($dir)) return false;
    $path = $dir . '/' . $filename;
    if (is_file($path) && filesize($path) !== false && filesize($path) >= HANKBOT_MAX_LOG_BYTES) {
        $bak = $dir . '/' . pathinfo($filename, PATHINFO_FILENAME) . '-' . date('Ymd-His') . '.jsonl';
        @rename($path, $bak);
    }
    $line = json_encode($row, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    if (!is_string($line)) return false;
    $fh = @fopen($path, 'ab');
    if (!$fh) return false;
    flock($fh, LOCK_EX);
    $ok = fwrite($fh, $line . "\n") !== false;
    flock($fh, LOCK_UN);
    fclose($fh);
    @chmod($path, 0600);
    return $ok;
}

function hankbot_log_question(array $row): bool {
    return hankbot_append_jsonl('questions.jsonl', $row);
}

function hankbot_log_followup(array $row): bool {
    return hankbot_append_jsonl('followups.jsonl', $row);
}

function hankbot_research_reply(): string {
    return HANKBOT_RESEARCH_REPLY;
}

/**
 * Instant canned answers. Returns null when the question needs research.
 * Shape: ['type'=>'instant','reply'=>string,'nav'=>?string]
 */
function hankbot_classify(string $message): array {
    $t = $message;
    $t = preg_replace("/[\x{2018}\x{2019}\x{201C}\x{201D}]/u", "'", $t) ?? $t;
    $t = preg_replace('/\b(hank ?pot|hancock|hank bot)\b/i', 'hankbot', $t) ?? $t;

    // Name / robot — before "who is hank" / about
    if (preg_match('/\b(what( is|\'?s)? your name|who are you|what are you called|are you hankbot|(hey|hi|hello) hankbot)\b/i', $t)) {
        return hankbot_hit("I'm Hankbot, a little helper on Hank Whitfield's page. I can answer questions about this site and the Spam-Call Scrubber. Hank himself is a real person; I'm the bot on the page.");
    }
    if (preg_match('/\b(are you a (robot|bot|computer|ai)|are you real|is this a (robot|bot)|are you hank\b)/i', $t)) {
        return hankbot_hit("I'm Hankbot — a helper bot on this page, not a person. Hank Whitfield is a real fellow who writes the guides. I just help you find your way around and answer the straightforward questions.");
    }
    if (preg_match('/\b(is hank (real|a real person|a robot|a bot|fake)|who is hank|about hank)\b/i', $t)) {
        return hankbot_hit("Hank Whitfield is a real person. He writes plain-English guides about computers and AI, with his dad, Merle, in mind. There's a short introduction on [the About Hank page](about.html). I'm Hankbot, the helper on this page.", 'about');
    }

    // Scam / trust
    if (preg_match('/\b(scam|rip[- ]?off|fraud|legit|legitimate|trustworthy|is this safe|is this real)\b/i', $t)) {
        return hankbot_hit("You're right to ask. This is Hank Whitfield's own little $1.99 helper, sold one time — not a monthly club and not a phone call from a stranger. You get a copy-and-paste prompt after you pay, and you run it yourself in your own Grok Bot account. If anything feels off, you're welcome to read [the About Hank page](about.html) or write him from [the Contact page](contact.html).");
    }

    // Price / subscription
    if (preg_match('/\b(subscription|every month|per month|monthly|recurring|repeat charge)\b/i', $t)) {
        return hankbot_hit("No monthly fee. The Spam-Call Scrubber is $1.99, one time. That's the whole price.");
    }
    if (preg_match('/\b(price|cost|how much|what does it cost|99|dollar|expensive|cheap)\b/i', $t)
        || preg_match('/\b(buy|pay|checkout|purchase|payment|how do i (buy|pay)|order)\b/i', $t)) {
        $nav = preg_match('/\b(buy|pay|checkout|purchase|payment|order)\b/i', $t) ? 'pay' : null;
        $reply = $nav
            ? "The price is $1.99, one time. I'll open the payment choices for you — or you can tap the Buy button on this page and pick the way that feels simplest."
            : "The Spam-Call Scrubber is $1.99, one time. Tap Buy when you're ready, or ask me to open the payment choices.";
        return hankbot_hit($reply, $nav);
    }

    // Landline / phone type
    if (preg_match('/\b(landline|land line|home phone|house phone|rotary)\b/i', $t)) {
        return hankbot_hit("Yes — it works with the phone number itself, whether that's a cell phone or a landline. The helper asks people-search sites to take that number down. It doesn't have to be a smartphone.");
    }
    if (preg_match('/\b(iphone|android|cell phone|mobile|tablet|ipad)\b/i', $t) && preg_match('/\b(work|use|need|can i|on my)\b/i', $t)) {
        return hankbot_hit("A computer or tablet is the most comfortable way to copy and paste the prompt into Grok Bot. A phone can work too, as long as you can copy and paste. You'll need a Grok Bot account either way.");
    }
    if (preg_match('/\b(do i need a computer|need a computer|without a computer)\b/i', $t)) {
        return hankbot_hit("A computer is handy, but a tablet works just as well. A phone can work if you can copy and paste. You will need a Grok Bot account, and about 10 minutes to get started.");
    }

    // Hearing / mic
    if (preg_match('/\b(can you hear me|are you listening|is the mic|microphone working|can you hear)\b/i', $t)) {
        return hankbot_hit("If you tapped “Turn on my microphone” and allowed it, I'm listening when the green button says the microphone is on. If I didn't catch that, you can tap that button again, or type your question in the box. No rush.");
    }

    // Multiple numbers (owner's wording)
    if (preg_match('/\b(more than one|multiple (phone )?numbers?|other (phone )?numbers?|another (phone )?number|other phones?)\b/i', $t)
        || preg_match('/\b(mom and dad|brother\'?s|sister\'?s|spouse|parent\'?s?|everybody\'?s number)\b/i', $t)) {
        return hankbot_hit("Yes. It works for more than one phone number. You can use it for your phone, your mom and dad's phones, your brother's, your sister's. I put in everybody's number I could think of, so their spam calls would drop too. Just get their OK first.");
    }

    // What it is / results
    if (preg_match('/\b(stop all|every call|guarantee|100 ?%|perfect)\b/i', $t)) {
        return hankbot_hit("I wish I could promise that. Taking your name off these sites cuts down a lot of spam, but it can't stop every call. Results vary. Hank used to get five to eight spam calls a day, and now he gets maybe one or two, and not even every day.");
    }
    // Ebook / book download time must not use the scrubber "how long" answer.
    $ebookish = preg_match('/\b(ebook|e-book|e book|kindle|epub)\b/i', $t)
        || (preg_match('/\bbooks?\b/i', $t) && preg_match('/\b(download|downloaded)\b/i', $t));
    if ($ebookish && preg_match('/\b(how long|how soon|when|where|download|downloaded|email|link|get|take|wait|hours?)\b/i', $t)) {
        return hankbot_hit("After you pay, Stripe emails a receipt to the address you used at checkout. There isn't a download button on this page. The confirmation page says your ebook download link will be emailed from hello@hankwhitfield.com. Check that inbox and your spam folder, and if you don't see it, write to hello@hankwhitfield.com.");
    }
    if (preg_match('/\b(how long|how soon|how many (days|weeks)|10 minutes|how much time)\b/i', $t)) {
        return hankbot_hit("Getting started takes about 10 minutes; Grok Bot does the rest. Most sites remove you within a few days to a few weeks. Some take longer. A few will email you a confirmation link to click.");
    }
    if (preg_match('/\b(what do i get|what (is|does) it include|what comes with)\b/i', $t)) {
        return hankbot_hit("You get the copy-and-paste prompt after you buy, simple steps for pasting it into Grok Bot, and a short checklist so you know what to expect. It also works for more than one phone number — just get the other person's OK first.");
    }
    if (preg_match('/\b(technical|tech savvy|good with computers|complicated|hard to use|i\'m not good)\b/i', $t)) {
        return hankbot_hit("You don't have to be a computer expert. If you can copy and paste, you can do this. The steps are in plain English, and Grok Bot does the looking-up for you.");
    }

    // Prompt / account
    if (preg_match('/\b(prompt|the text|copy and paste|give me the prompt)\b/i', $t)) {
        return hankbot_hit("The copy-and-paste prompt comes after you buy. I keep it off this page so only folks who pay can use it. Tap Buy — $1.99, one time — when you're ready.");
    }
    if (preg_match('/\b(grok bot|account|sign up|referral|need (an )?account)\b/i', $t)) {
        return hankbot_hit("You'll need a Grok Bot account to use the prompt. You can get it here: [Get Grok Bot](https://grok.com/refer/bot?code=YOUR_REFERRAL_CODE). That does not change the $1.99 price you pay.");
    }

    // Refunds placeholder
    if (preg_match('/\b(refund|money back|return it|cancel (my )?(order|purchase))\b/i', $t)) {
        return hankbot_hit("If you have a question about a purchase, write Hank from [the Contact page](contact.html) and he'll help. I don't handle refunds from this chat box.");
    }

    // Privacy
    if (preg_match('/\b(privacy|legal|affiliate|terms|what do you do with my (info|information|email|number))\b/i', $t)) {
        return hankbot_hit("The privacy policy and affiliate notes are on [the legal page](legal.html). If you leave your contact info for a question I can't answer right away, we only use it to answer that question by the method you pick — email, text, or a phone call.");
    }

    // Site nav
    if (preg_match('/\b(books?|guides?|newbies)\b/i', $t)) {
        return hankbot_hit("You can find my books on [the Books page](books.html).", 'books');
    }
    if (preg_match('/\b(home|start|front page|main page)\b/i', $t)) {
        return hankbot_hit("Sure — here's [the home page](index.html).", 'home');
    }
    if (preg_match('/\b(contact|email hank|say hello|write to (you|hank))\b/i', $t)) {
        return hankbot_hit("You can reach me on [the Contact page](contact.html). I read every note.", 'contact');
    }
    if (preg_match('/\b(slides?|slideshow|slide show)\b/i', $t)) {
        return hankbot_hit("The free slide shows live on [the Slide Shows page](slides.html).", 'slides');
    }
    if (preg_match('/\b(whatsapp|what\'s app|whats app)\b/i', $t)) {
        return hankbot_hit("I have a free beginner guide here: [WhatsApp for Beginners](whatsapp-guide.html).", 'whatsapp');
    }

    // What is this / pitch / scrubber (after more specific matches)
    if (preg_match('/\b(what is it|what\'s this|what is this|pitch|scrubber|spam call|what does (this|it) do|tell me about (this|the scrubber))\b/i', $t)) {
        return hankbot_hit("Spam-Call Scrubber is a ready-made prompt you paste into Grok Bot. Grok Bot then looks for your phone number on people-search sites and asks them to take it down. I used to get five to eight spam calls a day. Now I get maybe one or two, and not even every day. The full prompt comes after you buy.");
    }
    if (preg_match('/\b(read (me )?(the |this )?(page|pitch)|tell me about (it|the page))\b/i', $t)) {
        return hankbot_hit("Sure. I'll read the page for you now. Tap Stop anytime.", 'read');
    }

    return [
        'type' => 'needs-research',
        'reply' => HANKBOT_RESEARCH_REPLY,
        'nav' => null,
    ];
}

function hankbot_hit(string $reply, ?string $nav = null): array {
    return ['type' => 'instant', 'reply' => $reply, 'nav' => $nav];
}

function hankbot_is_local_request(): bool {
    $host = strtolower((string)($_SERVER['HTTP_HOST'] ?? $_SERVER['SERVER_NAME'] ?? ''));
    $host = preg_replace('/:\d+$/', '', $host) ?: '';
    $ip = (string)($_SERVER['REMOTE_ADDR'] ?? '');
    if (in_array($host, ['localhost', '127.0.0.1', '::1'], true)) return true;
    if (in_array($ip, ['127.0.0.1', '::1'], true)) return true;
    return false;
}

function hankbot_mail_should_send(array $config): bool {
    if (empty($config['followup_mail'])) return false;
    if (hankbot_is_local_request()) return false; // never send during local testing
    if (array_key_exists('followup_mail_send', $config) && !$config['followup_mail_send']) return false;
    if (trim((string)($config['followup_mail_to'] ?? '')) === '') return false; // no recipient configured
    return true;
}

function hankbot_contact_type(string $contact): string {
    if (str_contains($contact, '@') && filter_var($contact, FILTER_VALIDATE_EMAIL)) {
        return 'email';
    }
    return 'phone';
}

function hankbot_build_followup_email(array $rec): array {
    $q = (string)$rec['question'];
    $short = $q;
    if (strlen($short) > 60) $short = substr($short, 0, 60);
    $short = str_replace(["\r", "\n"], ' ', $short);
    $subject = 'Hankbot™ follow-up: ' . $short;
    $name = $rec['name'] !== '' ? $rec['name'] : '(not given)';
    $lines = [
        'Name: ' . $name,
        'Contact: ' . $rec['contact'],
        'Contact-Type: ' . $rec['contact_type'],
        'Question: ' . $q,
        'Page: ' . $rec['page'],
        'Time: ' . $rec['ts'],
        'Consent: yes',
    ];
    $n = (int)($rec['limit_count'] ?? 0);
    $of = (int)($rec['limit_of'] ?? HANKBOT_FOLLOWUP_LIMIT_PER_DAY);
    if ($n > 0 && $of > 0) {
        $lines[] = 'Limit-Count: ' . $n . ' of ' . $of;
    }
    if (!empty($rec['email'])) {
        $lines[] = 'Email: ' . $rec['email'];
    }
    if (!empty($rec['phone'])) {
        $lines[] = 'Phone: ' . $rec['phone'];
    }
    $method = (string)($rec['reply_method'] ?? '');
    if ($method !== '') {
        $lines[] = 'Reply-Method: ' . $method;
    }
    if (!empty($rec['flag'])) {
        $lines[] = 'Flag: ' . $rec['flag'];
    }
    $body = implode("\n", $lines) . "\n";
    return ['subject' => $subject, 'body' => $body];
}

function hankbot_notify_followup(array $config, array $rec): string {
    $mail = hankbot_build_followup_email($rec);
    $to = trim((string)($config['followup_mail_to'] ?? ''));
    $from = trim((string)($config['followup_mail_from'] ?? 'noreply@example.com'));
    $headers = [
        'From: Hankbot™ <' . $from . '>',
        'Content-Type: text/plain; charset=UTF-8',
        'X-Mailer: Hankbot',
    ];
    if ($rec['contact_type'] === 'email' && $rec['contact'] !== '') {
        $headers[] = 'Reply-To: ' . $rec['contact'];
    }
    $headerStr = implode("\r\n", $headers);
    $status = 'off';
    if (empty($config['followup_mail'])) {
        $status = 'off';
    } elseif (!hankbot_mail_should_send($config)) {
        $status = 'stub';
    } else {
        $ok = @mail($to, $mail['subject'], $mail['body'], $headerStr);
        $status = $ok ? 'sent' : 'error';
    }
    if ($status !== 'sent') {
        hankbot_append_jsonl('mail-stub.log', [
            'status' => $status,
            'to' => $to,
            'from' => $from,
            'subject' => $mail['subject'],
            'body' => $mail['body'],
            'headers' => $headers,
            'ts' => $rec['ts'],
        ]);
    }
    return $status;
}

function hankbot_valid_contact(string $contact): ?string {
    $contact = hankbot_plain($contact, 120);
    if ($contact === '') return null;
    if (str_contains($contact, '@')) {
        $email = filter_var($contact, FILTER_VALIDATE_EMAIL);
        return $email ? $email : null;
    }
    $digits = preg_replace('/\D+/', '', $contact) ?? '';
    if (strlen($digits) < 10 || strlen($digits) > 15) return null;
    return $contact;
}


/**
 * True when $ip is loopback, private, or otherwise reserved — the kind of
 * address a same-host reverse proxy (LiteSpeed/cPanel) uses as REMOTE_ADDR.
 */
function hankbot_ip_is_trusted_proxy(string $ip): bool {
    if ($ip === '' || filter_var($ip, FILTER_VALIDATE_IP) === false) {
        return false;
    }
    $public = filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE);
    return $public === false;
}

/**
 * Real client IP for the website Grok live-AI cap (5 questions per IP per
 * day, 8 AM America/Chicago reset).
 *
 * Use REMOTE_ADDR when it is already a public address (typical on
 * shared hosts). Trust X-Forwarded-For or X-Real-IP only when
 * REMOTE_ADDR is a local/private proxy, so a visitor cannot spoof the header.
 * When a forwarded list is trusted, the leftmost public IP is treated as the
 * original client. If a public reverse proxy is added later, this allow-list
 * would need to be updated.
 */
function hankbot_client_ip(): string {
    $remote = (string)($_SERVER['REMOTE_ADDR'] ?? '0.0.0.0');
    $remote = preg_replace('/[^0-9a-fA-F:.]/', '', $remote) ?: '0.0.0.0';
    if (!hankbot_ip_is_trusted_proxy($remote)) {
        return $remote;
    }
    $candidates = [];
    $xff = $_SERVER['HTTP_X_FORWARDED_FOR'] ?? '';
    if (is_string($xff) && $xff !== '') {
        foreach (explode(',', $xff) as $part) {
            $candidates[] = trim($part);
        }
    }
    $real = $_SERVER['HTTP_X_REAL_IP'] ?? '';
    if (is_string($real) && $real !== '') {
        $candidates[] = trim($real);
    }
    foreach ($candidates as $cand) {
        $ip = preg_replace('/[^0-9a-fA-F:.]/', '', $cand) ?: '';
        if ($ip !== '' && filter_var($ip, FILTER_VALIDATE_IP) && !hankbot_ip_is_trusted_proxy($ip)) {
            return $ip;
        }
    }
    return $remote;
}

/** Day key for 8 AM America/Chicago reset (matches follow-up and phone pools). */
function hankbot_live_day_key(?int $now = null): string {
    $tz = new DateTimeZone('America/Chicago');
    $start = hankbot_day_start_chicago($now);
    return (new DateTime('@' . $start))->setTimezone($tz)->format('Y-m-d');
}

/** Calendar month key in America/Chicago, for the $10 spend cap. */
function hankbot_spend_month_key(?int $now = null): string {
    $tz = new DateTimeZone('America/Chicago');
    $dt = ($now === null) ? new DateTime('now', $tz) : (new DateTime('@' . $now))->setTimezone($tz);
    return $dt->format('Y-m');
}



/** Exact token the model must put at the start of an off-topic decline. */
function hankbot_off_topic_token(): string {
    return '[[OFF_TOPIC]]';
}

function hankbot_off_topic_decline(): string {
    return "I'm just the helper on Hank's website, so I stick to what's here — the books, the seniors guides, Grok Bot, the WhatsApp guide, the Spam-Call Scrubber, the videos and slide shows, and how to use the site. I'd be glad to help with one of those.";
}

function hankbot_is_off_topic_reply(string $reply): bool {
    return str_starts_with(ltrim($reply), hankbot_off_topic_token());
}

function hankbot_strip_off_topic_token(string $reply): string {
    $reply = ltrim($reply);
    $tok = hankbot_off_topic_token();
    if (str_starts_with($reply, $tok)) {
        $reply = ltrim(substr($reply, strlen($tok)));
    }
    return $reply;
}

/**
 * True when the message clearly refers to this website's topics.
 * Used so a cheap off-topic pre-check does not block a real site question.
 */
function hankbot_looks_on_topic(string $message): bool {
    $t = $message;
    return (bool) preg_match(
        '/\b('
        . 'hank(?:bot|whitfield)?|whitfield|merle|'
        . 'grok(?:\s*bot)?|artificial\s+intelligence|\bai\b|assistants?|'
        . 'computers?|upgrad(?:e|ing)|'
        . 'books?|guides?|newbies?|seniors?|musicians?|'
        . 'whats?app|scrubber|spam(?:[\s-]?call)?|'
        . 'videos?|slides?(?:\s*shows?)?|slideshows?|powerpoint|'
        . 'open\s*office|libreoffice|course|'
        . 'reviews?|contact|mailing\s*address|'
        . 'this\s+(?:site|website|page)|home\s*page|'
        . 'microphone|mic\b|read(?:\s+me)?\s+the\s+page|'
        . 'hello@hankwhitfield\.com'
        . ')\b/i',
        $t
    ) || str_contains(strtolower($t), 'hankwhitfield');
}

/**
 * Cheap local pre-check for obvious off-topic asks, so we can skip an xAI call.
 * Conservative: only flags when it matches a clear off-topic pattern AND
 * does not look like a site-topic question.
 */
function hankbot_local_off_topic_guess(string $message): bool {
    if (hankbot_looks_on_topic($message)) {
        return false;
    }
    $t = $message;
    $patterns = [
        '/\b(world series|super bowl|world cup|stanley cup|kentucky derby)\b/i',
        '/\bwho\s+won\b/i',
        '/\bwho\s+(invented|discovered|founded)\b/i',
        '/\b(capital|population)\s+of\b/i',
        '/\b(weather|forecast)\b/i',
        '/\b(stock price|share price|bitcoin|cryptocurrency)\b/i',
        '/\b(recipe for|how to (cook|bake|fry))\b/i',
        '/\b(horoscope|zodiac|lottery)\b/i',
        '/\b(tell me a joke|write (me )?a (poem|story|essay|song))\b/i',
        '/\b(homework|solve this equation|what(?:\'?s| is) \d+\s*[\+\-\x{00d7}\x{00f7}*\/]\s*\d+)\b/iu',
        '/\b(president of the united states|who is the president)\b/i',
    ];
    foreach ($patterns as $re) {
        if (preg_match($re, $t)) {
            return true;
        }
    }
    return false;
}

