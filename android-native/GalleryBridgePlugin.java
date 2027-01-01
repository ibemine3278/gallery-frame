package com.faris.galleryframe;

import android.Manifest;
import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Matrix;
import android.media.ExifInterface;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.util.Size;
import android.view.View;
import android.view.Window;

import androidx.core.content.ContextCompat;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.Arrays;
import java.util.Comparator;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(
    name = "GalleryBridge",
    permissions = {
        @Permission(
            alias = "media33",
            strings = {
                Manifest.permission.READ_MEDIA_IMAGES,
                Manifest.permission.READ_MEDIA_VIDEO,
                Manifest.permission.ACCESS_MEDIA_LOCATION
            }
        ),
        @Permission(
            alias = "media29",
            strings = {
                Manifest.permission.READ_EXTERNAL_STORAGE,
                Manifest.permission.ACCESS_MEDIA_LOCATION
            }
        ),
        @Permission(
            alias = "mediaLegacy",
            strings = {
                Manifest.permission.READ_EXTERNAL_STORAGE,
                Manifest.permission.WRITE_EXTERNAL_STORAGE
            }
        )
    }
)
public class GalleryBridgePlugin extends Plugin {

    /* Bounded thread pools prevent OOM spikes while decoding thumbnails and screen previews */
    private final ExecutorService thumbExecutor = Executors.newFixedThreadPool(3);
    private final ExecutorService previewExecutor = Executors.newFixedThreadPool(2);

