<?php

namespace App\Rules;

use Closure;
use Illuminate\Contracts\Validation\ValidationRule;

class ArabicName implements ValidationRule
{
    public function validate(string $attribute, mixed $value, Closure $fail): void
    {
        $pattern = "/^[\x{0600}-\x{06FF}A-Za-z0-9][\x{0600}-\x{06FF}A-Za-z0-9\s&'’.,()\/+:-]{1,119}$/u";

        if (! is_string($value) || ! preg_match($pattern, $value)) {
            $fail('يجب أن يتكون الاسم من حروف عربية أو إنجليزية وأرقام ومسافات فقط.');
        }
    }
}
