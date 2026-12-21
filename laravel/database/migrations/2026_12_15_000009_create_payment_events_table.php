<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('payment_events', function (Blueprint $table) {
            $table->id();
            $table->unsignedBigInteger('attempt_id');
            $table->string('dedupe_key', 64)->unique();
            $table->string('transaction_id', 80)->index();
            $table->string('event_type', 30);
            $table->decimal('amount', 12, 2);
            $table->char('currency', 3);
            $table->boolean('success')->default(false);
            $table->json('details')->default(DB::raw("'{}'::json"));
            $table->timestamp('received_at')->nullable();

            $table->foreign('attempt_id')->references('id')->on('payment_attempts')->cascadeOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('payment_events');
    }
};
