package com.mcreatik.uploader.source;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.util.List;

import org.junit.jupiter.api.Test;

/** A phone hotspot or router gives the laptop a new address: the camera keeps sending to the old one. */
class CameraAddressTest {

    private static final Instant NOW = Instant.parse("2026-12-08T13:40:00Z");

    private static FtpPhotoSource.Status status(List<String> addresses, String cameraUsed, int sessions, Instant lastFile,
                                                Instant refusedAt) {
        return new FtpPhotoSource.Status(true, 2121, "cam48f2", "secret12", addresses, 180, lastFile, "192.168.1.20",
                null, sessions, refusedAt == null ? 0 : 1, refusedAt, refusedAt == null ? null : "192.168.1.21", cameraUsed);
    }

    @Test
    void aChangedAddressIsNamedWithTheNewOne() {
        var s = status(List.of("192.168.1.12"), "192.168.1.7", 0, NOW.minusSeconds(2400), null);
        assertThat(s.movedFrom(NOW)).isEqualTo("192.168.1.7");
        assertThat(s.problem(NOW)).contains("192.168.1.7").contains("192.168.1.12").contains("Type the new Server");
        assertThat(s.cameraState(NOW).problem()).isEqualTo(s.problem(NOW));
    }

    @Test
    void theSameAddressIsFine() {
        var s = status(List.of("192.168.1.7", "10.0.0.4"), "192.168.1.7", 0, NOW.minusSeconds(2400), null);
        assertThat(s.movedFrom(NOW)).isNull();
        assertThat(s.problem(NOW)).isNull();
    }

    @Test
    void aConnectedCameraIsFineEvenOnAnotherAddress() {
        // e.g. it reconnected through a second network card
        var s = status(List.of("192.168.1.12"), "192.168.1.7", 1, NOW.minusSeconds(2400), null);
        assertThat(s.movedFrom(NOW)).isNull();
    }

    @Test
    void noWifiAtAllIsNotCalledAnAddressChange() {
        var s = status(List.of(), "192.168.1.7", 0, NOW.minusSeconds(2400), null);
        assertThat(s.movedFrom(NOW)).isNull();
    }

    @Test
    void aCameraNeverSeenIsNotAnAddressChange() {
        var s = status(List.of("192.168.1.12"), null, 0, null, null);
        assertThat(s.movedFrom(NOW)).isNull();
        assertThat(s.problem(NOW)).isNull();
    }

    @Test
    void aRefusedCameraIsReported() {
        var s = status(List.of("192.168.1.7"), "192.168.1.7", 0, null, NOW.minusSeconds(60));
        assertThat(s.recentlyRefused(NOW)).isTrue();
        assertThat(s.problem(NOW)).contains("old User or Password");
        assertThat(status(List.of("192.168.1.7"), null, 0, null, NOW.minusSeconds(900)).recentlyRefused(NOW)).isFalse();
    }
}
