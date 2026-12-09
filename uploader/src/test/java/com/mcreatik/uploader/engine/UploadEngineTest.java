package com.mcreatik.uploader.engine;

import static org.assertj.core.api.Assertions.assertThat;

import java.nio.file.Path;
import java.time.Clock;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.function.BooleanSupplier;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import com.mcreatik.uploader.FakeMcreatikServer;
import com.mcreatik.uploader.TestPhotos;
import com.mcreatik.uploader.api.ApiClient;
import com.mcreatik.uploader.queue.QueueStatus;
import com.mcreatik.uploader.queue.UploadQueue;
import com.mcreatik.uploader.source.FolderPhotoSource;

class UploadEngineTest {

    @TempDir
    Path folder;

    @TempDir
    Path dataDir;

    FakeMcreatikServer server;
    UploadQueue queue;
    UploadEngine engine;

    @BeforeEach
    void setUp() throws Exception {
        server = new FakeMcreatikServer();
    }

    @AfterEach
    void tearDown() {
        if (engine != null) {
            engine.close();
        }
        if (queue != null) {
            queue.close();
        }
        server.close();
    }

    private UploadEngine startEngine() {
        queue = new UploadQueue(dataDir.resolve("queue.db"));
        var source = new FolderPhotoSource(folder, Duration.ofMillis(50), Duration.ZERO, Clock.systemUTC());
        engine = new UploadEngine(new ApiClient(server.url(), FakeMcreatikServer.TOKEN), queue, source, 2,
                "test-device", new Backoff(Duration.ofMillis(20), Duration.ofMillis(200)),
                System::currentTimeMillis, Duration.ofMillis(100));
        engine.start();
        return engine;
    }

    private void stopEngine() {
        engine.close();
        queue.close();
        engine = null;
        queue = null;
    }

    private static void await(String what, BooleanSupplier condition) throws InterruptedException {
        long deadline = System.currentTimeMillis() + 15_000;
        while (!condition.getAsBoolean()) {
            if (System.currentTimeMillis() > deadline) {
                throw new AssertionError("Timed out waiting for: " + what);
            }
            Thread.sleep(20);
        }
    }

    @Test
    void detectsNewPhotoInFolderAndUploadsItAutomatically() throws Exception {
        startEngine();
        byte[] bytes = TestPhotos.jpeg();
        TestPhotos.write(folder, "IMG_0001.JPG", bytes);

        await("photo uploaded", () -> queue.counts().done() == 1);
        assertThat(server.completedShas()).containsExactly(FakeMcreatikServer.sha256(bytes));
        String photoId = server.photosBySha.get(FakeMcreatikServer.sha256(bytes));
        assertThat(server.stored.get(photoId)).isEqualTo(bytes);
        await("online", () -> engine.status().connection() == EngineStatus.Connection.ONLINE);
        assertThat(engine.status().eventName()).isEqualTo("Arun & Priya Wedding");
        assertThat(server.heartbeats.get()).isPositive();
    }

    @Test
    void showsARenamedEventWithoutARestart() throws Exception {
        startEngine();
        await("first name", () -> "Arun & Priya Wedding".equals(engine.status().eventName()));
        server.eventName = "Arun & Priya Reception";
        await("renamed", () -> "Arun & Priya Reception".equals(engine.status().eventName()));
    }

    @Test
    void reportsConnectionTimesAndARealUploadSpeed() throws Exception {
        startEngine();
        await("online", () -> engine.status().connection() == EngineStatus.Connection.ONLINE);
        assertThat(engine.status().onlineSince()).isNotNull();
        assertThat(engine.status().offlineSince()).isNull();
        assertThat(engine.status().bytesPerSecond()).as("no upload yet, no speed shown").isZero();

        TestPhotos.write(folder, "IMG_SPEED.JPG");
        await("uploaded", () -> queue.counts().done() == 1);
        assertThat(engine.status().bytesPerSecond()).as("speed from a real upload").isPositive();

        server.offline.set(true);
        TestPhotos.write(folder, "IMG_OFF.JPG");
        await("offline", () -> engine.status().connection() == EngineStatus.Connection.OFFLINE);
        assertThat(engine.status().offlineSince()).isNotNull();
        assertThat(engine.status().onlineSince()).isNull();
    }

