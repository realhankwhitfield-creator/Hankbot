<?php
/**
 * Mini Hank question endpoint.
 * The API key comes from the environment (or a gitignored config file), never from the repo. If the key is
 * blank, this runs in MOCK mode with canned answers (no outbound API call).
 * When a key is present and provider is xai, unmatched questions go to the
 * xAI API (no tools / function calling). Instant FAQ matches stay canned.
 */
declare(strict_types=1);

if (!defined('HANKBOT_CHAT_INCLUDED') || !HANKBOT_CHAT_INCLUDED) {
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
}

require dirname(__DIR__) . '/src/hankbot-lib.php';
require dirname(__DIR__) . '/src/hankbot-persona.php';

/**
 * Handle one chat request (array of POST/JSON fields). Returns the JSON payload.
 * Used by the front door below and by the dry-run test (no network).
 */
function hankbot_chat_respond(array $data, ?array $config = null): array {
    if ($config === null) {
        $config = load_config();
    }
    $message = hankbot_plain((string)($data['message'] ?? $data['question'] ?? ''), (int)($config['max_input_chars'] ?? 500));
    $maxIn = (int)($config['max_input_chars'] ?? 500);
    $page = hankbot_safe_page($data['page'] ?? ($_SERVER['HTTP_REFERER'] ?? null));
    if ($message === '') {
        return ['_http' => 400, 'error' => 'Please type a question.'];
    }
    if (strlen($message) > $maxIn) {
        return ['_http' => 400, 'error' => 'That question is a little long. Please shorten it and try again.'];
    }

    $ip = client_ip();
    $limit = check_rate_limits($config, $ip);
    if ($limit !== null) {
        $kind = is_array($limit) ? (string)($limit['kind'] ?? 'minute') : 'minute';
        $msg = is_array($limit) ? (string)$limit['message'] : (string)$limit;
        return [
            '_http' => 429,
            'error' => $msg,
            'reply' => $msg,
            'answer_type' => $kind === 'day' ? 'rate-limit-day' : 'rate-limit-minute',
            'show_followup' => $kind === 'day',
        ];
    }

    $key = trim((string)($config['api_key'] ?? ''));
    $provider = strtolower(trim((string)($config['provider'] ?? 'xai')));

    $classified = hankbot_classify($message);
    $answerType = $classified['type'];
    $nav = $classified['nav'] ?? null;
    $mode = 'mock';
    $notice = null;
    $showFollowup = false;

    if ($answerType === 'instant') {
        $reply = $classified['reply'];
        record_usage($config, 0);
    } elseif ($key === '') {
        $reply = hankbot_research_reply();
        $answerType = 'needs-research';
        $showFollowup = true;
        record_usage($config, 0);
    } else {
        $cap = hankbot_live_ai_precheck($config, $ip);
        if ($cap !== null) {
            $reply = $cap['reply'];
            $answerType = $cap['answer_type'];
            $mode = 'capped';
            $showFollowup = true;
            $notice = $cap['notice'] ?? null;
        } elseif (hankbot_off_topic_should_skip_provider($config, $ip, $message)) {
            $reply = hankbot_off_topic_decline();
            $answerType = 'off-topic';
            $mode = 'off-topic-local';
            hankbot_record_off_topic_call($config, $ip);
        } else {
            try {
                $reply = call_provider($provider, $key, $config, $message);
                $mode = $provider;
                $offTopic = hankbot_is_off_topic_reply($reply);
                if ($offTopic) {
                    $reply = hankbot_strip_off_topic_token($reply);
                    if ($reply === '') $reply = hankbot_off_topic_decline();
                    $answerType = 'off-topic';
                } elseif (str_contains($reply, '[[NEEDS_RESEARCH]]')) {
                    $reply = trim(str_replace('[[NEEDS_RESEARCH]]', '', $reply));
                    if ($reply === '') $reply = hankbot_research_reply();
                    $answerType = 'needs-research';
                    $showFollowup = true;
                }
                record_usage($config, (float)($config['estimated_cost_per_request_usd'] ?? 0.01));
                // Off-topic model declines still count toward the site-wide 100/day
                // and the $10 meter, but not toward the visitor's 5/day.
                hankbot_record_live_ai_call($config, $ip, !$offTopic);
                if ($offTopic) {
                    hankbot_record_off_topic_call($config, $ip);
                }
            } catch (Throwable $e) {
                $reply = hankbot_research_reply();
                $answerType = 'needs-research';
                $mode = 'mock-fallback';
                $showFollowup = true;
                $notice = 'I had trouble reaching my helper, so I will look into this instead of guessing.';
            }
        }
    }

    $when = hankbot_chicago_now();
    $logOk = hankbot_log_question([
        'ts' => $when['ts'],
        'ts_iso' => $when['ts_iso'],
        'page' => $page,
        'question' => $message,
        'answer_type' => $answerType,
        'answer' => hankbot_plain($reply, HANKBOT_MAX_ANSWER_CHARS),
        'visitor' => hankbot_visitor_id(),
        'mode' => $mode,
    ]);

    $out = [
        'reply' => $reply,
        'mode' => $mode,
        'answer_type' => $answerType,
        'logged' => $logOk,
    ];
    if ($nav) $out['nav'] = $nav;
    if ($notice) $out['notice'] = $notice;
    if ($showFollowup) $out['show_followup'] = true;
    return $out;
}

