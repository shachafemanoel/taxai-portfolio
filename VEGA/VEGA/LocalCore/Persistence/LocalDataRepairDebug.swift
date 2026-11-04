#if DEBUG
import Foundation
import SwiftData

/// Debug-only entry points for legacy SwiftData inspection and repair.
/// Not wired into app startup or production UI.
@MainActor
enum LocalDataRepairDebug {
  static func inspect(context: ModelContext) throws -> LocalDataRepairReport {
    try LocalDataRepairService.inspect(context: context)
  }

  static func dryRun(context: ModelContext) throws -> LocalDataRepairReport {
    try LocalDataRepairService.repair(context: context, mode: .dryRun)
  }

  static func apply(context: ModelContext) throws -> LocalDataRepairReport {
    try LocalDataRepairService.repair(context: context, mode: .apply)
  }

  /// Moves the on-disk SwiftData store aside (never deletes). Requires explicit call.
  /// Returns paths of moved files, if any.
  @discardableResult
  static func resetLocalStoreForDebugOnly() throws -> [URL] {
    let storeURL = ModelContainerFactory.persistentStoreURLForDebug
    let parent = storeURL.deletingLastPathComponent()
    let baseName = storeURL.lastPathComponent
    let timestamp = Int(Date().timeIntervalSince1970)
    var moved: [URL] = []

    for suffix in ["", "-shm", "-wal"] {
      let fileURL = parent.appendingPathComponent(baseName + suffix)
      guard FileManager.default.fileExists(atPath: fileURL.path) else { continue }
      let rescue = parent.appendingPathComponent("debug-reset-\(timestamp)-\(fileURL.lastPathComponent)")
      try FileManager.default.moveItem(at: fileURL, to: rescue)
      moved.append(rescue)
    }
    return moved
  }
}
#endif
