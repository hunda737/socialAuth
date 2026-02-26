// TwitterPost.js - All functions relating to posting content to Twitter

import { canPostToTwitter, getTwitterToken } from './TwitterAuth.js';
import axios from 'axios';
import FormData from 'form-data';
import fs from 'fs';
import { OAuth } from 'oauth';
import path from 'path';

/**
 * Get media category based on MIME type
 */
function getMediaCategory(mimeType) {
  if (mimeType.startsWith('video/')) return 'tweet_video';
  if (mimeType.startsWith('image/gif')) return 'tweet_gif';
  return 'tweet_image';
}

/**
 * Uploads media to Twitter using OAuth 1.0a (v1.1 API)
 * Supports both images and videos (with chunked upload for videos)
 * @param {string} filePath - Path to media file
 * @param {string} mimeType - MIME type of the file
 * @param {Object} oauthTokens - { access_token, access_token_secret }
 * @returns {Promise<string|null>} Media ID or null on failure
 */
async function uploadMediaToTwitter(filePath, mimeType, oauthTokens) {
  try {
    if (!fs.existsSync(filePath)) {
      throw new Error("File not found");
    }

    if (!oauthTokens || !oauthTokens.access_token || !oauthTokens.access_token_secret) {
      console.error('[TwitterPost] Missing OAuth 1.0a tokens for media upload');
      throw new Error('OAuth 1.0a tokens (access_token and access_token_secret) are required for media upload');
    }

    if (!process.env.TWITTER_API_KEY || !process.env.TWITTER_API_SECRET) {
      console.error('[TwitterPost] Missing OAuth 1.0a API credentials');
      throw new Error('TWITTER_API_KEY and TWITTER_API_SECRET must be set in environment variables');
    }

    const oauth = new OAuth(
      'https://api.twitter.com/oauth/request_token',
      'https://api.twitter.com/oauth/access_token',
      process.env.TWITTER_API_KEY,
      process.env.TWITTER_API_SECRET,
      '1.0A',
      null,
      'HMAC-SHA1'
    );

    const fileData = fs.readFileSync(filePath);
    const mediaCategory = getMediaCategory(mimeType);
    const isVideo = mediaCategory === 'tweet_video';

    console.log(`[TwitterPost] Uploading ${mediaCategory} (${mimeType})...`);

    // For videos, use chunked upload
    if (isVideo) {
      return await uploadVideoChunked(oauth, oauthTokens, fileData, mimeType);
    }

    // For images, use simple upload
    const base64Data = fileData.toString('base64');

    return new Promise((resolve, reject) => {
      oauth.post(
        'https://upload.twitter.com/1.1/media/upload.json',
        oauthTokens.access_token,
        oauthTokens.access_token_secret,
        {
          media_data: base64Data,
          media_category: mediaCategory
        },
        'application/x-www-form-urlencoded',
        (error, data) => {
          if (error) {
            console.error('[TwitterPost] Media upload error:', error);
            console.error('[TwitterPost] Error details - statusCode:', error.statusCode, 'data:', error.data);
            reject(error);
          } else {
            try {
              const response = JSON.parse(data);
              console.log(`[TwitterPost] ✓ Media uploaded: ${response.media_id_string}`);
              resolve(response.media_id_string);
            } catch (parseError) {
              console.error('[TwitterPost] Failed to parse media upload response:', parseError);
              reject(parseError);
            }
          }
        }
      );
    });
  } catch (error) {
    console.error('[TwitterPost] Media upload failed:', error);
    return null;
  }
}

/**
 * Upload video using chunked upload (required for videos)
 */
