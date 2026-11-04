import Foundation

enum ZIPPackageBuilder {
    static func buildArchive(summary: Data, documents: [DocumentEntity]) -> Data {
        var data = Data("VEGA-PACKAGE\n".utf8)
        data.append(summary)
        data.append(Data("\nDOCUMENTS:\n".utf8))
        for doc in documents {
            data.append(Data("\(doc.id),\(doc.supplierName ?? ""),\(doc.totalAmountMinor)\n".utf8))
        }
        return data
    }
}
