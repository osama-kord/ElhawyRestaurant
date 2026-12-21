<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('whatsapp_notifications', function (Blueprint $table) {
            $table->id();
            $table->unsignedBigInteger('order_id');
            $table->string('audience', 12);
            $table->string('recipient', 20);
            $table->string('template_name', 80);
            $table->string('language_code', 10)->default('ar');
            $table->json('parameters')->default(DB::raw("'[]'::json"));
            $table->string('status', 12)->default('pending')->index();
            $table->string('dedupe_key', 64)->unique();
            $table->unsignedSmallInteger('attempts')->default(0);
            $table->timestamp('next_attempt_at')->nullable()->index();
            $table->string('provider_message_id', 120)->default('');
            $table->string('last_error', 300)->default('');
            $table->timestamp('created_at')->nullable();
            $table->timestamp('updated_at')->nullable();
            $table->timestamp('sent_at')->nullable();
            $table->index(['status', 'next_attempt_at'], 'elhawy_whatsapp_queue_idx');

            $table->foreign('order_id')->references('id')->on('orders')->cascadeOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('whatsapp_notifications');
    }
};