if (!defined('HANKBOT_CHAT_INCLUDED') || !HANKBOT_CHAT_INCLUDED) {
    $raw = file_get_contents('php://input') ?: '';
    $data = json_decode($raw, true);
    if (!is_array($data)) {
        $data = $_POST;
    }
    if (!is_array($data)) {
        $data = [];
    }
    $out = hankbot_chat_respond($data);
    $http = (int)($out['_http'] ?? 200);
    unset($out['_http']);
    if ($http !== 200) {
        http_response_code($http);
    }
    echo json_encode($out);
    exit;
}

/* ---------------- config / paths ---------------- */

function load_config(): array {
    // Defaults, optional gitignored config.php and environment variables: see hankbot_load_config() in src/hankbot-lib.php.
    return hankbot_load_config();
}

function usage_dir(array $config): string {
    $dir = $config['_usage_dir'] ?? (sys_get_temp_dir() . '/hank-chat-usage');
    if (!is_dir($dir)) {
        @mkdir($dir, 0700, true);
    }
    return $dir;
}

function client_ip(): string {
    return hankbot_client_ip();
}

function support_phone_suffix(array $config): string {
    $phone = trim((string)($config['support_phone'] ?? ''));
    if ($phone === '') return '';
    return " If you'd like help right away, call our customer support line at " . $phone . ".";
}

function location_limit_message(array $config, string $kind): string {
    if ($kind === 'day') {
        $msg = "So many questions have come from your location's internet connection today that I've reached my limit for it. This happens at shared places like senior centers and libraries, and it isn't anything you did. You can use the form below and Hank will get back to you by email, text, or phone call.";
    } else {
        $msg = "Lots of people are asking questions from your location's internet connection right now, so I need a short breather. This happens at shared places like senior centers and libraries, and it isn't anything you did. Please wait a minute and try again.";
    }
    return $msg . support_phone_suffix($config);
}

/** @return array{kind:string,message:string}|null */
function check_rate_limits(array $config, string $ip): ?array {
    $perMin = (int)($config['rate_per_minute'] ?? 30);
    $perDay = (int)($config['rate_per_day'] ?? 300);
    $file = usage_dir($config) . '/rate-' . hash('sha256', $ip) . '.json';
    $now = time();
    $data = ['hits' => []];
    $fh = @fopen($file, 'c+');
    if (!$fh) {
        return null;
    }
    flock($fh, LOCK_EX);
    $raw = stream_get_contents($fh);
    if (is_string($raw) && $raw !== '') {
        $parsed = json_decode($raw, true);
        if (is_array($parsed)) $data = $parsed;
    }
    $hits = array_values(array_filter($data['hits'] ?? [], static fn($t) => is_int($t) || is_float($t)));
    $hits = array_map('intval', $hits);
    $dayAgo = $now - 86400;
    $minAgo = $now - 60;
    $hits = array_values(array_filter($hits, static fn($t) => $t >= $dayAgo));
    $lastMin = count(array_filter($hits, static fn($t) => $t >= $minAgo));
    $dayCount = count($hits);
    if ($lastMin >= $perMin) {
        flock($fh, LOCK_UN);
        fclose($fh);
        return ['kind' => 'minute', 'message' => location_limit_message($config, 'minute')];
    }
    if ($dayCount >= $perDay) {
        flock($fh, LOCK_UN);
        fclose($fh);
        return ['kind' => 'day', 'message' => location_limit_message($config, 'day')];
    }
    $hits[] = $now;
    rewind($fh);
    ftruncate($fh, 0);
    fwrite($fh, json_encode(['hits' => $hits]));
    flock($fh, LOCK_UN);
    fclose($fh);
    return null;
}

