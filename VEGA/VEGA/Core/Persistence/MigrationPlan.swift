import SwiftData

struct VEGAMigrationPlan: SchemaMigrationPlan {
    static let schemas: [any VersionedSchema.Type] = [SchemaV1.self, SchemaV3.self, SchemaV5.self, SchemaV6.self, SchemaV7.self, SchemaV8.self, SchemaV9.self]
    static let stages: [MigrationStage] = [migrateV1toV3, migrateV3toV5, migrateV5toV6, migrateV6toV7, migrateV7toV8, migrateV8toV9]

    // Lightweight: adds ExtractionJobEntity table for background Vision extraction queue.
    // V2 is removed — it was identical to V1 in schema hash (same DocumentEntity class),
    // which caused 'Duplicate version checksums across stages detected' crash at launch.
    // V4 is likewise skipped — storageUrl/storagePath/exchangeRate/originalAmountMinor/
    // vatExemptSupplier are all optional and SwiftData applies them via implicit lightweight
    // migration when the runtime model diverges from the stored V3 schema.
    static let migrateV1toV3 = MigrationStage.lightweight(
        fromVersion: SchemaV1.self,
        toVersion: SchemaV3.self
    )

    // Lightweight: adds platformSource (origin platform) and attachmentLocalPath (user-attached
    // receipt) to DocumentEntity. Both columns are optional — no data transform required.
    static let migrateV3toV5 = MigrationStage.lightweight(
        fromVersion: SchemaV3.self,
        toVersion: SchemaV5.self
    )

    // Lightweight: adds per-entity sync cursors to AppSettingsEntity
    // (lastInvoiceSyncAt, lastExpenseSyncAt, lastTombstoneSyncAt — all optional).
    static let migrateV5toV6 = MigrationStage.lightweight(
        fromVersion: SchemaV5.self,
        toVersion: SchemaV6.self
    )

    static let migrateV6toV7 = MigrationStage.lightweight(
        fromVersion: SchemaV6.self,
        toVersion: SchemaV7.self
    )

    // Lightweight: removes unused local-first entities (TransactionEntity, TaxPeriodEntity,
    // SourceImportEntity) that had no real consumers after removing the dead
    // transaction-matching/credit-import code.
    static let migrateV7toV8 = MigrationStage.lightweight(fromVersion: SchemaV7.self, toVersion: SchemaV8.self)
    static let migrateV8toV9 = MigrationStage.lightweight(fromVersion: SchemaV8.self, toVersion: SchemaV9.self)
}
