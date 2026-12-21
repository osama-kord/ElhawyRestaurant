<?php

namespace App\Rules;

use App\Support\Phone;
use Closure;
use Illuminate\Contracts\Validation\ValidationRule;

class PhoneNumber implements ValidationRule
{
    public function validate(string $attribute, mixed $value, Closure $fail): void
    {
        if (! Phone::isValid(is_string($value) ? $value : (string) $value)) {
            $fail('أدخل رقم هاتف صحيحًا من 8 إلى 15 رقمًا، مع رمز الدولة عند الحاجة.');
        }
    }
}
