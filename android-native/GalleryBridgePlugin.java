package com.faris.galleryframe;

import android.Manifest;
import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;

import androidx.core.content.ContextCompat;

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

    private boolean hasMediaReadPermission() {
        if (Build.VERSION.SDK_INT >= 33) {
            boolean images = ContextCompat.checkSelfPermission(getContext(), Manifest.permission.READ_MEDIA_IMAGES) == PackageManager.PERMISSION_GRANTED;
            boolean videos = ContextCompat.checkSelfPermission(getContext(), Manifest.permission.READ_MEDIA_VIDEO) == PackageManager.PERMISSION_GRANTED;
            boolean partial = ContextCompat.checkSelfPermission(getContext(), "android.permission.READ_MEDIA_VISUAL_USER_SELECTED") == PackageManager.PERMISSION_GRANTED;
            return images || videos || partial;
        }
        return ContextCompat.checkSelfPermission(getContext(), Manifest.permission.READ_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED;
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
        final int limit = call.getInt("limit", 3000);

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
                "duration",
                "datetaken",
                MediaStore.Files.FileColumns.DATE_MODIFIED,
                MediaStore.MediaColumns.DATA
            };

            String selection = MediaStore.Files.FileColumns.MEDIA_TYPE + " IN ("
                + MediaStore.Files.FileColumns.MEDIA_TYPE_IMAGE + ","
                + MediaStore.Files.FileColumns.MEDIA_TYPE_VIDEO + ")";
            String sortOrder = MediaStore.Files.FileColumns.DATE_MODIFIED + " DESC";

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
                        int width = wCol >= 0 ? cursor.getInt(wCol) : 0;
                        int height = hCol >= 0 ? cursor.getInt(hCol) : 0;
                        long durationMs = durCol >= 0 ? cursor.getLong(durCol) : 0L;
                        long taken = takenCol >= 0 ? cursor.getLong(takenCol) : 0L;
                        long modSec = modCol >= 0 ? cursor.getLong(modCol) : 0L;
                        long timestamp = taken > 0 ? taken : (modSec * 1000L);
                        String path = dataCol >= 0 ? cursor.getString(dataCol) : "";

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
