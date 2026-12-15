package vn.codegym.smartcafe.customersession;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/customer/tables/qr")
class CustomerTableController {
    private final CustomerTableService service;
    private final GuestTableSessionService guests;

    CustomerTableController(CustomerTableService service, GuestTableSessionService guests) {
        this.service = service;
        this.guests = guests;
    }

    @GetMapping("/{qrPublicId}")
    CustomerTableService.TableContext resolve(@PathVariable String qrPublicId) {
        return service.resolve(qrPublicId);
    }

    record Join(String joinProof, String attemptId) {}

    @PostMapping(path = "/{qrPublicId}/join", consumes = MediaType.APPLICATION_JSON_VALUE)
    ResponseEntity<GuestTableSessionService.Joined> join(@PathVariable String qrPublicId, @RequestBody Join command,
            HttpServletRequest request) {
        rejectCrossSite(request);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(guests.join(qrPublicId,
                command == null ? null : command.joinProof(), command == null ? null : command.attemptId()));
    }

    // Browser-driven mutations are same-origin; explicit header clients without metadata remain supported.
    static void rejectCrossSite(HttpServletRequest request) {
        String site = request.getHeader("Sec-Fetch-Site");
        if ("cross-site".equalsIgnoreCase(site) || "same-site".equalsIgnoreCase(site)) {
            throw new CustomerTableException(HttpStatus.FORBIDDEN, "Yêu cầu phải được gửi từ trang của quán.");
        }
    }
}