    private boolean hasMediaReadPermission() {
        if (Build.VERSION.SDK_INT >= 33) {
            boolean images = ContextCompat.checkSelfPermission(getContext(), Manifest.permission.READ_MEDIA_IMAGES) == PackageManager.PERMISSION_GRANTED;
            boolean videos = ContextCompat.checkSelfPermission(getContext(), Manifest.permission.READ_MEDIA_VIDEO) == PackageManager.PERMISSION_GRANTED;
            boolean partial = ContextCompat.checkSelfPermission(getContext(), "android.permission.READ_MEDIA_VISUAL_USER_SELECTED") == PackageManager.PERMISSION_GRANTED;
            return images || videos || partial;
        }
        return ContextCompat.checkSelfPermission(getContext(), Manifest.permission.READ_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED;
    }

    @Override
    protected void handleOnDestroy() {
        thumbExecutor.shutdownNow();
        previewExecutor.shutdownNow();
        super.handleOnDestroy();
    }

    @PluginMethod
    public void getSystemInsets(PluginCall call) {
        if (getActivity() == null) {
            JSObject fallback = new JSObject();
            fallback.put("top", 0);
            fallback.put("bottom", 0);
            call.resolve(fallback);
            return;
        }
        getActivity().runOnUiThread(() -> {
            float density = getContext().getResources().getDisplayMetrics().density;
            int topPx = 0;
            int bottomPx = 0;
            try {
                View decor = getActivity().getWindow().getDecorView();
                WindowInsetsCompat insets = ViewCompat.getRootWindowInsets(decor);
                if (insets != null) {
                    Insets bars = insets.getInsets(WindowInsetsCompat.Type.systemBars());
                    topPx = bars.top;
                    bottomPx = bars.bottom;
                }
            } catch (Exception ignored) {}
            if (topPx == 0) {
                int resId = getContext().getResources().getIdentifier("status_bar_height", "dimen", "android");
                if (resId > 0) topPx = getContext().getResources().getDimensionPixelSize(resId);
            }
            JSObject ret = new JSObject();
            ret.put("top", Math.round(topPx / Math.max(1f, density)));
            ret.put("bottom", Math.round(bottomPx / Math.max(1f, density)));
            call.resolve(ret);
        });
    }

    @PluginMethod
    public void setStatusBarStyle(PluginCall call) {
        if (getActivity() == null) {
            call.resolve();
            return;
        }
        final boolean isDark = call.getBoolean("dark", false);
        getActivity().runOnUiThread(() -> {
            try {
                Window window = getActivity().getWindow();
                WindowInsetsControllerCompat ctrl = new WindowInsetsControllerCompat(window, window.getDecorView());
                /* Light mode background (#fff) needs dark status bar icons (true); dark mode (#000) needs light icons (false) */
                ctrl.setAppearanceLightStatusBars(!isDark);
                ctrl.setAppearanceLightNavigationBars(!isDark);
            } catch (Exception ignored) {}
            call.resolve();
        });
    }

    @PluginMethod
    public void requestPermissions(PluginCall call) {
        if (hasMediaReadPermission()) {
            JSObject ret = new JSObject();
            ret.put("granted", true);
            call.resolve(ret);
            return;
        }
        if (Build.VERSION.SDK_INT >= 33) {
            requestPermissionForAlias("media33", call, "mediaPermsCallback");
        } else if (Build.VERSION.SDK_INT >= 29) {
            requestPermissionForAlias("media29", call, "mediaPermsCallback");
        } else {
            requestPermissionForAlias("mediaLegacy", call, "mediaPermsCallback");
        }
    }

    @PermissionCallback
    private void mediaPermsCallback(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("granted", hasMediaReadPermission());
        call.resolve(ret);
    }

    @PluginMethod
    public void listMedia(PluginCall call) {
        if (!hasMediaReadPermission()) {
            call.reject("Izin akses media belum diberikan.");
            return;
        }
        final int limit = call.getInt("limit", 1500);

        new Thread(() -> {
            JSArray items = new JSArray();
            ContentResolver resolver = getContext().getContentResolver();
            Uri queryUri = MediaStore.Files.getContentUri("external");

            String[] projection = new String[] {
                MediaStore.Files.FileColumns._ID,
                MediaStore.Files.FileColumns.DISPLAY_NAME,
                "bucket_display_name",
                MediaStore.Files.FileColumns.MEDIA_TYPE,
                MediaStore.Files.FileColumns.MIME_TYPE,
                MediaStore.Files.FileColumns.SIZE,
                MediaStore.Files.FileColumns.WIDTH,
                MediaStore.Files.FileColumns.HEIGHT,
                "orientation",
                "duration",
                "datetaken",
                MediaStore.Files.FileColumns.DATE_MODIFIED,
                MediaStore.MediaColumns.DATA
            };

            String selection = MediaStore.Files.FileColumns.MEDIA_TYPE + " IN ("
                + MediaStore.Files.FileColumns.MEDIA_TYPE_IMAGE + ","
                + MediaStore.Files.FileColumns.MEDIA_TYPE_VIDEO + ")";
            String sortOrder = MediaStore.Files.FileColumns.DATE_MODIFIED + " DESC";

            File thumbDir = new File(getContext().getCacheDir(), "gf_thumbs_v2");

            try (Cursor cursor = resolver.query(queryUri, projection, selection, null, sortOrder)) {
                if (cursor != null) {
                    int idCol = cursor.getColumnIndexOrThrow(MediaStore.Files.FileColumns._ID);
                    int nameCol = cursor.getColumnIndex(MediaStore.Files.FileColumns.DISPLAY_NAME);
                    int bucketCol = cursor.getColumnIndex("bucket_display_name");
                    int typeCol = cursor.getColumnIndex(MediaStore.Files.FileColumns.MEDIA_TYPE);
                    int mimeCol = cursor.getColumnIndex(MediaStore.Files.FileColumns.MIME_TYPE);
                    int sizeCol = cursor.getColumnIndex(MediaStore.Files.FileColumns.SIZE);
                    int wCol = cursor.getColumnIndex(MediaStore.Files.FileColumns.WIDTH);
                    int hCol = cursor.getColumnIndex(MediaStore.Files.FileColumns.HEIGHT);
                    int orientCol = cursor.getColumnIndex("orientation");
                    int durCol = cursor.getColumnIndex("duration");
                    int takenCol = cursor.getColumnIndex("datetaken");
                    int modCol = cursor.getColumnIndex(MediaStore.Files.FileColumns.DATE_MODIFIED);
                    int dataCol = cursor.getColumnIndex(MediaStore.MediaColumns.DATA);

                    int count = 0;
                    while (cursor.moveToNext() && count < limit) {
                        long id = cursor.getLong(idCol);
                        int mediaType = typeCol >= 0 ? cursor.getInt(typeCol) : MediaStore.Files.FileColumns.MEDIA_TYPE_IMAGE;
                        boolean isVideo = mediaType == MediaStore.Files.FileColumns.MEDIA_TYPE_VIDEO;

                        Uri contentUri = ContentUris.withAppendedId(
                            isVideo ? MediaStore.Video.Media.EXTERNAL_CONTENT_URI : MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
                            id
                        );

                        String name = nameCol >= 0 ? cursor.getString(nameCol) : ("IMG_" + id + ".jpg");
                        String bucket = bucketCol >= 0 ? cursor.getString(bucketCol) : "Camera";
                        if (bucket == null || bucket.trim().isEmpty()) bucket = "Camera";
                        String mime = mimeCol >= 0 ? cursor.getString(mimeCol) : (isVideo ? "video/mp4" : "image/jpeg");
                        long size = sizeCol >= 0 ? cursor.getLong(sizeCol) : 0L;
                        int rawW = wCol >= 0 ? cursor.getInt(wCol) : 0;
                        int rawH = hCol >= 0 ? cursor.getInt(hCol) : 0;
                        int orientation = orientCol >= 0 ? cursor.getInt(orientCol) : 0;
                        boolean swapDims = (orientation == 90 || orientation == 270);
                        int width = swapDims ? rawH : rawW;
                        int height = swapDims ? rawW : rawH;
                        long durationMs = durCol >= 0 ? cursor.getLong(durCol) : 0L;
                        long taken = takenCol >= 0 ? cursor.getLong(takenCol) : 0L;
                        long modSec = modCol >= 0 ? cursor.getLong(modCol) : 0L;
                        long timestamp = taken > 0 ? taken : (modSec * 1000L);
                        String path = dataCol >= 0 ? cursor.getString(dataCol) : "";

                        File cachedThumb = new File(thumbDir, id + ".jpg");

                        JSObject obj = new JSObject();
                        obj.put("id", id);
                        obj.put("name", name);
                        obj.put("bucketName", bucket);
                        obj.put("mediaType", isVideo ? "video" : "image");
                        obj.put("mimeType", mime);
                        obj.put("size", size);
                        obj.put("width", width);
                        obj.put("height", height);
                        obj.put("duration", durationMs > 0 ? (durationMs / 1000.0) : 0);
                        obj.put("dateTaken", timestamp);
                        obj.put("dateModified", modSec * 1000L);
                        obj.put("path", path != null ? path : "");
                        obj.put("contentUri", contentUri.toString());
                        if (cachedThumb.exists() && cachedThumb.length() > 0) {
                            obj.put("thumbPath", cachedThumb.getAbsolutePath());
                        }

                        items.put(obj);
                        count++;
                    }
                }
                JSObject res = new JSObject();
                res.put("items", items);
                call.resolve(res);
            } catch (Exception ex) {
                call.reject("Gagal memindai galeri: " + ex.getMessage());
            }
        }).start();
    }

    /**
     * Generates & disk-caches a tiny ~8KB 240x240 JPEG thumbnail for any photo or video.
     * Prevents Android WebView from ever decoding 12-50MP originals in the grid (Zero OOM!).
     */
    @PluginMethod
    public void getThumbnail(PluginCall call) {
        final String idStr = call.getString("id", "");
        final String uriStr = call.getString("contentUri", "");
        final boolean isVideo = "video".equals(call.getString("mediaType", "image"));
        if (idStr == null || idStr.isEmpty() || uriStr == null || uriStr.isEmpty()) {
            call.reject("Parameter thumbnail tidak lengkap.");
            return;
        }

        thumbExecutor.execute(() -> {
            try {
                File thumbDir = new File(getContext().getCacheDir(), "gf_thumbs_v2");
                if (!thumbDir.exists()) thumbDir.mkdirs();
                File outFile = new File(thumbDir, idStr + ".jpg");

                if (!outFile.exists() || outFile.length() == 0) {
                    Bitmap bmp = null;
                    ContentResolver resolver = getContext().getContentResolver();
                    Uri uri = Uri.parse(uriStr);
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                        bmp = resolver.loadThumbnail(uri, new Size(512, 512), null);
                    } else {
                        long numId = Long.parseLong(idStr);
                        if (isVideo) {
                            bmp = MediaStore.Video.Thumbnails.getThumbnail(resolver, numId, MediaStore.Video.Thumbnails.MINI_KIND, null);
                        } else {
                            bmp = MediaStore.Images.Thumbnails.getThumbnail(resolver, numId, MediaStore.Images.Thumbnails.MINI_KIND, null);
                        }
                    }

                    if (bmp != null) {
                        File tmpFile = new File(thumbDir, idStr + ".tmp");
                        try (FileOutputStream fos = new FileOutputStream(tmpFile)) {
                            bmp.compress(Bitmap.CompressFormat.JPEG, 82, fos);
                            fos.flush();
                        } finally {
                            bmp.recycle();
                        }
                        if (tmpFile.exists() && tmpFile.length() > 0) {
                            tmpFile.renameTo(outFile);
                        }
                    }
                }

                JSObject ret = new JSObject();
                ret.put("thumbPath", outFile.exists() ? outFile.getAbsolutePath() : "");
                call.resolve(ret);
            } catch (Exception ex) {
                JSObject ret = new JSObject();
                ret.put("thumbPath", "");
                call.resolve(ret);
            }
        });
    }

