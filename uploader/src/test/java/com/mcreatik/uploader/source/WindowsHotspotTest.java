package com.mcreatik.uploader.source;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class WindowsHotspotTest {

    @Test
    void readsWindowsAnswers() {
        assertThat(WindowsHotspot.parse("STATE=On\r\n").state()).isEqualTo(WindowsHotspot.State.ON);
        assertThat(WindowsHotspot.parse("STATE=Off").state()).isEqualTo(WindowsHotspot.State.OFF);
        assertThat(WindowsHotspot.parse("STATE=NoSource").state()).isEqualTo(WindowsHotspot.State.NO_SOURCE);
        var failed = WindowsHotspot.parse("STATE=Error\nMESSAGE=WiFiDeviceOff The Wi-Fi is off");
        assertThat(failed.state()).isEqualTo(WindowsHotspot.State.ERROR);
        assertThat(failed.message()).isEqualTo("WiFiDeviceOff The Wi-Fi is off");
        assertThat(WindowsHotspot.parse("").message()).isEqualTo("No answer from Windows");
    }

    @Test
    void theNameAndPasswordNeverBecomeScriptText() {
        // They are passed as environment variables, so quotes or $ in them can't change what runs.
        assertThat(WindowsHotspot.SCRIPT).contains("$env:MK_SSID").contains("$env:MK_PASS");
        assertThat(WindowsHotspot.command()).last().isEqualTo(WindowsHotspot.SCRIPT);
        assertThat(WindowsHotspot.SCRIPT).contains("TwoPointFourGigahertz").contains("DisableNoConnectionsTimeout")
                .contains("GetConnectionProfiles()"); // shares a network without internet too
    }

    @Test
    void elsewhereItSaysWhatItNeeds() {
        if (!WindowsHotspot.supported()) {
            assertThat(WindowsHotspot.ensureOn("x", "12345678").state()).isEqualTo(WindowsHotspot.State.UNSUPPORTED);
        }
    }
}
