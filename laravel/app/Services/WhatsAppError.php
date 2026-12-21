<?php

namespace App\Services;

use RuntimeException;

class WhatsAppError extends RuntimeException
{
    public function __construct(string $message, public readonly ?int $code = null)
    {
        parent::__construct($message);
    }
}
