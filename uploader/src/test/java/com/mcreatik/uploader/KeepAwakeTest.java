package com.mcreatik.uploader;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class KeepAwakeTest {

    @Test
    void macUsesCaffeinateTiedToTheUploader() {
        assertThat(KeepAwake.command("Mac OS X", 4321)).containsExactly("caffeinate", "-dims", "-w", "4321");
    }

    @Test
    void windowsAsksToStayAwakeUntilTheUploaderExits() {
        var cmd = KeepAwake.command("Windows 11", 4321);
        assertThat(cmd).startsWith("powershell.exe").contains("-WindowStyle", "Hidden");
        String script = cmd.getLast();
        assertThat(script).contains("SetThreadExecutionState(" + KeepAwake.WINDOWS_FLAGS + ")")
                .contains("Wait-Process -Id 4321");
    }

    @Test
    void otherSystemsAreLeftAlone() {
        assertThat(KeepAwake.command("Linux", 1)).isNull();
    }
}
