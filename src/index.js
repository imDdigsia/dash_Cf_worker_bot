import { sendMessage, editMessageText, answerCallbackQuery } from './telegram.js';
import { listZones, listDnsRecords, createDnsRecord, updateDnsRecord, deleteDnsRecord, patchDnsRecordProxy } from './cloudflare.js';
import { isAuthorized } from './auth.js';
import {
  mainMenuKeyboard,
  zoneListKeyboard,
  zoneActionKeyboard,
  dnsRecordKeyboard,
  recordActionKeyboard,
  recordTypeKeyboard,
  cancelKeyboard,
  formatZoneList,
  formatDnsRecord,
  formatDnsRecordList,
  formatResult,
} from './menus.js';
import { validateDnsRecord } from './validators.js';

const TTL_AUTO = 1;

function getToken(env) {
  return env.TELEGRAM_BOT_TOKEN;
}

function getApiToken(env) {
  return env.CF_API_TOKEN;
}

async function getSession(CONFIG, chatId) {
  const data = await CONFIG.get(`session:${chatId}`);
  if (!data) return null;
  try {
    return JSON.parse(data);
  } catch {
    return null;
  }
}

async function setSession(CONFIG, chatId, session) {
  await CONFIG.put(`session:${chatId}`, JSON.stringify(session));
}

async function clearSession(CONFIG, chatId) {
  await CONFIG.delete(`session:${chatId}`);
}

async function getZoneName(apiToken, zoneId) {
  const zones = await listZones(apiToken);
  const zone = zones.find(z => z.id === zoneId);
  return zone ? zone.name : zoneId;
}