    @Test
    void readsTheEventDateWhenTheServerSendsIt() throws Exception {
        server.eventDate = "2026-11-20";
        startEngine();
        await("date", () -> java.time.LocalDate.of(2026, 11, 20).equals(engine.status().eventDate()));
        assertThat(engine.status().eventStatus()).isNotBlank();
    }

    @Test
    void anUploaderRemovedInTheDashboardPausesAndPointsToChangeEvent() throws Exception {
        startEngine();
        await("online", () -> engine.status().connection() == EngineStatus.Connection.ONLINE);
        server.revoked.set(true);
        await("paused", () -> engine.status().connection() == EngineStatus.Connection.BLOCKED);
        assertThat(engine.status().blockedReason()).contains("Change event");
    }

    /** The V1 failure test: internet drops mid-event, photographer keeps shooting, nothing is lost. */
    @Test
    void internetOutageKeepsPhotosQueuedAndResumesAutomatically() throws Exception {
        startEngine();
        await("online", () -> engine.status().connection() == EngineStatus.Connection.ONLINE);

        server.offline.set(true);
        List<String> shas = new ArrayList<>();
        for (int i = 1; i <= 4; i++) {
            byte[] bytes = TestPhotos.jpeg();
            shas.add(FakeMcreatikServer.sha256(bytes));
            TestPhotos.write(folder, "IMG_00" + i + ".JPG", bytes);
        }
        await("all 4 queued", () -> queue.counts().total() == 4);
        await("offline detected", () -> engine.status().connection() == EngineStatus.Connection.OFFLINE);
        Thread.sleep(300); // several failed attempts while offline
        assertThat(queue.counts().failed()).as("network errors must never fail a photo").isZero();
        assertThat(queue.counts().done()).isZero();
        assertThat(queue.recent(10)).allSatisfy(i -> assertThat(i.status()).isIn(QueueStatus.QUEUED, QueueStatus.UPLOADING));

        server.offline.set(false);
        await("all uploaded after reconnect", () -> queue.counts().done() == 4);
        assertThat(server.completedShas()).containsExactlyInAnyOrderElementsOf(shas);
        assertThat(engine.status().connection()).isEqualTo(EngineStatus.Connection.ONLINE);
    }

    @Test
    void queueIsPersistedAndResumesAfterAppRestart() throws Exception {
        server.offline.set(true);
        startEngine();
        for (int i = 1; i <= 3; i++) {
            TestPhotos.write(folder, "IMG_" + i + ".JPG");
        }
        await("queued while offline", () -> queue.counts().total() == 3);
        stopEngine(); // laptop closed / app quit

        server.offline.set(false);
        startEngine(); // next launch
        await("uploaded after restart", () -> queue.counts().done() == 3);
        assertThat(server.completed).hasSize(3);
        assertThat(queue.counts().total()).as("no re-queued duplicates after rescan").isEqualTo(3);
    }

    @Test
    void duplicatesAreNeverUploadedTwice() throws Exception {
        startEngine();
        byte[] bytes = TestPhotos.jpeg();
        TestPhotos.write(folder, "IMG_1.JPG", bytes);
        await("uploaded", () -> queue.counts().done() == 1);
        int putsBefore = server.putCalls.get();

        // Same photo copied again into the folder (e.g. card re-imported): ignored locally.
        TestPhotos.write(folder, "backup/IMG_1.JPG", bytes);
        Thread.sleep(300);
        assertThat(queue.counts().total()).isEqualTo(1);

        // Photo already on the server from another laptop: the server says DUPLICATE, no bytes are sent.
        byte[] other = TestPhotos.jpeg();
        String otherSha = FakeMcreatikServer.sha256(other);
        server.photosBySha.put(otherSha, "already-there");
        server.completed.add("already-there");
        TestPhotos.write(folder, "IMG_2.JPG", other);
        await("duplicate recognised", () -> queue.counts().duplicate() == 1);
        assertThat(server.putCalls.get()).isEqualTo(putsBefore);
    }

    @Test
    void failedUploadIsRetriedWithBackoffUntilItSucceeds() throws Exception {
        server.failNextPuts.set(3);
        startEngine();
        TestPhotos.write(folder, "IMG_1.JPG");
        await("uploaded despite storage errors", () -> queue.counts().done() == 1);
        assertThat(server.putCalls.get()).isEqualTo(4);
        assertThat(queue.recent(1).getFirst().attempts()).isEqualTo(4);
    }

