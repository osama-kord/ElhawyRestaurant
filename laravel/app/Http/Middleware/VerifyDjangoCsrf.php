<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Enforces CSRF using the frontend header name (X-CSRFToken), the same way
 * DRF's SessionAuthentication does: only authenticated sessions are checked,
 * so anonymous POSTs (order creation, Paymob checkout/webhook) stay open.
 */
class VerifyDjangoCsrf
{
    public function handle(Request $request, Closure $next): Response
    {
        $isSafe = in_array($request->getMethod(), ['GET', 'HEAD', 'OPTIONS'], true);

        if (! $isSafe && $request->user() !== null) {
            $token = $request->header('X-CSRFToken') ?: $request->input('_token');
            $sessionToken = $request->hasSession() ? $request->session()->token() : null;

            if (! $token || ! $sessionToken || ! hash_equals($sessionToken, (string) $token)) {
                return response()->json(
                    ['detail' => 'تعذر التحقق من رمز الأمان. حدّث الصفحة وحاول مرة أخرى.'],
                    403,
                );
            }
        }

        return $next($request);
    }
}
