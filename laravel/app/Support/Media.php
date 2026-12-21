<?php

namespace App\Support;

class Media
{
    /**
     * Mirror of restaurant.serializers.image_url.
     */
    public static function url(?string $name): ?string
    {
        if ($name === null || $name === '') {
            return null;
        }

        if (preg_match('#^(https?://|/)#', $name)) {
            return $name;
        }

        return '/media/'.ltrim($name, '/');
    }
}
