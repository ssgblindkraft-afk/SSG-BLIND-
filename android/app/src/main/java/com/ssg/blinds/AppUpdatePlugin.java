package com.ssg.blinds;

import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

@CapacitorPlugin(name = "AppUpdate")
public class AppUpdatePlugin extends Plugin {
    private static final int MAX_REDIRECTS = 8;
    private static final int CONNECT_TIMEOUT_MS = 20000;
    private static final int READ_TIMEOUT_MS = 45000;
    private static final long MIN_VALID_APK_BYTES = 1024L * 1024L;

    private volatile boolean isDownloading = false;

    @PluginMethod
    public void getAppInfo(PluginCall call) {
        try {
            PackageInfo pInfo = getContext().getPackageManager().getPackageInfo(
                getContext().getPackageName(),
                0
            );
            long versionCode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                ? pInfo.getLongVersionCode()
                : (long) pInfo.versionCode;
            String versionName = pInfo.versionName != null ? pInfo.versionName : "1.0";

            JSObject ret = new JSObject();
            ret.put("versionCode", versionCode);
            ret.put("versionName", versionName);
            ret.put("canInstallPackages", canRequestInstalls());
            call.resolve(ret);
        } catch (PackageManager.NameNotFoundException e) {
            call.reject("Unable to read installed app version", e);
        }
    }

    @PluginMethod
    public void openInstallPermissionSettings(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Intent intent = new Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:" + getContext().getPackageName())
            );
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
        }
        JSObject ret = new JSObject();
        ret.put("opened", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void downloadAndInstall(PluginCall call) {
        String downloadUrl = call.getString("downloadUrl");
        if (downloadUrl == null || !downloadUrl.trim().toLowerCase().startsWith("https://")) {
            call.reject("Valid https:// downloadUrl is required");
            return;
        }

        if (!canRequestInstalls()) {
            openUnknownSourcesSettings();
            JSObject ret = new JSObject();
            ret.put("status", "needs_permission");
            call.resolve(ret);
            return;
        }

        if (isDownloading) {
            call.reject("An update download is already in progress");
            return;
        }

        final String targetUrl = downloadUrl.trim();
        isDownloading = true;

        new Thread(() -> {
            HttpURLConnection conn = null;
            try {
                File updatesDir = new File(getContext().getCacheDir(), "updates");
                if (!updatesDir.exists() && !updatesDir.mkdirs()) {
                    throw new IllegalStateException("Could not create update cache folder");
                }
                File apkFile = new File(updatesDir, "SSG-BLINDS.apk");
                if (apkFile.exists()) {
                    // Clean up previous cached APK before downloading
                    //noinspection ResultOfMethodCallIgnored
                    apkFile.delete();
                }

                conn = openWithRedirects(targetUrl);
                int statusCode = conn.getResponseCode();
                if (statusCode < 200 || statusCode >= 300) {
                    throw new IllegalStateException("Server returned HTTP " + statusCode);
                }

                String contentType = conn.getContentType();
                if (contentType != null && contentType.toLowerCase().contains("text/html")) {
                    throw new IllegalStateException("Unexpected HTML response instead of APK file");
                }

                long totalBytes = conn.getContentLengthLong();
                long downloadedBytes = 0L;
                int lastReportedPct = -1;
                long lastProgressTime = 0L;

                try (
                    InputStream in = new BufferedInputStream(conn.getInputStream());
                    FileOutputStream out = new FileOutputStream(apkFile)
                ) {
                    byte[] buffer = new byte[16384];
                    int read;
                    while ((read = in.read(buffer)) != -1) {
                        out.write(buffer, 0, read);
                        downloadedBytes += read;

                        long now = System.currentTimeMillis();
                        int pct = totalBytes > 0
                            ? (int) Math.min(99L, (downloadedBytes * 100L) / totalBytes)
                            : -1;
                        if (now - lastProgressTime >= 180 || (pct >= 0 && pct != lastReportedPct && pct % 3 == 0)) {
                            lastProgressTime = now;
                            lastReportedPct = pct;
                            emitProgress(pct, downloadedBytes, totalBytes);
                        }
                    }
                    out.flush();
                }

                if (!isValidApkFile(apkFile)) {
                    //noinspection ResultOfMethodCallIgnored
                    apkFile.delete();
                    throw new IllegalStateException("Downloaded file is incomplete or invalid APK");
                }

                emitProgress(100, apkFile.length(), apkFile.length());

                final Uri apkUri = FileProvider.getUriForFile(
                    getContext(),
                    getContext().getPackageName() + ".fileprovider",
                    apkFile
                );

                if (getActivity() != null) {
                    getActivity().runOnUiThread(() -> {
                        try {
                            Intent installIntent = new Intent(Intent.ACTION_VIEW);
                            installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
                            installIntent.addFlags(
                                Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK
                            );
                            getContext().startActivity(installIntent);
                            JSObject ret = new JSObject();
                            ret.put("status", "installing");
                            call.resolve(ret);
                        } catch (Exception launchErr) {
                            call.reject("Could not open Android package installer", launchErr);
                        }
                    });
                } else {
                    call.reject("Activity unavailable to launch installer");
                }
            } catch (Exception e) {
                call.reject(e.getMessage() != null ? e.getMessage() : "APK download failed", e);
            } finally {
                isDownloading = false;
                if (conn != null) {
                    conn.disconnect();
                }
            }
        }, "ssg-apk-updater").start();
    }

    private boolean canRequestInstalls() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            return getContext().getPackageManager().canRequestPackageInstalls();
        }
        return true;
    }

    private void openUnknownSourcesSettings() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Intent intent = new Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:" + getContext().getPackageName())
            );
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
        }
    }

    private HttpURLConnection openWithRedirects(String initialUrl) throws Exception {
        String currentUrl = initialUrl;
        for (int hop = 0; hop <= MAX_REDIRECTS; hop++) {
            URL url = new URL(currentUrl);
            if (!"https".equalsIgnoreCase(url.getProtocol())) {
                throw new IllegalStateException("Only HTTPS update downloads are permitted");
            }
            HttpURLConnection conn = (HttpURLConnection) url.openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(CONNECT_TIMEOUT_MS);
            conn.setReadTimeout(READ_TIMEOUT_MS);
            conn.setRequestProperty("User-Agent", "SSG-Window-Blinds-Android/1.0");
            conn.connect();

            int code = conn.getResponseCode();
            if (code == 301 || code == 302 || code == 303 || code == 307 || code == 308) {
                String location = conn.getHeaderField("Location");
                conn.disconnect();
                if (location == null || location.isEmpty()) {
                    throw new IllegalStateException("Redirect missing Location header");
                }
                URL resolved = new URL(url, location);
                currentUrl = resolved.toString();
                continue;
            }
            return conn;
        }
        throw new IllegalStateException("Too many redirects while downloading update");
    }

    private boolean isValidApkFile(File file) {
        if (!file.exists() || file.length() < MIN_VALID_APK_BYTES) {
            return false;
        }
        try (FileInputStream fis = new FileInputStream(file)) {
            byte[] header = new byte[2];
            int read = fis.read(header);
            return read == 2 && header[0] == 0x50 && header[1] == 0x4B;
        } catch (Exception e) {
            return false;
        }
    }

    private void emitProgress(int progress, long downloadedBytes, long totalBytes) {
        JSObject data = new JSObject();
        data.put("progress", progress);
        data.put("downloadedBytes", downloadedBytes);
        data.put("totalBytes", totalBytes);
        notifyListeners("downloadProgress", data);
    }
}
