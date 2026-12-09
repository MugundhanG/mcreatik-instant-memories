package com.mcreatik.uploader.ui.pages;

import java.awt.BorderLayout;
import java.awt.CardLayout;
import java.awt.FlowLayout;
import java.awt.Font;
import java.awt.GridLayout;
import java.nio.file.Path;
import java.time.Instant;
import java.util.List;
import java.util.Locale;

import javax.swing.BorderFactory;
import javax.swing.JComponent;
import javax.swing.JLabel;
import javax.swing.JPanel;
import javax.swing.JProgressBar;

import com.formdev.flatlaf.FlatClientProperties;
import com.mcreatik.uploader.engine.EngineStatus;
import com.mcreatik.uploader.queue.QueueCounts;
import com.mcreatik.uploader.queue.QueueItem;
import com.mcreatik.uploader.source.FtpPhotoSource;
import com.mcreatik.uploader.ui.AppContext;
import com.mcreatik.uploader.ui.LiveState.Tone;
import com.mcreatik.uploader.ui.Page;
import com.mcreatik.uploader.ui.Snapshot;
import com.mcreatik.uploader.ui.components.CredentialField;
import com.mcreatik.uploader.ui.components.EmptyState;
import com.mcreatik.uploader.ui.components.MetricCard;
import com.mcreatik.uploader.ui.components.PageLayout;
import com.mcreatik.uploader.ui.components.PhotoList;
import com.mcreatik.uploader.ui.components.PipelineView;
import com.mcreatik.uploader.ui.components.RatioRow;
import com.mcreatik.uploader.ui.components.ResponsiveGrid;
import com.mcreatik.uploader.ui.components.StatusCard;
import com.mcreatik.uploader.ui.components.Ui;
import com.mcreatik.uploader.ui.theme.Icons;

/**
 * The event-day screen: which event, is it working, what to type into the camera, the counts, where photos are,
 * and the latest photos. Everything is read from the engine and the camera FTP server every half second.
 */
public final class LiveUploadPage implements Page {
    public static final String ID = "live";
    static final int RECENT = 6;

    private final AppContext ctx;
    private final JPanel root = new JPanel(new BorderLayout());

    private final EventCard event;
    private final StatusCard status = new StatusCard();
    private final CredentialField[] ftpFields = {new CredentialField("Server", false), new CredentialField("Port", false),
            new CredentialField("User", false), new CredentialField("Password", true)};
    private final Ui.TLabel ftpNote = Ui.label(" ", Font.PLAIN, 12f, "muted");
    /** Camera Wi-Fi (the laptop's own hotspot): its name and password, shown while it is on. */
    private final CredentialField[] wifiFields = {new CredentialField("Camera Wi-Fi name", false),
            new CredentialField("Wi-Fi password", true)};
    private final Ui.TLabel wifiNote = Ui.label(" ", Font.PLAIN, 12f, "muted");
    private final com.mcreatik.uploader.source.HotspotKeeper cameraWifi = com.mcreatik.uploader.UploaderMain.cameraWifi();
    private final MetricCard[] metrics = {
            new MetricCard("Waiting", "hourglass", Tone.GREY, false),
            new MetricCard("Uploading", "upload", Tone.BLUE, false),
            new MetricCard("Uploaded", "circle-check", Tone.GREEN, true),
            new MetricCard("Already sent", "copy-check", Tone.GREY, false),
            new MetricCard("Failed", "circle-x", Tone.RED, true)};
    private final JProgressBar progress = new JProgressBar(0, 1000);
    private final Ui.TLabel progressText = Ui.label(" ", Font.BOLD, 13f, "text");
    private final Ui.TLabel progressPct = Ui.label(" ", Font.BOLD, 13f, "green");
    private final PipelineView pipeline = new PipelineView();
    private final PhotoList recent = new PhotoList();
    private final JPanel recentBody = Ui.clear(new CardLayout());
    private final EmptyState empty;
    private final Ui.Btn retry = new Ui.Btn("Retry failed", Ui.Kind.SECONDARY, "rotate-cw");
    private final Ui.Btn gallery = new Ui.Btn("Open live gallery", Ui.Kind.PRIMARY, "external-link");
    private final Ui.TLabel where = Ui.label(" ", Font.PLAIN, 12f, "muted");
    private final Ui.TLabel privateText = Ui.label(" ", Font.BOLD, 13f, "text");
    private JComponent privateBar;
    /** Red, loud: the camera can't reach the laptop (its address changed, or the camera uses old settings). */
    private JComponent alertBar;
    private final Ui.TLabel alertTitle = Ui.label(" ", Font.BOLD, 16f, "red");
    private final Ui.TLabel alertText = Ui.label(" ", Font.PLAIN, 13f, "text");
    private final Ui.TLabel alertValue = Ui.label(" ", Font.BOLD, 30f, "text");
    private final com.mcreatik.uploader.ui.components.Alarm alarm = new com.mcreatik.uploader.ui.components.Alarm();