function check_spend_cap(array $config): ?string {
    $cap = (float)($config['monthly_spend_cap_usd'] ?? 0);
    if ($cap <= 0) return null;
    $file = usage_dir($config) . '/spend-' . hankbot_spend_month_key() . '.json';
    if (!is_readable($file)) return null;
    $data = json_decode((string)file_get_contents($file), true);
    $spent = is_array($data) ? (float)($data['usd'] ?? 0) : 0;
    if ($spent >= $cap) {
        return "My live answers are paused for the rest of the month to keep costs down. You can still ask the usual questions I already know, or leave a note below, or email hello@hankwhitfield.com.";
    }
    return null;
}

function record_usage(array $config, float $usd): void {
    $file = usage_dir($config) . '/spend-' . hankbot_spend_month_key() . '.json';
    $fh = @fopen($file, 'c+');
    if (!$fh) return;
    flock($fh, LOCK_EX);
    $raw = stream_get_contents($fh);
    $data = ['usd' => 0.0, 'requests' => 0];
    if (is_string($raw) && $raw !== '') {
        $parsed = json_decode($raw, true);
        if (is_array($parsed)) $data = $parsed;
    }
    $data['usd'] = (float)($data['usd'] ?? 0) + $usd;
    $data['requests'] = (int)($data['requests'] ?? 0) + 1;
    rewind($fh);
    ftruncate($fh, 0);
    fwrite($fh, json_encode($data));
    flock($fh, LOCK_UN);
    fclose($fh);
}

/* ---------------- persona / mock ---------------- */

function system_prompt(): string {
    return hankbot_system_prompt();
}

function mock_reply(string $message): string {
    $hit = hankbot_classify($message);
    return $hit['reply'];
}


/* ---------------- providers ---------------- */

function default_model(string $provider): string {
    return match ($provider) {
        'xai' => 'grok-4.20-0309-non-reasoning',
        'groq' => 'openai/gpt-oss-20b',
        'openai' => 'gpt-4o-mini',
        'anthropic' => 'claude-haiku-5-5',
        default => 'gemini-3.5-flash-lite',
    };
}


/** Body sent to an OpenAI-compatible provider. Never includes tools or functions. */
function provider_request_payload(string $model, string $system, string $message, int $maxTokens): array {
    return [
        'model' => $model,
        'temperature' => 0.4,
        'max_tokens' => $maxTokens,
        'messages' => [
            ['role' => 'system', 'content' => $system],
            ['role' => 'user', 'content' => $message],
        ],
    ];
}

function live_ai_cap_message(string $kind): string {
    if ($kind === 'ip') {
        return "I've answered as many live questions as I can from your internet connection today. That limit resets at 8 AM Central Time. For more help, please email hello@hankwhitfield.com. You can also leave your name and an email or phone number below, and Hank will get back to you. You can still ask the usual questions I already know.";
    }
    if ($kind === 'global') {
        return "Hankbot's live answers have reached today's site-wide limit. That resets at 8 AM Central Time. You can still ask the usual questions I already know, or leave a note below, or email hello@hankwhitfield.com, and Hank will get back to you.";
    }
    return "My live answers are paused for the rest of the month to keep costs down. You can still ask the usual questions I already know, or leave a note below, or email hello@hankwhitfield.com.";
}

/**
 * Caps that apply only to live model calls (not canned FAQ answers).
 * @return array{reply:string,answer_type:string,notice:?string}|null
 */
