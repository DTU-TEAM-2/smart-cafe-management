package vn.codegym.smartcafe.tables;

import java.net.URI;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.dao.DataAccessException;
import org.springframework.http.HttpStatus;

@RestController
@RequestMapping("/api/v1/admin/tables")
@PreAuthorize("hasRole('ADMIN')")
public class TableManagementController {
    private final TableManagementService service;

    public TableManagementController(TableManagementService service) { this.service = service; }

    @GetMapping
    public TableManagementService.Page list(@RequestParam(required = false) String field,
            @RequestParam(required = false) String keyword, @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "10") int size) {
        return service.list(field, keyword, page, size);
    }

    @GetMapping("/{id}")
    public TableManagementService.Table get(@PathVariable long id) { return service.get(id); }

    @PostMapping
    public ResponseEntity<TableManagementService.Table> create(@RequestBody TableManagementService.Create command) {
        var table = service.create(command);
        return ResponseEntity.created(URI.create("/api/v1/admin/tables/" + table.id())).body(table);
    }

    @PatchMapping("/{id}")
    public TableManagementService.Table edit(@PathVariable long id, @RequestBody TableManagementService.Edit command) {
        return service.edit(id, command);
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> archive(@PathVariable long id, @RequestParam String expectedVersion) {
        long version;
        try {
            if (!expectedVersion.matches("0|[1-9][0-9]{0,18}")) throw new NumberFormatException();
            version = Long.parseLong(expectedVersion);
        } catch (NumberFormatException invalid) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Some of fields are invalid!");
        }
        service.archive(id, version);
        return ResponseEntity.noContent().build();
    }

    @ExceptionHandler(ResponseStatusException.class)
    public ProblemDetail problem(ResponseStatusException failure) {
        return ProblemDetail.forStatusAndDetail(failure.getStatusCode(), failure.getReason());
    }

    @ExceptionHandler(DataAccessException.class)
    public ProblemDetail unavailable() {
        return ProblemDetail.forStatusAndDetail(HttpStatus.SERVICE_UNAVAILABLE,
                "Không thể truy cập dữ liệu bàn lúc này. Vui lòng tải lại.");
    }
}