async function handleCommand(env, chatId, text, messageId) {
  const tgToken = getToken(env);
  const apiToken = getApiToken(env);

  if (text === '/start') {
    await sendMessage(tgToken, chatId, 'Welcome to Cloudflare DNS Bot! Select an option below:', {
      reply_markup: mainMenuKeyboard(),
    });
    return;
  }

  if (text === '/listzones') {
    const zones = await listZones(apiToken);
    const formatted = formatZoneList(zones);
    await sendMessage(tgToken, chatId, formatted, {
      reply_markup: zoneListKeyboard(zones),
    });
    return;
  }

  const session = await getSession(env.CONFIG, chatId);
  if (!session) return;

  if (session.state === 'AWAITING_RECORD_NAME') {
    const name = text.trim();
    if (!name) {
      await sendMessage(tgToken, chatId, 'Name cannot be empty. Please enter a record name:');
      return;
    }
    session.name = name;
    session.state = 'AWAITING_RECORD_CONTENT';
    await setSession(env.CONFIG, chatId, session);
    const prompts = {
      A: 'Enter the IPv4 address for the A record:',
      AAAA: 'Enter the IPv6 address for the AAAA record:',
      CNAME: 'Enter the target hostname for the CNAME record:',
      TXT: 'Enter the text value for the TXT record:',
      MX: 'Enter the mail server hostname for the MX record:',
      NS: 'Enter the nameserver hostname for the NS record:',
      SRV: 'Enter SRV value as: <priority> <weight> <port> <target>',
    };
    await sendMessage(tgToken, chatId, prompts[session.type] || 'Enter the record content:', {
      reply_markup: cancelKeyboard(session.zoneId),
    });
    return;
  }

  if (session.state === 'AWAITING_RECORD_CONTENT') {
    const content = text.trim();
    if (!content) {
      await sendMessage(tgToken, chatId, 'Content cannot be empty. Please enter valid content:');
      return;
    }
    session.content = content;
    session.state = 'AWAITING_RECORD_TTL';
    await setSession(env.CONFIG, chatId, session);
    await sendMessage(tgToken, chatId, 'Enter TTL in seconds (1 for Auto, or 60/120/180/300/600/900/1800/3600/7200/18000/43200/86400):', {
      reply_markup: cancelKeyboard(session.zoneId),
    });
    return;
  }

  if (session.state === 'AWAITING_RECORD_TTL') {
    const ttlInput = text.trim();
    const ttl = parseInt(ttlInput, 10);
    if (isNaN(ttl) || (ttl !== TTL_AUTO && ![60, 120, 180, 300, 600, 900, 1800, 3600, 7200, 18000, 43200, 86400].includes(ttl))) {
      await sendMessage(tgToken, chatId, 'Invalid TTL. Use 1 (Auto) or one of: 60, 120, 180, 300, 600, 900, 1800, 3600, 7200, 18000, 43200, 86400.');
      return;
    }
    session.ttl = ttl;
    await setSession(env.CONFIG, chatId, session);

    let priority = null;
    if (session.type === 'MX') {
      session.state = 'AWAITING_RECORD_PRIORITY';
      await setSession(env.CONFIG, chatId, session);
      await sendMessage(tgToken, chatId, 'Enter priority (0-65535):', {
        reply_markup: cancelKeyboard(session.zoneId),
      });
      return;
    }

    const errors = validateDnsRecord(session.type, session.name, session.content, ttl, priority);
    if (errors.length > 0) {
      await sendMessage(tgToken, chatId, `<b>Validation errors:</b>\n${errors.join('\n')}\n\nPlease start over.`, {});
      await clearSession(env.CONFIG, chatId);
      return;
    }

    const record = { type: session.type, name: session.name, content: session.content, ttl };
    try {
      const result = await createDnsRecord(apiToken, session.zoneId, record);
      const formatted = formatDnsRecord(result);
      await editMessageText(tgToken, chatId, messageId, formatResult('✅ Record Created', formatted));
      await sendMessage(tgToken, chatId, 'Record created successfully!', {
        reply_markup: recordActionKeyboard(session.zoneId, result.id),
      });
    } catch (err) {
      await sendMessage(tgToken, chatId, formatResult('❌ Creation Failed', err.message));
    }
    await clearSession(env.CONFIG, chatId);
    return;
  }

  if (session.state === 'AWAITING_RECORD_PRIORITY') {
    const priority = parseInt(text.trim(), 10);
    if (isNaN(priority) || priority < 0 || priority > 65535) {
      await sendMessage(tgToken, chatId, 'Invalid priority. Enter a number between 0 and 65535:');
      return;
    }
    session.priority = priority;
    await setSession(env.CONFIG, chatId, session);

    const errors = validateDnsRecord(session.type, session.name, session.content, session.ttl, priority);
    if (errors.length > 0) {
      await sendMessage(tgToken, chatId, `<b>Validation errors:</b>\n${errors.join('\n')}\n\nPlease start over.`, {});
      await clearSession(env.CONFIG, chatId);
      return;
    }

    const record = { type: session.type, name: session.name, content: session.content, ttl: session.ttl, priority };
    try {
      const result = await createDnsRecord(apiToken, session.zoneId, record);
      const formatted = formatDnsRecord(result);
      await editMessageText(tgToken, chatId, messageId, formatResult('✅ Record Created', formatted));
      await sendMessage(tgToken, chatId, 'Record created successfully!', {
        reply_markup: recordActionKeyboard(session.zoneId, result.id),
      });
    } catch (err) {
      await sendMessage(tgToken, chatId, formatResult('❌ Creation Failed', err.message));
    }
    await clearSession(env.CONFIG, chatId);
    return;
  }

  if (session.state === 'AWAITING_EDIT_NAME') {
    const name = text.trim();
    if (!name) {
      await sendMessage(tgToken, chatId, 'Name cannot be empty. Please enter a record name:');
      return;
    }
    session.name = name;
    session.state = 'AWAITING_EDIT_CONTENT';
    await setSession(env.CONFIG, chatId, session);
    await sendMessage(tgToken, chatId, 'Enter the new content value:', {
      reply_markup: cancelKeyboard(session.zoneId),
    });
    return;
  }

  if (session.state === 'AWAITING_EDIT_CONTENT') {
    const content = text.trim();
    if (!content) {
      await sendMessage(tgToken, chatId, 'Content cannot be empty. Please enter valid content:');
      return;
    }
    session.content = content;
    session.state = 'AWAITING_EDIT_TTL';
    await setSession(env.CONFIG, chatId, session);
    await sendMessage(tgToken, chatId, 'Enter new TTL (1 for Auto, or standard values):', {
      reply_markup: cancelKeyboard(session.zoneId),
    });
    return;
  }

  if (session.state === 'AWAITING_EDIT_TTL') {
    const ttlInput = text.trim();
    const ttl = parseInt(ttlInput, 10);
    if (isNaN(ttl) || (ttl !== TTL_AUTO && ![60, 120, 180, 300, 600, 900, 1800, 3600, 7200, 18000, 43200, 86400].includes(ttl))) {
      await sendMessage(tgToken, chatId, 'Invalid TTL. Enter 1 (Auto) or a standard value.');
      return;
    }
    session.ttl = ttl;
    await setSession(env.CONFIG, chatId, session);

    const errors = validateDnsRecord(session.type, session.name, session.content, ttl, session.priority);
    if (errors.length > 0) {
      await sendMessage(tgToken, chatId, `<b>Validation errors:</b>\n${errors.join('\n')}\n\nPlease start over.`, {});
      await clearSession(env.CONFIG, chatId);
      return;
    }

    const record = { type: session.type, name: session.name, content: session.content, ttl };
    if (session.priority !== null && session.priority !== undefined) {
      record.priority = session.priority;
    }
    try {
      const result = await updateDnsRecord(apiToken, session.zoneId, session.recordId, record);
      const formatted = formatDnsRecord(result);
      await editMessageText(tgToken, chatId, messageId, formatResult('✅ Record Updated', formatted));
      await sendMessage(tgToken, chatId, 'Record updated successfully!', {
        reply_markup: recordActionKeyboard(session.zoneId, result.id),
      });
    } catch (err) {
      await sendMessage(tgToken, chatId, formatResult('❌ Update Failed', err.message));
    }
    await clearSession(env.CONFIG, chatId);
    return;
  }

  if (session.state === 'AWAITING_SEARCH_QUERY') {
    const query = text.trim();
    if (!query) {
      await sendMessage(tgToken, chatId, 'Search query cannot be empty. Enter a search term:');
      return;
    }
    try {
      const records = await listDnsRecords(apiToken, session.zoneId, { name: query });
      const zoneName = await getZoneName(apiToken, session.zoneId);
      if (records.length === 0) {
        await editMessageText(tgToken, chatId, messageId, formatResult('🔍 Search Results', `No records found matching "${query}" in ${zoneName}.`), {});
      } else {
        const listText = records.map((r, i) => `${i + 1}. <b>${r.name}</b> (${r.type}) → ${r.content}`).join('\n');
        await editMessageText(tgToken, chatId, messageId, formatResult(`🔍 Search Results (${records.length})`, listText), {
          reply_markup: dnsRecordKeyboard(session.zoneId, records),
        });
      }
    } catch (err) {
      await sendMessage(tgToken, chatId, formatResult('❌ Search Failed', err.message));
    }
    await clearSession(env.CONFIG, chatId);
    return;
  }
}

