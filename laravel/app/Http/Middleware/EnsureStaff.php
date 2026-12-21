<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Mirror of DRF's IsAdminUser permission: the account must be staff.
 *
 * DRF answers 401 (NotAuthenticated) for anonymous requests and 403
 * (PermissionDenied) for authenticated non-staff accounts; we keep the same.
 */
class EnsureStaff
{
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();

        if (! $user) {
            return response()->json(
                ['detail' => 'يلزم تسجيل الدخول لتنفيذ هذا الإجراء.'],
                401,
            );
        }

        if (! $user->is_staff) {
            return response()->json(
                ['detail' => 'ليس لديك إذن لتنفيذ هذا الإجراء.'],
                403,
            );
        }

        return $next($request);
    }
}
