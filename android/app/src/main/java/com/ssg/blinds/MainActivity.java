package com.ssg.blinds;

import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.tts.TextToSpeech;
import com.getcapacitor.BridgeActivity;
import java.util.Locale;

public class MainActivity extends BridgeActivity {
    private static final String WELCOME_PHRASE = "S S G Window Blinds. Satisfies your taste.";
    private static final long SPEAK_DELAY_MS = 650L;

    private TextToSpeech welcomeTts;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private boolean hasSpokenWelcome = false;
    private boolean isDestroyedFlag = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // Speak welcome greeting once per cold app launch (skip on rotation/recreate)
        if (savedInstanceState == null) {
            initWelcomeVoice();
        }
    }

    private void initWelcomeVoice() {
        try {
            AudioManager audioManager = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
            if (audioManager != null && audioManager.getRingerMode() != AudioManager.RINGER_MODE_NORMAL) {
                return;
            }

            welcomeTts = new TextToSpeech(getApplicationContext(), status -> {
                if (isDestroyedFlag || status != TextToSpeech.SUCCESS || welcomeTts == null || hasSpokenWelcome) {
                    return;
                }
                try {
                    Locale indiaLocale = Locale.forLanguageTag("en-IN");
                    int langResult = welcomeTts.setLanguage(indiaLocale);
                    if (langResult == TextToSpeech.LANG_MISSING_DATA || langResult == TextToSpeech.LANG_NOT_SUPPORTED) {
                        welcomeTts.setLanguage(Locale.US);
                    }

                    welcomeTts.setAudioAttributes(
                        new AudioAttributes.Builder()
                            .setUsage(AudioAttributes.USAGE_MEDIA)
                            .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                            .build()
                    );
                    welcomeTts.setPitch(1.0f);
                    welcomeTts.setSpeechRate(0.92f);

                    hasSpokenWelcome = true;
                    mainHandler.postDelayed(() -> {
                        if (!isDestroyedFlag && welcomeTts != null) {
                            welcomeTts.speak(WELCOME_PHRASE, TextToSpeech.QUEUE_FLUSH, null, "ssg-welcome");
                        }
                    }, SPEAK_DELAY_MS);
                } catch (Exception ignored) {
                    // Never block app launch if device TTS configuration fails
                }
            });
        } catch (Exception ignored) {
            // Never block app launch if device lacks a TTS engine
        }
    }

    @Override
    public void onDestroy() {
        isDestroyedFlag = true;
        mainHandler.removeCallbacksAndMessages(null);
        if (welcomeTts != null) {
            try {
                welcomeTts.stop();
                welcomeTts.shutdown();
            } catch (Exception ignored) {
                // Ignore cleanup errors
            }
            welcomeTts = null;
        }
        super.onDestroy();
    }
}
