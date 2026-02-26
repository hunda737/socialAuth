import express from 'express';
import cors from 'cors';
import User from './User.js';
import Logger from './helpers/Logger.js';
import { postToTwitter, uploadMediaToTwitter } from './helpers/TwitterPoster.js';
import { postToTelegram } from './helpers/TelegramPoster.js';

import multer from 'multer';

const app = express();
const port = 8080;
const upload = multer({ storage: multer.memoryStorage() });

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// 1. Register User
app.post('/api/register', async (req, res) => {
  try {
    const { email, user_id, twitter_id, telegram_id, facebook_id } = req.body;
    Logger.info('Registration attempt', { email, user_id, twitter_id, telegram_id, facebook_id });

    if (!email) return res.status(400).json({ error: 'Email is required' });
    if (!user_id) return res.status(400).json({ error: 'User ID is required' });

    const existing = await User.findByEmail(email);
    if (existing) {
      Logger.warn('Registration failed: User already exists', { email });
      return res.status(400).json({ error: 'User already exists' });
    }

    const user = await User.create({ user_id, email });

    if (twitter_id != null)
      await User.linkAccount(user_id, 'twitter', twitter_id);

    if (telegram_id != null)
      await User.linkAccount(user_id, 'telegram', telegram_id);

    if (facebook_id != null)
      await User.linkAccount(user_id, 'facebook', facebook_id);

    Logger.info('User registered successfully', { user_id, email });
    res.json(user);
  } catch (err) {
    Logger.error('Registration error', err, { body: req.body });
    res.status(500).json({ error: err.message });
  }
});

// 2. Login (demo)
app.post('/api/login', async (req, res) => {
  try {
    const { type, identifier } = req.body;
    Logger.info('Login attempt', { type, identifier });

    let user = null;
    if (type === 'email') {
      user = await User.findByEmail(identifier);
    } else if (type === 'twitter' || type === 'telegram') {
      user = await User.findBySocialId(type, identifier);
    }

    if (user) {
      Logger.info('Login successful', { user_id: user.user_id, type });
      res.json({ message: 'Login successful', user });
    } else {
      Logger.warn('Login failed: User not found', { type, identifier });
      res.status(404).json({ error: 'User not found' });
    }
  } catch (err) {
    Logger.error('Login error', err, { body: req.body });
    res.status(500).json({ error: err.message });
  }
});

// 3. Link Account
app.post('/api/link', async (req, res) => {
  try {
    const { userId, provider, socialId } = req.body;
    Logger.info('Account link attempt', { userId, provider, socialId });

    if (!userId || !provider || !socialId) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    const fieldName = provider === 'twitter' ? 'twitter_id' : 'telegram_id';
    const existingUser = await User.findBySocialId(provider, socialId);

    if (existingUser && existingUser.user_id !== userId) {
      Logger.warn('Link conflict: Social account already linked', { provider, socialId, existingUserId: existingUser.user_id });
      return res.status(409).json({
        error: `This ${provider} account is already linked to another user`
      });
    }

    const user = await User.findById(userId);
    if (!user) {
      Logger.warn('Link failed: User not found', { userId });
      return res.status(404).json({ error: 'User not found' });
    }

    await User.linkAccount(userId, provider, socialId);
    Logger.info('Account linked successfully', { userId, provider });

    // Refresh user data for response
    const updatedUser = await User.findById(userId);
    res.status(200).json(updatedUser);
  } catch (err) {
    Logger.error('Link account error', err, { body: req.body });
    res.status(500).json({ error: err.message });
  }
});

