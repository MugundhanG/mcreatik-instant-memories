package com.mcreatik.uploader.update;

import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.time.Duration;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.logging.Level;
import java.util.logging.Logger;

import tools.jackson.databind.json.JsonMapper;

/**
 * "Update now": finds a newer uploader on GitHub (when the app opens, then once a day), downloads this computer's
 * installer and installs it. Nothing installs without a click, and the window only offers it once every photo has
 * arrived, so an event is never interrupted. Windows: the installer replaces the app in place (per-user, no admin) and
 * the app opens again. Mac: the disk image opens and the studio drags the app into Applications.
 */
public final class Updates {

    private static final Logger log = Logger.getLogger(Updates.class.getName());
    public static final String LATEST = "https://api.github.com/repos/MugundhanG/mcreatik-instant-memories/releases/latest";

    public enum State { NOT_INSTALLED, IDLE, CHECKING, UP_TO_DATE, AVAILABLE, DOWNLOADING, INSTALLING, FAILED }

    /** What the window shows: {@code available} is set from AVAILABLE on; {@code percent} while downloading. */
    public record Status(State state, String current, Release.Asset available, String availableVersion, int percent,
                         String message) {
        public boolean updateReady() {
            return available != null && (state == State.AVAILABLE || state == State.FAILED);
        }
    }

    private static volatile Updates instance;

