package com.ssg.blinds;

import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioTrack;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginHandle;
import ee.forgr.capacitor.social.login.GoogleProvider;
import ee.forgr.capacitor.social.login.ModifiedMainActivityForSocialLoginPlugin;
import ee.forgr.capacitor.social.login.SocialLoginPlugin;

public class MainActivity extends BridgeActivity implements ModifiedMainActivityForSocialLoginPlugin {
    private static final long CHIME_DELAY_MS = 220L;
    private static final int SAMPLE_RATE = 44100;
    private static final double CHIME_DURATION_SEC = 0.95;

    private AudioTrack chimeTrack;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private boolean hasPlayedWelcomeChime = false;
    private boolean isDestroyedFlag = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(AppUpdatePlugin.class);
        registerPlugin(NativeFilesPlugin.class);
        super.onCreate(savedInstanceState);

        View contentView = findViewById(android.R.id.content);
        if (contentView != null) {
            contentView.setBackgroundColor(Color.parseColor("#0F172A"));
            ViewCompat.setOnApplyWindowInsetsListener(contentView, (v, windowInsets) -> {
                Insets systemBars = windowInsets.getInsets(
                    WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
                );
                v.setPadding(systemBars.left, systemBars.top, systemBars.right, systemBars.bottom);
                return WindowInsetsCompat.CONSUMED;
            });
            ViewCompat.requestApplyInsets(contentView);
        }

        // Play subtle ~1s SSG signature chime once per cold app launch (skip on rotation/recreate)
        if (savedInstanceState == null) {
            scheduleWelcomeChime();
        }
    }

    @Override
    public void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (
            requestCode >= GoogleProvider.REQUEST_AUTHORIZE_GOOGLE_MIN &&
            requestCode < GoogleProvider.REQUEST_AUTHORIZE_GOOGLE_MAX &&
            getBridge() != null
        ) {
            PluginHandle pluginHandle = getBridge().getPlugin("SocialLogin");
            if (pluginHandle != null) {
                Plugin plugin = pluginHandle.getInstance();
                if (plugin instanceof SocialLoginPlugin) {
                    ((SocialLoginPlugin) plugin).handleGoogleLoginIntent(requestCode, data);
                }
            }
        }
    }

    @Override
    public void IHaveModifiedTheMainActivityForTheUseWithSocialLoginPlugin() {}

    private void scheduleWelcomeChime() {
        try {
            AudioManager audioManager = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
            if (audioManager != null && audioManager.getRingerMode() != AudioManager.RINGER_MODE_NORMAL) {
                return;
            }
            if (hasPlayedWelcomeChime || isDestroyedFlag) {
                return;
            }
            hasPlayedWelcomeChime = true;
            mainHandler.postDelayed(() -> {
                if (!isDestroyedFlag) {
                    new Thread(this::playSsgChime, "ssg-welcome-chime").start();
                }
            }, CHIME_DELAY_MS);
        } catch (Exception ignored) {
            // Never block app launch if audio check fails
        }
    }

    private void playSsgChime() {
        try {
            int totalSamples = (int) (SAMPLE_RATE * CHIME_DURATION_SEC);
            short[] pcm = new short[totalSamples];

            // Warm 3-note rising SSG motif (D5 -> F#5 -> A5) with soft bell decay (~0.95s)
            double[] freqs = { 587.33, 739.99, 880.00 };
            double[] starts = { 0.00, 0.16, 0.32 };
            double[] decays = { 6.0, 5.5, 4.2 };

            for (int i = 0; i < totalSamples; i++) {
                double t = (double) i / SAMPLE_RATE;
                double sample = 0.0;
                for (int n = 0; n < freqs.length; n++) {
                    double dt = t - starts[n];
                    if (dt >= 0.0) {
                        double attack = Math.min(1.0, dt / 0.015);
                        double env = attack * Math.exp(-decays[n] * dt);
                        sample += env * (
                            0.78 * Math.sin(2.0 * Math.PI * freqs[n] * dt) +
                            0.22 * Math.sin(2.0 * Math.PI * (freqs[n] * 2.0) * dt)
                        );
                    }
                }
                // Gentle master tail fade over the last 80ms so there is no click
                if (t > CHIME_DURATION_SEC - 0.08) {
                    sample *= Math.max(0.0, (CHIME_DURATION_SEC - t) / 0.08);
                }
                double scaled = Math.max(-1.0, Math.min(1.0, sample * 0.22));
                pcm[i] = (short) (scaled * 32767.0);
            }

            if (isDestroyedFlag) return;

            AudioTrack track = new AudioTrack.Builder()
                .setAudioAttributes(
                    new AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_MEDIA)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                        .build()
                )
                .setAudioFormat(
                    new AudioFormat.Builder()
                        .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                        .setSampleRate(SAMPLE_RATE)
                        .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                        .build()
                )
                .setBufferSizeInBytes(pcm.length * 2)
                .setTransferMode(AudioTrack.MODE_STATIC)
                .build();

            synchronized (this) {
                if (isDestroyedFlag) {
                    track.release();
                    return;
                }
                chimeTrack = track;
            }

            track.write(pcm, 0, pcm.length);
            track.play();
        } catch (Exception ignored) {
            // Never block app launch if audio hardware is busy
        }
    }

    @Override
    public void onDestroy() {
        isDestroyedFlag = true;
        mainHandler.removeCallbacksAndMessages(null);
        synchronized (this) {
            if (chimeTrack != null) {
                try {
                    chimeTrack.stop();
                } catch (Exception ignored) {
                    // Ignore stop errors
                }
                try {
                    chimeTrack.release();
                } catch (Exception ignored) {
                    // Ignore release errors
                }
                chimeTrack = null;
            }
        }
        super.onDestroy();
    }
}