    @Test
    void permanentlyRejectedPhotoIsMarkedFailedAndCanBeRetried() throws Exception {
        server.rejectUploadsWithCode = "UNSUPPORTED_TYPE";
        startEngine();
        TestPhotos.write(folder, "IMG_1.JPG");
        await("failed", () -> queue.counts().failed() == 1);
        assertThat(queue.recent(1).getFirst().lastError()).isEqualTo("Rejected by test");

        server.rejectUploadsWithCode = null;
        engine.retryFailed();
        await("uploaded after manual retry", () -> queue.counts().done() == 1);
    }

    @Test
    void revokedTokenPausesUploadingWithoutLosingPhotos() throws Exception {
        server.revoked.set(true);
        startEngine();
        TestPhotos.write(folder, "IMG_1.JPG");
        await("blocked", () -> engine.status().connection() == EngineStatus.Connection.BLOCKED);
        await("queued", () -> queue.counts().total() == 1);
        Thread.sleep(300);
        assertThat(queue.counts().failed()).isZero();
        assertThat(engine.status().blockedReason()).contains("removed from the event");

        server.revoked.set(false); // admin fixed it / new token
        await("resumed", () -> queue.counts().done() == 1);
    }

    @Test
    void fileDeletedBeforeUploadIsReportedNotRetriedForever() throws Exception {
        server.offline.set(true);
        startEngine();
        Path file = TestPhotos.write(folder, "IMG_1.JPG");
        await("queued", () -> queue.counts().total() == 1);
        java.nio.file.Files.delete(file);
        server.offline.set(false);
        await("failed", () -> queue.counts().failed() == 1);
        assertThat(queue.recent(1).getFirst().lastError()).contains("moved or deleted");
    }

    @Test
    void nonImageFileWithJpgExtensionIsNeverQueued() throws Exception {
        startEngine();
        TestPhotos.write(folder, "fake.jpg", "definitely not a jpeg".getBytes());
        TestPhotos.write(folder, "real.jpg");
        await("real one uploaded", () -> queue.counts().done() == 1);
        assertThat(queue.counts().total()).isEqualTo(1);
    }

    @Test
    void photosArePreparedOnTheLaptopAndOnlySmallVersionsAreUploaded() throws Exception {
        server.supportsPrepared = true;
        startEngine();
        byte[] original = TestPhotos.jpeg(4000, 3000);
        TestPhotos.write(folder, "IMG_0001.JPG", original);

        await("photo live", () -> queue.counts().done() == 1);
        String id = server.photosBySha.get(FakeMcreatikServer.sha256(original));
        assertThat(server.completed).contains(id);
        assertThat(server.stored).containsKeys(id + ".web", id + ".thumb").doesNotContainKey(id);
        assertThat(server.preparedSessions.get(id)).contains("\"width\":4000").contains("\"height\":3000");

        var web = javax.imageio.ImageIO.read(new java.io.ByteArrayInputStream(server.stored.get(id + ".web")));
        var thumb = javax.imageio.ImageIO.read(new java.io.ByteArrayInputStream(server.stored.get(id + ".thumb")));
        assertThat(web.getWidth()).isEqualTo(2048);
        assertThat(thumb.getWidth()).isEqualTo(640);
        assertThat(server.stored.get(id + ".web").length + server.stored.get(id + ".thumb").length)
                .isLessThan(original.length / 2);
    }

    @Test
    void photoThatCannotBePreparedHereIsSentAsTheOriginal() throws Exception {
        server.supportsPrepared = true;
        startEngine();
        byte[] broken = new byte[5_000];
        java.util.concurrent.ThreadLocalRandom.current().nextBytes(broken);
        broken[0] = (byte) 0xFF; // JPEG signature, garbage after: queued, but cannot be decoded
        broken[1] = (byte) 0xD8;
        broken[2] = (byte) 0xFF;
        TestPhotos.write(folder, "IMG_BROKEN.JPG", broken);

        await("sent", () -> queue.counts().done() == 1);
        String id = server.photosBySha.get(FakeMcreatikServer.sha256(broken));
        assertThat(server.stored.get(id)).isEqualTo(broken); // the server gets the real file and decides
        assertThat(server.preparedSessions).doesNotContainKey(id);
    }