    /**
     * Generates & disk-caches a screen-sized, EXIF-upright JPEG preview (e.g. max 1600px)
     * so fullscreen viewing stays fast & low-RAM; full 12-50MP original is loaded only on zoom.
     */
    @PluginMethod
    public void getScreenPreview(PluginCall call) {
        final String idStr = call.getString("id", "");
        final String uriStr = call.getString("contentUri", "");
        final String pathStr = call.getString("path", "");
        final int requestedMax = call.getInt("maxDim", 1600);
        final int maxDim = Math.max(720, Math.min(2400, requestedMax));

        if (idStr == null || idStr.isEmpty() || uriStr == null || uriStr.isEmpty()) {
            call.reject("Parameter preview tidak lengkap.");
            return;
        }

        previewExecutor.execute(() -> {
            Bitmap decoded = null;
            Bitmap finalBmp = null;
            try {
                File previewDir = new File(getContext().getCacheDir(), "gf_previews_v1");
                if (!previewDir.exists()) previewDir.mkdirs();
                File outFile = new File(previewDir, idStr + "_" + maxDim + ".jpg");

                if (outFile.exists() && outFile.length() > 0) {
                    outFile.setLastModified(System.currentTimeMillis());
                    JSObject ret = new JSObject();
                    ret.put("previewPath", outFile.getAbsolutePath());
                    call.resolve(ret);
                    return;
                }

                ContentResolver resolver = getContext().getContentResolver();
                Uri uri = Uri.parse(uriStr);

                BitmapFactory.Options bounds = new BitmapFactory.Options();
                bounds.inJustDecodeBounds = true;
                try (InputStream is = resolver.openInputStream(uri)) {
                    if (is != null) BitmapFactory.decodeStream(is, null, bounds);
                }

                int rawW = bounds.outWidth;
                int rawH = bounds.outHeight;
                if (rawW <= 0 || rawH <= 0) {
                    JSObject ret = new JSObject();
                    ret.put("previewPath", "");
                    call.resolve(ret);
                    return;
                }

                int sampleSize = 1;
                int longest = Math.max(rawW, rawH);
                while ((longest / (sampleSize * 2)) >= maxDim) {
                    sampleSize *= 2;
                }

                BitmapFactory.Options opts = new BitmapFactory.Options();
                opts.inSampleSize = sampleSize;
                try (InputStream is = resolver.openInputStream(uri)) {
                    if (is != null) decoded = BitmapFactory.decodeStream(is, null, opts);
                }
                if (decoded == null) {
                    JSObject ret = new JSObject();
                    ret.put("previewPath", "");
                    call.resolve(ret);
                    return;
                }

                int orientation = ExifInterface.ORIENTATION_NORMAL;
                try {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                        try (InputStream is = resolver.openInputStream(uri)) {
                            if (is != null) {
                                ExifInterface exif = new ExifInterface(is);
                                orientation = exif.getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL);
                            }
                        }
                    } else if (pathStr != null && !pathStr.isEmpty()) {
                        ExifInterface exif = new ExifInterface(pathStr);
                        orientation = exif.getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL);
                    }
                } catch (Exception ignored) {}

                Matrix matrix = new Matrix();
                boolean needsMatrix = false;
                switch (orientation) {
                    case ExifInterface.ORIENTATION_ROTATE_90:
                        matrix.postRotate(90f);
                        needsMatrix = true;
                        break;
                    case ExifInterface.ORIENTATION_ROTATE_180:
                        matrix.postRotate(180f);
                        needsMatrix = true;
                        break;
                    case ExifInterface.ORIENTATION_ROTATE_270:
                        matrix.postRotate(270f);
                        needsMatrix = true;
                        break;
                    case ExifInterface.ORIENTATION_FLIP_HORIZONTAL:
                        matrix.postScale(-1f, 1f);
                        needsMatrix = true;
                        break;
                    case ExifInterface.ORIENTATION_FLIP_VERTICAL:
                        matrix.postScale(1f, -1f);
                        needsMatrix = true;
                        break;
                    case ExifInterface.ORIENTATION_TRANSPOSE:
                        matrix.postRotate(90f);
                        matrix.postScale(-1f, 1f);
                        needsMatrix = true;
                        break;
                    case ExifInterface.ORIENTATION_TRANSVERSE:
                        matrix.postRotate(270f);
                        matrix.postScale(-1f, 1f);
                        needsMatrix = true;
                        break;
                    default:
                        break;
                }

                int decLong = Math.max(decoded.getWidth(), decoded.getHeight());
                if (decLong > maxDim) {
                    float scale = (float) maxDim / (float) decLong;
                    matrix.postScale(scale, scale);
                    needsMatrix = true;
                }

                if (needsMatrix) {
                    finalBmp = Bitmap.createBitmap(decoded, 0, 0, decoded.getWidth(), decoded.getHeight(), matrix, true);
                    if (finalBmp != decoded) {
                        decoded.recycle();
                        decoded = null;
                    }
                } else {
                    finalBmp = decoded;
                    decoded = null;
                }

                File tmpFile = new File(previewDir, idStr + "_" + maxDim + ".tmp");
                try (FileOutputStream fos = new FileOutputStream(tmpFile)) {
                    finalBmp.compress(Bitmap.CompressFormat.JPEG, 86, fos);
                    fos.flush();
                }
                if (tmpFile.exists() && tmpFile.length() > 0) {
                    tmpFile.renameTo(outFile);
                }

                prunePreviewCache(previewDir, 60, 40);

                JSObject ret = new JSObject();
                ret.put("previewPath", outFile.exists() ? outFile.getAbsolutePath() : "");
                call.resolve(ret);
            } catch (Exception ex) {
                JSObject ret = new JSObject();
                ret.put("previewPath", "");
                call.resolve(ret);
            } finally {
                if (decoded != null && !decoded.isRecycled()) decoded.recycle();
                if (finalBmp != null && !finalBmp.isRecycled()) finalBmp.recycle();
            }
        });
    }

    private void prunePreviewCache(File dir, int maxFiles, int keepFiles) {
        try {
            File[] files = dir.listFiles((d, name) -> name.endsWith(".jpg"));
            if (files == null || files.length <= maxFiles) return;
            Arrays.sort(files, Comparator.comparingLong(File::lastModified));
            int toDelete = files.length - keepFiles;
            for (int i = 0; i < toDelete; i++) {
                files[i].delete();
            }
        } catch (Exception ignored) {}
    }

    @PluginMethod
    public void readMediaBase64(PluginCall call) {
        final String uriStr = call.getString("contentUri", "");
        if (uriStr == null || uriStr.isEmpty()) {
            call.reject("URI media kosong.");
            return;
        }

        new Thread(() -> {
            try {
                Uri targetUri = Uri.parse(uriStr);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    boolean hasLoc = ContextCompat.checkSelfPermission(getContext(), Manifest.permission.ACCESS_MEDIA_LOCATION) == PackageManager.PERMISSION_GRANTED;
                    if (hasLoc) {
                        try {
                            targetUri = MediaStore.setRequireOriginal(targetUri);
                        } catch (Exception ignored) {}
                    }
                }

                ContentResolver resolver = getContext().getContentResolver();
                ByteArrayOutputStream bos = new ByteArrayOutputStream();
                try (InputStream is = resolver.openInputStream(targetUri)) {
                    if (is == null) {
                        call.reject("Tidak dapat membuka stream media.");
                        return;
                    }
                    byte[] buffer = new byte[32768];
                    int read;
                    while ((read = is.read(buffer)) != -1) {
                        bos.write(buffer, 0, read);
                    }
                }
                String b64 = Base64.encodeToString(bos.toByteArray(), Base64.NO_WRAP);
                JSObject ret = new JSObject();
                ret.put("base64", b64);
                call.resolve(ret);
            } catch (Exception ex) {
                call.reject("Gagal membaca byte media: " + ex.getMessage());
            }
        }).start();
    }

    @PluginMethod
    public void savePhoto(PluginCall call) {
        final String b64 = call.getString("base64Data", "");
        final String fileName = call.getString("fileName", "FRAME_" + System.currentTimeMillis() + ".jpg");
        final String mimeType = call.getString("mimeType", "image/jpeg");
        final String album = call.getString("albumFolder", "Frame Studio");

        if (b64 == null || b64.isEmpty()) {
            call.reject("Data foto kosong.");
            return;
        }

        new Thread(() -> {
            try {
                byte[] bytes = Base64.decode(b64, Base64.DEFAULT);
                String safeAlbum = album.replaceAll("[\\\\/:*?\"<>|]+", "").trim();
                if (safeAlbum.isEmpty()) safeAlbum = "Frame Studio";

                ContentResolver resolver = getContext().getContentResolver();

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.Images.Media.DISPLAY_NAME, fileName);
                    values.put(MediaStore.Images.Media.MIME_TYPE, mimeType);
                    values.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/" + safeAlbum);
                    values.put(MediaStore.Images.Media.IS_PENDING, 1);

                    Uri inserted = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values);
                    if (inserted == null) {
                        call.reject("Gagal membuat entri MediaStore.");
                        return;
                    }
                    try (OutputStream os = resolver.openOutputStream(inserted)) {
                        if (os == null) throw new Exception("OutputStream kosong.");
                        os.write(bytes);
                        os.flush();
                    }

                    ContentValues finishValues = new ContentValues();
                    finishValues.put(MediaStore.Images.Media.IS_PENDING, 0);
                    resolver.update(inserted, finishValues, null, null);

                    JSObject ret = new JSObject();
                    ret.put("contentUri", inserted.toString());
                    ret.put("folder", safeAlbum);
                    ret.put("fileName", fileName);
                    call.resolve(ret);
                } else {
                    File picturesDir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_PICTURES);
                    File albumDir = new File(picturesDir, safeAlbum);
                    if (!albumDir.exists()) albumDir.mkdirs();
                    File outFile = new File(albumDir, fileName);
                    try (FileOutputStream fos = new FileOutputStream(outFile)) {
                        fos.write(bytes);
                        fos.flush();
                    }
                    MediaScannerConnection.scanFile(
                        getContext(),
                        new String[] { outFile.getAbsolutePath() },
                        new String[] { mimeType },
                        null
                    );
                    JSObject ret = new JSObject();
                    ret.put("path", outFile.getAbsolutePath());
                    ret.put("folder", safeAlbum);
                    ret.put("fileName", fileName);
                    call.resolve(ret);
                }
            } catch (Exception ex) {
                call.reject("Gagal menyimpan foto ke album: " + ex.getMessage());
            }
        }).start();
    }

    @PluginMethod
    public void deleteMedia(PluginCall call) {
        final String uriStr = call.getString("contentUri", "");
        if (uriStr == null || uriStr.isEmpty()) {
            call.reject("URI kosong.");
            return;
        }
        try {
            Uri uri = Uri.parse(uriStr);
            int deleted = getContext().getContentResolver().delete(uri, null, null);
            JSObject ret = new JSObject();
            ret.put("deleted", deleted > 0);
            call.resolve(ret);
        } catch (Exception ex) {
            call.reject("Tidak dapat menghapus file sistem secara langsung: " + ex.getMessage());
        }
    }

    @PluginMethod
    public void openExternalPlayer(PluginCall call) {
        final String uriStr = call.getString("contentUri", "");
        final String mime = call.getString("mimeType", "video/*");
        if (uriStr == null || uriStr.isEmpty()) {
            call.reject("URI video kosong.");
            return;
        }
        try {
            Uri uri = Uri.parse(uriStr);
            Intent intent = new Intent(Intent.ACTION_VIEW);
            intent.setDataAndType(uri, mime);
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            Intent chooser = Intent.createChooser(intent, "Putar Video Dengan");
            chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(chooser);
            call.resolve();
        } catch (Exception ex) {
            call.reject("Tidak ada pemutar eksternal: " + ex.getMessage());
        }
    }
}
