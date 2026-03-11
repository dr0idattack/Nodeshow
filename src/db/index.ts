import fs from 'fs';
import path from 'path';
import Database from 'better-sqlite3';
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { eq } from 'drizzle-orm';
import { configStore } from './schema';

export type ConfigKey = 'settings' | 'songs' | 'song_fingerprints' | 'dmx_engine';

let db: BetterSQLite3Database | null = null;
let sqliteDb: ReturnType<typeof Database> | null = null;

export function initializeDatabase(appPath: string): void {
    if (db && sqliteDb) {
        return;
    }

    const configDir = path.join(appPath, 'config');
    if (!fs.existsSync(configDir)) {
        fs.mkdirSync(configDir, { recursive: true });
    }
    const dbPath = path.join(configDir, 'nodeshow.db');
    sqliteDb = new Database(dbPath);
    db = drizzle(sqliteDb);

    const migrationsFolder = path.join(appPath, 'drizzle');
    if (fs.existsSync(migrationsFolder)) {
        migrate(db, { migrationsFolder });
    }
}

export function getConfigValue<T>(key: ConfigKey, filePath?: string): T | null {
    const fileValue = filePath ? loadConfigFromFile(filePath) : null;
    if (!db) {
        return fileValue as T | null;
    }

    const row = db.select().from(configStore).where(eq(configStore.key, key)).get();
    if (filePath && fileValue !== null) {
        const fileMtime = safeMtimeMs(filePath);
        const dbUpdatedAt = row?.updatedAt instanceof Date ? row.updatedAt.getTime() : 0;
        const shouldPreferFile = !row || (fileMtime !== null && fileMtime > dbUpdatedAt);
        if (shouldPreferFile) {
            setConfigValue(key, fileValue);
            return fileValue as T;
        }
    }

    if (!row) {
        return fileValue as T | null;
    }

    try {
        return JSON.parse(row.value) as T;
    } catch {
        return fileValue as T | null;
    }
}

export function setConfigValue<T>(key: ConfigKey, value: T): void {
    if (!db) {
        return;
    }
    const serialized = JSON.stringify(value);
    const updatedAt = new Date();
    db.insert(configStore)
        .values({ key, value: serialized, updatedAt })
        .onConflictDoUpdate({
            target: configStore.key,
            set: { value: serialized, updatedAt },
        })
        .run();
}

export function exportConfigToFile(filePath: string, value: unknown): void {
    const configDir = path.dirname(filePath);
    if (!fs.existsSync(configDir)) {
        fs.mkdirSync(configDir, { recursive: true });
    }
    fs.writeFileSync(filePath, JSON.stringify(value, null, 2));
}

function loadConfigFromFile(filePath: string): unknown | null {
    if (!fs.existsSync(filePath)) {
        return null;
    }

    try {
        const raw = fs.readFileSync(filePath, 'utf8');
        return JSON.parse(raw);
    } catch {
        return null;
    }
}

function safeMtimeMs(filePath: string): number | null {
    try {
        return fs.statSync(filePath).mtimeMs;
    } catch {
        return null;
    }
}

export function getDatabasePath(appPath: string): string {
    return path.join(appPath, 'config', 'nodeshow.db');
}
