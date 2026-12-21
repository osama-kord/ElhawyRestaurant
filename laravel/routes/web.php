<?php

use Illuminate\Support\Facades\Route;

Route::get('/', function () {
    return view('welcome');
});

/*
|--------------------------------------------------------------------------
| Media
|--------------------------------------------------------------------------
|
| Django stored uploads in backend/media and served them from /media/. The
| same files (and the same URLs) stay available so the React frontend keeps
| loading product/category/branch images unchanged.
|
*/

Route::get('/media/{path}', function (string $path) {
    $root = realpath(rtrim((string) config('elhawy.media_root'), '/\\'));
    $full = realpath($root.DIRECTORY_SEPARATOR.$path);

    abort_if($root === false || $full === false, 404);
    abort_unless(str_starts_with($full, $root.DIRECTORY_SEPARATOR), 404);
    abort_unless(is_file($full), 404);

    return response()->file($full);
})->where('path', '.*');
