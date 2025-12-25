import express from 'express';
import cors from 'cors';
import User from './User.js';
import Logger from './helpers/Logger.js';

const app = express();
const port = 8080;

app.use(cors());
app.use(express.json());

// 1. Register User
app.post('/api/register', async (req, res) => {
  try {
    const { email, user_id, twitter_id, telegram_id } = req.body;
    Logger.info('Registration attempt', { email, user_id });

    if (!email) return res.status(400).json({ error: 'Email is required' });
    if (!user_id) return res.status(400).json({ error: 'User ID is required' });

    const existing = await User.findByEmail(email);
    if (existing) {
      Logger.warn('Registration failed: User already exists', { email });
      return res.status(400).json({ error: 'User already exists' });
    }

    const user = await User.create({ user_id, email, twitter_id, telegram_id });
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

app.listen(port, () => {
  Logger.info(`Server running at http://localhost:${port}`);
});


