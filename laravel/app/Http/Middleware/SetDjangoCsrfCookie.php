<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Exposes the session CSRF token under the cookie name the React frontend
 * already reads (Django used "csrftoken").
 */
class SetDjangoCsrfCookie
{
    public function handle(Request $request, Closure $next): Response
    {
        $response = $next($request);

        if ($request->hasSession()) {
            $response->headers->setCookie(
                cookie(
                    'csrftoken',
                    $request->session()->token(),
                    120,
                    '/',
                    null,
                    $request->isSecure(),
                    false,
                    false,
                    'lax',
                ),
            );
        }

        return $response;
    }
}
