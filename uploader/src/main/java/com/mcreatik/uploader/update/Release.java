package com.mcreatik.uploader.update;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Optional;

import tools.jackson.databind.JsonNode;

/**
 * The newest uploader release on GitHub ({@code releases/latest}): its version and installers. Pure functions, so
 * what counts as "newer" and which installer this computer gets are tested without a network.
 */
public record Release(String version, List<Asset> assets) {

    /** Releases are tagged {@code uploader-v1.0.25}. */
    public static final String TAG_PREFIX = "uploader-v";

    /** Installers are only ever downloaded from this repository's releases. */
    public static final String DOWNLOAD_PREFIX = "https://github.com/MugundhanG/mcreatik-instant-memories/releases/download/";

    public record Asset(String name, String url, long size) {
    }

    /** Reads GitHub's release JSON; empty when it is not an uploader release. */
    public static Optional<Release> parse(JsonNode json) {
        String tag = json.path("tag_name").asString("");
        if (!tag.startsWith(TAG_PREFIX) || json.path("draft").asBoolean(false) || json.path("prerelease").asBoolean(false)) {
            return Optional.empty();
        }
        List<Asset> assets = new ArrayList<>();
        for (JsonNode a : json.path("assets")) {
            String url = a.path("browser_download_url").asString("");
            if (url.startsWith(DOWNLOAD_PREFIX)) {
                assets.add(new Asset(a.path("name").asString(""), url, a.path("size").asLong(0)));
            }
        }
        return Optional.of(new Release(tag.substring(TAG_PREFIX.length()), List.copyOf(assets)));
    }

    /** Compares dotted versions as numbers ("1.0.10" is newer than "1.0.9"); missing parts count as 0. */
    public static int compare(String a, String b) {
        String[] x = a.split("\\.");
        String[] y = b.split("\\.");
        for (int i = 0; i < Math.max(x.length, y.length); i++) {
            int d = Integer.compare(part(x, i), part(y, i));
            if (d != 0) {
                return d;
            }
        }
        return 0;
    }

    private static int part(String[] parts, int i) {
        if (i >= parts.length) {
            return 0;
        }
        try {
            return Integer.parseInt(parts[i].replaceAll("[^0-9].*$", ""));
        } catch (NumberFormatException e) {
            return 0;
        }
    }

    /** The installer for this computer, as the "Uploader installers" workflow names them. */
    public static Optional<String> installerName(String osName, String osArch) {
        String os = osName.toLowerCase(Locale.ROOT);
        String arch = osArch.toLowerCase(Locale.ROOT);
        if (os.contains("win")) {
            return Optional.of("McreatiK-Instant-Memories-Uploader-Windows.msi");
        }
        if (os.contains("mac")) {
            return Optional.of(arch.contains("aarch64") || arch.contains("arm")
                    ? "McreatiK-Instant-Memories-Uploader-Mac-AppleSilicon.dmg"
                    : "McreatiK-Instant-Memories-Uploader-Mac-Intel.dmg");
        }
        return Optional.empty(); // Linux: no installer is published
    }

    /** This release's installer for this computer, only when it is newer than the running version. */
    public Optional<Asset> updateFor(String currentVersion, String osName, String osArch) {
        if (compare(version, currentVersion) <= 0) {
            return Optional.empty();
        }
        return installerName(osName, osArch)
                .flatMap(name -> assets.stream().filter(a -> a.name().equals(name) && a.size() > 0).findFirst());
    }
}