    // ---- privacy pause ----

    private static long filesIn(Path dir) {
        if (!java.nio.file.Files.isDirectory(dir)) {
            return 0;
        }
        try (var f = java.nio.file.Files.list(dir)) {
            return f.count();
        } catch (java.io.IOException e) {
            return -1;
        }
    }

    @Test
    void pausingHereKeepsNewPhotosOnTheLaptopAndResumingUploadsOnlyNewOnes() throws Exception {
        startEngine();
        engine.setPhotoFolder(folder);
        await("online", () -> engine.status().connection() == EngineStatus.Connection.ONLINE);

        engine.setPaused(true);
        await("server told", () -> server.paused);
        TestPhotos.write(folder, "IMG_PRIVATE.JPG");
        Path held = folder.resolve(PhotoFiles.PAUSED_DIR);
        await("kept back", () -> java.nio.file.Files.exists(held.resolve("IMG_PRIVATE.JPG")));
        assertThat(engine.status().paused()).isTrue();
        assertThat(engine.status().pausedPhotos()).isEqualTo(1);
        Thread.sleep(400);
        assertThat(server.sessionCalls.get()).as("nothing sent while paused").isZero();

        engine.setPaused(false);
        await("server told", () -> !server.paused);
        TestPhotos.write(folder, "IMG_PUBLIC.JPG");
        await("new photo uploaded", () -> queue.counts().done() == 1);
        Thread.sleep(300);
        assertThat(server.completedShas()).hasSize(1);
        assertThat(filesIn(held)).as("the kept-back photo stays private").isEqualTo(1);
    }

    @Test
    void aPauseInTheDashboardKeepsPhotosThatArriveDuringItPrivateAndLeavesEarlierOnesToUpload() throws Exception {
        server.offline.set(true); // photos wait in the queue
        startEngine();
        engine.setPhotoFolder(folder);
        TestPhotos.write(folder, "IMG_BEFORE.JPG"); // arrived before the pause: legitimate
        await("queued", () -> queue.counts().queued() == 1);
        Thread.sleep(30);

        server.pause(true); // paused in the dashboard
        server.offline.set(false);
        await("paused here too", () -> engine.status().paused());
        byte[] during = TestPhotos.jpeg();
        TestPhotos.write(folder, "IMG_DURING.JPG", during);
        Path held = folder.resolve(PhotoFiles.PAUSED_DIR);
        await("photo that arrived during the pause kept back", () -> java.nio.file.Files.exists(held.resolve("IMG_DURING.JPG")));
        assertThat(engine.status().pausedPhotos()).isEqualTo(1);
        Thread.sleep(300);
        assertThat(server.completedShas()).as("the photo from the pause is not in the gallery")
                .doesNotContain(FakeMcreatikServer.sha256(during));

        server.pause(false); // resumed in the dashboard
        await("resumed here", () -> !engine.status().paused());
        await("the earlier photo uploads", () -> queue.counts().done() == 1);
        Thread.sleep(300);
        assertThat(server.completedShas()).as("the private one is never uploaded, not even after Resume")
                .hasSize(1).doesNotContain(FakeMcreatikServer.sha256(during));
        assertThat(filesIn(held)).isEqualTo(1);
    }

    @Test
    void aPhotoQueuedWhileOfflineDuringAPauseIsRefusedAfterResumeEvenThoughTheLaptopNeverHeard() throws Exception {
        // The wedding bug: the studio paused on a phone while the laptop had no internet. The laptop queued the photos as
        // normal, then the studio resumed. The server must still know those photos arrived during the pause.
        server.offline.set(true);
        startEngine();
        engine.setPhotoFolder(folder);
        server.pause(true);
        Thread.sleep(30);
        TestPhotos.write(folder, "IMG_OFFLINE_PAUSED.JPG");
        await("queued, the laptop doesn't know about the pause", () -> queue.counts().queued() == 1);
        Thread.sleep(30);
        server.pause(false);

        server.offline.set(false);
        await("kept back", () -> java.nio.file.Files.exists(folder.resolve(PhotoFiles.PAUSED_DIR).resolve("IMG_OFFLINE_PAUSED.JPG")));
        assertThat(server.completedShas()).isEmpty();
        assertThat(server.receivedAts).as("the app tells the server when each photo arrived").isNotEmpty();
        assertThat(engine.status().paused()).as("not paused now: the server only refused that one photo").isFalse();
        TestPhotos.write(folder, "IMG_AFTER.JPG");
        await("a photo after Resume uploads", () -> queue.counts().done() == 1);
    }

