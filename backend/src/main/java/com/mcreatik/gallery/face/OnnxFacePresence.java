package com.mcreatik.gallery.face;

import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.FloatBuffer;
import java.util.Map;
import java.util.UUID;

import javax.imageio.ImageIO;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import ai.onnxruntime.OnnxTensor;
import ai.onnxruntime.OrtEnvironment;
import ai.onnxruntime.OrtException;
import ai.onnxruntime.OrtSession;

/**
 * {@link FacePresence} with the Ultra-Light face detector (version-RFB-640, MIT licence, about 1.5 MB, see
 * face/ULTRAFACE-LICENSE.txt). The whole photo is checked at 640x480; when that finds nothing sure, its four overlapping
 * quarters are checked too, so small faces far away (a couple across a pool, a crowd at a stage) are still found.
 * The model loads on first use; if it cannot load or a photo cannot be read, every photo counts as having a face.
 */
public class OnnxFacePresence implements FacePresence {

    private static final Logger log = LoggerFactory.getLogger(OnnxFacePresence.class);
    static final String MODEL = "/face/ultraface-rfb-640.onnx";
    private static final int W = 640;
    private static final int H = 480;

    private final float wholeThreshold;
    private final float quarterThreshold;
    private OrtEnvironment env;
    private OrtSession session;
    private String input;
    private boolean broken;

    public OnnxFacePresence(float wholeThreshold, float quarterThreshold) {
        this.wholeThreshold = wholeThreshold;
        this.quarterThreshold = quarterThreshold;
    }

    @Override
    public boolean mayHaveFace(UUID photoId, byte[] jpeg) {
        try {
            BufferedImage image = ImageIO.read(new ByteArrayInputStream(jpeg));
            if (image == null || !ready()) {
                return true;
            }
            return hasFace(image);
        } catch (Exception | LinkageError e) { // a native library or model problem must never stop face search
            log.warn("Face check failed for photo {} (it will be scanned): {}", photoId, e.toString());
            return true;
        }
    }

    /** The decision for a decoded photo. Package-private for tests. */
    boolean hasFace(BufferedImage image) throws OrtException {
        if (score(image) >= wholeThreshold) {
            return true;
        }
        int w = image.getWidth();
        int h = image.getHeight();
        int tw = w / 2 + w / 8; // quarters overlap by a quarter, so a face on a seam is whole in one of them
        int th = h / 2 + h / 8;
        for (int x : new int[] {0, w - tw}) {
            for (int y : new int[] {0, h - th}) {
                if (score(image.getSubimage(x, y, tw, th)) >= quarterThreshold) {
                    return true;
                }
            }
        }
        return false;
    }

    private synchronized boolean ready() {
        if (session != null) {
            return true;
        }
        if (broken) {
            return false;
        }
        try (InputStream in = OnnxFacePresence.class.getResourceAsStream(MODEL)) {
            if (in == null) {
                throw new IOException("model " + MODEL + " is missing");
            }
            byte[] model = in.readAllBytes();
            env = OrtEnvironment.getEnvironment();
            OrtSession.SessionOptions options = new OrtSession.SessionOptions();
            options.setIntraOpNumThreads(1); // a small server: leave the other cores to uploads and image processing
            session = env.createSession(model, options);
            input = session.getInputNames().iterator().next();
            log.info("Face check ready: photos with no face are not sent to the face engine");
            return true;
        } catch (Exception | LinkageError e) {
            broken = true;
            log.error("Face check unavailable, every photo will be scanned: {}", e.toString());
            return false;
        }
    }

    /** The detector's highest face score for this picture, stretched to 640x480 as the model was trained. */
    private float score(BufferedImage picture) throws OrtException {
        BufferedImage scaled = new BufferedImage(W, H, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = scaled.createGraphics();
        try {
            g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
            g.drawImage(picture, 0, 0, W, H, null);
        } finally {
            g.dispose();
        }
        int[] rgb = scaled.getRGB(0, 0, W, H, null, 0, W);
        float[] chw = new float[3 * W * H];
        int plane = W * H;
        for (int i = 0; i < plane; i++) {
            int p = rgb[i];
            chw[i] = (((p >> 16) & 0xff) - 127f) / 128f;
            chw[plane + i] = (((p >> 8) & 0xff) - 127f) / 128f;
            chw[2 * plane + i] = ((p & 0xff) - 127f) / 128f;
        }
        float best = 0f;
        synchronized (this) {
            try (OnnxTensor tensor = OnnxTensor.createTensor(env, FloatBuffer.wrap(chw), new long[] {1, 3, H, W});
                 OrtSession.Result result = session.run(Map.of(input, tensor))) {
                float[][] scores = ((float[][][]) result.get(0).getValue())[0]; // [anchors][background, face]
                for (float[] s : scores) {
                    best = Math.max(best, s[1]);
                }
            }
        }
        return best;
    }
}
