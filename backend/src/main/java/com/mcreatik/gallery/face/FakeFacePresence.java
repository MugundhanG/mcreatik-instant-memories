package com.mcreatik.gallery.face;

import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/** Tests only (the check switched off): every photo has a face unless a test says otherwise. */
public class FakeFacePresence implements FacePresence {

    private final Set<UUID> noFace = ConcurrentHashMap.newKeySet();

    @Override
    public boolean mayHaveFace(UUID photoId, byte[] jpeg) {
        return !noFace.contains(photoId);
    }

    public void noFaceIn(UUID photoId) {
        noFace.add(photoId);
    }

    public void reset() {
        noFace.clear();
    }
}
