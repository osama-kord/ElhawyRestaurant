<?php

use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\ManageController;
use App\Http\Controllers\Api\OrderController;
use App\Http\Controllers\Api\PaymentController;
use App\Http\Controllers\Api\PublicApiController;
use Illuminate\Support\Facades\Route;

/*
|--------------------------------------------------------------------------
| Public API (mirror of restaurant.urls)
|--------------------------------------------------------------------------
|
| Route URIs are declared exactly like the Django project so the React app
| keeps working with no changes. Laravel trims trailing slashes when
| registering, and its router matches requests with or without them, so
| "settings/" and "settings" both resolve.
|
*/

Route::get('health/', [PublicApiController::class, 'health']);

Route::middleware('throttle:read')->group(function (): void {
    Route::get('settings/', [PublicApiController::class, 'settings']);
    Route::get('categories/', [PublicApiController::class, 'categories']);
    Route::get('products/', [PublicApiController::class, 'products']);
    Route::get('products/{slug}/', [PublicApiController::class, 'product']);
    Route::get('branches/', [PublicApiController::class, 'branches']);
    Route::get('orders/{order_number}/track/', [OrderController::class, 'track']);
});

Route::post('orders/', [OrderController::class, 'store'])
    ->middleware('throttle:order_create');

Route::post('orders/{order_number}/payments/paymob/', [PaymentController::class, 'checkout'])
    ->middleware('throttle:payment_create');

Route::post('payments/paymob/webhook/', [PaymentController::class, 'webhook'])
    ->middleware('throttle:payment_webhook');

Route::middleware('throttle:auth')->group(function (): void {
    Route::get('auth/csrf/', [AuthController::class, 'csrf']);
    Route::post('auth/login/', [AuthController::class, 'login']);
    Route::post('auth/logout/', [AuthController::class, 'logout']);
    Route::get('auth/me/', [AuthController::class, 'me']);
});

Route::prefix('manage')
    ->middleware(['staff', 'throttle:manage'])
    ->group(function (): void {
        Route::get('orders/', [ManageController::class, 'orders']);
        Route::get('orders/{order_number}/', [ManageController::class, 'order']);
        Route::post('orders/{order_number}/status/', [ManageController::class, 'updateStatus']);
        Route::get('products/', [ManageController::class, 'products']);
        Route::patch('products/{id}/', [ManageController::class, 'updateProduct']);
        Route::get('settings/', [ManageController::class, 'settings']);
        Route::patch('settings/', [ManageController::class, 'updateSettings']);
        Route::get('stats/', [ManageController::class, 'stats']);
        Route::get('branches/', [ManageController::class, 'branches']);
        Route::patch('branches/{id}/', [ManageController::class, 'updateBranch']);
    });
