<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Support\DjangoHash;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Hash;

/**
 * Mirror of restaurant.views_auth (login, logout, me, csrf).
 */
class AuthController extends Controller
{
    public function csrf(): JsonResponse
    {
        return response()->json(['ok' => true]);
    }

    public function login(Request $request): JsonResponse
    {
        $username = trim((string) $request->input('username', ''));
        $password = (string) $request->input('password', '');

        if ($username === '' || $password === '') {
            return response()->json(['detail' => 'اسم المستخدم وكلمة المرور مطلوبان.'], 400);
        }

        $user = User::query()->where('username', $username)->first();

        if ($user === null || ! $this->passwordMatches($user, $password)) {
            return response()->json(['detail' => 'اسم المستخدم أو كلمة المرور غير صحيحة.'], 401);
        }

        if (! $user->is_staff) {
            return response()->json(['detail' => 'هذا الحساب لا يملك صلاحية دخول لوحة التحكم.'], 403);
        }

        Auth::guard('web')->login($user);
        $request->session()->regenerate();

        return response()->json($this->payload($user));
    }

    public function logout(Request $request): JsonResponse
    {
        Auth::guard('web')->logout();
        $request->session()->invalidate();
        $request->session()->regenerateToken();

        return response()->json(['ok' => true]);
    }

    public function me(Request $request): JsonResponse
    {
        $user = $request->user();

        if ($user === null || ! $user->is_staff) {
            return response()->json(['detail' => 'يلزم تسجيل الدخول لتنفيذ هذا الإجراء.'], 401);
        }

        return response()->json($this->payload($user));
    }

    private function passwordMatches(User $user, string $password): bool
    {
        $hash = (string) $user->password;

        if (DjangoHash::isDjangoHash($hash)) {
            if (! DjangoHash::check($password, $hash)) {
                return false;
            }

            // Upgrade the legacy Django hash to Laravel's native format.
            $user->password = Hash::make($password);
            $user->save();

            return true;
        }

        return Hash::check($password, $hash);
    }

    /**
     * @return array{username: string, is_staff: bool, is_superuser: bool}
     */
    private function payload(User $user): array
    {
        return [
            'username' => (string) $user->username,
            'is_staff' => (bool) $user->is_staff,
            'is_superuser' => (bool) $user->is_superuser,
        ];
    }
}
