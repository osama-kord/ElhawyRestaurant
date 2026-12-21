<?php

namespace App\Support;

class Phone
{
    private const ARABIC_DIGITS = [
        '٠' => '0', '١' => '1', '٢' => '2', '٣' => '3', '٤' => '4',
        '٥' => '5', '٦' => '6', '٧' => '7', '٨' => '8', '٩' => '9',
    ];

    private const PERSIAN_DIGITS = [
        '۰' => '0', '۱' => '1', '۲' => '2', '۳' => '3', '۴' => '4',
        '۵' => '5', '۶' => '6', '۷' => '7', '۸' => '8', '۹' => '9',
    ];

    /**
     * Mirror of restaurant.validators.normalize_phone: transliterate Arabic /
     * Persian digits and strip spaces, parentheses and dashes.
     */
    public static function normalize(?string $value): string
    {
        $value = strtr((string) $value, self::ARABIC_DIGITS);
        $value = strtr($value, self::PERSIAN_DIGITS);
        $value = preg_replace('/[()\s\-]/u', '', trim($value));

        return (string) $value;
    }

    public static function isValid(?string $value): bool
    {
        return (bool) preg_match('/^\+?[0-9]{8,15}$/', self::normalize($value));
    }

    /**
     * Mirror of services.whatsapp.to_e164: best-effort conversion to E.164 with
     * the Egyptian country code as the default.
     */
    public static function toE164(?string $value): string
    {
        $number = ltrim(self::normalize($value), '+');
        if (str_starts_with($number, '00')) {
            $number = substr($number, 2);
        }
        if (str_starts_with($number, '0')) {
            $number = '20'.substr($number, 1);
        }
        if (strlen($number) < 8 || strlen($number) > 15 || ! ctype_digit($number)) {
            return '';
        }

        return '+'.$number;
    }
}
