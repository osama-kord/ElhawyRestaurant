<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('categories', function (Blueprint $table) {
            $table->id();
            $table->string('name', 120);
            $table->string('slug', 140)->unique();
            $table->unsignedInteger('order')->default(0)->index();
            $table->boolean('is_active')->default(true);
            $table->text('description')->default('');
            $table->string('image', 255)->nullable();
            $table->string('icon', 40)->default('');
        });

        DB::statement('ALTER TABLE categories ADD CONSTRAINT elhawy_category_order_nonnegative CHECK ("order" >= 0)');
        DB::statement('CREATE INDEX elhawy_category_active_order_idx ON categories (is_active, "order")');
    }

    public function down(): void
    {
        Schema::dropIfExists('categories');
    }
};