async function handleCallback(env, chatId, messageId, data, callbackId) {
  const tgToken = getToken(env);
  const apiToken = getApiToken(env);

  if (data === 'main_menu') {
    await editMessageText(tgToken, chatId, messageId, 'Select an option below:', {
      reply_markup: mainMenuKeyboard(),
    });
    await answerCallbackQuery(tgToken, callbackId);
    return;
  }

  if (data === 'list_zones') {
    await answerCallbackQuery(tgToken, callbackId, 'Fetching zones...');
    const zones = await listZones(apiToken);
    const formatted = formatZoneList(zones);
    await editMessageText(tgToken, chatId, messageId, formatted, {
      reply_markup: zoneListKeyboard(zones),
    });
    return;
  }

  if (data === 'noop') {
    await answerCallbackQuery(tgToken, callbackId);
    return;
  }

  if (data.startsWith('z:')) {
    const zoneId = data.slice(2);
    await answerCallbackQuery(tgToken, callbackId, 'Zone selected');
    const zones = await listZones(apiToken);
    const zone = zones.find(z => z.id === zoneId);
    const zoneName = zone ? zone.name : zoneId;
    await editMessageText(tgToken, chatId, messageId, `<b>📍 Zone: ${zoneName}</b>\n\nSelect an action:`, {
      reply_markup: zoneActionKeyboard(zoneId, zoneName),
    });
    return;
  }

  if (data.startsWith('lr:')) {
    const zoneId = data.slice(3);
    await answerCallbackQuery(tgToken, callbackId, 'Fetching records...');
    const [records, zones] = await Promise.all([
      listDnsRecords(apiToken, zoneId),
      listZones(apiToken),
    ]);
    const zone = zones.find(z => z.id === zoneId);
    const zoneName = zone ? zone.name : zoneId;
    const formatted = formatDnsRecordList(records, zoneName);
    await editMessageText(tgToken, chatId, messageId, formatted, {
      reply_markup: dnsRecordKeyboard(zoneId, records),
    });
    return;
  }

  if (data.startsWith('rp:')) {
    const parts = data.slice(3).split(':');
    const zoneId = parts[0];
    const page = parseInt(parts[1], 10);
    await answerCallbackQuery(tgToken, callbackId, 'Loading page...');
    const records = await listDnsRecords(apiToken, zoneId);
    const zones = await listZones(apiToken);
    const zone = zones.find(z => z.id === zoneId);
    const zoneName = zone ? zone.name : zoneId;
    const formatted = formatDnsRecordList(records, zoneName);
    await editMessageText(tgToken, chatId, messageId, formatted, {
      reply_markup: dnsRecordKeyboard(zoneId, records, page),
    });
    return;
  }

  if (data.startsWith('r:')) {
    const parts = data.slice(2).split(':');
    const zoneId = parts[0];
    const recordId = parts[1];
    await answerCallbackQuery(tgToken, callbackId, 'Loading record...');
    const records = await listDnsRecords(apiToken, zoneId);
    const record = records.find(r => r.id.startsWith(recordId));
    if (!record) {
      await editMessageText(tgToken, chatId, messageId, '<b>Record not found.</b>');
      return;
    }
    const formatted = formatDnsRecord(record);
    await editMessageText(tgToken, chatId, messageId, formatted, {
      reply_markup: recordActionKeyboard(zoneId, record.id),
    });
    return;
  }

  if (data.startsWith('cr:')) {
    const zoneId = data.slice(3);
    await answerCallbackQuery(tgToken, callbackId, 'Select record type');
    await editMessageText(tgToken, chatId, messageId, '<b>Select record type to create:</b>', {
      reply_markup: recordTypeKeyboard(zoneId),
    });
    return;
  }

  if (data.startsWith('ct:')) {
    const parts = data.slice(3).split(':');
    const zoneId = parts[0];
    const type = parts[1];
    await answerCallbackQuery(tgToken, callbackId, `Creating ${type} record`);
    await editMessageText(tgToken, chatId, messageId, `<b>Creating ${type} Record</b>\n\nEnter the record name (e.g., www, @, mail):`, {
      reply_markup: cancelKeyboard(zoneId),
    });
    const session = { state: 'AWAITING_RECORD_NAME', zoneId, type };
    await setSession(env.CONFIG, chatId, session);
    return;
  }

  if (data.startsWith('er:')) {
    const parts = data.slice(3).split(':');
    const zoneId = parts[0];
    const recordId = parts[1];
    await answerCallbackQuery(tgToken, callbackId, 'Editing record');
    const records = await listDnsRecords(apiToken, zoneId);
    const record = records.find(r => r.id.startsWith(recordId));
    if (!record) {
      await editMessageText(tgToken, chatId, messageId, '<b>Record not found.</b>');
      return;
    }
    await editMessageText(tgToken, chatId, messageId, `<b>Editing Record</b>\n\nCurrent name: <b>${record.name}</b>\n\nEnter new name (or same to keep):`, {
      reply_markup: cancelKeyboard(zoneId),
    });
    const session = {
      state: 'AWAITING_EDIT_NAME',
      zoneId,
      recordId,
      type: record.type,
      priority: record.priority || null,
    };
    await setSession(env.CONFIG, chatId, session);
    return;
  }

  if (data.startsWith('dc:')) {
    const parts = data.slice(3).split(':');
    const zoneId = parts[0];
    const recordId = parts[1];
    await answerCallbackQuery(tgToken, callbackId);
    const records = await listDnsRecords(apiToken, zoneId);
    const record = records.find(r => r.id.startsWith(recordId));
    if (!record) {
      await editMessageText(tgToken, chatId, messageId, '<b>Record not found.</b>');
      return;
    }
    const text = `<b>🗑 Confirm Deletion</b>\n\nName: ${record.name}\nType: ${record.type}\nContent: ${record.content}\n\nAre you sure you want to delete this record?`;
    const keyboard = {
      inline_keyboard: [
        [{ text: '✅ Yes, Delete', callback_data: `de:${zoneId}:${shortRid}` }],
        [{ text: '❌ No, Cancel', callback_data: `r:${zoneId}:${shortRid}` }],
      ],
    };
    await editMessageText(tgToken, chatId, messageId, text, { reply_markup: keyboard });
    return;
  }

  if (data.startsWith('de:')) {
    const parts = data.slice(3).split(':');
    const zoneId = parts[0];
    const recordId = parts[1];
    await answerCallbackQuery(tgToken, callbackId, 'Deleting...');
    try {
      await deleteDnsRecord(apiToken, zoneId, recordId);
      await editMessageText(tgToken, chatId, messageId, formatResult('🗑 Deleted', 'DNS record has been deleted successfully.'));
      const remaining = await listDnsRecords(apiToken, zoneId);
      const zones = await listZones(apiToken);
      const zone = zones.find(z => z.id === zoneId);
      const zoneName = zone ? zone.name : zoneId;
      if (remaining.length > 0) {
        const formatted = formatDnsRecordList(remaining, zoneName);
        await sendMessage(tgToken, chatId, formatted, {
          reply_markup: dnsRecordKeyboard(zoneId, remaining),
        });
      } else {
        await sendMessage(tgToken, chatId, `<b>${zoneName}</b> has no remaining records.`, {});
      }
    } catch (err) {
      await editMessageText(tgToken, chatId, messageId, formatResult('❌ Delete Failed', err.message));
    }
    return;
  }

  if (data.startsWith('tp:')) {
    const parts = data.slice(3).split(':');
    const zoneId = parts[0];
    const recordId = parts[1];
    await answerCallbackQuery(tgToken, callbackId, 'Toggling proxy...');
    try {
      const records = await listDnsRecords(apiToken, zoneId);
      const record = records.find(r => r.id.startsWith(recordId));
      if (!record) {
        await editMessageText(tgToken, chatId, messageId, '<b>Record not found.</b>');
        return;
      }
      const newProxied = !record.proxied;
      const result = await patchDnsRecordProxy(apiToken, zoneId, recordId, newProxied);
      const formatted = formatDnsRecord(result);
      await editMessageText(tgToken, chatId, messageId, formatResult('🔄 Proxy Toggled', formatted), {
        reply_markup: recordActionKeyboard(zoneId, recordId),
      });
    } catch (err) {
      await editMessageText(tgToken, chatId, messageId, formatResult('❌ Proxy Toggle Failed', err.message));
    }
    return;
  }

  if (data.startsWith('sr:')) {
    const zoneId = data.slice(3);
    await answerCallbackQuery(tgToken, callbackId);
    await editMessageText(tgToken, chatId, messageId, '<b>🔍 Search DNS Records</b>\n\nEnter a search term to filter by record name:', {
      reply_markup: cancelKeyboard(zoneId),
    });
    const session = { state: 'AWAITING_SEARCH_QUERY', zoneId };
    await setSession(env.CONFIG, chatId, session);
    return;
  }
}

