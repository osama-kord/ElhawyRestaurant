<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('branches', function (Blueprint $table) {
            $table->id();
            $table->string('name', 120);
            $table->string('slug', 140)->unique();
            $table->unsignedInteger('order')->default(0)->index();
            $table->boolean('is_active')->default(true);
            $table->string('address', 250);
            $table->string('phone', 20);
            $table->string('map_url', 500)->default('');
            $table->decimal('latitude', 9, 6)->nullable();
            $table->decimal('longitude', 9, 6)->nullable();
            $table->json('opening_hours')->default(DB::raw("'{}'::json"));
            $table->string('image', 255)->nullable();
        });

        DB::statement('ALTER TABLE branches ADD CONSTRAINT elhawy_branch_order_nonnegative CHECK ("order" >= 0)');
        DB::statement('CREATE INDEX elhawy_branch_active_order_idx ON branches (is_active, "order")');
    }

    public function down(): void
    {
        Schema::dropIfExists('branches');
    }
};
