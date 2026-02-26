import cassandra from 'cassandra-driver';
import Logger from './helpers/Logger.js';

const client = new cassandra.Client({
  contactPoints: ['127.0.0.1'],
  localDataCenter: 'datacenter1',
  protocolOptions: { port: 9042 }
});

const KEYSPACE = 'social_auth';
const TABLE = 'users';

const migrationQueries = [
  `ALTER TABLE ${KEYSPACE}.${TABLE} ADD twitter_access_token text`,
  `ALTER TABLE ${KEYSPACE}.${TABLE} ADD twitter_refresh_token text`,
  `ALTER TABLE ${KEYSPACE}.${TABLE} ADD twitter_token_expires_at timestamp`,
  `ALTER TABLE ${KEYSPACE}.${TABLE} ADD telegram_bot_token text`,
  `ALTER TABLE ${KEYSPACE}.${TABLE} ADD facebook_id text`,
  `CREATE INDEX IF NOT EXISTS ON ${KEYSPACE}.${TABLE} (facebook_id)`
];

async function migrateDb() {
  try {
    Logger.info('Connecting to ScyllaDB node...');
    await client.connect();
    Logger.info('Connected.');

    for (const query of migrationQueries) {
      try {
        Logger.info(`Executing migration query`, { query });
        await client.execute(query);
        Logger.info('✓ Migration successful');
      } catch (err) {
        if (err.message.includes('already exists') || err.message.includes('Invalid column name')) {
          Logger.warn('⚠ Column already exists or invalid, skipping');
        } else {
          throw err;
        }
      }
    }

    Logger.info('Database migration completed successfully.');
  } catch (err) {
    Logger.error('Error migrating database', err);
  } finally {
    await client.shutdown();
    Logger.info('Connection closed.');
  }
}

migrateDb();
