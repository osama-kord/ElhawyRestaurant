<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('products', function (Blueprint $table) {
            $table->id();
            $table->string('name', 120);
            $table->string('slug', 140)->unique();
            $table->unsignedInteger('order')->default(0)->index();
            $table->boolean('is_active')->default(true);
            $table->unsignedBigInteger('category_id');
            $table->string('description', 300)->default('');
            $table->text('long_description')->default('');
            $table->decimal('price', 10, 2);
            $table->decimal('old_price', 10, 2)->nullable();
            $table->string('image', 255)->nullable();
            $table->boolean('is_featured')->default(false);
            $table->boolean('is_popular')->default(false);
            $table->boolean('is_available')->default(true);
            $table->unsignedSmallInteger('preparation_minutes')->default(15);
            $table->unsignedSmallInteger('calories')->nullable();
            $table->json('tags')->default(DB::raw("'[]'::json"));

            $table->foreign('category_id')->references('id')->on('categories')->restrictOnDelete();
        });

        DB::statement('ALTER TABLE products ADD CONSTRAINT elhawy_product_price_positive CHECK (price > 0)');
        DB::statement('ALTER TABLE products ADD CONSTRAINT elhawy_product_old_price_not_below_price CHECK (old_price IS NULL OR old_price >= price)');
        DB::statement('ALTER TABLE products ADD CONSTRAINT elhawy_product_order_nonnegative CHECK ("order" >= 0)');
        DB::statement('CREATE INDEX elhawy_product_menu_order_idx ON products (category_id, is_active, is_available, "order")');
        DB::statement('CREATE INDEX elhawy_product_featured_idx ON products (is_active, is_featured, "order")');
        DB::statement('CREATE INDEX elhawy_product_popular_idx ON products (is_active, is_popular, "order")');
    }

    public function down(): void
    {
        Schema::dropIfExists('products');
    }
};
