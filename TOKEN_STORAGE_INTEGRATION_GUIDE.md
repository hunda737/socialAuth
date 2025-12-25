# Complete Integration Guide: Token Storage for Twitter & Telegram Posting

## Overview

This guide shows how to integrate token storage with your existing social auth backend while minimizing backend involvement. Your posting logic is already done - we just need to store and retrieve tokens from your auth backend.

---

## Database Changes (Minimal)

### Option 1: Add Token Columns to Existing Users Table (Recommended)

Add token fields directly to your existing `users` table:

```javascript
const KEYSPACE = 'social_auth';
const TABLE = 'users';

const queries = [
  // Create Keyspace (existing)
  `CREATE KEYSPACE IF NOT EXISTS ${KEYSPACE} 
   WITH replication = {'class': 'SimpleStrategy', 'replication_factor': '1' }`,

  // Create Table (UPDATED - add token columns)
  `CREATE TABLE IF NOT EXISTS ${KEYSPACE}.${TABLE} (
    user_id uuid PRIMARY KEY,
    email text,
    twitter_id text,
    telegram_id text,
    linked_accounts text,
    -- NEW: Twitter tokens
    twitter_access_token text,
    twitter_refresh_token text,
    twitter_token_expires_at timestamp,
    -- NEW: Telegram bot token (can store multiple as JSON if needed)
    telegram_bot_token text,
    -- Existing
    created_at timestamp,
    updated_at timestamp
  )`,

  // Existing indexes
  `CREATE INDEX IF NOT EXISTS ON ${KEYSPACE}.${TABLE} (email)`,
  `CREATE INDEX IF NOT EXISTS ON ${KEYSPACE}.${TABLE} (twitter_id)`,
  `CREATE INDEX IF NOT EXISTS ON ${KEYSPACE}.${TABLE} (telegram_id)`
];
```

### Option 2: Separate Tokens Table (If You Prefer Normalization)

```javascript
// Additional table for tokens (optional)
const TOKENS_TABLE = 'user_tokens';

const tokenQueries = [
  `CREATE TABLE IF NOT EXISTS ${KEYSPACE}.${TOKENS_TABLE} (
    user_id uuid,
    service text,  -- 'twitter' or 'telegram'
    token_type text,  -- 'access_token', 'refresh_token', 'bot_token'
    token_value text,
    expires_at timestamp,
    updated_at timestamp,
    PRIMARY KEY (user_id, service, token_type)
  )`
];
```

### Database Migration Script

Run this to add token columns to existing table:

```javascript
// Migration script
const migrationQueries = [
  `ALTER TABLE ${KEYSPACE}.${TABLE} ADD twitter_access_token text`,
  `ALTER TABLE ${KEYSPACE}.${TABLE} ADD twitter_refresh_token text`,
  `ALTER TABLE ${KEYSPACE}.${TABLE} ADD twitter_token_expires_at timestamp`,
  `ALTER TABLE ${KEYSPACE}.${TABLE} ADD telegram_bot_token text`
];

// Execute migrations
for (const query of migrationQueries) {
  try {
    await cassandraClient.execute(query);
    console.log(`✓ Executed: ${query}`);
  } catch (err) {
    if (err.message.includes('already exists')) {
      console.log(`⚠ Column already exists, skipping`);
    } else {
      throw err;
    }
  }
}
```

---

## Minimal Backend API Endpoints

Add these 4-5 endpoints to your social auth backend:

### 1. Store Twitter Tokens

```javascript
// POST /api/auth/tokens/twitter
// Headers: Authorization: Bearer <your_jwt>
// Body: { access_token, refresh_token, expires_in }
async function storeTwitterTokens(req, res) {
  const userId = req.user.user_id; // From your JWT/auth
  const { access_token, refresh_token, expires_in } = req.body;
  
  const expiresAt = new Date(Date.now() + expires_in * 1000);
  
  await cassandraClient.execute(
    `UPDATE ${KEYSPACE}.${TABLE} 
     SET twitter_access_token = ?,
         twitter_refresh_token = ?,
         twitter_token_expires_at = ?,
         updated_at = ?
     WHERE user_id = ?`,
    [access_token, refresh_token, expiresAt, new Date(), userId],
    { prepare: true }
  );
  
  res.json({ ok: true, message: 'Twitter tokens stored' });
}
```

