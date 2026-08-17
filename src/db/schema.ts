import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const configStore = sqliteTable('config_store', {
    key: text('key').primaryKey(),
    value: text('value').notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
});
