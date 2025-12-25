import cassandra from 'cassandra-driver';
import Logger from './Logger.js';

const client = new cassandra.Client({
  contactPoints: ['127.0.0.1'],
  localDataCenter: 'datacenter1',
  keyspace: 'social_auth',
  protocolOptions: { port: 9042 }
});

// Connect on module load
let isConnected = false;
async function ensureConnection() {
  if (!isConnected) {
    try {
      await client.connect();
      isConnected = true;
      Logger.info('Connected to social_auth keyspace');
    } catch (err) {
      Logger.error('ScyllaDb Connection failed', err);
      throw err;
    }
  }
}

export default class ScyllaDb {
  static getClient() {
    return client;
  }
  /**
   * Get a single item by primary key
   * @param {string} tableName 
   * @param {Object} key - Primary key object, e.g., { user_id: 'uuid' }
   * @returns {Promise<Object|null>}
   */
  static async getItem(tableName, key) {
    await ensureConnection();

    const keyNames = Object.keys(key);
    const whereClauses = keyNames.map(k => `${k} = ?`).join(' AND ');
    const values = keyNames.map(k => key[k]);

    const query = `SELECT * FROM ${tableName} WHERE ${whereClauses}`;
    const result = await client.execute(query, values, { prepare: true });

    if (result.rows.length === 0) return null;

    // Convert Row to plain object and parse JSON fields
    const row = result.rows[0];
    const obj = {};

    for (const [key, value] of Object.entries(row)) {
      // Simple heuristic: if it looks like a JSON object/array string, try to parse it
      // Note: In a strict schema, you might want to know which fields are JSON.
      // For now, we keep the original behavior of checking specific fields or just returning as is.
      // Given the requirement for generic crud, we'll return the value as is from the DB driver.
      // The driver handles basic types. If you store JSON as text, you might need to manual parse.
      // For this specific 'User' implementation, we will handle parsing in the User class or here if we know the schema.
      // Let's keep it simple: return raw values. The User class can handle deserialization if needed.
      obj[key] = value;
    }

    return obj;
  }

  /**
   * Put/insert a new item (or overwrite if exists)
   * @param {string} tableName 
   * @param {Object} item - Complete item object
   * @returns {Promise<boolean>}
   */
  static async putItem(tableName, item) {
    await ensureConnection();

    // Convert objects/arrays to JSON strings if they are not native DB types?
    // Cassandra driver handles some types. For complex objects, stringify.
    const processedItem = {};
    for (const [key, value] of Object.entries(item)) {
      if (typeof value === 'object' && value !== null && !Array.isArray(value) && !(value instanceof Date)) {
        processedItem[key] = JSON.stringify(value);
      } else if (Array.isArray(value)) {
        processedItem[key] = JSON.stringify(value);
      } else {
        processedItem[key] = value;
      }
    }

    const columns = Object.keys(processedItem).join(', ');
    const placeholders = Object.keys(processedItem).map(() => '?').join(', ');
    const values = Object.values(processedItem);

    const query = `INSERT INTO ${tableName} (${columns}) VALUES (${placeholders})`;
    await client.execute(query, values, { prepare: true });

    return true;
  }

  /**
   * Update an existing item
   * @param {string} tableName 
   * @param {Object} key - Primary key
   * @param {Object} updates - Fields to update
   * @returns {Promise<boolean>}
   */
  static async updateItem(tableName, key, updates) {
    await ensureConnection();

    // Convert objects/arrays to JSON strings
    const processedUpdates = {};
    for (const [k, value] of Object.entries(updates)) {
      if (typeof value === 'object' && value !== null && !Array.isArray(value) && !(value instanceof Date)) {
        processedUpdates[k] = JSON.stringify(value);
      } else if (Array.isArray(value)) {
        processedUpdates[k] = JSON.stringify(value);
      } else {
        processedUpdates[k] = value;
      }
    }

    const setClauses = Object.keys(processedUpdates).map(k => `${k} = ?`).join(', ');
    const keyNames = Object.keys(key);
    const whereClauses = keyNames.map(k => `${k} = ?`).join(' AND ');

    const values = [...Object.values(processedUpdates), ...Object.values(key)];

    const query = `UPDATE ${tableName} SET ${setClauses} WHERE ${whereClauses}`;
    await client.execute(query, values, { prepare: true });

    return true;
  }

  /**
   * Delete an item
   * @param {string} tableName 
   * @param {Object} key - Primary key
   * @returns {Promise<boolean>}
   */
  static async deleteItem(tableName, key) {
    await ensureConnection();

    const keyNames = Object.keys(key);
    const whereClauses = keyNames.map(k => `${k} = ?`).join(' AND ');
    const values = keyNames.map(k => key[k]);

    const query = `DELETE FROM ${tableName} WHERE ${whereClauses}`;
    await client.execute(query, values, { prepare: true });

    return true;
  }

  /**
   * Query with a key condition
   * @param {string} tableName 
   * @param {string} keyCondition - e.g., 'user_id = :uid' or 'user_id = ?'
   * @param {Object|Array} expressionValues - e.g., { ':uid': 'user_123' } or ['user_123']
   * @returns {Promise<Array>}
   */
  static async query(tableName, keyCondition, expressionValues = []) {
    await ensureConnection();

    let query = `SELECT * FROM ${tableName} WHERE ${keyCondition}`;
    let values = expressionValues;

    // Handle object style params if passed (legacy support)
    if (!Array.isArray(expressionValues) && typeof expressionValues === 'object') {
      values = [];
      for (const [placeholder, value] of Object.entries(expressionValues)) {
        // Very basic replacement, blindly replaces first occurrence. 
        // Better to use ? in newer code.
        query = query.replace(placeholder, '?');
        values.push(value);
      }
    }

    const result = await client.execute(query, values, { prepare: true });

    return result.rows.map(row => {
      const obj = {};
      for (const [key, value] of Object.entries(row)) {
        obj[key] = value;
      }
      return obj;
    });
  }

  /**
   * Execute a raw query
   * @param {string} query 
   * @param {Array} params 
   */
  static async execute(query, params = []) {
    await ensureConnection();
    return await client.execute(query, params, { prepare: true });
  }

  /**
   * Close connection (for cleanup)
   */
  static async shutdown() {
    if (isConnected) {
      await client.shutdown();
      isConnected = false;
      Logger.info('ScyllaDb Connection closed');
    }
  }
}

