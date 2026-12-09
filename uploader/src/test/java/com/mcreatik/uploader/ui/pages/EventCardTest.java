package com.mcreatik.uploader.ui.pages;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.LocalDate;

import org.junit.jupiter.api.Test;

class EventCardTest {

    private static final LocalDate TODAY = LocalDate.parse("2026-12-08");

    @Test
    void todaysEventIsFine() {
        assertThat(EventCard.notToday(TODAY, TODAY)).isNull();
        assertThat(EventCard.notToday(TODAY.minusDays(1), TODAY)).isNull(); // an evening event, after midnight
        assertThat(EventCard.notToday(null, TODAY)).isNull();
    }

    @Test
    void anOldEventStillConnectedIsFlagged() {
        assertThat(EventCard.notToday(LocalDate.parse("2026-11-30"), TODAY)).contains("earlier event");
        assertThat(EventCard.notToday(TODAY.plusDays(5), TODAY)).contains("later event");
    }
}
