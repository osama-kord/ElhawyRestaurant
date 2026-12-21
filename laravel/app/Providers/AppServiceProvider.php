<?php

namespace App\Providers;

use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        //
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        $this->configureRateLimiting();
    }

    /**
     * Mirror DRF's DEFAULT_THROTTLE_RATES scopes. DRF keys scoped throttles by
     * the authenticated user id, falling back to the client IP.
     */
    private function configureRateLimiting(): void
    {
        $key = static fn (Request $request): string => (string) (
            $request->user()?->getAuthIdentifier() ?? $request->ip()
        );

        RateLimiter::for('read', static fn (Request $request) => Limit::perMinute(120)->by($key($request)));
        RateLimiter::for('order_create', static fn (Request $request) => Limit::perHour(10)->by($key($request)));
        RateLimiter::for('payment_create', static fn (Request $request) => Limit::perHour(20)->by($key($request)));
        RateLimiter::for('payment_webhook', static fn (Request $request) => Limit::perMinute(240)->by($key($request)));
        RateLimiter::for('auth', static fn (Request $request) => Limit::perMinute(20)->by($key($request)));
        RateLimiter::for('manage', static fn (Request $request) => Limit::perMinute(240)->by($key($request)));
    }
}