    public LiveUploadPage(AppContext ctx) {
        this.ctx = ctx;
        event = new EventCard(ctx);
        PageLayout page = new PageLayout(null, null);

        page.section(event);
        page.section(alertBar());

        JPanel row = Ui.clear(new RatioRow(14, 0.58, 0.42));
        row.add(status);
        row.add(ctx.ftp() != null ? ftpCard() : folderCard());
        page.section(row);
        page.section(privateBar());

        JPanel grid = Ui.clear(new ResponsiveGrid(150, 12));
        for (MetricCard m : metrics) {
            grid.add(m);
        }
        page.section(grid);
        page.section(progressCard());
        page.section(pipeline);

        empty = new EmptyState("images", "No photos yet",
                ctx.ftp() != null ? "Take a test shot. It appears here within seconds."
                        : "Photos saved into the folder appear here within seconds.");
        page.fill(recentCard());

        root.add(page, BorderLayout.CENTER);
        root.add(footer(), BorderLayout.SOUTH);
    }

    @Override
    public String id() {
        return ID;
    }

    @Override
    public JComponent view() {
        return root;
    }

    private JComponent ftpCard() {
        Ui.Surface card = Ui.Surface.card(new BorderLayout(0, 10));
        JPanel head = Ui.clear(new GridLayout(2, 1, 0, 2));
        JLabel title = Ui.label("Camera Wi-Fi settings", Font.BOLD, 14f, "text");
        title.setIcon(Icons.get("wifi", 16, "text"));
        title.setIconTextGap(8);
        head.add(title);
        head.add(Ui.label(cameraWifi != null ? "This laptop's own Wi-Fi: set the camera up once with these, they never change"
                : "Type these into the camera's FTP settings", Font.PLAIN, 12f, "muted"));
        card.add(head, BorderLayout.NORTH);
        JPanel grid = Ui.clear(new GridLayout(cameraWifi != null ? 3 : 2, 2, 8, 8));
        if (cameraWifi != null) {
            for (CredentialField f : wifiFields) {
                grid.add(f);
            }
        }
        for (CredentialField f : ftpFields) {
            grid.add(f);
        }
        card.add(grid, BorderLayout.CENTER);
        JPanel south = Ui.clear(new GridLayout(0, 1, 0, 6));
        if (cameraWifi != null) {
            south.add(wifiNote);
        }
        south.add(ftpNote);
        if (com.mcreatik.uploader.source.WindowsHotspot.supported()) {
            Ui.Btn firewall = new Ui.Btn("Allow cameras through Windows firewall", Ui.Kind.SECONDARY, "triangle-alert");
            firewall.setVisible(false);
            firewall.setToolTipText("A phone hotspot or Camera Wi-Fi counts as a Public network: Windows may block the camera there");
            firewall.addActionListener(e -> {
                firewall.setEnabled(false);
                int port = ctx.config().ftp().port();
                Thread.ofVirtual().start(() -> {
                    boolean ok = com.mcreatik.uploader.source.WindowsFirewall.allow(port);
                    javax.swing.SwingUtilities.invokeLater(() -> {
                        firewall.setVisible(!ok);
                        firewall.setEnabled(true);
                    });
                });
            });
            south.add(firewall);
            Thread.ofVirtual().start(() -> {
                boolean ok = com.mcreatik.uploader.source.WindowsFirewall.allowed();
                javax.swing.SwingUtilities.invokeLater(() -> firewall.setVisible(!ok));
            });
        }
        if (cameraWifi == null && com.mcreatik.uploader.source.WindowsHotspot.supported()) {
            Ui.Btn use = new Ui.Btn("Use Camera Wi-Fi from this laptop (recommended)", Ui.Kind.PRIMARY, "wifi");
            use.addActionListener(e -> offerCameraWifi());
            south.add(use);
        } else if (cameraWifi != null) {
            Ui.Btn off = new Ui.Btn("Turn Camera Wi-Fi off", Ui.Kind.GHOST, null);
            off.addActionListener(e -> {
                if (javax.swing.JOptionPane.showConfirmDialog(root, "Turn Camera Wi-Fi off? The camera then has to join"
                        + " the same Wi-Fi or hotspot as this laptop, and its Server can change when that network"
                        + " restarts.\n\nThe uploader restarts.", "Camera Wi-Fi", javax.swing.JOptionPane.OK_CANCEL_OPTION)
                        == javax.swing.JOptionPane.OK_OPTION) {
                    com.mcreatik.uploader.UploaderMain.setCameraWifi(false);
                }
            });
            south.add(off);
        }
        card.add(south, BorderLayout.SOUTH);
        return card;
    }

