package com.mcreatik.uploader.config;

import static org.assertj.core.api.Assertions.assertThat;

import java.nio.file.Path;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class CameraWifiTest {

    @TempDir
    Path dir;

    @Test
    void madeOnceAndKeptForGood() throws Exception {
        CameraWifi first = CameraWifi.load(dir);
        assertThat(first.enabled()).isFalse();
        assertThat(first.ssid()).startsWith("MK-Camera-");
        assertThat(first.passphrase()).hasSizeGreaterThanOrEqualTo(8); // WPA2 needs 8 or more
        first.withEnabled(true).save(dir);
        CameraWifi again = CameraWifi.load(dir);
        assertThat(again).isEqualTo(first.withEnabled(true));
        // Off and on again: still the same name, password and camera login, so the camera needs nothing new.
        again.withEnabled(false).save(dir);
        assertThat(CameraWifi.load(dir).withEnabled(true)).isEqualTo(again);
    }

    @Test
    void whileOnTheCameraLoginIsFixedAndThePortKept() {
        CameraWifi wifi = CameraWifi.fresh().withEnabled(true);
        UploaderConfig.Ftp perEvent = new UploaderConfig.Ftp(true, 2122, "camAB12", "zz99yy88");
        UploaderConfig.Ftp fixed = wifi.applyTo(perEvent);
        assertThat(fixed.port()).isEqualTo(2122);
        assertThat(fixed.username()).isEqualTo(wifi.user());
        assertThat(fixed.password()).isEqualTo(wifi.password());
        assertThat(wifi.withEnabled(false).applyTo(perEvent)).isEqualTo(perEvent);
    }

    @Test
    void decidedOnlyOnceSaved() throws Exception {
        assertThat(CameraWifi.decided(dir)).isFalse();
        CameraWifi.fresh().save(dir); // switched off is a decision too: an update never turns it on by itself
        assertThat(CameraWifi.decided(dir)).isTrue();
    }
}
