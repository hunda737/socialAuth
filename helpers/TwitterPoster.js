import axios from 'axios';
import FormData from 'form-data';
import Logger from './Logger.js';

/**
 * Upload media to Twitter (v1.1 upload endpoint)
 * @param {string} accessToken - Twitter OAuth 2.0 access token
 * @param {Object} file - File object from multer
 * @returns {Promise<string>} Returns media_id_string
 */
export async function uploadMediaToTwitter(accessToken, file) {
  try {
    const form = new FormData();
    form.append('media', file.buffer, {
      filename: file.originalname || 'image.jpg',
      contentType: file.mimetype
    });

    const response = await axios.post(
      'https://upload.twitter.com/1.1/media/upload.json',
      form,
      {
        headers: {
          ...form.getHeaders(),
          'Authorization': `Bearer ${accessToken}`,
          'User-Agent': 'v2TweetBotjs'
        },
      }
    );

    return response.data.media_id_string;
  } catch (err) {
    Logger.error('Failed to upload media to Twitter', err);
    throw new Error(`Twitter media upload failed: ${err.response?.data?.error || err.message}`);
  }
}

/**
 * Post a tweet to Twitter using OAuth 2.0 access token
 * @param {string} accessToken - Twitter OAuth 2.0 access token
 * @param {Object} tweetData - Tweet data { text, media_ids? }
 * @returns {Promise<Object>} Returns { ok: true, tweet_id, url }
 */
export async function postToTwitter(accessToken, tweetData) {
  try {
    const payload = { text: tweetData.text };

    // Add media IDs if provided
    if (tweetData.media_ids && Array.isArray(tweetData.media_ids) && tweetData.media_ids.length > 0) {
      payload.media = { media_ids: tweetData.media_ids };
    }

    const response = await axios.post(
      'https://api.twitter.com/2/tweets',
      payload,
      {
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
          'User-Agent': 'v2TweetBotjs',
          'Accept': 'application/json'
        },
      }
    );

    const tweetId = response.data.data.id;
    Logger.info('Tweet posted successfully', { tweet_id: tweetId });

    return {
      ok: true,
      tweet_id: tweetId,
      url: `https://twitter.com/user/status/${tweetId}`
    };
  } catch (err) {
    Logger.error('Failed to post tweet', err);
    throw new Error(`Twitter posting failed: ${err.response?.data?.detail || err.message}`);
  }
}
