package com.mcreatik.uploader.ui.components;

import java.awt.Toolkit;
import java.awt.Window;
import java.util.logging.Logger;

import javax.sound.sampled.AudioFormat;
import javax.sound.sampled.AudioSystem;
import javax.sound.sampled.SourceDataLine;

/**
 * Gets the photographer's attention when the camera can't reach the laptop: brings the window to the front and plays
 * three short loud beeps, again every {@link #REPEAT_MS} while the problem lasts. A busy photographer won't read a
 * small grey line, but will hear this.
 */
public final class Alarm {

    private static final Logger log = Logger.getLogger(Alarm.class.getName());
    static final long REPEAT_MS = 45_000;

    private boolean active;
    private long lastRang;

    /** Called every refresh with whether something is wrong; rings on the change and then every REPEAT_MS. */
    public void update(boolean wrong, Window window, long nowMs) {
        if (!wrong) {
            active = false;
            return;
        }
        if (!active || nowMs - lastRang >= REPEAT_MS) {
            boolean first = !active;
            active = true;
            lastRang = nowMs;
            if (first && window != null) {
                window.toFront();
                window.requestFocus();
            }
            ring();
        }
    }

    /** Three 880 Hz beeps on a background thread; the system beep if no sound device can play. */
    static void ring() {
        Thread.ofVirtual().name("alarm").start(() -> {
            try {
                float rate = 22_050f;
                byte[] beep = tone(rate, 880, 180);
                byte[] gap = new byte[(int) (rate * 0.12)];
                AudioFormat format = new AudioFormat(rate, 8, 1, true, false);
                try (SourceDataLine line = AudioSystem.getSourceDataLine(format)) {
                    line.open(format);
                    line.start();
                    for (int i = 0; i < 3; i++) {
                        line.write(beep, 0, beep.length);
                        line.write(gap, 0, gap.length);
                    }
                    line.drain();
                }
            } catch (Exception | LinkageError e) {
                log.fine("No sound device (" + e + "): system beep");
                Toolkit.getDefaultToolkit().beep();
            }
        });
    }

    /** A sine tone with short fades, so it doesn't click. */
    static byte[] tone(float rate, int hz, int ms) {
        int n = (int) (rate * ms / 1000);
        int fade = (int) (rate * 0.01);
        byte[] out = new byte[n];
        for (int i = 0; i < n; i++) {
            double env = Math.min(1.0, Math.min(i, n - 1 - i) / (double) fade);
            out[i] = (byte) (Math.sin(2 * Math.PI * hz * i / rate) * 110 * env);
        }
        return out;
    }
}
