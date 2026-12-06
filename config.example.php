<?php
/**
 * Optional PHP config file. Copy to config.php (gitignored) if you prefer a file to environment variables.
 * Anything set here is overridden by environment variables / .env.
 * Keep this file OUTSIDE the web root (the repo root is fine: only public/ is served).
 * To keep it somewhere else, set HANKBOT_CONFIG=/path/to/config.php.
 */
return [
    'provider' => 'xai',                       // xai | anthropic | openai | groq | gemini
    'api_key'  => 'your-api-key-here',         // placeholder; prefer HANKBOT_API_KEY in the environment
    'model'    => '',                          // '' = provider default (xai: grok-4.20-0309-non-reasoning)

    'max_input_chars'   => 500,
    'max_output_tokens' => 300,

    'rate_per_minute' => 20,                   // all requests per IP, including canned answers
    'rate_per_day'    => 40,

    'live_ai_per_ip_per_day' => 5,             // live model answers per IP per day
    'live_ai_global_per_day' => 100,           // live model answers, whole site, per day
    'off_topic_per_ip_per_day' => 10,
    'monthly_spend_cap_usd' => 10.00,          // estimated spend (requests x estimate), not real billing
    'estimated_cost_per_request_usd' => 0.01,

    'support_phone' => '',                     // e.g. '555-0100'

    'followup_mail'      => true,
    'followup_mail_send' => false,             // set true to really send mail
    'followup_mail_to'   => 'owner@example.com',
    'followup_mail_from' => 'noreply@example.com',
];