async function uploadVideoChunked(oauth, oauthTokens, fileData, mimeType) {
  const fileSizeBytes = fileData.length;
  const chunkSize = 5 * 1024 * 1024; // 5MB chunks

  // Step 1: INIT
  console.log(`[TwitterPost] Initializing chunked upload (${fileSizeBytes} bytes)...`);
  const initData = await new Promise((resolve, reject) => {
    oauth.post(
      'https://upload.twitter.com/1.1/media/upload.json',
      oauthTokens.access_token,
      oauthTokens.access_token_secret,
      {
        command: 'INIT',
        total_bytes: fileSizeBytes,
        media_type: mimeType,
        media_category: 'tweet_video'
      },
      'application/x-www-form-urlencoded',
      (error, data) => {
        if (error) reject(error);
        else resolve(JSON.parse(data));
      }
    );
  });

  const mediaId = initData.media_id_string;
  console.log(`[TwitterPost] Media ID: ${mediaId}`);

  // Step 2: APPEND chunks
  const totalChunks = Math.ceil(fileSizeBytes / chunkSize);
  for (let i = 0; i < totalChunks; i++) {
    const start = i * chunkSize;
    const end = Math.min(start + chunkSize, fileSizeBytes);
    const chunk = fileData.slice(start, end);
    const base64Chunk = chunk.toString('base64');

    console.log(`[TwitterPost] Uploading chunk ${i + 1}/${totalChunks}...`);

    await new Promise((resolve, reject) => {
      oauth.post(
        'https://upload.twitter.com/1.1/media/upload.json',
        oauthTokens.access_token,
        oauthTokens.access_token_secret,
        {
          command: 'APPEND',
          media_id: mediaId,
          segment_index: i.toString(),
          media_data: base64Chunk
        },
        'application/x-www-form-urlencoded',
        (error, data) => {
          if (error) {
            console.error(`[TwitterPost] APPEND chunk ${i} failed:`, error);
            reject(error);
          } else {
            console.log(`[TwitterPost] ✓ Chunk ${i + 1} uploaded`);
            resolve();
          }
        }
      );
    });
  }

  // Step 3: FINALIZE
  console.log(`[TwitterPost] Finalizing upload...`);
  const finalizeData = await new Promise((resolve, reject) => {
    oauth.post(
      'https://upload.twitter.com/1.1/media/upload.json',
      oauthTokens.access_token,
      oauthTokens.access_token_secret,
      {
        command: 'FINALIZE',
        media_id: mediaId
      },
      'application/x-www-form-urlencoded',
      (error, data) => {
        if (error) reject(error);
        else resolve(JSON.parse(data));
      }
    );
  });

  // Step 4: Wait for processing (if needed)
  if (finalizeData.processing_info) {
    console.log(`[TwitterPost] Video processing...`);
    await waitForProcessing(oauth, oauthTokens, mediaId);
  }

  console.log(`[TwitterPost] ✓ Video uploaded successfully: ${mediaId}`);
  return mediaId;
}

/**
 * Wait for video processing to complete
 */
async function waitForProcessing(oauth, oauthTokens, mediaId) {
  const maxAttempts = 60; // 60 attempts = 5 minutes max

  for (let i = 0; i < maxAttempts; i++) {
    await new Promise(resolve => setTimeout(resolve, 5000)); // Wait 5 seconds

    const statusData = await new Promise((resolve, reject) => {
      oauth.get(
        `https://upload.twitter.com/1.1/media/upload.json?command=STATUS&media_id=${mediaId}`,
        oauthTokens.access_token,
        oauthTokens.access_token_secret,
        (error, data) => {
          if (error) reject(error);
          else resolve(JSON.parse(data));
        }
      );
    });

    const state = statusData.processing_info?.state;
    console.log(`[TwitterPost] Processing state: ${state}`);

    if (state === 'succeeded') {
      return;
    } else if (state === 'failed') {
      throw new Error('Video processing failed');
    }
  }

  throw new Error('Video processing timeout');
}

/**
 * Posts content to Twitter
 * @param {Object} user - User context/data
 * @param {Object} postData - { text, mediaFiles?: [], mediaIds?: [] }
 * @returns {Promise<Object>} { ok, result } or { ok: false, error }
 */
