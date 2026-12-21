<?php

use App\Http\Middleware\EnsureStaff;
use App\Http\Middleware\SetDjangoCsrfCookie;
use App\Http\Middleware\VerifyDjangoCsrf;
use Illuminate\Auth\AuthenticationException;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Exceptions\ThrottleRequestsException;
use Illuminate\Http\Request;
use Illuminate\Session\Middleware\StartSession;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->alias([
            'staff' => EnsureStaff::class,
        ]);

        /*
         * The Django API was session based on every endpoint and used a cookie
         * literally named "csrftoken" read through the "X-CSRFToken" header.
         * Start a session on API routes, verify the Django style CSRF token,
         * and always echo it back under the cookie name the React app expects.
         */
        $middleware->api(prepend: [
            SetDjangoCsrfCookie::class,
            StartSession::class,
            VerifyDjangoCsrf::class,
        ]);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('api/*') || $request->expectsJson(),
        );

        $isApi = fn (Request $request): bool => $request->is('api/*') || $request->expectsJson();

        // Mirror restaurant.exceptions: flat field errors, no "message" key,
        // and DRF's status code (400) instead of Laravel's default 422.
        $exceptions->render(function (ValidationException $e, Request $request) use ($isApi) {
            return $isApi($request)
                ? response()->json($e->errors(), 400)
                : null;
        });

        $exceptions->render(function (ThrottleRequestsException $e, Request $request) use ($isApi) {
            if (! $isApi($request)) {
                return null;
            }

            $headers = $e->getHeaders();
            $wait = (int) ($headers['Retry-After'] ?? 0);
            $suffix = $wait > 0
                ? sprintf(' حاول مرة أخرى بعد %d ثانية.', $wait)
                : ' حاول مرة أخرى لاحقًا.';

            return response()->json(
                ['detail' => 'تم إرسال طلبات كثيرة في وقت قصير.'.$suffix],
                429,
                $headers,
            );
        });

        $exceptions->render(function (AuthenticationException $e, Request $request) use ($isApi) {
            return $isApi($request)
                ? response()->json(['detail' => 'يلزم تسجيل الدخول لتنفيذ هذا الإجراء.'], 401)
                : null;
        });

        $exceptions->render(function (NotFoundHttpException $e, Request $request) use ($isApi) {
            return $isApi($request)
                ? response()->json(['detail' => 'العنصر المطلوب غير موجود.'], 404)
                : null;
        });
    })->create();
