package com.mcreatik.uploader.source;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import java.util.logging.Logger;

/**
 * Turns on Windows' "Mobile hotspot" with our Wi-Fi name and password, through the same Windows API the Settings
 * page uses (NetworkOperatorTetheringManager), from a hidden Windows PowerShell. The hotspot shares the laptop's
 * current internet (phone hotspot, venue Wi-Fi or cable). It asks for 2.4 GHz, which every camera can join, and turns
 * off Windows' "switch off when nothing is connected" timeout, so it stays up between shots.
 *
 * <p>The name and password go in as environment variables, never as script text, so no character in them can change
 * what the script does.
 */
public final class WindowsHotspot {

    private static final Logger log = Logger.getLogger(WindowsHotspot.class.getName());

    /** On: the hotspot runs. NoSource: Windows has no connection to share (join a Wi-Fi or hotspot first). */
    public enum State { ON, OFF, NO_SOURCE, UNSUPPORTED, ERROR }

    /** The outcome of one check-and-start. {@code message}: Windows' own words when it failed. */
    public record Result(State state, String message) {
    }

    static final String SCRIPT = String.join("\n",
            "$ErrorActionPreference = 'Stop'",
            "try {",
            "  Add-Type -AssemblyName System.Runtime.WindowsRuntime",
            "  $ext = [System.WindowsRuntimeSystemExtensions].GetMethods()",
            "  $asOp = $ext | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' } | Select-Object -First 1",
            "  $asAct = $ext | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction' } | Select-Object -First 1",
            "  function Await($op, [Type]$type) { $t = $asOp.MakeGenericMethod($type).Invoke($null, @($op)); [void]$t.Wait(-1); $t.Result }",
            "  function AwaitAction($op) { $t = $asAct.Invoke($null, @($op)); [void]$t.Wait(-1) }",
            "  $null = [Windows.Networking.Connectivity.NetworkInformation, Windows.Networking.Connectivity, ContentType = WindowsRuntime]",
            "  $null = [Windows.Networking.NetworkOperators.NetworkOperatorTetheringManager, Windows.Networking.NetworkOperators, ContentType = WindowsRuntime]",
            "  $source = [Windows.Networking.Connectivity.NetworkInformation]::GetInternetConnectionProfile()",
            "  if ($source -eq $null) {",
            "    # No internet right now (the phone hotspot restarts): share any network the laptop is still on, so the",
            "    # camera keeps its Wi-Fi and its address; photos wait on the laptop until the internet is back.",
            "    $source = [Windows.Networking.Connectivity.NetworkInformation]::GetConnectionProfiles() | Where-Object { $_.GetNetworkConnectivityLevel() -ne 'None' } | Select-Object -First 1",
            "  }",
            "  if ($source -eq $null) { 'STATE=NoSource'; exit 0 }",
            "  $tm = [Windows.Networking.NetworkOperators.NetworkOperatorTetheringManager]::CreateFromConnectionProfile($source)",
            "  try { [Windows.Networking.NetworkOperators.NetworkOperatorTetheringManager]::DisableNoConnectionsTimeout() } catch { }",
            "  $cfg = $tm.GetCurrentAccessPointConfiguration()",
            "  $changed = $false",
            "  if ($cfg.Ssid -ne $env:MK_SSID) { $cfg.Ssid = $env:MK_SSID; $changed = $true }",
            "  if ($cfg.Passphrase -ne $env:MK_PASS) { $cfg.Passphrase = $env:MK_PASS; $changed = $true }",
            "  try { if ($cfg.Band -ne 'TwoPointFourGigahertz' -and $cfg.IsBandSupported('TwoPointFourGigahertz')) { $cfg.Band = 'TwoPointFourGigahertz'; $changed = $true } } catch { }",
            "  if ($changed) { AwaitAction ($tm.ConfigureAccessPointAsync($cfg)) }",
            "  if ($tm.TetheringOperationalState -ne 'On') {",
            "    $r = Await ($tm.StartTetheringAsync()) ([Windows.Networking.NetworkOperators.NetworkOperatorTetheringOperationResult])",
            "    if ($r.Status -ne 'Success') { 'STATE=Error'; 'MESSAGE=' + $r.Status + ' ' + $r.AdditionalErrorMessage; exit 0 }",
            "  }",
            "  'STATE=' + $tm.TetheringOperationalState",
            "} catch { 'STATE=Error'; 'MESSAGE=' + $_.Exception.Message }");

    private WindowsHotspot() {
    }

    public static boolean supported() {
        return System.getProperty("os.name", "").toLowerCase().startsWith("windows");
    }

    /** Makes sure the hotspot runs with this name and password; turns it on when it is off. Takes a few seconds. */
    public static Result ensureOn(String ssid, String passphrase) {
        if (!supported()) {
            return new Result(State.UNSUPPORTED, "Camera Wi-Fi from the laptop needs Windows 10 or 11");
        }
        try {
            ProcessBuilder pb = new ProcessBuilder(command()).redirectErrorStream(true);
            Map<String, String> env = pb.environment();
            env.put("MK_SSID", ssid);
            env.put("MK_PASS", passphrase);
            Process p = pb.start();
            p.getOutputStream().close();
            if (!p.waitFor(60, TimeUnit.SECONDS)) {
                p.destroyForcibly();
                return new Result(State.ERROR, "Windows didn't answer within a minute");
            }
            return parse(new String(p.getInputStream().readAllBytes(), StandardCharsets.UTF_8));
        } catch (IOException e) {
            return new Result(State.ERROR, e.getMessage());
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return new Result(State.ERROR, "Interrupted");
        }
    }

    /** Windows PowerShell 5.1 (built into Windows), which can call the Windows Runtime API. */
    static List<String> command() {
        return List.of("powershell.exe", "-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden",
                "-ExecutionPolicy", "Bypass", "-Command", SCRIPT);
    }

    /** Reads the script's STATE= and MESSAGE= lines. Package-private for tests. */
    static Result parse(String output) {
        State state = State.ERROR;
        String message = null;
        for (String raw : output.split("\\R")) {
            String line = raw.strip();
            if (line.startsWith("STATE=")) {
                state = switch (line.substring(6).toLowerCase()) {
                    case "on" -> State.ON;
                    case "off", "intransition" -> State.OFF;
                    case "nosource" -> State.NO_SOURCE;
                    case "unknown" -> State.OFF;
                    default -> State.ERROR;
                };
            } else if (line.startsWith("MESSAGE=")) {
                message = line.substring(8).strip();
            }
        }
        if (state == State.ERROR && message == null) {
            message = output.isBlank() ? "No answer from Windows" : output.strip();
            log.warning("Camera Wi-Fi: unexpected answer from Windows: " + message);
        }
        return new Result(state, message);
    }
}
