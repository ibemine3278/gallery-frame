/* Injects GalleryBridgePlugin, Edge-to-Edge Status Bar, Android permissions, and app icons into the Capacitor Android project during Cloud Build. */
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const androidAppMain = path.join(root, 'android', 'app', 'src', 'main');
const pkgDir = path.join(androidAppMain, 'java', 'com', 'faris', 'galleryframe');

if (!fs.existsSync(androidAppMain)) {
  console.error('Android platform folder not found. Run `npx cap add android` first.');
  process.exit(1);
}

fs.mkdirSync(pkgDir, { recursive: true });

/* 1. Copy GalleryBridgePlugin.java */
fs.copyFileSync(
  path.join(root, 'android-native', 'GalleryBridgePlugin.java'),
  path.join(pkgDir, 'GalleryBridgePlugin.java')
);
console.log('Copied GalleryBridgePlugin.java');

/* 2. Patch MainActivity.java: Register GalleryBridgePlugin + Edge-to-Edge + Native Android Back Gesture Handler */
const mainActivityCode = `package com.faris.galleryframe;

import android.graphics.Color;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import androidx.activity.OnBackPressedCallback;
import androidx.core.view.WindowCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(GalleryBridgePlugin.class);
        super.onCreate(savedInstanceState);
        try {
            Window window = getWindow();
            WindowCompat.setDecorFitsSystemWindows(window, false);
            window.setStatusBarColor(Color.TRANSPARENT);
            window.setNavigationBarColor(Color.TRANSPARENT);
            if (getBridge() != null && getBridge().getWebView() != null) {
                getBridge().getWebView().setOverScrollMode(View.OVER_SCROLL_NEVER);
            }
        } catch (Exception ignored) {}

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (getBridge() != null && getBridge().getWebView() != null) {
                    getBridge().getWebView().evaluateJavascript(
                        "(function(){return window.__gfHandleBack ? window.__gfHandleBack() : 'exit';})()",
                        value -> {
                            if (value != null && value.contains("exit")) {
                                moveTaskToBack(true);
                            }
                        }
                    );
                } else {
                    moveTaskToBack(true);
                }
            }
        });
    }
}
`;
fs.writeFileSync(path.join(pkgDir, 'MainActivity.java'), mainActivityCode, 'utf8');
console.log('Patched MainActivity.java with Edge-to-Edge + GalleryBridgePlugin');

/* 3. Patch AndroidManifest.xml with MediaStore permissions */
const manifestPath = path.join(androidAppMain, 'AndroidManifest.xml');
let manifest = fs.readFileSync(manifestPath, 'utf8');

const permissionsBlock = `
    <!-- Gallery Frame Media & Unredacted EXIF GPS Permissions -->
    <uses-permission android:name="android.permission.READ_MEDIA_IMAGES" />
    <uses-permission android:name="android.permission.READ_MEDIA_VIDEO" />
    <uses-permission android:name="android.permission.READ_MEDIA_VISUAL_USER_SELECTED" />
    <uses-permission android:name="android.permission.ACCESS_MEDIA_LOCATION" />
    <uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" android:maxSdkVersion="32" />
    <uses-permission android:name="android.permission.WRITE_EXTERNAL_STORAGE" android:maxSdkVersion="28" />
`;

if (!manifest.includes('READ_MEDIA_IMAGES')) {
  manifest = manifest.replace('</manifest>', `${permissionsBlock}\n</manifest>`);
}
if (!manifest.includes('requestLegacyExternalStorage')) {
  manifest = manifest.replace('<application', '<application android:requestLegacyExternalStorage="true"');
}
fs.writeFileSync(manifestPath, manifest, 'utf8');
console.log('Patched AndroidManifest.xml');

/* 4. Copy custom Gallery Frame PNG icon into Android mipmap directories */
const icon512 = path.join(root, 'www', 'assets', 'icon-512.png');
if (fs.existsSync(icon512)) {
  const resDir = path.join(androidAppMain, 'res');
  for (const dirName of fs.readdirSync(resDir)) {
    if (dirName.startsWith('mipmap-') && !dirName.includes('anydpi')) {
      const mipDir = path.join(resDir, dirName);
      for (const target of ['ic_launcher.png', 'ic_launcher_round.png', 'ic_launcher_foreground.png']) {
        const p = path.join(mipDir, target);
        if (fs.existsSync(p)) {
          fs.copyFileSync(icon512, p);
        }
      }
    }
  }
  console.log('Updated Android launcher icons');
}
