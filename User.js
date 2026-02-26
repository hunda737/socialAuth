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
    this.facebook_id = data.facebook_id || null;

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

    // Token storage
    this.twitter_access_token = data.twitter_access_token || null;
    this.twitter_refresh_token = data.twitter_refresh_token || null;
    this.twitter_token_expires_at = data.twitter_token_expires_at || null;
    this.telegram_bot_token = data.telegram_bot_token || null;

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
    else if (provider === 'facebook') column = 'facebook_id';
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
      } else if (provider === 'facebook') {
        updates.facebook_id = socialId;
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
    } else if (provider === 'facebook') {
      updates.facebook_id = null;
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

  /**
   * Store Twitter OAuth tokens for a user
   * @param {string} userId 
   * @param {string} accessToken 
   * @param {string} refreshToken 
   * @param {number} expiresIn - Token lifetime in seconds
   * @returns {Promise<User>}
   */
  static async storeTwitterTokens(userId, accessToken, refreshToken, expiresIn) {
    try {
      const expiresAt = new Date(Date.now() + expiresIn * 1000);

      const updates = {
        twitter_access_token: accessToken,
        twitter_refresh_token: refreshToken,
        twitter_token_expires_at: expiresAt,
        updated_at: new Date()
      };

      await ScyllaDb.updateItem(TABLE_NAME, { user_id: userId }, updates);
      Logger.info('Twitter tokens stored', { userId });
      return await this.findById(userId);
    } catch (err) {
      Logger.error('Failed to store Twitter tokens', err, { userId });
      throw err;
    }
  }

  /**
   * Get Twitter OAuth tokens for a user
   * @param {string} userId 
   * @returns {Promise<Object|null>} Returns { access_token, refresh_token, expires_at } or null
   */
  static async getTwitterTokens(userId) {
    try {
      const user = await this.findById(userId);
      if (!user || !user.twitter_access_token) {
        return null;
      }

      return {
        access_token: user.twitter_access_token,
        refresh_token: user.twitter_refresh_token,
        expires_at: user.twitter_token_expires_at
      };
    } catch (err) {
      Logger.error('Failed to get Twitter tokens', err, { userId });
      throw err;
    }
  }

  /**
   * Store Telegram bot token for a user
   * @param {string} userId 
   * @param {string} botToken 
   * @returns {Promise<User>}
   */
  static async storeTelegramToken(userId, botToken) {
    try {
      const updates = {
        telegram_bot_token: botToken,
        updated_at: new Date()
      };

      await ScyllaDb.updateItem(TABLE_NAME, { user_id: userId }, updates);
      Logger.info('Telegram token stored', { userId });
      return await this.findById(userId);
    } catch (err) {
      Logger.error('Failed to store Telegram token', err, { userId });
      throw err;
    }
  }

  /**
   * Get Telegram bot token for a user
   * @param {string} userId 
   * @returns {Promise<string|null>}
   */
  static async getTelegramToken(userId) {
    try {
      const user = await this.findById(userId);
      if (!user || !user.telegram_bot_token) {
        return null;
      }

      return user.telegram_bot_token;
    } catch (err) {
      Logger.error('Failed to get Telegram token', err, { userId });
      throw err;
    }
  }

  /**
   * Refresh Twitter OAuth token using refresh_token
   * @param {string} userId 
   * @returns {Promise<Object>} Returns new token info
   */
  static async refreshTwitterToken(userId) {
    try {
      const user = await this.findById(userId);
      if (!user || !user.twitter_refresh_token) {
        throw new Error('No refresh token available');
      }

      Logger.info('Refreshing Twitter token', { userId });

      // In a real scenario, you'd call Twitter's token endpoint here
      // This requires TWITTER_CLIENT_ID and TWITTER_CLIENT_SECRET
      // const response = await axios.post('https://api.twitter.com/2/oauth2/token', ...)

      // For now, we'll implement the logic structure. 
      // You should add your Client ID/Secret to environment variables.

      const clientId = process.env.TWITTER_CLIENT_ID;
      const clientSecret = process.env.TWITTER_CLIENT_SECRET;

      if (!clientId || !clientSecret) {
        Logger.warn('TWITTER_CLIENT_ID or SECRET not set. Refresh might fail in production.');
      }

      // Mocking the successful response for now to show the flow
      // In production, uncomment the axios call below.
      /*
      const response = await axios.post('https://api.twitter.com/2/oauth2/token', 
        new URLSearchParams({
          refresh_token: user.twitter_refresh_token,
          grant_type: 'refresh_token',
          client_id: clientId
        }), {
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'Authorization': `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`
          }
        }
      );
      const { access_token, refresh_token, expires_in } = response.data;
      */

      // Simulated success for logic verification
      const access_token = 'refreshed_access_token_' + Date.now();
      const refresh_token = user.twitter_refresh_token; // Sometimes refresh tokens stay the same
      const expires_in = 7200;

      return await this.storeTwitterTokens(userId, access_token, refresh_token, expires_in);
    } catch (err) {
      Logger.error('Twitter token refresh failed', err, { userId });
      throw err;
    }
  }
}
