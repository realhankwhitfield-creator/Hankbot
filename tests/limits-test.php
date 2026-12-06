<?php
/**
 * Offline test of the usage limits. No network and no API key: the model call is mocked.
 * Run:  php tests/limits-test.php
 */
declare(strict_types=1);

error_reporting(E_ALL & ~E_DEPRECATED); // PHP 8.5 deprecates $http_response_header, which the original code (PHP 8.2) uses
define('HANKBOT_CHAT_INCLUDED', true);
define('HANKBOT_TEST_MOCK_PROVIDER', true);
$tmp = sys_get_temp_dir() . '/hankbot-test-' . bin2hex(random_bytes(4));
mkdir($tmp, 0700, true);
putenv('HANKBOT_DATA_DIR=' . $tmp);
putenv('HANKBOT_ENV_FILE=/nonexistent');
$_SERVER['REMOTE_ADDR'] = '8.8.8.1';

require dirname(__DIR__) . '/public/chat.php';

$fail = 0;
function check(string $name, bool $ok): void {
    global $fail;
    echo ($ok ? 'PASS ' : 'FAIL ') . $name . "\n";
    if (!$ok) $fail++;
}

$base = [
    'provider' => 'xai', 'api_key' => 'test-key-not-real', 'model' => '',
    'max_input_chars' => 500, 'max_output_tokens' => 300,
    'rate_per_minute' => 1000, 'rate_per_day' => 1000,
    'live_ai_per_ip_per_day' => 5, 'live_ai_global_per_day' => 100,
    'off_topic_per_ip_per_day' => 10,
    'monthly_spend_cap_usd' => 10.0, 'estimated_cost_per_request_usd' => 0.01,
    'support_phone' => '555-0100', '_usage_dir' => $tmp . '/chat-usage',
];
$q = 'Why is the sky blue and what makes a rainbow appear after rain';

// 1. Per-IP cap: 5 live answers, the 6th is capped.
$modes = [];
for ($i = 1; $i <= 6; $i++) {
    $r = hankbot_chat_respond(['message' => $q . ' ' . $i], $base);
    $modes[] = $r['mode'] ?? '?';
}
check('per-IP: first 5 live answers go to the model', array_slice($modes, 0, 5) === array_fill(0, 5, 'xai'));
check('per-IP: 6th is capped (answer served locally)', $modes[5] === 'capped');

// 2. A different IP still gets live answers (cap is per IP).
$_SERVER['REMOTE_ADDR'] = '8.8.8.2';
$r = hankbot_chat_respond(['message' => $q . ' other'], $base);
check('per-IP: another IP is not capped', ($r['mode'] ?? '') === 'xai');

// 3. Global cap.
$cfg = $base; $cfg['live_ai_global_per_day'] = 3; $cfg['_usage_dir'] = $tmp . '/g';
$res = [];
for ($i = 1; $i <= 5; $i++) {
    $_SERVER['REMOTE_ADDR'] = '8.8.4.' . $i;
    $r = hankbot_chat_respond(['message' => $q . ' g' . $i], $cfg);
    $res[] = $r['mode'] ?? '?';
}
check('global: 3 live answers allowed', array_slice($res, 0, 3) === ['xai', 'xai', 'xai']);
check('global: 4th and 5th capped', array_slice($res, 3) === ['capped', 'capped']);

// 4. Monthly spend cap ($10 at an estimated $0.01 per request = 1000 requests).
$cfg = $base; $cfg['_usage_dir'] = $tmp . '/s'; $cfg['live_ai_global_per_day'] = 0; $cfg['live_ai_per_ip_per_day'] = 0;
$cfg['monthly_spend_cap_usd'] = 0.03;
$res = [];
for ($i = 1; $i <= 4; $i++) {
    $r = hankbot_chat_respond(['message' => $q . ' s' . $i], $cfg);
    $res[] = $r['mode'] ?? '?';
}
check('spend cap: stops once the estimate reaches the cap', $res === ['xai', 'xai', 'xai', 'capped']);

// 5. Canned FAQ answers never reach the model.
$_SERVER['REMOTE_ADDR'] = '8.8.8.9';
$cfg = $base; $cfg['_usage_dir'] = $tmp . '/f';
$r = hankbot_chat_respond(['message' => 'How do I contact you? What is your email?'], $cfg);
check('canned answers do not call the model', ($r['mode'] ?? '') === 'mock' && ($r['answer_type'] ?? '') === 'instant');

// 6. Rate-limit message uses the configurable support phone placeholder.
check('location-limit message uses configured phone', str_contains(location_limit_message($base, 'day'), '555-0100'));
$noPhone = $base; $noPhone['support_phone'] = '';
check('location-limit message has no phone when unset', !str_contains(location_limit_message($noPhone, 'day'), 'call our customer support'));

// 7. Config precedence: env var key is picked up, default limits are 5 / 100 / 10.
putenv('HANKBOT_API_KEY=test-key-not-real');
$c = hankbot_load_config();
check('config: defaults are 5 per IP / 100 global / $10', $c['live_ai_per_ip_per_day'] === 5 && $c['live_ai_global_per_day'] === 100 && (float)$c['monthly_spend_cap_usd'] === 10.0);
check('config: key read from environment', $c['api_key'] === 'test-key-not-real');

// 8. The persona contains only the placeholder mailing address.
$p = hankbot_system_prompt();
check('persona: mailing address is the placeholder', str_contains($p, 'Example Publishing LLC') && !str_contains($p, '{{MAIL_ADDRESS}}'));

// 9. No ages or birth years; Hank is a grandfather, never a "family man."
$js = file_get_contents(dirname(__DIR__) . '/public/hank-bot.js');
$lib = file_get_contents(dirname(__DIR__) . '/src/hankbot-lib.php');
$blob = $p . "\n" . $js . "\n" . $lib;
$ageHit = preg_match('/\b83\b|born in 1957|years?\s+old|year-old|too old|in his 80s|eighty-three/i', $blob);
check('persona and canned answers have no ages or birth years', $ageHit === 0);
check('persona still names Merle and calls him a senior', str_contains($p, 'Merle') && str_contains($p, "He's a senior"));
check('persona describes Hank as a grandfather with time for his grandkids', str_contains($p, 'a grandfather from farm country in the Midwest who now has more time to spend with his grandkids') && str_contains($p, 'Never describe Hank as a dad or a family man'));
$fm = 0;
if (preg_match_all('/family man/i', $blob, $m)) {
    $fm = count($m[0]);
}
check('family man appears only in the never-describe-Hank-as rule', $fm === 1 && str_contains($p, 'Never describe Hank as a dad or a family man'));
$intro = "I'm a grandfather from farm country in the Midwest, in a little town where the grain elevator is still the tallest thing around. I write simple, friendly guides for people who don't speak tech.";
$home = "I'm a grandfather from farm country in the Midwest, in a little town where the grain elevator is still the tallest thing around. These days I have more time to spend with my grandkids. My dad, Merle, is a senior, and these guides started with him.";
check('widget uses Jerry\'s approved intro line', str_contains($js, $intro));
check('widget uses Jerry\'s approved home intro chunk', str_contains($js, $home));

echo $fail === 0 ? "\nAll tests passed.\n" : "\n$fail test(s) failed.\n";
exit($fail === 0 ? 0 : 1);
