package com.mcreatik.uploader.config;

import java.io.IOException;
import java.io.Reader;
import java.io.Writer;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Properties;

/**
 * "Camera Wi-Fi": the laptop makes its own Wi-Fi for the camera (Windows Mobile hotspot), so the camera always finds
 * the laptop at {@link #ADDRESS}. A phone hotspot hands the laptop a new address whenever it restarts, and the camera,
 * which can't follow, stops sending; on the laptop's own Wi-Fi that can't happen.
 *
 * <p>Everything here is made once per laptop and kept for good, also across events, so the camera is set up once:
 * the Wi-Fi name and password, and Camera 1's FTP user and password. Only cameras that know the Wi-Fi password can
 * reach the laptop at all, so a fixed camera login is safe here (on shared Wi-Fi each camera keeps its own random login until New camera login… replaces it).
 */
public record CameraWifi(boolean enabled, String ssid, String passphrase, String user, String password) {

    /** Windows Mobile hotspot always gives the laptop this address on its own Wi-Fi. */
    public static final String ADDRESS = "192.168.137.1";
    static final String FILE = "camera-wifi.properties";

    /** A new set of values (not switched on yet). Wi-Fi passwords need 8 characters or more. */
    public static CameraWifi fresh() {
        return new CameraWifi(false, "MK-Camera-" + Passwords.cameraFriendly(4).toUpperCase(),
                Passwords.cameraFriendly(10), "cam" + Passwords.cameraFriendly(4), Passwords.cameraFriendly(8));
    }

    /** What this laptop has saved, or a fresh, switched-off set. */
    public static CameraWifi load(Path dataDir) {
        Path file = dataDir.resolve(FILE);
        if (!Files.isRegularFile(file)) {
            return fresh();
        }
        Properties p = new Properties();
        try (Reader r = Files.newBufferedReader(file, StandardCharsets.UTF_8)) {
            p.load(r);
        } catch (IOException e) {
            return fresh();
        }
        CameraWifi defaults = fresh();
        String pass = p.getProperty("passphrase", defaults.passphrase());
        return new CameraWifi(Boolean.parseBoolean(p.getProperty("enabled", "false")),
                p.getProperty("ssid", defaults.ssid()), pass.length() >= 8 ? pass : defaults.passphrase(),
                p.getProperty("user", defaults.user()), p.getProperty("password", defaults.password()));
    }

    /** True once this laptop has Camera Wi-Fi settings (on or off): it was decided, so don't decide again. */
    public static boolean decided(Path dataDir) {
        return Files.isRegularFile(dataDir.resolve(FILE));
    }

    public void save(Path dataDir) throws IOException {
        Files.createDirectories(dataDir);
        Properties p = new Properties();
        p.setProperty("enabled", Boolean.toString(enabled));
        p.setProperty("ssid", ssid);
        p.setProperty("passphrase", passphrase);
        p.setProperty("user", user);
        p.setProperty("password", password);
        try (Writer w = Files.newBufferedWriter(dataDir.resolve(FILE), StandardCharsets.UTF_8)) {
            p.store(w, "Camera Wi-Fi made by this laptop: set up the camera once with these");
        }
    }

    public CameraWifi withEnabled(boolean on) {
        return new CameraWifi(on, ssid, passphrase, user, password);
    }

    /** Camera 1's FTP login while Camera Wi-Fi is on: the fixed one, so the camera never needs changing. */
    public UploaderConfig.Ftp applyTo(UploaderConfig.Ftp ftp) {
        if (!enabled) {
            return ftp;
        }
        return new UploaderConfig.Ftp(true, ftp.port(), user, password);
    }
}
