package com.mcreatik.gallery.face;

import java.util.UUID;

/**
 * A cheap local check run before a guest photo goes to the face engine: AWS bills every photo it scans, with or without a
 * face, so decor, rings, food and hands are not sent. It must lean towards "yes": a missed face means a guest misses a
 * photo, a wrong "yes" only costs one scan.
 */
public interface FacePresence {

    /** False only when the photo surely has no face; any doubt or error is true. */
    boolean mayHaveFace(UUID photoId, byte[] jpeg);

    /** No check: every photo is scanned (the check is switched off). */
    FacePresence ALWAYS = (photoId, jpeg) -> true;
}
