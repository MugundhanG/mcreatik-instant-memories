package com.mcreatik.uploader.source;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.ArrayDeque;
import java.util.List;

import org.junit.jupiter.api.Test;

import com.mcreatik.uploader.config.CameraWifi;

class HotspotKeeperTest {

    @Test
    void followsWhatWindowsSays() {
        var answers = new ArrayDeque<>(List.of(new WindowsHotspot.Result(WindowsHotspot.State.ON, null),
                new WindowsHotspot.Result(WindowsHotspot.State.NO_SOURCE, null),
                new WindowsHotspot.Result(WindowsHotspot.State.ON, null)));
        HotspotKeeper keeper = new HotspotKeeper(CameraWifi.fresh().withEnabled(true), answers::poll);
        assertThat(keeper.lastCheck()).isNull();
        keeper.checkNow();
        assertThat(keeper.last().state()).isEqualTo(WindowsHotspot.State.ON);
        keeper.checkNow(); // the phone hotspot dropped: nothing to share for a moment
        assertThat(keeper.last().state()).isEqualTo(WindowsHotspot.State.NO_SOURCE);
        keeper.checkNow(); // back on by itself, same address for the camera
        assertThat(keeper.last().state()).isEqualTo(WindowsHotspot.State.ON);
        assertThat(keeper.lastCheck()).isNotNull();
    }
}
