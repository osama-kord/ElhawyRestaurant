<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('restaurant_settings', function (Blueprint $table) {
            $table->unsignedSmallInteger('id')->primary();
            $table->string('name', 120)->default('مطعم الحاوي');
            $table->string('tagline', 200)->default('');
            $table->string('phone', 20)->default('01000000000');
            $table->string('whatsapp', 20)->default('01000000000');
            $table->string('address', 250)->default('');
            $table->json('opening_hours')->default(DB::raw("'{}'::json"));
            $table->decimal('delivery_fee', 10, 2)->default(35);
            $table->decimal('minimum_order', 10, 2)->default(150);
            $table->char('currency', 3)->default('EGP');
        });

        DB::statement('ALTER TABLE restaurant_settings ADD CONSTRAINT settings_delivery_nonnegative CHECK (delivery_fee >= 0)');
        DB::statement('ALTER TABLE restaurant_settings ADD CONSTRAINT settings_minimum_positive CHECK (minimum_order >= 0.01)');
    }

    public function down(): void
    {
        Schema::dropIfExists('restaurant_settings');
    }
};