export default {
  async fetch(request, env) {
    if (request.method !== 'POST') {
      return new Response('Method not allowed', { status: 405 });
    }

    const url = new URL(request.url);
    if (url.pathname !== '/webhook') {
      return new Response('Not found', { status: 404 });
    }

    try {
      const update = await request.json();

      if (!update) {
        return new Response('Bad request', { status: 400 });
      }

      let userId = null;
      let chatId = null;
      let messageId = null;
      let text = null;
      let callbackData = null;
      let callbackId = null;

      if (update.message) {
        userId = update.message.from.id;
        chatId = update.message.chat.id;
        messageId = update.message.message_id;
        text = update.message.text;
      } else if (update.callback_query) {
        userId = update.callback_query.from.id;
        chatId = update.callback_query.message.chat.id;
        messageId = update.callback_query.message.message_id;
        callbackData = update.callback_query.data;
        callbackId = update.callback_query.id;
      } else {
        return new Response('OK', { status: 200 });
      }
      const authorized = await isAuthorized(env.AUTHORIZED_USERS, userId);
      if (!authorized) {
        const tgToken = getToken(env);
        await sendMessage(tgToken, chatId, 'Unauthorized. You are not in the allowed users list.');
        return new Response('OK', { status: 200 });
      }

      if (text) {
        await handleCommand(env, chatId, text, messageId);
      } else if (callbackData) {
        await handleCallback(env, chatId, messageId, callbackData, callbackId);
      }

      return new Response('OK', { status: 200 });
    } catch (err) {
      console.error('Worker error:', err);
      return new Response('Internal error', { status: 500 });
    }
  },
};