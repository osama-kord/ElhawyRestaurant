<?php

namespace App\Services;

use RuntimeException;

class PaymobError extends RuntimeException
{
    public function __construct(string $message, public readonly int $statusCode = 503)
    {
        parent::__construct($message);
    }
}