### 2. Get Twitter Tokens

```javascript
// GET /api/auth/tokens/twitter
// Headers: Authorization: Bearer <your_jwt>
async function getTwitterTokens(req, res) {
  const userId = req.user.user_id;
  
  const result = await cassandraClient.execute(
    `SELECT twitter_access_token, twitter_refresh_token, twitter_token_expires_at 
     FROM ${KEYSPACE}.${TABLE} 
     WHERE user_id = ?`,
    [userId],
    { prepare: true }
  );
  
  const row = result.first();
  if (!row || !row.twitter_access_token) {
    return res.status(404).json({ ok: false, error: 'No Twitter tokens found' });
  }
  
  res.json({
    ok: true,
    access_token: row.twitter_access_token,
    refresh_token: row.twitter_refresh_token,
    expires_at: row.twitter_token_expires_at
  });
}
```

### 3. Store Telegram Bot Token

```javascript
// POST /api/auth/tokens/telegram
// Headers: Authorization: Bearer <your_jwt>
// Body: { bot_token }
async function storeTelegramToken(req, res) {
  const userId = req.user.user_id;
  const { bot_token } = req.body;
  
  await cassandraClient.execute(
    `UPDATE ${KEYSPACE}.${TABLE} 
     SET telegram_bot_token = ?,
         updated_at = ?
     WHERE user_id = ?`,
    [bot_token, new Date(), userId],
    { prepare: true }
  );
  
  res.json({ ok: true, message: 'Telegram token stored' });
}
```

### 4. Get Telegram Bot Token

```javascript
// GET /api/auth/tokens/telegram
// Headers: Authorization: Bearer <your_jwt>
async function getTelegramToken(req, res) {
  const userId = req.user.user_id;
  
  const result = await cassandraClient.execute(
    `SELECT telegram_bot_token 
     FROM ${KEYSPACE}.${TABLE} 
     WHERE user_id = ?`,
    [userId],
    { prepare: true }
  );
  
  const row = result.first();
  if (!row || !row.telegram_bot_token) {
    return res.status(404).json({ ok: false, error: 'No Telegram token found' });
  }
  
  res.json({
    ok: true,
    bot_token: row.telegram_bot_token
  });
}
```

### 5. Refresh Twitter Token (Optional, for Auto-Refresh)

```javascript
// POST /api/auth/tokens/twitter/refresh
// Headers: Authorization: Bearer <your_jwt>
async function refreshTwitterToken(req, res) {
  const userId = req.user.user_id;
  
  // Get current refresh token
  const tokenResult = await cassandraClient.execute(
    `SELECT twitter_refresh_token FROM ${KEYSPACE}.${TABLE} WHERE user_id = ?`,
    [userId],
    { prepare: true }
  );
  
  const refreshToken = tokenResult.first()?.twitter_refresh_token;
  if (!refreshToken) {
    return res.status(404).json({ ok: false, error: 'No refresh token found' });
  }
  
  // Call Twitter API to refresh
  const response = await axios.post(
    'https://api.twitter.com/2/oauth2/token',
    new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
      client_id: process.env.TWITTER_CLIENT_ID,
    }),
    {
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Authorization: `Basic ${Buffer.from(
          `${process.env.TWITTER_CLIENT_ID}:${process.env.TWITTER_CLIENT_SECRET}`
        ).toString('base64')}`,
      },
    }
  );
  
  // Update tokens
  const expiresAt = new Date(Date.now() + response.data.expires_in * 1000);
  await cassandraClient.execute(
    `UPDATE ${KEYSPACE}.${TABLE} 
     SET twitter_access_token = ?,
         twitter_refresh_token = ?,
         twitter_token_expires_at = ?,
         updated_at = ?
     WHERE user_id = ?`,
    [
      response.data.access_token,
      response.data.refresh_token || refreshToken,
      expiresAt,
      new Date(),
      userId
    ],
    { prepare: true }
  );
  
  res.json({
    ok: true,
    access_token: response.data.access_token,
    expires_at: expiresAt
  });
}
```

