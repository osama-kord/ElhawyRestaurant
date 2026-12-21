<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Public URLs
    |--------------------------------------------------------------------------
    */

    'frontend_base_url' => rtrim((string) env('FRONTEND_BASE_URL', 'http://localhost:5173'), '/'),

    'backend_base_url' => rtrim((string) env('BACKEND_BASE_URL', 'http://localhost:8000'), '/'),

    /*
    |--------------------------------------------------------------------------
    | Media
    |--------------------------------------------------------------------------
    |
    | Django stored uploaded images inside backend/media and served them under
    | /media/. The Laravel app keeps serving the exact same files so the React
    | frontend needs no changes.
    |
    */

    'media_url' => '/media/',

    'media_root' => env('MEDIA_ROOT', dirname(base_path()).DIRECTORY_SEPARATOR.'backend'.DIRECTORY_SEPARATOR.'media'),

    /*
    |--------------------------------------------------------------------------
    | Paymob (online card payments)
    |--------------------------------------------------------------------------
    */

    'paymob' => [
        'base_url' => rtrim((string) env('PAYMOB_BASE_URL', 'https://accept.paymob.com'), '/'),
        'checkout_base_url' => rtrim((string) env('PAYMOB_CHECKOUT_BASE_URL', 'https://eg.checkout.paymob.com'), '/'),
        'api_key' => trim((string) env('PAYMOB_API_KEY', '')),
        'secret_key' => trim((string) env('PAYMOB_SECRET_KEY', '')),
        'hmac_secret' => trim((string) env('PAYMOB_HMAC_SECRET', '')),
        'public_key' => trim((string) env('PAYMOB_PUBLIC_KEY', '')),
        'card_integration_id' => trim((string) env('PAYMOB_CARD_INTEGRATION_ID', '')),
        'wallet_integration_id' => trim((string) env('PAYMOB_WALLET_INTEGRATION_ID', '')),
        'iframe_id' => trim((string) env('PAYMOB_IFRAME_ID', '')),
        'timeout_seconds' => (int) env('PAYMOB_TIMEOUT_SECONDS', 15),
    ],

    /*
    |--------------------------------------------------------------------------
    | WhatsApp Cloud API
    |--------------------------------------------------------------------------
    */

    'whatsapp' => [
        'enabled' => filter_var(env('WHATSAPP_ENABLED', false), FILTER_VALIDATE_BOOLEAN),
        'base_url' => rtrim((string) env('WHATSAPP_BASE_URL', 'https://graph.facebook.com'), '/'),
        'api_version' => trim((string) env('WHATSAPP_API_VERSION', 'v27.0')),
        'access_token' => trim((string) env('WHATSAPP_ACCESS_TOKEN', '')),
        'phone_number_id' => trim((string) env('WHATSAPP_PHONE_NUMBER_ID', '')),
        'customer_template' => env('WHATSAPP_CUSTOMER_TEMPLATE', 'elhawy_order_status'),
        'admin_template' => env('WHATSAPP_ADMIN_TEMPLATE', 'elhawy_new_order'),
        'template_language' => trim((string) env('WHATSAPP_TEMPLATE_LANGUAGE', 'ar')),
        'admin_recipients' => array_values(array_filter(array_map(
            'trim',
            explode(',', (string) env('WHATSAPP_ADMIN_RECIPIENTS', ''))
        ))),
        'timeout_seconds' => (int) env('WHATSAPP_TIMEOUT_SECONDS', 10),
        'max_attempts' => (int) env('WHATSAPP_MAX_ATTEMPTS', 5),
    ],

    /*
    |--------------------------------------------------------------------------
    | CORS
    |--------------------------------------------------------------------------
    */

    'cors_allowed_origins' => array_values(array_filter(array_map(
        'trim',
        explode(',', (string) env('CORS_ALLOWED_ORIGINS', 'http://localhost:5173,http://127.0.0.1:5173'))
    ))),

];
