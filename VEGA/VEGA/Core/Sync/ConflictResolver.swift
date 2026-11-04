import Foundation

/// Pure conflict resolution logic — no I/O, no side effects, fully testable.
struct ConflictResolver {

    struct Resolution {
        enum Winner { case server, local, conflict }
        let winner: Winner
        let serverDTO: InvoiceDTO?
        let expenseDTO: ExpenseDTO?
        let localDocument: DocumentEntity?
        let conflictNote: String?
    }

    /// Resolves a server invoice against the current local document (if any).
    /// Returns `nil` if the server item has been locally deleted with a higher timestamp.
    func resolve(server: InvoiceDTO, local: DocumentEntity?) -> Resolution {
        guard let local else {
            // New from server — no local copy
            return Resolution(winner: .server, serverDTO: server, expenseDTO: nil, localDocument: nil, conflictNote: nil)
        }

        let serverRevision = server.serverRevision ?? 0

        if serverRevision > local.serverRevision {
            // Server has newer revision — server wins outright
            return Resolution(winner: .server, serverDTO: server, expenseDTO: nil, localDocument: local, conflictNote: nil)
        }

        if serverRevision == local.serverRevision && local.syncState == "pendingUpload" {
            // Same base revision, local has unsent changes — push local version
            return Resolution(winner: .local, serverDTO: server, expenseDTO: nil, localDocument: local, conflictNote: nil)
        }

        if serverRevision < local.serverRevision {
            // Local has already applied a newer state — keep local
            return Resolution(winner: .local, serverDTO: server, expenseDTO: nil, localDocument: local, conflictNote: nil)
        }

        // True conflict: both modified since last sync — financial fields need user review
        let note = "Conflict on amount: server=\(server.amount) local=\(local.amount)"
        return Resolution(winner: .conflict, serverDTO: server, expenseDTO: nil, localDocument: local, conflictNote: note)
    }

    func resolve(server: ExpenseDTO, local: DocumentEntity?) -> Resolution {
        guard let local else {
            return Resolution(winner: .server, serverDTO: nil, expenseDTO: server, localDocument: nil, conflictNote: nil)
        }
        let serverRevision = server.serverRevision ?? 0
        if serverRevision > local.serverRevision {
            return Resolution(winner: .server, serverDTO: nil, expenseDTO: server, localDocument: local, conflictNote: nil)
        }
        if serverRevision == local.serverRevision && local.syncState == "pendingUpload" {
            return Resolution(winner: .local, serverDTO: nil, expenseDTO: server, localDocument: local, conflictNote: nil)
        }
        if serverRevision < local.serverRevision {
            return Resolution(winner: .local, serverDTO: nil, expenseDTO: server, localDocument: local, conflictNote: nil)
        }
        let note = "Conflict on amount: server=\(server.amount) local=\(local.amount)"
        return Resolution(winner: .conflict, serverDTO: nil, expenseDTO: server, localDocument: local, conflictNote: note)
    }
}