function hankbot_live_ai_precheck(array $config, string $ip): ?array {
    $spend = check_spend_cap($config);
    if ($spend !== null) {
        return ['reply' => $spend, 'answer_type' => 'spend-cap', 'notice' => null];
    }
    $day = hankbot_live_day_key();
    $globalLimit = (int)($config['live_ai_global_per_day'] ?? 100);
    if ($globalLimit > 0) {
        $g = hankbot_live_counter_read($config, 'live-global-' . $day . '.json');
        if ($g >= $globalLimit) {
            return ['reply' => live_ai_cap_message('global'), 'answer_type' => 'live-cap-global', 'notice' => null];
        }
    }
    $ipLimit = (int)($config['live_ai_per_ip_per_day'] ?? 5);
    if ($ipLimit > 0) {
        $file = 'live-ip-' . $day . '-' . hash('sha256', $ip) . '.json';
        $n = hankbot_live_counter_read($config, $file);
        if ($n >= $ipLimit) {
            return ['reply' => live_ai_cap_message('ip'), 'answer_type' => 'live-cap-ip', 'notice' => null];
        }
    }
    return null;
}

function hankbot_live_counter_read(array $config, string $filename): int {
    $file = usage_dir($config) . '/' . $filename;
    if (!is_readable($file)) return 0;
    $data = json_decode((string)file_get_contents($file), true);
    return is_array($data) ? (int)($data['count'] ?? 0) : 0;
}

function hankbot_live_counter_bump(array $config, string $filename): int {
    $dir = usage_dir($config);
    $file = $dir . '/' . $filename;
    $fh = @fopen($file, 'c+');
    if (!$fh) return 0;
    flock($fh, LOCK_EX);
    $raw = stream_get_contents($fh);
    $data = ['count' => 0];
    if (is_string($raw) && $raw !== '') {
        $parsed = json_decode($raw, true);
        if (is_array($parsed)) $data = $parsed;
    }
    $data['count'] = (int)($data['count'] ?? 0) + 1;
    rewind($fh);
    ftruncate($fh, 0);
    fwrite($fh, json_encode($data));
    flock($fh, LOCK_UN);
    fclose($fh);
    @chmod($file, 0600);
    return (int)$data['count'];
}

function hankbot_record_live_ai_call(array $config, string $ip, bool $count_toward_ip_limit = true): void {
    $day = hankbot_live_day_key();
    hankbot_live_counter_bump($config, 'live-global-' . $day . '.json');
    if ($count_toward_ip_limit) {
        hankbot_live_counter_bump($config, 'live-ip-' . $day . '-' . hash('sha256', $ip) . '.json');
    }
}

function hankbot_off_topic_ip_file(array $config, string $ip): string {
    return 'offtopic-ip-' . hankbot_live_day_key() . '-' . hash('sha256', $ip) . '.json';
}

function hankbot_off_topic_count(array $config, string $ip): int {
    return hankbot_live_counter_read($config, hankbot_off_topic_ip_file($config, $ip));
}

function hankbot_record_off_topic_call(array $config, string $ip): void {
    hankbot_live_counter_bump($config, hankbot_off_topic_ip_file($config, $ip));
}

/**
 * After 10 off-topic asks in the day (8 AM America/Chicago reset), skip the
 * xAI call and decline locally. Also skip the call for an obvious off-topic
 * pre-check hit, to save money. Clearly on-topic questions still go through
 * after the 10, so a real site question is not blocked by earlier declines.
 */
function hankbot_off_topic_should_skip_provider(array $config, string $ip, string $message): bool {
    if (hankbot_local_off_topic_guess($message)) {
        return true;
    }
    $limit = (int)($config['off_topic_per_ip_per_day'] ?? 10);
    if ($limit > 0 && hankbot_off_topic_count($config, $ip) >= $limit) {
        return !hankbot_looks_on_topic($message);
    }
    return false;
}

