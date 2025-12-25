import ScyllaDb from './helpers/ScyllaDb.js';
import Logger from './helpers/Logger.js';
import { v4 as uuidv4 } from 'uuid';

const TABLE_NAME = 'users';

export default class User {
  constructor(data) {
    // Handle UUID object from driver
    if (data.user_id && data.user_id.toString && typeof data.user_id !== 'string') {
      this.user_id = data.user_id.toString();
    } else {
      this.user_id = data.user_id || uuidv4();
    }

    this.email = data.email;
    this.twitter_id = data.twitter_id || null;
    this.telegram_id = data.telegram_id || null;

    // Handle linked_accounts parsing
    if (typeof data.linked_accounts === 'string') {
      try {
        this.linked_accounts = JSON.parse(data.linked_accounts);
      } catch (e) {
        this.linked_accounts = [];
      }
    } else {
      this.linked_accounts = data.linked_accounts || [];
    }

    this.created_at = data.created_at || new Date();
    this.updated_at = data.updated_at || new Date();
  }

  /**
   * Create a new user in the database
   * @param {Object} userData 
   * @returns {Promise<User>}
   */
  static async create(userData) {
    const user = new User(userData);
    try {
      await ScyllaDb.putItem(TABLE_NAME, user);
      Logger.info('User created in DB', { user_id: user.user_id, email: user.email });
      return user;
    } catch (err) {
      Logger.error('Failed to create user in DB', err, { user_id: user.user_id });
      throw err;
    }
  }

  /**
   * Find a user by their email address
   * @param {string} email 
   * @returns {Promise<User|null>}
   */
  static async findByEmail(email) {
    // Assuming email is a primary key or secondary index
    // For this design, user_id is PK. So we need a secondary index on email.
    const result = await ScyllaDb.query(TABLE_NAME, 'email = ?', [email]);
    if (result && result.length > 0) {
      return new User(result[0]);
    }
    return null;
  }

  /**
 * Find a user by their user_id
 * @param {string} userId
 * @returns {Promise<User|null>}
 */
  static async findById(userId) {
    const result = await ScyllaDb.getItem(TABLE_NAME, { user_id: userId });
    if (result) {
      return new User(result);
    }
    return null;
  }

  /**
   * Find a user by social provider ID
   * @param {string} provider - 'twitter' or 'telegram'
   * @param {string} socialId 
   * @returns {Promise<User|null>}
   */
  static async findBySocialId(provider, socialId) {
    let column = '';
    if (provider === 'twitter') column = 'twitter_id';
    else if (provider === 'telegram') column = 'telegram_id';
    else throw new Error('Unsupported provider');

    // Requires Secondary Index on social columns
    const result = await ScyllaDb.query(TABLE_NAME, `${column} = ?`, [socialId]);

    if (result && result.length > 0) {
      return new User(result[0]);
    }
    return null;
  }

  /**
   * Link a social account to an existing user
   * @param {string} userId 
   * @param {string} provider 
   * @param {string} socialId 
   */
  static async linkAccount(userId, provider, socialId) {
    try {
      const user = await this.findById(userId);
      if (!user) {
        Logger.warn('linkAccount failed: User not found', { userId });
        throw new Error('User not found');
      }

      const updates = {
        updated_at: new Date()
      };

      if (provider === 'twitter') {
        updates.twitter_id = socialId;
      } else if (provider === 'telegram') {
        updates.telegram_id = socialId;
      } else {
        throw new Error('Unsupported provider');
      }

      let currentLinks = user.linked_accounts;
      if (typeof currentLinks === 'string') {
        try { currentLinks = JSON.parse(currentLinks); } catch (e) { currentLinks = []; }
      }
      if (!Array.isArray(currentLinks)) currentLinks = [];

      if (!currentLinks.includes(provider)) {
        currentLinks.push(provider);
        updates.linked_accounts = currentLinks;
      }

      await ScyllaDb.updateItem(TABLE_NAME, { user_id: userId }, updates);
      Logger.info('Social account linked', { userId, provider, socialId });
      return await this.findById(userId);
    } catch (err) {
      Logger.error('linkAccount failed', err, { userId, provider });
      throw err;
    }
  }

  /**
   * Unlink a social account
   * @param {string} userId 
   * @param {string} provider 
   */
  static async unlinkAccount(userId, provider) {
    const user = await this.findById(userId);
    if (!user) throw new Error('User not found');

    const updates = {
      updated_at: new Date()
    };

    if (provider === 'twitter') {
      updates.twitter_id = null; // Or remove the field
    } else if (provider === 'telegram') {
      updates.telegram_id = null;
    }

    let currentLinks = user.linked_accounts;
    if (typeof currentLinks === 'string') {
      try { currentLinks = JSON.parse(currentLinks); } catch (e) { currentLinks = []; }
    }
    if (!Array.isArray(currentLinks)) currentLinks = [];

    if (currentLinks.includes(provider)) {
      updates.linked_accounts = currentLinks.filter(p => p !== provider);
    }

    await ScyllaDb.updateItem(TABLE_NAME, { user_id: userId }, updates);
    return await this.findById(userId);
  }
}