    private final String current;
    private final boolean installed;
    private final String latestUrl;
    private final String osName;
    private final String osArch;
    private final Path downloads;
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10))
            .followRedirects(HttpClient.Redirect.NORMAL).build();
    private volatile Status status;

    Updates(String current, boolean installed, String latestUrl, String osName, String osArch, Path downloads) {
        this.current = current;
        this.installed = installed;
        this.latestUrl = latestUrl;
        this.osName = osName;
        this.osArch = osArch;
        this.downloads = downloads;
        this.status = new Status(installed ? State.IDLE : State.NOT_INSTALLED, current, null, null, 0,
                installed ? null : "Updates work in the installed app.");
    }

    /** The app's updater. Only an app installed from an installer updates itself (a developer run never does). */
    public static Updates get() {
        if (instance == null) {
            synchronized (Updates.class) {
                if (instance == null) {
                    String v = System.getProperty("jpackage.app-version");
                    instance = new Updates(v == null ? "0" : v, v != null, LATEST, System.getProperty("os.name", ""),
                            System.getProperty("os.arch", ""), Path.of(System.getProperty("java.io.tmpdir"), "mcreatik-uploader-updates"));
                }
            }
        }
        return instance;
    }

    public Status status() {
        return status;
    }

    /** Checks 20 s after the app opens, then once a day, in the background. */
    public void startDailyChecks() {
        if (!installed) {
            return;
        }
        ScheduledExecutorService timer = Executors.newSingleThreadScheduledExecutor(r -> {
            Thread t = new Thread(r, "update-check");
            t.setDaemon(true);
            return t;
        });
        timer.scheduleWithFixedDelay(this::check, 20, TimeUnit.DAYS.toSeconds(1), TimeUnit.SECONDS);
    }

    /** Asks GitHub for the newest release. Safe to call from any thread; a failure only shows a message. */
    public synchronized Status check() {
        if (!installed || status.state() == State.DOWNLOADING || status.state() == State.INSTALLING) {
            return status;
        }
        status = new Status(State.CHECKING, current, null, null, 0, "Checking for updates…");
        try {
            HttpResponse<String> res = http.send(HttpRequest.newBuilder(URI.create(latestUrl)).timeout(Duration.ofSeconds(20))
                    .header("Accept", "application/vnd.github+json").header("User-Agent", "McreatiK-Uploader/" + current)
                    .GET().build(), HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            if (res.statusCode() != 200) {
                throw new IOException("GitHub answered " + res.statusCode());
            }
            Optional<Release.Asset> update = Release.parse(JsonMapper.builder().build().readTree(res.body()))
                    .flatMap(r -> r.updateFor(current, osName, osArch).map(a -> {
                        status = new Status(State.AVAILABLE, current, a, r.version(), 0, "Version " + r.version() + " is ready.");
                        return a;
                    }));
            if (update.isEmpty()) {
                status = new Status(State.UP_TO_DATE, current, null, null, 0, "You have the latest version.");
            }
        } catch (Exception e) {
            log.log(Level.INFO, "Update check failed", e);
            status = new Status(State.IDLE, current, null, null, 0, "Couldn't check for updates. Check the internet and try again.");
        }
        return status;
    }

    /**
     * Downloads the installer (checking its size) and starts it. On Windows the app then exits: the installer replaces
     * it and opens it again. Call from a background thread, and only when no photos are waiting.
     */
    public synchronized void install(long ownPid, String appExe) throws IOException, InterruptedException {
        Status s = status;
        if (!s.updateReady()) {
            throw new IllegalStateException("No update to install");
        }
        Release.Asset asset = s.available();
        status = new Status(State.DOWNLOADING, current, asset, s.availableVersion(), 0, "Downloading version " + s.availableVersion() + "…");
        Path file;
        try {
            file = download(asset, s.availableVersion());
        } catch (IOException | RuntimeException e) {
            status = new Status(State.FAILED, current, asset, s.availableVersion(), 0,
                    "The download didn't finish. Check the internet and try again.");
            throw e;
        }
        status = new Status(State.INSTALLING, current, asset, s.availableVersion(), 100, "Installing version " + s.availableVersion() + "…");
        if (asset.name().endsWith(".msi")) {
            if (appExe == null) {
                throw new IllegalStateException("Updates work in the installed app.");
            }
            Path script = file.resolveSibling("install-update.cmd");
            Files.writeString(script, windowsScript(ownPid, file, appExe), StandardCharsets.UTF_8);
            new ProcessBuilder("cmd", "/c", "start", "\"\"", "/min", script.toString()).start();
        } else {
            new ProcessBuilder("open", file.toString()).start(); // the studio drags the app into Applications
        }
    }

    Path download(Release.Asset asset, String version) throws IOException, InterruptedException {
        Files.createDirectories(downloads);
        Path target = downloads.resolve(asset.name());
        Path part = downloads.resolve(asset.name() + ".part");
        HttpResponse<InputStream> res = http.send(HttpRequest.newBuilder(URI.create(asset.url()))
                .header("User-Agent", "McreatiK-Uploader/" + current).GET().build(), HttpResponse.BodyHandlers.ofInputStream());
        if (res.statusCode() != 200) {
            res.body().close();
            throw new IOException("Download answered " + res.statusCode());
        }
        try (InputStream in = res.body(); var out = Files.newOutputStream(part)) {
            byte[] buf = new byte[64 * 1024];
            long done = 0;
            for (int n; (n = in.read(buf)) > 0; ) {
                out.write(buf, 0, n);
                done += n;
                int pct = (int) Math.min(99, done * 100 / Math.max(1, asset.size()));
                status = new Status(State.DOWNLOADING, current, asset, version, pct, "Downloading version " + version + "… " + pct + "%");
            }
        }
        long got = Files.size(part);
        if (got != asset.size()) {
            Files.deleteIfExists(part);
            throw new IOException("The download is incomplete (" + got + " of " + asset.size() + " bytes)");
        }
        Files.move(part, target, StandardCopyOption.REPLACE_EXISTING);
        return target;
    }

    /**
     * Waits for this app to close (so its files can be replaced), installs the new version over it without questions
     * (per-user, so no admin password), then opens the app again.
     */
    static String windowsScript(long pid, Path msi, String appExe) {
        return String.join("\r\n", List.of(
                "@echo off",
                ":wait",
                "tasklist /FI \"PID eq " + pid + "\" 2>NUL | find \"" + pid + "\" >NUL && (timeout /t 1 /nobreak >NUL & goto wait)",
                "msiexec /i \"" + msi + "\" /passive /norestart",
                "start \"\" \"" + appExe + "\"",
                ""));
    }
}
