package com.mcreatik.uploader.source;

import java.time.Instant;
import java.util.function.Supplier;
import java.util.logging.Logger;

import com.mcreatik.uploader.config.CameraWifi;

/**
 * Keeps Camera Wi-Fi up for the whole event: checks every minute and turns the laptop's hotspot on again if Windows
 * switched it off (a lost internet connection, sleep, someone pressing the button). Its address never changes, so the
 * camera reconnects by itself, with nothing to type.
 */
public final class HotspotKeeper {

    private static final Logger log = Logger.getLogger(HotspotKeeper.class.getName());
    static final long CHECK_MS = 60_000;

    private final CameraWifi wifi;
    private final Supplier<WindowsHotspot.Result> check;
    private volatile WindowsHotspot.Result last = new WindowsHotspot.Result(WindowsHotspot.State.OFF, "Starting…");
    private volatile Instant lastCheck;
    private volatile boolean running;

    public HotspotKeeper(CameraWifi wifi) {
        this(wifi, () -> WindowsHotspot.ensureOn(wifi.ssid(), wifi.passphrase()));
    }

    HotspotKeeper(CameraWifi wifi, Supplier<WindowsHotspot.Result> check) {
        this.wifi = wifi;
        this.check = check;
    }

    public void start() {
        running = true;
        Thread.ofPlatform().daemon(true).name("camera-wifi").start(() -> {
            while (running) {
                checkNow();
                try {
                    Thread.sleep(last.state() == WindowsHotspot.State.ON ? CHECK_MS : CHECK_MS / 4);
                } catch (InterruptedException e) {
                    return;
                }
            }
        });
    }

    /** One check-and-start. Package-private for tests. */
    void checkNow() {
        WindowsHotspot.Result before = last;
        WindowsHotspot.Result now = check.get();
        last = now;
        lastCheck = Instant.now();
        if (before.state() != now.state()) {
            log.info("Camera Wi-Fi " + wifi.ssid() + ": " + now.state() + (now.message() == null ? "" : " (" + now.message() + ")"));
        }
    }

    public void stop() {
        running = false;
    }

    public CameraWifi wifi() {
        return wifi;
    }

    public WindowsHotspot.Result last() {
        return last;
    }

    public Instant lastCheck() {
        return lastCheck;
    }
}
