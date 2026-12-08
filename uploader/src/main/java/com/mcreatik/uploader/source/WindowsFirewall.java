package com.mcreatik.uploader.source;

import java.util.List;
import java.util.concurrent.TimeUnit;
import java.util.logging.Logger;

/**
 * Lets cameras through the Windows firewall. Windows asks only once, the first time the uploader listens, and only
 * for the network the laptop is on then; a phone hotspot or the laptop's own Camera Wi-Fi often counts as "Public",
 * so a camera can be blocked although everything looks right. This adds one rule for the camera ports on every network
 * type, with one Windows "allow changes?" prompt (the uploader itself is installed without admin rights).
 */
public final class WindowsFirewall {

    private static final Logger log = Logger.getLogger(WindowsFirewall.class.getName());
    /** No spaces: it travels through PowerShell and netsh without any quoting. */
    static final String RULE = "McreatiK-Instant-Memories-cameras";
    /** Camera FTP ports (up to four cameras from the first one) and the passive data ports FtpPhotoSource uses. */
    static String ports(int firstFtpPort) {
        return firstFtpPort + "-" + (firstFtpPort + 3) + ",50000-50100";
    }

    private WindowsFirewall() {
    }

    /** True when our rule is there (reading the rules needs no admin rights). False also when unsure. */
    public static boolean allowed() {
        if (!WindowsHotspot.supported()) {
            return true;
        }
        try {
            Process p = new ProcessBuilder("netsh", "advfirewall", "firewall", "show", "rule", "name=" + RULE)
                    .redirectErrorStream(true).redirectOutput(ProcessBuilder.Redirect.DISCARD).start();
            return p.waitFor(20, TimeUnit.SECONDS) && p.exitValue() == 0;
        } catch (Exception e) {
            return false;
        }
    }

    /** Adds the rule; Windows shows its "allow this app to make changes?" prompt. Returns whether the rule is there. */
    public static boolean allow(int firstFtpPort) {
        if (!WindowsHotspot.supported()) {
            return true;
        }
        try {
            Process p = new ProcessBuilder(command(firstFtpPort)).redirectErrorStream(true)
                    .redirectOutput(ProcessBuilder.Redirect.DISCARD).start();
            if (!p.waitFor(120, TimeUnit.SECONDS)) {
                p.destroyForcibly();
            }
        } catch (Exception e) {
            log.warning("Could not add the firewall rule: " + e.getMessage());
        }
        boolean ok = allowed();
        log.info(ok ? "Cameras are allowed through the Windows firewall" : "Firewall rule not added (declined?)");
        return ok;
    }

    /** One elevated netsh call, started through PowerShell so Windows asks for permission. Package-private for tests. */
    static List<String> command(int firstFtpPort) {
        String args = "advfirewall firewall add rule name=" + RULE + " dir=in action=allow protocol=TCP"
                + " localport=" + ports(firstFtpPort) + " profile=any";
        return List.of("powershell.exe", "-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command",
                "Start-Process -FilePath netsh.exe -Verb RunAs -Wait -WindowStyle Hidden -ArgumentList '" + args + "'");
    }
}