    @Test
    void anUploadTheServerRefusesBecauseThePauseIsNewIsKeptBackToo() throws Exception {
        startEngine();
        engine.setPhotoFolder(folder);
        await("online", () -> engine.status().connection() == EngineStatus.Connection.ONLINE);
        server.pause(true); // the laptop hasn't heard yet; the server refuses the upload
        TestPhotos.write(folder, "IMG_RACE.JPG");
        await("kept back", () -> java.nio.file.Files.exists(folder.resolve(PhotoFiles.PAUSED_DIR).resolve("IMG_RACE.JPG")));
        assertThat(queue.counts().failed()).isZero();
        assertThat(server.completedShas()).isEmpty();
        await("the laptop learns of the pause within a heartbeat", () -> engine.status().paused());
    }

    @Test
    void aPhotoThatCantBeMovedAsideWhilePausedStaysPrivateAfterResume() throws Exception {
        startEngine();
        engine.setPhotoFolder(folder.resolve("missing-subfolder-is-created"));
        await("online", () -> engine.status().connection() == EngineStatus.Connection.ONLINE);
        engine.setPaused(true);
        await("server told", () -> server.paused);
        // Make the paused folder impossible to create: a plain file sits where the folder should be.
        java.nio.file.Files.writeString(folder.resolve("missing-subfolder-is-created"), "not a folder");
        Path stuck = folder.resolve("IMG_STUCK.JPG");
        TestPhotos.write(folder, "IMG_STUCK.JPG");
        await("seen while paused", () -> engine.status().paused());
        Thread.sleep(400);
        engine.setPaused(false);
        await("resumed", () -> !server.paused);
        Thread.sleep(500);
        assertThat(server.completedShas()).as("never uploaded, even though it couldn't be moved").isEmpty();
        assertThat(stuck).exists();
    }

    @Test
    void theCameraStateIsReportedInEveryHeartbeat() throws Exception {
        startEngine();
        engine.setCameraProbe(() -> new com.mcreatik.uploader.source.FtpPhotoSource.CameraState(true,
                java.time.Instant.parse("2026-11-18T09:30:00Z")));
        await("camera reported", () -> server.lastHeartbeatBody.contains("\"cameraConnected\":true")
                && server.lastHeartbeatBody.contains("2026-11-18T09:30:00Z"));
        engine.setCameraProbe(() -> new com.mcreatik.uploader.source.FtpPhotoSource.CameraState(false, null));
        await("camera gone", () -> server.lastHeartbeatBody.contains("\"cameraConnected\":false"));
    }

    @Test
    void whatStopsTheCameraIsReportedForTheDashboard() throws Exception {
        startEngine();
        engine.setCameraProbe(() -> new com.mcreatik.uploader.source.FtpPhotoSource.CameraState(false, null,
                "Camera can't reach the laptop: the laptop's address changed"));
        await("problem reported", () -> server.lastHeartbeatBody.contains("address changed"));
        engine.setCameraProbe(() -> new com.mcreatik.uploader.source.FtpPhotoSource.CameraState(true, null, null));
        await("problem cleared", () -> server.lastHeartbeatBody.contains("\"cameraConnected\":true")
                && !server.lastHeartbeatBody.contains("address changed"));
    }

    @Test
    void aRenameIsSentToTheServerAndShownHere() throws Exception {
        startEngine();
        await("online", () -> engine.status().connection() == EngineStatus.Connection.ONLINE);
        assertThat(engine.rename("Candid - Divya")).isEqualTo("Candid - Divya");
        assertThat(server.cameraName).isEqualTo("Candid - Divya");
        assertThat(engine.status().uploaderName()).isEqualTo("Candid - Divya");
        server.cameraName = "Main"; // renamed in the dashboard
        await("dashboard rename shown", () -> "Main".equals(engine.status().uploaderName()));
    }
}
