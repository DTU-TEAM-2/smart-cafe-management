package vn.codegym.smartcafe.customersession;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import vn.codegym.smartcafe.auth.UserRecord;

@RestController
@RequestMapping("/api/v1/admin/tables")
@PreAuthorize("hasRole('ADMIN')")
class AdminGuestTableSessionController {
    private final GuestTableSessionService service;

    AdminGuestTableSessionController(GuestTableSessionService service) { this.service = service; }

    @PostMapping("/{tableId}/guest-session")
    ResponseEntity<GuestTableSessionService.Opened> open(@PathVariable long tableId,
            @AuthenticationPrincipal UserRecord actor, HttpServletRequest request) {
        CustomerTableController.rejectCrossSite(request);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(service.open(tableId, actor));
    }
}
