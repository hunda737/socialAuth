import cassandra from 'cassandra-driver';
import Logger from './helpers/Logger.js';

const client = new cassandra.Client({
  contactPoints: ['127.0.0.1'],
  localDataCenter: 'datacenter1',
  protocolOptions: { port: 9042 }
});

const KEYSPACE = 'social_auth';
const TABLE = 'users';

const queries = [
  // Create Keyspace
  `CREATE KEYSPACE IF NOT EXISTS ${KEYSPACE} 
   WITH replication = {'class': 'SimpleStrategy', 'replication_factor': '1' }`,

  // Create Table
  `CREATE TABLE IF NOT EXISTS ${KEYSPACE}.${TABLE} (
    user_id uuid PRIMARY KEY,
    email text,
    twitter_id text,
    telegram_id text,
    facebook_id text,
    linked_accounts text,
    twitter_access_token text,
    twitter_refresh_token text,
    twitter_token_expires_at timestamp,
    telegram_bot_token text,
    created_at timestamp,
    updated_at timestamp
  )`,

  // Create Indexes
  `CREATE INDEX IF NOT EXISTS ON ${KEYSPACE}.${TABLE} (email)`,
  `CREATE INDEX IF NOT EXISTS ON ${KEYSPACE}.${TABLE} (twitter_id)`,
  `CREATE INDEX IF NOT EXISTS ON ${KEYSPACE}.${TABLE} (telegram_id)`,
  `CREATE INDEX IF NOT EXISTS ON ${KEYSPACE}.${TABLE} (facebook_id)`
];

async function initDb() {
  try {
    Logger.info('Connecting to ScyllaDB node...');
    await client.connect();
    Logger.info('Connected.');

    for (const query of queries) {
      Logger.info(`Executing schema query`, { query });
      await client.execute(query);
    }

    Logger.info('Database initialized successfully.');
  } catch (err) {
    Logger.error('Error initializing database', err);
  } finally {
    await client.shutdown();
    Logger.info('Connection closed.');
  }
}

initDb();
