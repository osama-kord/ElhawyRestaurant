<?php

namespace App\Support;

/**
 * Verifies Django PBKDF2 password hashes so the accounts created by the old
 * Django backend keep working after the migration to Laravel.
 */
class DjangoHash
{
    public static function isDjangoHash(string $hash): bool
    {
        return str_starts_with($hash, 'pbkdf2_');
    }

    public static function check(string $value, string $hash): bool
    {
        $parts = explode('$', $hash);
        if (count($parts) !== 4) {
            return false;
        }

        [$algorithm, $iterations, $salt, $digest] = $parts;

        $algo = match ($algorithm) {
            'pbkdf2_sha256' => 'sha256',
            'pbkdf2_sha1' => 'sha1',
            default => null,
        };

        if ($algo === null || ! ctype_digit($iterations) || (int) $iterations < 1) {
            return false;
        }

        $computed = base64_encode(hash_pbkdf2($algo, $value, $salt, (int) $iterations, 0, true));

        return hash_equals($digest, $computed);
    }
}