    /** Explains Camera Wi-Fi in one screen and switches it on (the uploader restarts with it). */
    private void offerCameraWifi() {
        var wifi = com.mcreatik.uploader.config.CameraWifi.load(ctx.dataDir());
        String text = "This laptop makes its own Wi-Fi for the camera. Its address never changes, so the camera keeps"
                + " sending even when your phone hotspot or the venue Wi-Fi restarts.\n\n"
                + "Set the camera up ONCE (it stays the same for every event):\n"
                + "   Wi-Fi:  " + wifi.ssid() + "    password:  " + wifi.passphrase() + "\n"
                + "   FTP server:  " + com.mcreatik.uploader.config.CameraWifi.ADDRESS + "    port:  "
                + ctx.config().ftp().port() + "\n"
                + "   User:  " + wifi.user() + "    password:  " + wifi.password() + "\n\n"
                + "Keep this laptop connected to the internet as usual (phone hotspot, venue Wi-Fi or cable): it shares"
                + " that with the camera Wi-Fi. If Windows asks whether to allow the uploader on networks, press Allow.\n\n"
                + "The uploader restarts to switch it on.";
        if (javax.swing.JOptionPane.showConfirmDialog(root, text, "Camera Wi-Fi from this laptop",
                javax.swing.JOptionPane.OK_CANCEL_OPTION, javax.swing.JOptionPane.INFORMATION_MESSAGE)
                == javax.swing.JOptionPane.OK_OPTION) {
            com.mcreatik.uploader.UploaderMain.setCameraWifi(true);
        }
    }

    /** The camera can't reach this laptop: what to type into the camera, big enough to read from a step away. */
    private JComponent alertBar() {
        Ui.Surface bar = new Ui.Surface(new BorderLayout(0, 6), "redSoft", "red", 14, new java.awt.Insets(14, 18, 14, 18));
        alertTitle.setIcon(Icons.get("circle-x", 20, "red"));
        alertTitle.setIconTextGap(10);
        bar.add(alertTitle, BorderLayout.NORTH);
        bar.add(alertValue, BorderLayout.CENTER);
        bar.add(alertText, BorderLayout.SOUTH);
        alertValue.getAccessibleContext().setAccessibleName("Server to type into the camera");
        bar.setVisible(false);
        alertBar = bar;
        return bar;
    }

    /** "N photos kept private (paused)" with a button to the folder they were saved in. Shown only while there are some. */
    private JComponent privateBar() {
        Ui.Surface bar = new Ui.Surface(new BorderLayout(12, 0), "amberSoft", "amberLine", 12, new java.awt.Insets(10, 14, 10, 14));
        privateText.setIcon(Icons.get("circle-pause", 16, "amber"));
        privateText.setIconTextGap(8);
        bar.add(privateText, BorderLayout.CENTER);
        Ui.Btn open = new Ui.Btn("Open folder", Ui.Kind.SECONDARY, "folder-open");
        open.addActionListener(e -> {
            Path dir = ctx.engine().pausedFolder();
            if (dir != null) {
                try {
                    java.nio.file.Files.createDirectories(dir);
                } catch (java.io.IOException ignored) {
                    // the folder opens where it can
                }
                ctx.actions().openFolder(dir);
            }
        });
        bar.add(open, BorderLayout.EAST);
        bar.setVisible(false);
        privateBar = bar;
        return bar;
    }

    private JComponent folderCard() {
        Ui.Surface card = Ui.Surface.card(new BorderLayout(0, 10));
        JLabel title = Ui.label("Photo folder", Font.BOLD, 14f, "text");
        title.setIcon(Icons.get("folder-open", 16, "text"));
        title.setIconTextGap(8);
        card.add(title, BorderLayout.NORTH);
        Ui.TLabel path = Ui.label(ctx.config().watchFolder().toString(), Font.BOLD, 13f, "text");
        path.setToolTipText(ctx.config().watchFolder().toString());
        JPanel body = Ui.clear(new GridLayout(2, 1, 0, 4));
        body.add(path);
        body.add(Ui.label("Your camera software saves photos here; each new one is uploaded.", Font.PLAIN, 12f, "muted"));
        card.add(body, BorderLayout.CENTER);
        return card;
    }

