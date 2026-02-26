import axios from 'axios';
import FormData from 'form-data';
import Logger from './Logger.js';

/**
 * Post a message or media to Telegram using Bot API
 * @param {string} botToken - Telegram bot token
 * @param {Object} messageData - Message data { chat_id, text, media_file?, media_type?, parse_mode? }
 * @returns {Promise<Object>} Returns { ok: true, message_id }
 */
export async function postToTelegram(botToken, messageData) {
  try {
    const { chat_id, text, media_file, media_type, parse_mode } = messageData;
    let method = 'sendMessage';

    // If we have a file, we must use multipart/form-data
    if (media_file) {
      const form = new FormData();
      form.append('chat_id', chat_id);
      form.append('caption', text || '');
      form.append('parse_mode', parse_mode || 'Markdown');

      if (media_type === 'video') {
        method = 'sendVideo';
        form.append('video', media_file.buffer, {
          filename: media_file.originalname || 'video.mp4',
          contentType: media_file.mimetype
        });
      } else {
        method = 'sendPhoto';
        form.append('photo', media_file.buffer, {
          filename: media_file.originalname || 'photo.jpg',
          contentType: media_file.mimetype
        });
      }

      const response = await axios.post(
        `https://api.telegram.org/bot${botToken}/${method}`,
        form,
        {
          headers: {
            ...form.getHeaders()
          }
        }
      );

      if (!response.data.ok) {
        throw new Error(response.data.description || 'Telegram API error');
      }

      const messageId = response.data.result.message_id;
      Logger.info(`Telegram ${media_type || 'photo'} upload successful`, { message_id: messageId });

      return {
        ok: true,
        message_id: messageId
      };
    } else {
      // Standard text message
      const response = await axios.post(
        `https://api.telegram.org/bot${botToken}/sendMessage`,
        {
          chat_id,
          text,
          parse_mode: parse_mode || 'Markdown'
        }
      );

      if (!response.data.ok) {
        throw new Error(response.data.description || 'Telegram API error');
      }

      const messageId = response.data.result.message_id;
      Logger.info('Telegram message posted successfully', { message_id: messageId });

      return {
        ok: true,
        message_id: messageId
      };
    }
  } catch (err) {
    Logger.error('Failed to post to Telegram', err);
    throw new Error(`Telegram posting failed: ${err.response?.data?.description || err.message}`);
  }
}