---

## Token Service Wrapper (For Your Posting System)

Create a simple token service in your posting system:

```javascript
// services/TokenService.js
import axios from 'axios';

const AUTH_BACKEND_URL = process.env.AUTH_BACKEND_URL || 'https://your-auth-backend.com';

class TokenService {
  constructor(userJWT) {
    this.userJWT = userJWT;
    this.headers = {
      'Authorization': `Bearer ${userJWT}`
    };
  }

  async getTwitterToken() {
    try {
      const response = await axios.get(
        `${AUTH_BACKEND_URL}/api/auth/tokens/twitter`,
        { headers: this.headers }
      );
      
      const { access_token, expires_at } = response.data;
      
      // Auto-refresh if expired or expiring soon (30 min buffer)
      if (new Date(expires_at) < new Date(Date.now() + 30 * 60 * 1000)) {
        return await this.refreshTwitterToken();
      }
      
      return access_token;
    } catch (error) {
      if (error.response?.status === 404) {
        throw new Error('Twitter not authenticated. Please connect your Twitter account.');
      }
      throw error;
    }
  }

  async refreshTwitterToken() {
    const response = await axios.post(
      `${AUTH_BACKEND_URL}/api/auth/tokens/twitter/refresh`,
      {},
      { headers: this.headers }
    );
    return response.data.access_token;
  }

  async storeTwitterTokens(tokens) {
    await axios.post(
      `${AUTH_BACKEND_URL}/api/auth/tokens/twitter`,
      {
        access_token: tokens.access_token,
        refresh_token: tokens.refresh_token,
        expires_in: tokens.expires_in
      },
      { headers: this.headers }
    );
  }

  async getTelegramToken() {
    const response = await axios.get(
      `${AUTH_BACKEND_URL}/api/auth/tokens/telegram`,
      { headers: this.headers }
    );
    return response.data.bot_token;
  }

  async storeTelegramToken(botToken) {
    await axios.post(
      `${AUTH_BACKEND_URL}/api/auth/tokens/telegram`,
      { bot_token: botToken },
      { headers: this.headers }
    );
  }
}

export default TokenService;
```

---

## Integration Flow

### Step 1: After Twitter OAuth Callback

In your posting system, after getting Twitter tokens:

```javascript
// After Twitter OAuth callback
const tokens = {
  access_token: '...',
  refresh_token: '...',
  expires_in: 7200
};

// Store in your auth backend
const tokenService = new TokenService(userJWT);
await tokenService.storeTwitterTokens(tokens);
```

### Step 2: Before Posting to Twitter

```javascript
// Get token from your auth backend
const tokenService = new TokenService(userJWT);
const accessToken = await tokenService.getTwitterToken();

// Use token to post (your existing logic)
await postToTwitter(accessToken, tweetData);
```

### Step 3: Telegram Bot Token

```javascript
// Store Telegram bot token
const tokenService = new TokenService(userJWT);
await tokenService.storeTelegramToken('123456789:ABC...');

// Get when posting
const botToken = await tokenService.getTelegramToken();
await postToTelegram(botToken, messageData);
```

---

## Update Your Existing Posting Functions

### Update Twitter Post Function

```javascript
// services/TwitterPost.js (update)
import TokenService from './TokenService.js';
import axios from 'axios';

export async function postToTwitter(user, postData) {
  // Get JWT from user object (from your auth system)
  const tokenService = new TokenService(user.jwt);
  
  // Get token from auth backend (auto-refreshes if needed)
  const accessToken = await tokenService.getTwitterToken();
  
  if (!accessToken) {
    return { ok: false, code: 401, error: 'Twitter not authenticated' };
  }

  // Post using the token (your existing logic)
  const response = await axios.post(
    'https://api.twitter.com/2/tweets',
    { text: postData.text },
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
    }
  );

  return { ok: true, result: response.data };
}
```

### Update Telegram Post Function

