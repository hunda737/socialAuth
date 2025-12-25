import User from './User.js';
import ScyllaDb from './helpers/ScyllaDb.js';
import { v4 as uuidv4 } from 'uuid';

async function runTests() {
  try {
    console.log('--- Starting User Class Verification ---');

    // 1. Create a user
    const email = `test_${Date.now()}@example.com`;
    const testUserId = uuidv4();
    console.log(`Creating user with email: ${email} and ID: ${testUserId}`);
    const user = await User.create({
      user_id: testUserId,
      email,
      created_at: new Date()
    });
    console.log('User created:', user.user_id);

    // 2. Find by Email
    console.log('Finding user by email...');
    const foundUser = await User.findByEmail(email);
    if (foundUser && foundUser.user_id === user.user_id) {
      console.log('✅ Found user by email');
    } else {
      console.error('❌ Failed to find user by email');
    }

    // 3. Link Twitter Account
    const twitterId = 'twitter_12345';
    console.log(`Linking Twitter ID: ${twitterId}`);
    const linkedUser = await User.linkAccount(user.user_id, 'twitter', twitterId);
    if (linkedUser.twitter_id === twitterId) {
      console.log('✅ Twitter account linked');
    } else {
      console.error('❌ Failed to link Twitter account');
    }

    // 4. Find by Twitter ID
    console.log('Finding user by Twitter ID...');
    const foundByTwitter = await User.findBySocialId('twitter', twitterId);
    if (foundByTwitter && foundByTwitter.user_id === user.user_id) {
      console.log('✅ Found user by Twitter ID');
    } else {
      console.error('❌ Failed to find user by Twitter ID');
    }

    // 5. Link Telegram Account
    const telegramId = 'telegram_98765';
    console.log(`Linking Telegram ID: ${telegramId}`);
    await User.linkAccount(user.user_id, 'telegram', telegramId);

    // 6. Check connected accounts list
    const refreshedUser = await User.findById(user.user_id);
    if (refreshedUser.linked_accounts.includes('twitter') && refreshedUser.linked_accounts.includes('telegram')) {
      console.log('✅ Linked accounts list updated correctly:', refreshedUser.linked_accounts);
    } else {
      console.error('❌ Linked accounts list incorrect:', refreshedUser.linked_accounts);
    }

    // 7. Unlink Twitter
    console.log('Unlinking Twitter...');
    const unlinkedUser = await User.unlinkAccount(user.user_id, 'twitter');
    if (unlinkedUser.twitter_id === null && !unlinkedUser.linked_accounts.includes('twitter')) {
      console.log('✅ Twitter account unlinked');
    } else {
      console.error('❌ Failed to unlink Twitter account');
    }

    console.log('--- Verification Complete ---');

  } catch (err) {
    console.error('Test failed:', err);
  } finally {
    await ScyllaDb.shutdown();
  }
}

runTests();
