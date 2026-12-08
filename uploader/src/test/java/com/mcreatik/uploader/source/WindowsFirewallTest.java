package com.mcreatik.uploader.source;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class WindowsFirewallTest {

    @Test
    void oneRuleForTheCameraPortsOnEveryNetworkType() {
        String script = WindowsFirewall.command(2121).getLast();
        assertThat(script).contains("-Verb RunAs") // Windows asks for permission once
                .contains("name=" + WindowsFirewall.RULE)
                .contains("localport=2121-2124,50000-50100")
                .contains("profile=any");
        assertThat(WindowsFirewall.RULE).doesNotContain(" "); // no quoting needed through PowerShell and netsh
    }

    @Test
    void elsewhereNothingIsNeeded() {
        if (!WindowsHotspot.supported()) {
            assertThat(WindowsFirewall.allowed()).isTrue();
        }
    }
}
