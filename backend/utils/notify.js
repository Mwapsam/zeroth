/*
 * In-app notification helper. Never throws: a failed notification must not
 * break the business action that triggered it.
 */
const Notification = require('../models/Notification');
const logger = require('./logger');

const CATEGORIES = ['general', 'order', 'payment', 'bet', 'etf', 'application', 'rental', 'social'];

async function notify(userId, { title, message, text, category = 'general', link, icon } = {}) {
  if (!userId) return null;
  try {
    return await Notification.create({
      user: userId._id || userId,
      title,
      text: String(text || message || title || '').slice(0, 500) || 'Notification',
      category: CATEGORIES.includes(category) ? category : 'general',
      link,
      icon
    });
  } catch (err) {
    logger.warn('notify failed', err.message);
    return null;
  }
}

module.exports = notify;
