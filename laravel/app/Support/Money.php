<?php

namespace App\Support;

class Money
{
    /**
     * Mirror of restaurant.validators.quantize_money: always render money as a
     * fixed two-decimal string, matching DRF's DecimalField representation.
     */
    public static function quantize(mixed $value): string
    {
        return number_format((float) $value, 2, '.', '');
    }

    public static function cents(mixed $value): int
    {
        return (int) round(((float) self::quantize($value)) * 100);
    }

    /**
     * Mirror of the Django f"{value:.2f} {currency}" formatting used in messages.
     */
    public static function format(mixed $value, string $currency): string
    {
        return self::quantize($value).' '.$currency;
    }
}
