/**
 * Read-only migration audit for Osek/VEGA local stores and one Firebase user.
 * It never deletes, updates, uploads, or rewrites source data.
 */
import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { getFirebaseAdminFirestore, getFirebaseAdminStorage } from '@/lib/firebase/admin';

type LocalAudit = {
  path: string;
  available: boolean;
  tables?: Record<string, number>;
  duplicate_document_checksum_groups?: number;
  missing_source_references?: number;
  conflict_records?: number;
  error?: string;
};

function argument(name: string) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function auditSQLite(path: string | undefined): LocalAudit | null {
  if (!path) return null;
  if (!existsSync(path)) return { path, available: false, error: 'file_not_found' };
  const tablesResult = spawnSync('sqlite3', [path, '-json', "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name"], {
    encoding: 'utf8',
  });
  if (tablesResult.status !== 0) {
    return { path, available: false, error: 'sqlite3_unavailable_or_store_unreadable' };
  }
  const names = (JSON.parse(tablesResult.stdout || '[]') as Array<{ name: string }>).map((entry) => entry.name);
  const relevant = names.filter((name) => /DOCUMENT|FILE|BANK|TRANSACTION|IMPORT/i.test(name));
  const counts: Record<string, number> = {};
  for (const table of relevant) {
    const result = spawnSync('sqlite3', [path, `SELECT COUNT(*) FROM "${table.replaceAll('"', '""')}"`], {
      encoding: 'utf8',
    });
    if (result.status === 0) counts[table] = Number(result.stdout.trim() || 0);
  }

  const documentTable = names.find((name) => name === 'ZDOCUMENTENTITY');
  const fileTable = names.find((name) => name === 'ZDOCUMENTFILEENTITY');
  const scalar = (sql: string) => {
    const result = spawnSync('sqlite3', [path, sql], { encoding: 'utf8' });
    return result.status === 0 ? Number(result.stdout.trim() || 0) : 0;
  };
  const columns = (table: string) => {
    const result = spawnSync('sqlite3', [path, '-json', `PRAGMA table_info("${table}")`], { encoding: 'utf8' });
    if (result.status !== 0) return new Set<string>();
    return new Set((JSON.parse(result.stdout || '[]') as Array<{ name: string }>).map((entry) => entry.name));
  };

  const documentColumns = documentTable ? columns(documentTable) : new Set<string>();
  const fileColumns = fileTable ? columns(fileTable) : new Set<string>();
  const duplicateDocumentChecksumGroups =
    documentTable && documentColumns.has('ZCHECKSUM')
      ? scalar(
          `SELECT COUNT(*) FROM (SELECT ZCHECKSUM FROM "${documentTable}" WHERE ZCHECKSUM IS NOT NULL AND ZCHECKSUM != '' GROUP BY ZCHECKSUM HAVING COUNT(*) > 1)`,
        )
      : 0;
  const missingSourceReferences =
    fileTable && fileColumns.has('ZLOCALPATH')
      ? scalar(
          `SELECT COUNT(*) FROM "${fileTable}" WHERE (ZLOCALPATH IS NULL OR ZLOCALPATH = '')${fileColumns.has('ZSTORAGEPATH') ? " AND (ZSTORAGEPATH IS NULL OR ZSTORAGEPATH = '')" : ''}${fileColumns.has('ZDRIVEFILEID') ? " AND (ZDRIVEFILEID IS NULL OR ZDRIVEFILEID = '')" : ''}`,
        )
      : 0;
  const conflictPredicates = [
    documentColumns.has('ZSYNCSTATE') ? "ZSYNCSTATE = 'conflict'" : null,
    documentColumns.has('ZVALIDATIONSTATUS') ? "ZVALIDATIONSTATUS = 'conflict'" : null,
  ].filter((predicate): predicate is string => predicate !== null);
  const conflictRecords =
    documentTable && conflictPredicates.length > 0
      ? scalar(`SELECT COUNT(*) FROM "${documentTable}" WHERE ${conflictPredicates.join(' OR ')}`)
      : 0;

  return {
    path,
    available: true,
    tables: counts,
    duplicate_document_checksum_groups: duplicateDocumentChecksumGroups,
    missing_source_references: missingSourceReferences,
    conflict_records: conflictRecords,
  };
}

async function auditFirebase(userId: string | undefined) {
  const firestore = getFirebaseAdminFirestore();
  if (!firestore) return { available: false, reason: 'firebase_not_configured' };
  if (!userId && process.argv.includes('--single-user')) {
    const users = await firestore.collection('users').limit(2).get();
    if (users.size === 1) userId = users.docs[0].id;
    else return { available: false, reason: `single_user_selection_requires_exactly_one_user_found_${users.size}` };
  }
  if (!userId) return { available: false, reason: 'pass --user-id or --single-user to audit safely' };
  const user = firestore.collection('users').doc(userId);
  const collections = ['invoices', 'expenses', 'scanJobs', 'bankStatementImports', 'bankTransactions'];
  const counts: Record<string, number> = {};
  const documentChecksumOwners = new Map<string, string[]>();
  const allChecksumOwners = new Map<string, string[]>();
  let missingSourceReferences = 0;
  let conflictRecords = 0;
  for (const collection of collections) {
    const snapshot = await user.collection(collection).get();
    counts[collection] = snapshot.size;
    if (collection !== 'invoices' && collection !== 'expenses' && collection !== 'scanJobs') continue;
    for (const document of snapshot.docs) {
      const value = document.data();
      const checksum = String(value.fileChecksum || value.checksum || '');
      if (checksum) {
        allChecksumOwners.set(checksum, [...(allChecksumOwners.get(checksum) || []), `${collection}/${document.id}`]);
        if (collection === 'invoices' || collection === 'expenses') {
          documentChecksumOwners.set(checksum, [
            ...(documentChecksumOwners.get(checksum) || []),
            `${collection}/${document.id}`,
          ]);
        }
      }
      if (!value.storageRef && !value.storagePath && !value.driveFileId && !value.sourceFileUrl) {
        missingSourceReferences += 1;
      }
      if (value.syncState === 'conflict' || value.validationStatus === 'conflict') conflictRecords += 1;
    }
  }
  const duplicateChecksumGroups = [...documentChecksumOwners.values()].filter((owners) => owners.length > 1).length;
  const linkedChecksumGroups = [...allChecksumOwners.values()].filter((owners) => owners.length > 1).length;
  const storage = getFirebaseAdminStorage();
  let storageObjectCount: number | null = null;
  if (storage) {
    const [files] = await storage.bucket().getFiles({ prefix: `users/${userId}/` });
    storageObjectCount = files.length;
  }
  return {
    available: true,
    counts,
    duplicate_document_checksum_groups: duplicateChecksumGroups,
    cross_layer_checksum_link_groups: linkedChecksumGroups,
    missing_source_references: missingSourceReferences,
    conflict_records: conflictRecords,
    storage_object_count: storageObjectCount,
  };
}

async function main() {
  const report = {
    mode: 'dry_run',
    generated_at: new Date().toISOString(),
    osek: auditSQLite(argument('--osek-store')),
    vega: auditSQLite(argument('--vega-store')),
    firebase: await auditFirebase(argument('--user-id')),
    mutations: 0,
  };
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
}

void main().catch((error) => {
  process.stderr.write(`audit_failed:${error instanceof Error ? error.name : 'unknown'}\n`);
  process.exitCode = 1;
});
