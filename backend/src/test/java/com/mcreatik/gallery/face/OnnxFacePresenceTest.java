package com.mcreatik.gallery.face;

import static org.assertj.core.api.Assertions.assertThat;

import java.awt.Color;
import java.awt.GradientPaint;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.util.UUID;

import javax.imageio.ImageIO;

import org.junit.jupiter.api.Test;

/** The real detector, with drawn pictures only (never client photos). */
class OnnxFacePresenceTest {

    private final OnnxFacePresence check = new OnnxFacePresence(0.5f, 0.7f);

    private static byte[] jpeg(BufferedImage image) throws Exception {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(image, "jpg", out);
        return out.toByteArray();
    }

    @Test
    void aPlainPictureHasNoFace() throws Exception {
        BufferedImage image = new BufferedImage(1600, 1067, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = image.createGraphics();
        g.setPaint(new GradientPaint(0, 0, new Color(240, 214, 190), 1600, 1067, new Color(120, 60, 70)));
        g.fillRect(0, 0, 1600, 1067);
        g.dispose();
        assertThat(check.mayHaveFace(UUID.randomUUID(), jpeg(image))).isFalse();
    }

    @Test
    void anUnreadablePictureIsSentAnyway() {
        assertThat(check.mayHaveFace(UUID.randomUUID(), new byte[] {1, 2, 3})).isTrue();
    }

    @Test
    void aMissingModelMeansEveryPhotoIsSent() throws Exception {
        OnnxFacePresence broken = new OnnxFacePresence(0.5f, 0.7f) {
            @Override
            boolean hasFace(BufferedImage image) {
                throw new UnsatisfiedLinkError("no native library");
            }
        };
        BufferedImage image = new BufferedImage(64, 64, BufferedImage.TYPE_INT_RGB);
        assertThat(broken.mayHaveFace(UUID.randomUUID(), jpeg(image))).isTrue();
    }
}