function call_provider(string $provider, string $key, array $config, string $message): string {
    $model = trim((string)($config['model'] ?? ''));
    if ($model === '') $model = default_model($provider);
    $maxTokens = (int)($config['max_output_tokens'] ?? 300);
    $system = system_prompt();

    if (defined('HANKBOT_TEST_MOCK_PROVIDER') && HANKBOT_TEST_MOCK_PROVIDER) {
        $payload = provider_request_payload($model, $system, $message, $maxTokens);
        $GLOBALS['hankbot_test_last_payload'] = $payload;
        $scripted = $GLOBALS['hankbot_test_mock_reply'] ?? '';
        if (!is_string($scripted) || $scripted === '') {
            $scripted = 'This is a mocked Hankbot test reply.';
        }
        return $scripted;
    }

    return match ($provider) {
        'xai' => openai_compatible(
            'https://api.x.ai/v1/chat/completions',
            $key, $model, $system, $message, $maxTokens
        ),
        'groq' => openai_compatible(
            'https://api.groq.com/openai/v1/chat/completions',
            $key, $model, $system, $message, $maxTokens
        ),
        'openai' => openai_compatible(
            'https://api.openai.com/v1/chat/completions',
            $key, $model, $system, $message, $maxTokens
        ),
        'anthropic' => anthropic_call($key, $model, $system, $message, $maxTokens),
        default => gemini_call($key, $model, $system, $message, $maxTokens),
    };
}

function http_json(string $url, array $headers, array $body, int $timeout = 25): array {
    $payload = json_encode($body);
    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_POST => true,
            CURLOPT_HTTPHEADER => $headers,
            CURLOPT_POSTFIELDS => $payload,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT => $timeout,
        ]);
        $out = curl_exec($ch);
        $err = curl_error($ch);
        $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);
        if ($out === false) {
            throw new RuntimeException('Network error: ' . $err);
        }
    } else {
        $ctx = stream_context_create([
            'http' => [
                'method' => 'POST',
                'header' => implode("\r\n", $headers),
                'content' => $payload,
                'timeout' => $timeout,
                'ignore_errors' => true,
            ],
        ]);
        $out = file_get_contents($url, false, $ctx);
        $code = 0;
        if (isset($http_response_header[0]) && preg_match('/\s(\d{3})\s/', $http_response_header[0], $m)) {
            $code = (int)$m[1];
        }
        if ($out === false) {
            throw new RuntimeException('Network error talking to the language service.');
        }
    }
    $json = json_decode((string)$out, true);
    if (!is_array($json) || $code >= 400) {
        throw new RuntimeException('The language service returned an error.');
    }
    return $json;
}

function openai_compatible(string $url, string $key, string $model, string $system, string $message, int $maxTokens): string {
    $json = http_json($url, [
        'Content-Type: application/json',
        'Authorization: Bearer ' . $key,
    ], provider_request_payload($model, $system, $message, $maxTokens));
    $text = $json['choices'][0]['message']['content'] ?? '';
    $text = trim((string)$text);
    if ($text === '') {
        throw new RuntimeException('Empty model reply.');
    }
    return $text;
}

function gemini_call(string $key, string $model, string $system, string $message, int $maxTokens): string {
    $url = 'https://generativelanguage.googleapis.com/v1beta/models/' . rawurlencode($model) . ':generateContent';
    $json = http_json($url, [
        'Content-Type: application/json',
        'x-goog-api-key: ' . $key,
    ], [
        'system_instruction' => ['parts' => [['text' => $system]]],
        'contents' => [
            ['role' => 'user', 'parts' => [['text' => $message]]],
        ],
        'generationConfig' => [
            'temperature' => 0.4,
            'maxOutputTokens' => $maxTokens,
        ],
    ]);
    $text = $json['candidates'][0]['content']['parts'][0]['text'] ?? '';
    $text = trim((string)$text);
    if ($text === '') {
        throw new RuntimeException('Empty model reply.');
    }
    return $text;
}

function anthropic_call(string $key, string $model, string $system, string $message, int $maxTokens): string {
    $json = http_json('https://api.anthropic.com/v1/messages', [
        'Content-Type: application/json',
        'x-api-key: ' . $key,
        'anthropic-version: 2023-06-01',
    ], [
        'model' => $model,
        'max_tokens' => $maxTokens,
        'temperature' => 0.4,
        'system' => $system,
        'messages' => [
            ['role' => 'user', 'content' => $message],
        ],
    ]);
    $text = $json['content'][0]['text'] ?? '';
    $text = trim((string)$text);
    if ($text === '') {
        throw new RuntimeException('Empty model reply.');
    }
    return $text;
}
?>
