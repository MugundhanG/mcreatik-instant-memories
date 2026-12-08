package com.mcreatik.uploader;

import java.util.List;
import java.util.logging.Logger;

/**
 * Stops the laptop from going to sleep while the uploader runs: if it sleeps mid-event, the camera can't reach it and
 * uploads stop. Both helpers are tied to this process, so they end by themselves when the uploader quits:
 * <ul>
 *   <li>macOS: its own {@code caffeinate -w <pid>}.</li>
 *   <li>Windows: a hidden PowerShell that asks Windows to stay awake (SetThreadExecutionState, the call video players
 *   use) and waits for the uploader to exit. Closing the lid still follows the laptop's lid setting.</li>
 * </ul>
 * Never fails the start-up.
 */
final class KeepAwake {

    private static final Logger log = Logger.getLogger(KeepAwake.class.getName());

    /** ES_CONTINUOUS | ES_SYSTEM_REQUIRED: no idle sleep; the screen may still turn off, which is fine. */
    static final String WINDOWS_FLAGS = "0x80000001";

    private KeepAwake() {
    }

    static void start() {
        List<String> command = command(System.getProperty("os.name", ""), ProcessHandle.current().pid());
        if (command == null) {
            return;
        }
        try {
            new ProcessBuilder(command)
                    .redirectErrorStream(true)
                    .redirectOutput(ProcessBuilder.Redirect.DISCARD)
                    .start();
            log.info("Keeping this laptop awake while the uploader runs");
        } catch (Exception e) {
            log.warning("Could not keep the laptop awake (" + e.getMessage() + "); set it not to sleep in its settings");
        }
    }

    /** The helper for this system, or null where there is none. Package-private for tests. */
    static List<String> command(String osName, long pid) {
        String os = osName.toLowerCase();
        if (os.startsWith("mac")) {
            // -d display, -i idle, -m disk, -s system (on power); -w: stop when this process exits.
            return List.of("caffeinate", "-dims", "-w", Long.toString(pid));
        }
        if (os.startsWith("windows")) {
            String script = "$s='[DllImport(\"kernel32.dll\")] public static extern uint SetThreadExecutionState(uint f);';"
                    + "$k=Add-Type -MemberDefinition $s -Name Awake -Namespace McreatiK -PassThru;"
                    + "[void]$k::SetThreadExecutionState(" + WINDOWS_FLAGS + ");"
                    + "Wait-Process -Id " + pid + " -ErrorAction SilentlyContinue";
            return List.of("powershell.exe", "-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden",
                    "-ExecutionPolicy", "Bypass", "-Command", script);
        }
        return null;
    }
}
