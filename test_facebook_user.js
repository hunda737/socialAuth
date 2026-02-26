import User from './User.js';
import ScyllaDb from './helpers/ScyllaDb.js';
import Logger from './helpers/Logger.js';

async function testFacebookSupport() {
  try {
    const facebookId = 'fb_' + Date.now();
    const email = `fbtest_${Date.now()}@example.com`;

    Logger.info('--- Starting Facebook Support Test ---');

    // 1. Create a User with Facebook ID
    Logger.info('1. Creating user with Facebook ID...');
    const newUser = await User.create({
      email: email,
      facebook_id: facebookId
    });

    if (newUser.facebook_id === facebookId) {
      Logger.info('✓ User created with Facebook ID');
    } else {
      Logger.error('X Failed to set Facebook ID on creation');
    }

    // 2. Find by Social ID
    Logger.info('2. Finding user by Facebook ID...');
    const foundUser = await User.findBySocialId('facebook', facebookId);
    if (foundUser && foundUser.email === email) {
      Logger.info('✓ User found by Facebook ID');
    } else {
      Logger.error('X Failed to find user by Facebook ID');
    }

    // 3. Link Account (Scenario: User exists, linking FB)
    const existingEmail = `existing_${Date.now()}@example.com`;
    const existingUser = await User.create({ email: existingEmail });
    const newFbId = 'fb_link_' + Date.now();

    Logger.info('3. Linking Facebook account to existing user...');
    await User.linkAccount(existingUser.user_id, 'facebook', newFbId);

    const linkedUser = await User.findById(existingUser.user_id);
    if (linkedUser.facebook_id === newFbId && linkedUser.linked_accounts.includes('facebook')) {
      Logger.info('✓ Facebook account linked successfully');
    } else {
      Logger.error('X Failed to link Facebook account');
    }

    // 4. Unlink Account
    Logger.info('4. Unlinking Facebook account...');
    await User.unlinkAccount(existingUser.user_id, 'facebook');

    const unlinkedUser = await User.findById(existingUser.user_id);
    if (!unlinkedUser.facebook_id && !unlinkedUser.linked_accounts.includes('facebook')) {
      Logger.info('✓ Facebook account unlinked successfully');
    } else {
      Logger.error('X Failed to unlink Facebook account');
    }

  } catch (err) {
    Logger.error('Test failed', err);
  } finally {
    await ScyllaDb.shutdown();
  }
}

testFacebookSupport();