    private JComponent progressCard() {
        Ui.Surface card = Ui.Surface.card(new BorderLayout(0, 8));
        card.setBorder(BorderFactory.createEmptyBorder(12, 18, 14, 18));
        JPanel top = Ui.clear(new BorderLayout());
        top.add(progressText, BorderLayout.WEST);
        top.add(progressPct, BorderLayout.EAST);
        card.add(top, BorderLayout.NORTH);
        progress.putClientProperty(FlatClientProperties.STYLE, "arc: 999");
        progress.setPreferredSize(new java.awt.Dimension(10, 8));
        progress.getAccessibleContext().setAccessibleName("Upload progress");
        card.add(progress, BorderLayout.CENTER);
        return card;
    }

    private JComponent recentCard() {
        Ui.Surface card = Ui.Surface.card(new BorderLayout(0, 6));
        JPanel head = Ui.clear(new BorderLayout());
        head.add(Ui.label("Recent photos", Font.BOLD, 14f, "text"), BorderLayout.WEST);
        Ui.Btn all = new Ui.Btn("View all", Ui.Kind.GHOST, null);
        all.addActionListener(e -> ctx.actions().show(GalleryPage.ID));
        head.add(all, BorderLayout.EAST);
        card.add(head, BorderLayout.NORTH);
        recentBody.add(recent, "list");
        recentBody.add(empty, "empty");
        recentBody.setMinimumSize(new java.awt.Dimension(10, 200));
        recentBody.setPreferredSize(new java.awt.Dimension(10, 6 * 62));
        card.add(recentBody, BorderLayout.CENTER);
        return card;
    }

    private JComponent footer() {
        JPanel bar = new JPanel(new BorderLayout(12, 0)) {
            @Override
            protected void paintComponent(java.awt.Graphics g) {
                g.setColor(com.mcreatik.uploader.ui.theme.Tok.c("header"));
                g.fillRect(0, 0, getWidth(), getHeight());
                g.setColor(com.mcreatik.uploader.ui.theme.Tok.c("border"));
                g.fillRect(0, 0, getWidth(), 1);
            }
        };
        bar.setBorder(BorderFactory.createEmptyBorder(12, 24, 12, 24));
        where.setIcon(Icons.get("hard-drive", 15, "muted"));
        where.setIconTextGap(8);
        bar.add(where, BorderLayout.CENTER);
        Ui.Btn open = new Ui.Btn("Open folder", Ui.Kind.SECONDARY, "folder-open");
        open.addActionListener(e -> ctx.actions().openFolder(ctx.config().watchFolder()));
        retry.addActionListener(e -> ctx.engine().retryFailed());
        gallery.addActionListener(e -> ctx.actions().openGallery());
        JPanel buttons = Ui.clear(new FlowLayout(FlowLayout.RIGHT, 8, 0));
        buttons.add(open);
        buttons.add(retry);
        buttons.add(gallery);
        bar.add(buttons, BorderLayout.EAST);
        return bar;
    }