// 4. Unlink Account
app.post('/api/unlink', async (req, res) => {
  try {
    const { userId, provider } = req.body;
    const user = await User.unlinkAccount(userId, provider);
    res.json(user);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 5. Get User
app.get('/api/user/:id', async (req, res) => {
  try {
    const user = await User.findById(req.params.id);
    if (user) res.json(user);
    else res.status(404).json({ error: 'User not found' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ============= TOKEN MANAGEMENT ENDPOINTS =============

// 6. Store Twitter Tokens
app.post('/api/tokens/twitter', async (req, res) => {
  try {
    const { user_id, access_token, refresh_token, expires_in } = req.body;
    Logger.info('Storing Twitter tokens', { user_id });

    if (!user_id || !access_token || !refresh_token || !expires_in) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    await User.storeTwitterTokens(user_id, access_token, refresh_token, expires_in);
    Logger.info('Twitter tokens stored successfully', { user_id });
    res.json({ ok: true, message: 'Twitter tokens stored' });
  } catch (err) {
    Logger.error('Store Twitter tokens error', err, { body: req.body });
    res.status(500).json({ error: err.message });
  }
});

// 7. Get Twitter Tokens
app.get('/api/tokens/twitter/:userId', async (req, res) => {
  try {
    const { userId } = req.params;
    Logger.info('Retrieving Twitter tokens', { userId });

    const tokens = await User.getTwitterTokens(userId);
    if (!tokens) {
      Logger.warn('No Twitter tokens found', { userId });
      return res.status(404).json({ ok: false, error: 'No Twitter tokens found' });
    }

    res.json({ ok: true, ...tokens });
  } catch (err) {
    Logger.error('Get Twitter tokens error', err, { userId: req.params.userId });
    res.status(500).json({ error: err.message });
  }
});

// 8. Store Telegram Token
app.post('/api/tokens/telegram', async (req, res) => {
  try {
    const { user_id, bot_token } = req.body;
    Logger.info('Storing Telegram token', { user_id });

    if (!user_id || !bot_token) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    await User.storeTelegramToken(user_id, bot_token);
    Logger.info('Telegram token stored successfully', { user_id });
    res.json({ ok: true, message: 'Telegram token stored' });
  } catch (err) {
    Logger.error('Store Telegram token error', err, { body: req.body });
    res.status(500).json({ error: err.message });
  }
});

// 9. Get Telegram Token
app.get('/api/tokens/telegram/:userId', async (req, res) => {
  try {
    const { userId } = req.params;
    Logger.info('Retrieving Telegram token', { userId });

    const botToken = await User.getTelegramToken(userId);
    if (!botToken) {
      Logger.warn('No Telegram token found', { userId });
      return res.status(404).json({ ok: false, error: 'No Telegram token found' });
    }

    res.json({ ok: true, bot_token: botToken });
  } catch (err) {
    Logger.error('Get Telegram token error', err, { userId: req.params.userId });
    res.status(500).json({ error: err.message });
  }
});

// ============= POSTING ENDPOINTS =============

// 10. Post to Twitter
app.post('/api/post/twitter', upload.array('media_files', 4), async (req, res) => {
  try {
    const { user_id, text } = req.body;
    let { media_ids } = req.body;
    const media_files = req.files;
    Logger.info('Posting to Twitter', { user_id });

    if (!user_id || !text) {
      return res.status(400).json({ error: 'Missing required fields: user_id, text' });
    }

    // Get user's Twitter tokens
    const tokens = await User.getTwitterTokens(user_id);
    if (!tokens) {
      Logger.warn('Twitter not authenticated', { user_id });
      return res.status(401).json({
        ok: false,
        error: 'Twitter not authenticated. Please connect your Twitter account.'
      });
    }

    // Check if token is expired and refresh if necessary
    if (tokens.expires_at && new Date(tokens.expires_at) < new Date()) {
      Logger.info('Twitter token expired, attempting auto-refresh', { user_id });
      try {
        const newUser = await User.refreshTwitterToken(user_id);
        tokens.access_token = newUser.twitter_access_token;
        Logger.info('Token refreshed successfully during posting flow', { user_id });
      } catch (refreshErr) {
        Logger.error('Auto-refresh failed during posting', refreshErr, { user_id });
        return res.status(401).json({
          ok: false,
          error: 'Twitter session expired and could not be refreshed. Please re-authenticate.'
        });
      }
    }

    // Initialize media_ids array if it doesn't exist
    if (!media_ids) media_ids = [];
    if (typeof media_ids === 'string') media_ids = [media_ids];

    // If files are provided, upload them first
    if (media_files && media_files.length > 0) {
      Logger.info(`Uploading ${media_files.length} media files to Twitter`, { user_id });
      for (const file of media_files) {
        try {
          const mediaId = await uploadMediaToTwitter(tokens.access_token, file);
          media_ids.push(mediaId);
        } catch (uploadErr) {
          Logger.error('Media upload failed during Twitter post', uploadErr);
        }
      }
    }

    // Post to Twitter
    const result = await postToTwitter(tokens.access_token, { text, media_ids });
    Logger.info('Tweet posted successfully', { user_id, tweet_id: result.tweet_id });
    res.json(result);
  } catch (err) {
    Logger.error('Post to Twitter error', err, { body: req.body });
    res.status(500).json({ ok: false, error: err.message });
  }
});

// 11. Post to Telegram
app.post('/api/post/telegram', upload.single('media_file'), async (req, res) => {
  try {
    const { user_id, chat_id, text, media_type, parse_mode } = req.body;
    const media_file = req.file;

    Logger.info('Posting to Telegram', { user_id });

    if (!user_id || !chat_id || (!text && !media_file)) {
      return res.status(400).json({ error: 'Missing required fields: user_id, chat_id, (text or media_file)' });
    }

    // Get user's Telegram bot token
    const botToken = await User.getTelegramToken(user_id);
    if (!botToken) {
      Logger.warn('Telegram bot not configured', { user_id });
      return res.status(401).json({
        ok: false,
        error: 'Telegram bot not configured. Please set up your bot token.'
      });
    }

    // Post to Telegram
    const result = await postToTelegram(botToken, {
      chat_id,
      text,
      media_file,
      media_type,
      parse_mode
    });

    Logger.info('Telegram content posted successfully', { user_id, message_id: result.message_id });
    res.json(result);
  } catch (err) {
    Logger.error('Post to Telegram error', err, { body: req.body });
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.listen(port, () => {
  Logger.info(`Server running at http://localhost:${port}`);
});


