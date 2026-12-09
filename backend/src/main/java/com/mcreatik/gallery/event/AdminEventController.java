package com.mcreatik.gallery.event;

import java.util.List;
import java.util.UUID;

import jakarta.validation.Valid;

import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import com.mcreatik.gallery.auth.CurrentAdmin;

@RestController
@RequestMapping("/api/admin/events")
public class AdminEventController {

    private final EventService events;
    private final com.mcreatik.gallery.auth.StudioBranding branding;

    public AdminEventController(EventService events, com.mcreatik.gallery.auth.StudioBranding branding) {
        this.events = events;
        this.branding = branding;
    }

    /** The logo of the studio that owns the event (its printed event and table cards); 404 when there is none. */
    @GetMapping("/{eventId}/logo")
    public org.springframework.http.ResponseEntity<byte[]> logo(Authentication auth, @PathVariable UUID eventId) {
        UUID owner = events.owned(CurrentAdmin.id(auth), eventId).getOwnerId();
        return com.mcreatik.gallery.auth.AccountController.logoResponse(branding.logoFile(owner));
    }

    @GetMapping
    public List<EventDtos.EventSummary> list(Authentication auth) {
        return events.list(CurrentAdmin.id(auth));
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public EventDtos.EventDetail create(Authentication auth, @Valid @RequestBody EventDtos.CreateEventRequest request) {
        return events.create(CurrentAdmin.id(auth), request);
    }

    @GetMapping("/{eventId}")
    public EventDtos.EventDetail get(Authentication auth, @PathVariable UUID eventId) {
        return events.get(CurrentAdmin.id(auth), eventId);
    }

    @PatchMapping("/{eventId}")
    public EventDtos.EventDetail update(Authentication auth, @PathVariable UUID eventId,
                                        @Valid @RequestBody EventDtos.UpdateEventRequest request) {
        return events.update(CurrentAdmin.id(auth), eventId, request);
    }

    /** Turn the guests' gallery and the couple's gallery on or off (the studio on its own event; see EventService). */
    @PatchMapping("/{eventId}/access")
    public EventDtos.EventDetail access(Authentication auth, @PathVariable UUID eventId,
                                        @RequestBody EventDtos.GalleryAccessRequest request) {
        return events.setGalleryAccess(CurrentAdmin.id(auth), eventId, request);
    }

    @DeleteMapping("/{eventId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(Authentication auth, @PathVariable UUID eventId) {
        events.delete(CurrentAdmin.id(auth), eventId);
    }

    /** {@code confirmName}: the event's name typed again, so photos are never deleted by a slip of the finger. */
    public record DeletePhotosRequest(String confirmName) {
    }

    /**
     * The studio deletes all photos of an event to free storage (storage plans are reusable). The event record, its
     * payments and its stats stay; guests and the couple see that the gallery has closed. This cannot be undone.
     */
    @PostMapping("/{eventId}/delete-photos")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deletePhotos(Authentication auth, @PathVariable UUID eventId, @RequestBody DeletePhotosRequest request) {
        events.deletePhotosByStudio(CurrentAdmin.id(auth), eventId, request == null ? null : request.confirmName());
    }

    @GetMapping("/{eventId}/stats")
    public EventDtos.EventStats stats(Authentication auth, @PathVariable UUID eventId) {
        return events.stats(CurrentAdmin.id(auth), eventId);
    }
}