export async function postToTwitter(user, postData) {
  console.log(`[TwitterPost] Attempting to post for user: ${user.id}`);

  const allowed = await canPostToTwitter(user);
  console.log(`[TwitterPost] Can post? ${allowed}`);

  if (!allowed) {
    console.log(`[TwitterPost] ❌ User not authorized to post`);
    return { ok: false, code: 403, error: 'Not authorized to post to Twitter. User not authenticated.' };
  }

  const token = await getTwitterToken(user);
  console.log(`[TwitterPost] Token retrieved? ${token ? 'Yes (length: ' + token.length + ')' : 'No'}`);

  if (!token) {
    console.log(`[TwitterPost] ❌ No token found in database for user ${user.id}`);
    return { ok: false, code: 401, error: `No Twitter token found for user ${user.id}. Please re-authenticate with Twitter.` };
  }

  // Log token preview for debugging (first 10 and last 10 chars)
  const tokenPreview = token.length > 20
    ? `${token.substring(0, 10)}...${token.substring(token.length - 10)}`
    : token;
  console.log(`[TwitterPost] Token preview: ${tokenPreview}`);

  try {
    // Upload media files if provided
    let mediaIds = postData.mediaIds || [];

    if (postData.mediaFiles && postData.mediaFiles.length > 0) {
      console.log(`[TwitterPost] Uploading ${postData.mediaFiles.length} media file(s)...`);

      // For media uploads, we need OAuth 1.0a tokens
      // Check if user has OAuth 2.0 token and OAuth 1.0a credentials are available
      if (!process.env.TWITTER_API_KEY || !process.env.TWITTER_API_SECRET ||
        !process.env.TWITTER_ACCESS_TOKEN || !process.env.TWITTER_ACCESS_TOKEN_SECRET) {
        return {
          ok: false,
          code: 500,
          error: 'Media upload requires OAuth 1.0a credentials. Please configure TWITTER_API_KEY, TWITTER_API_SECRET, TWITTER_ACCESS_TOKEN, and TWITTER_ACCESS_TOKEN_SECRET in .env file.'
        };
      }

      const oauthTokens = {
        access_token: process.env.TWITTER_ACCESS_TOKEN,
        access_token_secret: process.env.TWITTER_ACCESS_TOKEN_SECRET,
      };

      for (const file of postData.mediaFiles) {
        try {
          const mediaId = await uploadMediaToTwitter(file.path, file.mimetype, oauthTokens);
          if (mediaId) {
            mediaIds.push(mediaId);
            console.log(`[TwitterPost] ✓ Media uploaded: ${mediaId}`);
          } else {
            console.warn(`[TwitterPost] ⚠️ Failed to upload media: ${file.originalname} (no media ID returned)`);
            return {
              ok: false,
              code: 500,
              error: `Failed to upload media file: ${file.originalname}. No media ID returned from Twitter.`
            };
          }
        } catch (uploadError) {
          console.error(`[TwitterPost] ❌ Media upload exception for ${file.originalname}:`, uploadError);
          const errorCode = uploadError.statusCode || uploadError.code || 500;
          const errorMessage = uploadError.message || `Failed to upload media file: ${file.originalname}`;

          return {
            ok: false,
            code: errorCode,
            error: errorMessage
          };
        }
      }

      console.log(`[TwitterPost] Total media IDs: ${mediaIds.length}`);
    }

    const tweetPayload = {
      text: postData.text,
    };

    if (mediaIds.length > 0) {
      tweetPayload.media = { media_ids: mediaIds };
      console.log(`[TwitterPost] Including ${mediaIds.length} media ID(s) in tweet`);
    }

    console.log(`[TwitterPost] Posting to Twitter API...`);
    console.log(`[TwitterPost] Payload:`, JSON.stringify(tweetPayload));
    console.log(`[TwitterPost] Using token: ${token.substring(0, 20)}...${token.substring(token.length - 10)}`);

    const response = await axios.post(
      'https://api.twitter.com/2/tweets',
      tweetPayload,
      {
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      }
    );

    console.log(`[TwitterPost] ✓ Tweet posted successfully!`, response.data);

    // Clean up uploaded files
    if (postData.mediaFiles && postData.mediaFiles.length > 0) {
      for (const file of postData.mediaFiles) {
        try {
          if (fs.existsSync(file.path)) {
            fs.unlinkSync(file.path);
            console.log(`[TwitterPost] Cleaned up file: ${file.path}`);
          }
        } catch (cleanupError) {
          console.warn(`[TwitterPost] Failed to cleanup file ${file.path}:`, cleanupError.message);
        }
      }
    }

    return { ok: true, result: response.data };
  } catch (error) {
    console.error(`[TwitterPost] ❌ Twitter API error:`, error.response?.data || error.message);

    // Handle 401 Unauthorized - token might be invalid or expired
    if (error.response?.status === 401) {
      console.error(`[TwitterPost] Token authentication failed - token may be invalid or expired`);
      console.error(`[TwitterPost] Try refreshing the token or re-authenticating with Twitter`);
      return {
        ok: false,
        code: 401,
        error: 'Twitter authentication failed. Your token may be expired. Please re-authenticate with Twitter.'
      };
    }

    return {
      ok: false,
      code: error.response?.status || 500,
      error: error.response?.data?.detail || error.response?.data?.title || error.message
    };
  }
}
