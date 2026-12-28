package com.ssg.blinds;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.util.concurrent.atomic.AtomicBoolean;

@CapacitorPlugin(name = "NativeFiles")
public class NativeFilesPlugin extends Plugin {
    private WebView activePrintWebView;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    @PluginMethod
    public void saveAndOpenFile(PluginCall call) {
        String rawFilename = call.getString("filename");
        String rawMimeType = call.getString("mimeType");
        String base64Data = call.getString("base64");
        boolean openAfterSave = call.getBoolean("openAfterSave", true);

        if (base64Data == null || base64Data.isEmpty()) {
            call.reject("Missing file data");
            return;
        }

        final String safeName = sanitizeFilename(rawFilename);
        final String mimeType = (rawMimeType != null && !rawMimeType.trim().isEmpty())
            ? rawMimeType.trim()
            : "application/octet-stream";

        new Thread(() -> {
            try {
                // Strip optional data URL prefix if caller sent one
                String pureBase64 = base64Data;
                int commaIdx = base64Data.indexOf(',');
                if (base64Data.startsWith("data:") && commaIdx >= 0) {
                    pureBase64 = base64Data.substring(commaIdx + 1);
                }
                byte[] bytes = Base64.decode(pureBase64, Base64.DEFAULT);
                if (bytes == null || bytes.length == 0) {
                    throw new IllegalArgumentException("Decoded file is empty");
                }

                Context ctx = getContext();

                // 1. Save a copy to app cache for reliable FileProvider viewing/sharing
                File exportDir = new File(ctx.getCacheDir(), "exports");
                if (!exportDir.exists() && !exportDir.mkdirs()) {
                    throw new IllegalStateException("Unable to create export directory");
                }
                File cachedFile = new File(exportDir, safeName);
                try (FileOutputStream fos = new FileOutputStream(cachedFile)) {
                    fos.write(bytes);
                    fos.flush();
                }

                // 2. Persist into public Downloads folder (zero storage permission needed on Android 10+)
                Uri savedDownloadUri = null;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    try {
                        ContentResolver resolver = ctx.getContentResolver();
                        ContentValues values = new ContentValues();
                        values.put(MediaStore.Downloads.DISPLAY_NAME, safeName);
                        values.put(MediaStore.Downloads.MIME_TYPE, mimeType);
                        values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                        values.put(MediaStore.Downloads.IS_PENDING, 1);

                        Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                        if (uri != null) {
                            try (OutputStream os = resolver.openOutputStream(uri)) {
                                if (os != null) {
                                    os.write(bytes);
                                    os.flush();
                                }
                            }
                            values.clear();
                            values.put(MediaStore.Downloads.IS_PENDING, 0);
                            resolver.update(uri, values, null, null);
                            savedDownloadUri = uri;
                        }
                    } catch (Exception ignored) {
                        // Continue with FileProvider cached copy if MediaStore rejects MIME/entry
                    }
                } else {
                    try {
                        File downloadsDir = ctx.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                        if (downloadsDir != null) {
                            if (!downloadsDir.exists()) {
                                //noinspection ResultOfMethodCallIgnored
                                downloadsDir.mkdirs();
                            }
                            File extFile = new File(downloadsDir, safeName);
                            try (FileOutputStream fos = new FileOutputStream(extFile)) {
                                fos.write(bytes);
                                fos.flush();
                            }
                            savedDownloadUri = FileProvider.getUriForFile(
                                ctx,
                                ctx.getPackageName() + ".fileprovider",
                                extFile
                            );
                        }
                    } catch (Exception ignored) {
                        // Fall back to cache FileProvider URI
                    }
                }

                final Uri shareUri = FileProvider.getUriForFile(
                    ctx,
                    ctx.getPackageName() + ".fileprovider",
                    cachedFile
                );
                final String savedUriStr = savedDownloadUri != null
                    ? savedDownloadUri.toString()
                    : shareUri.toString();

                mainHandler.post(() -> {
                    try {
                        Toast.makeText(
                            ctx,
                            "Saved to Downloads: " + safeName,
                            Toast.LENGTH_SHORT
                        ).show();

                        if (openAfterSave) {
                            openOrShareUri(ctx, shareUri, mimeType, safeName);
                        }

                        JSObject ret = new JSObject();
                        ret.put("saved", true);
                        ret.put("filename", safeName);
                        ret.put("uri", savedUriStr);
                        call.resolve(ret);
                    } catch (Exception uiErr) {
                        call.reject("File saved, but could not open viewer", uiErr);
                    }
                });
            } catch (Exception e) {
                call.reject(
                    e.getMessage() != null ? e.getMessage() : "Unable to save file on device",
                    e
                );
            }
        }, "ssg-native-file-save").start();
    }

    @PluginMethod
    public void printHtml(PluginCall call) {
        final String html = call.getString("html");
        final String rawJobName = call.getString("jobName", "SSG Document");
        final String paperSize = call.getString("paperSize", "a4");

        if (html == null || html.trim().isEmpty()) {
            call.reject("HTML content is required for printing");
            return;
        }

        final String jobName = sanitizeJobName(rawJobName);

        Activity activity = getActivity();
        if (activity == null || activity.isFinishing() || activity.isDestroyed()) {
            call.reject("Activity unavailable for printing");
            return;
        }

        activity.runOnUiThread(() -> {
            try {
                if (activePrintWebView != null) {
                    try {
                        activePrintWebView.destroy();
                    } catch (Exception ignored) {
                        // Ignore cleanup error
                    }
                    activePrintWebView = null;
                }

                WebView webView = new WebView(activity);
                WebSettings settings = webView.getSettings();
                settings.setJavaScriptEnabled(false);
                settings.setAllowFileAccess(false);
                settings.setAllowContentAccess(false);
                settings.setLoadWithOverviewMode(true);
                settings.setUseWideViewPort(true);

                final AtomicBoolean printStarted = new AtomicBoolean(false);
                webView.setWebViewClient(new WebViewClient() {
                    @Override
                    public void onPageFinished(WebView view, String url) {
                        if (!printStarted.compareAndSet(false, true)) return;
                        mainHandler.postDelayed(() -> {
                            try {
                                if (activity.isFinishing() || activity.isDestroyed()) {
                                    call.reject("Activity closed before print preview opened");
                                    return;
                                }
                                PrintManager printManager = (PrintManager) activity.getSystemService(
                                    Context.PRINT_SERVICE
                                );
                                if (printManager == null) {
                                    call.reject("Android Print Service unavailable");
                                    return;
                                }

                                PrintDocumentAdapter adapter = view.createPrintDocumentAdapter(jobName);
                                PrintAttributes.Builder builder = new PrintAttributes.Builder();
                                if ("legal".equalsIgnoreCase(paperSize)) {
                                    builder.setMediaSize(PrintAttributes.MediaSize.NA_LEGAL);
                                } else {
                                    builder.setMediaSize(PrintAttributes.MediaSize.ISO_A4);
                                }
                                builder.setMinMargins(PrintAttributes.Margins.NO_MARGINS);
                                builder.setColorMode(PrintAttributes.COLOR_MODE_COLOR);

                                printManager.print(jobName, adapter, builder.build());

                                JSObject ret = new JSObject();
                                ret.put("printed", true);
                                call.resolve(ret);
                            } catch (Exception err) {
                                call.reject(
                                    err.getMessage() != null ? err.getMessage() : "Unable to start print job",
                                    err
                                );
                            }
                        }, 180L);
                    }
                });

                activePrintWebView = webView;
                webView.loadDataWithBaseURL("about:blank", html, "text/html", "UTF-8", null);
            } catch (Exception e) {
                call.reject(
                    e.getMessage() != null ? e.getMessage() : "Unable to initialize print preview",
                    e
                );
            }
        });
    }

    private void openOrShareUri(Context ctx, Uri uri, String mimeType, String filename) {
        Intent viewIntent = new Intent(Intent.ACTION_VIEW);
        viewIntent.setDataAndType(uri, mimeType);
        viewIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);

        try {
            ctx.startActivity(viewIntent);
            return;
        } catch (ActivityNotFoundException ignored) {
            // Fall through to Android Share Sheet when no direct viewer exists (e.g. HTML/CSV)
        } catch (Exception ignored) {
            // Fall through to Share Sheet
        }

        Intent sendIntent = new Intent(Intent.ACTION_SEND);
        sendIntent.setType(mimeType);
        sendIntent.putExtra(Intent.EXTRA_STREAM, uri);
        sendIntent.putExtra(Intent.EXTRA_SUBJECT, filename);
        sendIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);

        Intent chooser = Intent.createChooser(sendIntent, "Open or Share " + filename);
        chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        ctx.startActivity(chooser);
    }

    private String sanitizeFilename(String raw) {
        String base = (raw == null || raw.trim().isEmpty()) ? "ssg-document" : raw.trim();
        // Keep only the last path segment if any slashes appear
        int slash = Math.max(base.lastIndexOf('/'), base.lastIndexOf('\\'));
        if (slash >= 0) {
            base = base.substring(slash + 1);
        }
        base = base.replaceAll("[^a-zA-Z0-9._-]", "-");
        while (base.startsWith(".")) {
            base = base.substring(1);
        }
        if (base.isEmpty()) {
            base = "ssg-document";
        }
        if (base.length() > 100) {
            int dot = base.lastIndexOf('.');
            if (dot > 0 && dot > base.length() - 10) {
                String ext = base.substring(dot);
                base = base.substring(0, 100 - ext.length()) + ext;
            } else {
                base = base.substring(0, 100);
            }
        }
        return base;
    }

    private String sanitizeJobName(String raw) {
        String base = (raw == null || raw.trim().isEmpty()) ? "SSG Document" : raw.trim();
        base = base.replaceAll("[^a-zA-Z0-9._\\- ]", " ").trim();
        if (base.isEmpty()) {
            return "SSG Document";
        }
        return base.length() > 64 ? base.substring(0, 64) : base;
    }

    @Override
    protected void handleOnDestroy() {
        mainHandler.removeCallbacksAndMessages(null);
        if (activePrintWebView != null) {
            try {
                activePrintWebView.destroy();
            } catch (Exception ignored) {
                // Ignore destroy errors
            }
            activePrintWebView = null;
        }
        super.handleOnDestroy();
    }
}
