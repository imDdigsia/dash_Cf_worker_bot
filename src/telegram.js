const TELEGRAM_API = 'https://api.telegram.org';

async function callMethod(token, method, payload) {
  const url = `https://api.telegram.org/bot${token}/${method}`;

  console.log("METHOD:", method);
  console.log("URL:", url);
  console.log("PAYLOAD:", JSON.stringify(payload));

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  console.log("STATUS:", response.status);

  const result = await response.json();
  console.log("RESULT:", JSON.stringify(result));

  if (!result.ok) {
    const desc = result.description || '';
    if (desc.includes('message is not modified') || desc.includes("message can't be edited")) {
      console.warn(`Telegram: ${desc} (benign) [${method}]`);
      return result;
    }
    console.error(`Telegram API error [${method}]:`, result);
    throw new Error(`Telegram API error: ${result.description || 'Unknown error'}`);
  }

  return result;
}

async function sendMessage(token, chatId, text, options = {}) {
  return callMethod(token, 'sendMessage', {
    chat_id: chatId,
    text,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
    ...options,
  });
}

async function editMessageText(token, chatId, messageId, text, options = {}) {
  return callMethod(token, 'editMessageText', {
    chat_id: chatId,
    message_id: messageId,
    text,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
    ...options,
  });
}

async function answerCallbackQuery(token, callbackQueryId, text = null, showAlert = false) {
  try {
    return await callMethod(token, 'answerCallbackQuery', {
      callback_query_id: callbackQueryId,
      text,
      show_alert: showAlert,
    });
  } catch (err) {
    console.warn('answerCallbackQuery failed (likely expired):', err.message);
    return null;
  }
}

async function deleteMessage(token, chatId, messageId) {
  return callMethod(token, 'deleteMessage', {
    chat_id: chatId,
    message_id: messageId,
  });
}

async function setWebhook(token, url) {
  return callMethod(token, 'setWebhook', { url });
}

async function deleteWebhook(token) {
  return callMethod(token, 'deleteWebhook', {});
}

export {
  sendMessage,
  editMessageText,
  answerCallbackQuery,
  deleteMessage,
  setWebhook,
  deleteWebhook,
};