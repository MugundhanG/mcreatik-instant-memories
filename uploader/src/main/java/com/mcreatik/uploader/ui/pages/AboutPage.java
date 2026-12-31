package com.mcreatik.uploader.ui.pages;

import java.awt.BorderLayout;
import java.awt.FlowLayout;
import java.awt.Font;
import java.awt.GridLayout;

import javax.swing.JComponent;
import javax.swing.JLabel;
import javax.swing.JPanel;

import com.mcreatik.uploader.ui.AppContext;
import com.mcreatik.uploader.ui.Page;
import com.mcreatik.uploader.ui.Snapshot;
import com.mcreatik.uploader.ui.UiTheme;
import com.mcreatik.uploader.ui.components.PageLayout;
import com.mcreatik.uploader.ui.components.Ui;
import com.mcreatik.uploader.update.Updates;

/** Version and support. (Third-party licences ship with the app in THIRD-PARTY-NOTICES.txt.) */
public final class AboutPage implements Page {
    public static final String ID = "about";

    private final Ui.Btn updateButton = new Ui.Btn("Check for updates", Ui.Kind.SECONDARY, "rotate-cw");
    private final Ui.TLabel updateText = Ui.label(" ", Font.PLAIN, 12.5f, "muted");
    private final PageLayout page = new PageLayout("About", "McreatiK Instant Memories: live wedding and event galleries.");

    public AboutPage(AppContext ctx) {
        Ui.Surface app = Ui.Surface.card(new BorderLayout(16, 0));
        app.add(new JLabel(UiTheme.logo(56)), BorderLayout.WEST);
        JPanel t = Ui.clear(new GridLayout(2, 1, 0, 2));
        t.add(Ui.label(UiTheme.APP_NAME, Font.BOLD, 16f, "text"));
        t.add(Ui.label("Version " + ctx.version(), Font.PLAIN, 13f, "muted"));
        app.add(t, BorderLayout.CENTER);
        page.section(app);

        Ui.Surface upd = Ui.Surface.card(new BorderLayout(0, 10));
        JPanel uh = Ui.clear(new GridLayout(2, 1, 0, 2));
        uh.add(Ui.label("Updates", Font.BOLD, 14f, "text"));
        uh.add(Ui.label("Checked when the app opens and once a day. Nothing installs until you click, and never while"
                + " photos are still uploading.", Font.PLAIN, 12.5f, "muted"));
        upd.add(uh, BorderLayout.NORTH);
        JPanel urow = Ui.clear(new FlowLayout(FlowLayout.LEFT, 0, 0));
        updateButton.addActionListener(e -> {
            var s = Updates.get().status();
            if (s.updateReady()) {
                ctx.actions().installUpdate();
            } else {
                new Thread(() -> Updates.get().check(), "update-check").start();
            }
        });
        urow.add(updateButton);
        urow.add(javax.swing.Box.createHorizontalStrut(12));
        urow.add(updateText);
        upd.add(urow, BorderLayout.CENTER);
        page.section(upd);

        Ui.Surface help = Ui.Surface.card(new BorderLayout(0, 10));
        JPanel head = Ui.clear(new GridLayout(2, 1, 0, 2));
        head.add(Ui.label("Help on event day", Font.BOLD, 14f, "text"));
        head.add(Ui.label("Camera settings, laptop or hotspot: the studio's guides. Login, gallery or anything else: McreatiK.",
                Font.PLAIN, 12.5f, "muted"));
        help.add(head, BorderLayout.NORTH);
        JPanel buttons = Ui.clear(new FlowLayout(FlowLayout.LEFT, 0, 0));
        Ui.Btn wa = new Ui.Btn("WhatsApp +91 99527 58545", Ui.Kind.SECONDARY, "message-circle");
        wa.addActionListener(e -> ctx.actions().browse("https://wa.me/919952758545"));
        Ui.Btn mail = new Ui.Btn("connect@mcreatik.com", Ui.Kind.SECONDARY, "mail");
        mail.addActionListener(e -> ctx.actions().browse("mailto:connect@mcreatik.com"));
        buttons.add(wa);
        buttons.add(javax.swing.Box.createHorizontalStrut(8));
        buttons.add(mail);
        help.add(buttons, BorderLayout.CENTER);
        page.section(help);
    }

    @Override
    public String id() {
        return ID;
    }

    @Override
    public JComponent view() {
        return page;
    }

    @Override
    public void refresh(Snapshot s) {
        Updates.Status u = Updates.get().status();
        updateText.text(u.message() == null ? " " : u.message());
        boolean busy = u.state() == Updates.State.CHECKING || u.state() == Updates.State.DOWNLOADING
                || u.state() == Updates.State.INSTALLING || u.state() == Updates.State.NOT_INSTALLED;
        updateButton.setEnabled(!busy);
        updateButton.setText(u.updateReady() ? "Update to " + u.availableVersion() : "Check for updates");
    }
}
