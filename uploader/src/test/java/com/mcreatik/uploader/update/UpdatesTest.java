package com.mcreatik.uploader.update;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import com.sun.net.httpserver.HttpServer;

import tools.jackson.databind.json.JsonMapper;

class UpdatesTest {

    private static final String DL = Release.DOWNLOAD_PREFIX + "uploader-v1.0.26/";

    /** The shape of GitHub's releases/latest answer, trimmed to what the uploader reads. */
    private static String latestJson(String tag) {
        return """
                {"tag_name":"%s","draft":false,"prerelease":false,"assets":[
                 {"name":"McreatiK-Instant-Memories-Uploader-Windows.msi","size":48000000,"browser_download_url":"%sMcreatiK-Instant-Memories-Uploader-Windows.msi"},
                 {"name":"McreatiK-Instant-Memories-Uploader-Mac-AppleSilicon.dmg","size":50000000,"browser_download_url":"%sMcreatiK-Instant-Memories-Uploader-Mac-AppleSilicon.dmg"},
                 {"name":"McreatiK-Instant-Memories-Uploader-Mac-Intel.dmg","size":51000000,"browser_download_url":"%sMcreatiK-Instant-Memories-Uploader-Mac-Intel.dmg"},
                 {"name":"elsewhere.msi","size":10,"browser_download_url":"https://example.com/elsewhere.msi"}]}
                """.formatted(tag, DL, DL, DL);
    }

    private static Release parse(String json) {
        return Release.parse(JsonMapper.builder().build().readTree(json)).orElseThrow();
    }

    private HttpServer server;

    @AfterEach
    void stop() {
        if (server != null) {
            server.stop(0);
        }
    }

    private String serve(String path, byte[] body) throws IOException {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext(path, ex -> {
            ex.sendResponseHeaders(200, body.length);
            ex.getResponseBody().write(body);
            ex.close();
        });
        server.start();
        return "http://127.0.0.1:" + server.getAddress().getPort() + path;
    }

    @Test
    void readsTheReleaseAndOnlyTrustsThisRepositorysDownloads() {
        Release r = parse(latestJson("uploader-v1.0.26"));
        assertThat(r.version()).isEqualTo("1.0.26");
        assertThat(r.assets()).extracting(Release.Asset::name).doesNotContain("elsewhere.msi").hasSize(3);
        assertThat(Release.parse(JsonMapper.builder().build().readTree("{\"tag_name\":\"v2.0\"}"))).isEmpty();
    }

    @Test
    void comparesVersionsAsNumbers() {
        assertThat(Release.compare("1.0.10", "1.0.9")).isPositive();
        assertThat(Release.compare("1.0.25", "1.0.25")).isZero();
        assertThat(Release.compare("1.0", "1.0.0")).isZero();
        assertThat(Release.compare("1.0.24", "1.1.0")).isNegative();
    }

    @Test
    void picksTheInstallerForThisComputer() {
        assertThat(Release.installerName("Windows 11", "amd64")).hasValue("McreatiK-Instant-Memories-Uploader-Windows.msi");
        assertThat(Release.installerName("Mac OS X", "aarch64")).hasValue("McreatiK-Instant-Memories-Uploader-Mac-AppleSilicon.dmg");
        assertThat(Release.installerName("Mac OS X", "x86_64")).hasValue("McreatiK-Instant-Memories-Uploader-Mac-Intel.dmg");
        assertThat(Release.installerName("Linux", "amd64")).isEmpty();
    }

    @Test
    void offersOnlyANewerVersion() {
        Release r = parse(latestJson("uploader-v1.0.26"));
        assertThat(r.updateFor("1.0.25", "Windows 11", "amd64")).get().extracting(Release.Asset::size).isEqualTo(48000000L);
        assertThat(r.updateFor("1.0.26", "Windows 11", "amd64")).isEmpty();
        assertThat(r.updateFor("1.0.30", "Windows 11", "amd64")).isEmpty();
        assertThat(r.updateFor("1.0.25", "Linux", "amd64")).isEmpty();
    }

    @Test
    void checkFindsTheUpdateOnGitHub(@TempDir Path dir) throws Exception {
        String url = serve("/releases/latest", latestJson("uploader-v1.0.26").getBytes(StandardCharsets.UTF_8));
        Updates updates = new Updates("1.0.25", true, url, "Windows 11", "amd64", dir);
        Updates.Status s = updates.check();
        assertThat(s.state()).isEqualTo(Updates.State.AVAILABLE);
        assertThat(s.updateReady()).isTrue();
        assertThat(s.availableVersion()).isEqualTo("1.0.26");
        assertThat(s.message()).isEqualTo("Version 1.0.26 is ready.");

        Updates same = new Updates("1.0.26", true, url, "Windows 11", "amd64", dir);
        assertThat(same.check().state()).isEqualTo(Updates.State.UP_TO_DATE);
    }

    @Test
    void noInternetIsJustAMessage(@TempDir Path dir) {
        Updates updates = new Updates("1.0.25", true, "http://127.0.0.1:9/none", "Windows 11", "amd64", dir);
        Updates.Status s = updates.check();
        assertThat(s.updateReady()).isFalse();
        assertThat(s.message()).startsWith("Couldn't check for updates");
    }

    @Test
    void aDeveloperRunNeverUpdatesItself(@TempDir Path dir) {
        Updates updates = new Updates("0", false, "http://127.0.0.1:9/none", "Windows 11", "amd64", dir);
        assertThat(updates.check().state()).isEqualTo(Updates.State.NOT_INSTALLED);
    }

    @Test
    void downloadsTheInstallerAndChecksItsSize(@TempDir Path dir) throws Exception {
        byte[] installer = new byte[200_000];
        String url = serve("/installer.msi", installer);
        Updates updates = new Updates("1.0.25", true, "unused", "Windows 11", "amd64", dir);
        Path file = updates.download(new Release.Asset("McreatiK-Instant-Memories-Uploader-Windows.msi", url, installer.length), "1.0.26");
        assertThat(Files.size(file)).isEqualTo(installer.length);

        // A cut-off download (fewer bytes than GitHub said) is thrown away, never installed.
        assertThatThrownBy(() -> updates.download(new Release.Asset("other.msi", url, installer.length + 1), "1.0.26"))
                .isInstanceOf(IOException.class).hasMessageContaining("incomplete");
        assertThat(dir.resolve("other.msi")).doesNotExist();
        assertThat(dir.resolve("other.msi.part")).doesNotExist();
    }

    @Test
    void theWindowsScriptWaitsInstallsQuietlyAndReopens() {
        String script = Updates.windowsScript(4242, Path.of("C:\\Temp\\u\\McreatiK-Instant-Memories-Uploader-Windows.msi"),
                "C:\\Users\\Studio\\AppData\\Local\\McreatiK Instant Memories Uploader\\McreatiK Instant Memories Uploader.exe");
        assertThat(script).contains("PID eq 4242", "goto wait")
                .contains("msiexec /i \"C:\\Temp\\u\\McreatiK-Instant-Memories-Uploader-Windows.msi\" /passive /norestart")
                .contains("start \"\" \"C:\\Users\\Studio\\AppData\\Local\\McreatiK Instant Memories Uploader\\McreatiK Instant Memories Uploader.exe\"");
        // the app is opened again only after the installer has finished
        assertThat(script.indexOf("msiexec")).isLessThan(script.indexOf("start \"\""));
    }
}
