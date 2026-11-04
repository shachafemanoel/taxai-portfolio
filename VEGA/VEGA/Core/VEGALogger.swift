import os

extension Logger {
    private static let subsystem = "com.vega.app"

    static let network     = Logger(subsystem: subsystem, category: "Network")
    static let sync        = Logger(subsystem: subsystem, category: "Sync")
    static let scanner     = Logger(subsystem: subsystem, category: "Scanner")
    static let auth        = Logger(subsystem: subsystem, category: "Auth")
    static let navigation  = Logger(subsystem: subsystem, category: "Navigation")
    static let persistence = Logger(subsystem: subsystem, category: "Persistence")
    static let documents   = Logger(subsystem: subsystem, category: "Documents")
    static let gmail       = Logger(subsystem: subsystem, category: "Gmail")
    static let dashboard   = Logger(subsystem: subsystem, category: "Dashboard")
    static let vat         = Logger(subsystem: subsystem, category: "VAT")
    static let review      = Logger(subsystem: subsystem, category: "ReviewQueue")
}
