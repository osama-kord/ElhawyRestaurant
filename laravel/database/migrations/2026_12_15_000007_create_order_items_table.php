<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('order_items', function (Blueprint $table) {
            $table->id();
            $table->unsignedBigInteger('order_id');
            $table->unsignedBigInteger('product_id')->nullable();
            $table->string('product_name', 140);
            $table->decimal('unit_price', 10, 2);
            $table->unsignedInteger('quantity');
            $table->decimal('line_total', 12, 2);

            $table->foreign('order_id')->references('id')->on('orders')->cascadeOnDelete();
            $table->foreign('product_id')->references('id')->on('products')->nullOnDelete();
        });

        DB::statement('ALTER TABLE order_items ADD CONSTRAINT elhawy_order_item_quantity_valid CHECK (quantity >= 1 AND quantity <= 100)');
        DB::statement('ALTER TABLE order_items ADD CONSTRAINT elhawy_order_item_money_positive CHECK (unit_price > 0 AND line_total > 0)');
    }

    public function down(): void
    {
        Schema::dropIfExists('order_items');
    }
};