```javascript
// services/TelegramPost.js (update)
import TokenService from './TokenService.js';
import axios from 'axios';

export async function postToTelegram(user, postData) {
  const tokenService = new TokenService(user.jwt);
  
  // Get bot token from auth backend
  const botToken = await tokenService.getTelegramToken();
  
  if (!botToken) {
    return { ok: false, code: 401, error: 'Telegram bot not configured' };
  }

  // Post using the token (your existing logic)
  const response = await axios.post(
    `https://api.telegram.org/bot${botToken}/sendMessage`,
    {
      chat_id: postData.channel_username,
      text: postData.message
    }
  );

  return { ok: true, result: response.data };
}
```

---

## Environment Variables

Add to your posting system's `.env`:

```bash
# Auth Backend URL
AUTH_BACKEND_URL=https://your-auth-backend.com

# Twitter OAuth (for refresh endpoint in auth backend)
TWITTER_CLIENT_ID=your_client_id
TWITTER_CLIENT_SECRET=your_client_secret
```

---

## Complete Integration Checklist

### In Your Auth Backend (Minimal Changes)

- [ ] Add token columns to `users` table (see database changes above)
- [ ] Add endpoint: `POST /api/auth/tokens/twitter` - Store Twitter tokens
- [ ] Add endpoint: `GET /api/auth/tokens/twitter` - Get Twitter tokens
- [ ] Add endpoint: `POST /api/auth/tokens/twitter/refresh` - Refresh Twitter token (optional)
- [ ] Add endpoint: `POST /api/auth/tokens/telegram` - Store Telegram token
- [ ] Add endpoint: `GET /api/auth/tokens/telegram` - Get Telegram token
- [ ] Run database migration to add token columns

### In Your Posting System

- [ ] Create `TokenService.js` wrapper (see above)
- [ ] Update `postToTwitter()` to use `TokenService.getTwitterToken()`
- [ ] Update `postToTelegram()` to use `TokenService.getTelegramToken()`
- [ ] After OAuth callbacks, call `TokenService.storeTwitterTokens()`
- [ ] Add `AUTH_BACKEND_URL` to environment variables
- [ ] Pass user JWT to posting functions (from your auth system)

---

## Benefits of This Approach

✅ **Minimal Backend Changes**: Only token storage endpoints  
✅ **Separation of Concerns**: Auth backend handles tokens, posting system handles posting  
✅ **Reusable**: Same token endpoints for any service  
✅ **Simple**: No complex logic in auth backend  
✅ **Scalable**: Works with your existing user management  
✅ **Auto-Refresh**: Tokens automatically refresh when expiring  

---

## Error Handling

### Common Errors and Solutions

**404 - No Twitter tokens found**
- User hasn't authenticated with Twitter yet
- Solution: Redirect to Twitter OAuth flow

**401 - Unauthorized**
- JWT token invalid or expired
- Solution: Re-authenticate user

**500 - Token refresh failed**
- Refresh token expired or invalid
- Solution: User needs to re-authenticate with Twitter

---

## Testing

### Test Token Storage

```javascript
// Test storing Twitter tokens
const tokenService = new TokenService(userJWT);
await tokenService.storeTwitterTokens({
  access_token: 'test_token',
  refresh_token: 'test_refresh',
  expires_in: 7200
});

// Test retrieving
const token = await tokenService.getTwitterToken();
console.log('Token:', token);
```

### Test Token Refresh

```javascript
// Manually expire token in DB, then test refresh
const token = await tokenService.getTwitterToken(); // Should auto-refresh
```

---

## Security Considerations

1. **Encrypt tokens in database** (optional but recommended)
2. **Use HTTPS** for all API calls
3. **Validate JWT** on every token request
4. **Rate limit** token refresh endpoint
5. **Log token access** for audit trail

---

## Summary

This approach keeps your auth backend **minimal and focused** on token storage, while your posting system handles all the posting logic. The integration is simple - just 4-5 endpoints in your auth backend and a small wrapper service in your posting system.

**Key Points:**
- Database: Add 4 columns to existing `users` table
- Backend: 4-5 simple CRUD endpoints
- Posting System: One `TokenService` wrapper class
- Flow: Store tokens after OAuth → Retrieve tokens before posting → Auto-refresh when needed

