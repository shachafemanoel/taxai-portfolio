enum ActiveRecordFilter {
    static func isActive(_ document: DocumentEntity) -> Bool {
        document.isDeleted == false
    }

    static func documents(_ documents: [DocumentEntity]) -> [DocumentEntity] {
        documents.filter(isActive)
    }
}