    @Override
    public void refresh(Snapshot s) {
        EngineStatus e = s.engine();
        Path folder = ctx.config().watchFolder();
        where.text((ctx.ftp() != null ? "Photos saved in  " : "Watching  ") + folder);
        where.setToolTipText(folder.toString());
        event.refresh(s);
        status.set(s.live());
        int kept = e.pausedPhotos();
        privateBar.setVisible(kept > 0 || e.paused());
        privateText.text(kept + (kept == 1 ? " photo" : " photos") + " kept private (paused)"
                + (e.paused() ? " · nothing is going to the gallery" : ""));
        if (s.ftp() != null) {
            FtpPhotoSource.Status f = s.ftp();
            ftpFields[0].set(cameraWifi != null ? com.mcreatik.uploader.config.CameraWifi.ADDRESS
                    : f.addresses().isEmpty() ? "No Wi-Fi" : String.join(" / ", f.addresses()));
            ftpFields[1].set(Integer.toString(f.port()));
            ftpFields[2].set(f.username());
            ftpFields[3].set(f.password());
            Instant now = s.now();
            boolean rejected = f.recentlyRefused(now);
            String movedFrom = f.movedFrom(now);
            var hotspot = cameraWifi == null ? null : cameraWifi.last();
            boolean wifiDown = hotspot != null && hotspot.state() != com.mcreatik.uploader.source.WindowsHotspot.State.ON
                    && cameraWifi.lastCheck() != null;
            if (cameraWifi != null) {
                wifiFields[0].set(cameraWifi.wifi().ssid());
                wifiFields[1].set(cameraWifi.wifi().passphrase());
                wifiNote.text(hotspot.state() == com.mcreatik.uploader.source.WindowsHotspot.State.ON
                        ? "Camera Wi-Fi is on · the camera's Server is always " + com.mcreatik.uploader.config.CameraWifi.ADDRESS
                        : hotspot.state() == com.mcreatik.uploader.source.WindowsHotspot.State.NO_SOURCE
                        ? "Camera Wi-Fi needs this laptop on the internet first: join your phone hotspot or the venue Wi-Fi"
                        : cameraWifi.lastCheck() == null ? "Turning Camera Wi-Fi on…"
                        : "Camera Wi-Fi is off" + (hotspot.message() == null ? "" : ": " + hotspot.message())
                        + " · trying again every 15 seconds");
                wifiNote.tint(hotspot.state() == com.mcreatik.uploader.source.WindowsHotspot.State.ON ? "green" : "amber");
            }
            if (cameraWifi != null && (wifiDown || movedFrom != null)) {
                alertTitle.text("Camera Wi-Fi is off: turning it back on");
                alertValue.text("Wi-Fi  " + cameraWifi.wifi().ssid());
                alertText.text(hotspot.state() == com.mcreatik.uploader.source.WindowsHotspot.State.NO_SOURCE
                        ? "No internet to share: join your phone hotspot or the venue Wi-Fi. The camera reconnects by itself."
                        : "Switching it on again automatically. The camera reconnects by itself: nothing to type.");
            } else if (movedFrom != null) {
                alertTitle.text("Camera can't reach this laptop: its address changed");
                alertValue.text("Server  " + String.join("  /  ", f.addresses()));
                alertText.text("The hotspot gave this laptop a new address (was " + movedFrom
                        + "). Type the new Server into the camera. Port, User, Password: unchanged.");
            } else if (rejected) {
                alertTitle.text("Camera refused: it uses old settings");
                alertValue.text("User  " + f.username() + "   Password  " + f.password());
                alertText.text("The camera tried another event's login. Type this User and Password into it (Server "
                        + String.join(" / ", f.addresses()) + ", Port " + f.port() + ").");
            }
            boolean alert = movedFrom != null || rejected || (cameraWifi != null && wifiDown);
            alertBar.setVisible(alert);
            alarm.update(alert, javax.swing.SwingUtilities.getWindowAncestor(root), System.currentTimeMillis());
            ftpNote.text(f.addresses().isEmpty() ? "Join the camera's Wi-Fi or hotspot to get a server address."
                    : f.cameraConnected(now) ? "Camera connected" + (f.lastClient() == null ? "" : " from " + f.lastClient())
                    : rejected ? "A camera at " + (f.lastRejectedClient() == null ? "?" : f.lastRejectedClient())
                    + " tried to connect with old or wrong settings and was refused. Type the User and Password above into that camera."
                    : "Camera not connected · plain FTP (not FTPS) · passive mode on or off");
            ftpNote.tint(f.addresses().isEmpty() || rejected ? "amber" : f.cameraConnected(now) ? "green" : "muted");
        }
        QueueCounts c = e.counts();
        int[] v = {c.queued(), c.uploading(), c.done(), c.duplicate(), c.failed()};
        for (int i = 0; i < v.length; i++) {
            metrics[i].set(v[i]);
        }
        int total = s.live().total();
        int up = s.live().uploaded();
        progress.setValue(total == 0 ? 0 : (int) Math.round(1000.0 * up / total));
        progressText.text(total == 0 ? "No photos detected yet"
                : String.format(Locale.ROOT, "Uploaded %,d of %,d photo%s detected", up, total, total == 1 ? "" : "s"));
        progressPct.text(total == 0 ? " " : (int) Math.floor(100.0 * up / total) + "%");
        pipeline.set(s.live().pipeline());

        List<QueueItem> latest = s.recent().size() > RECENT ? s.recent().subList(0, RECENT) : s.recent();
        recent.set(latest);
        ((CardLayout) recentBody.getLayout()).show(recentBody, latest.isEmpty() ? "empty" : "list");
        retry.setEnabled(c.failed() > 0);
        retry.setToolTipText(c.failed() > 0 ? "Try the failed photos again" : "No failed photos");
        gallery.setEnabled(e.galleryUrl() != null);
    }

    /** Newest photo time of this event, for "Last photo". */
    public static Instant lastPhotoAt(FtpPhotoSource.Status ftp, List<QueueItem> recent) {
        Instant newest = ftp == null ? null : ftp.lastFileAt();
        for (QueueItem i : recent) {
            Instant t = Instant.ofEpochMilli(i.createdAt());
            if (newest == null || t.isAfter(newest)) {
                newest = t;
            }
        }
        return newest;
    }
}
