function cbShort(id) {
  return id.slice(0, 28);
}

function mainMenuKeyboard() {
  return {
    inline_keyboard: [
      [{ text: '📋 List Zones', callback_data: 'list_zones' }],
    ],
  };
}

function zoneListKeyboard(zones) {
  const rows = zones.map(zone => [
    {
      text: `${zone.name} ${zone.status === 'active' ? '✅' : '❌'}`,
      callback_data: `z:${zone.id}`,
    },
  ]);
  rows.push([{ text: '🔙 Main Menu', callback_data: 'main_menu' }]);
  return { inline_keyboard: rows };
}

function zoneActionKeyboard(zoneId, zoneName) {
  return {
    inline_keyboard: [
      [{ text: '📜 View Records', callback_data: `lr:${zoneId}` }],
      [{ text: '➕ Create Record', callback_data: `cr:${zoneId}` }],
      [{ text: '🔍 Search Records', callback_data: `sr:${zoneId}` }],
      [{ text: '🔙 Back to Zones', callback_data: 'list_zones' }],
    ],
  };
}

function dnsRecordKeyboard(zoneId, records, page = 0, pageSize = 10) {
  const totalPages = Math.ceil(records.length / pageSize);
  const start = page * pageSize;
  const end = start + pageSize;
  const pageRecords = records.slice(start, end);

  const rows = pageRecords.map(record => [
    {
      text: `${record.name} (${record.type}) ${record.proxied ? '🟠' : '⚪'}`,
      callback_data: `r:${zoneId}:${cbShort(record.id)}`,
    },
  ]);

  const navRow = [];
  if (page > 0) {
    navRow.push({ text: '⬅️ Prev', callback_data: `rp:${zoneId}:${page - 1}` });
  }
  navRow.push({ text: `📄 ${page + 1}/${totalPages}`, callback_data: 'noop' });
  if (end < records.length) {
    navRow.push({ text: '➡️ Next', callback_data: `rp:${zoneId}:${page + 1}` });
  }
  if (navRow.length > 0) rows.push(navRow);

  rows.push([
    { text: '➕ Create Record', callback_data: `cr:${zoneId}` },
    { text: '🔍 Search', callback_data: `sr:${zoneId}` },
  ]);
  rows.push([{ text: '🔙 Zone Menu', callback_data: `z:${zoneId}` }]);

  return { inline_keyboard: rows };
}

function recordActionKeyboard(zoneId, recordId) {
  return {
    inline_keyboard: [
      [{ text: '✏️ Edit', callback_data: `er:${zoneId}:${cbShort(recordId)}` }],
      [{ text: '🗑 Delete', callback_data: `dc:${zoneId}:${cbShort(recordId)}` }],
      [{ text: '🔄 Toggle Proxy', callback_data: `tp:${zoneId}:${cbShort(recordId)}` }],
      [{ text: '🔙 Back to Records', callback_data: `lr:${zoneId}` }],
    ],
  };
}

function recordTypeKeyboard(zoneId) {
  const types = ['A', 'AAAA', 'CNAME', 'TXT', 'MX', 'NS', 'SRV'];
  const rows = [];
  for (let i = 0; i < types.length; i += 3) {
    rows.push(types.slice(i, i + 3).map(t => ({
      text: t,
      callback_data: `ct:${zoneId}:${t}`,
    })));
  }
  rows.push([{ text: '🔙 Cancel', callback_data: `z:${zoneId}` }]);
  return { inline_keyboard: rows };
}

function cancelKeyboard(zoneId) {
  return {
    inline_keyboard: [
      [{ text: '🔙 Cancel', callback_data: `z:${zoneId}` }],
    ],
  };
}

function formatZoneList(zones) {
  if (!zones || zones.length === 0) return '<b>No zones found.</b>';
  let text = '<b>📋 Your Cloudflare Zones</b>\n\n';
  zones.forEach((zone, i) => {
    const statusEmoji = zone.status === 'active' ? '✅' : '❌';
    text += `${i + 1}. <b>${zone.name}</b> ${statusEmoji}\n`;
    text += `   Plan: ${zone.plan ? zone.plan.name : 'N/A'}\n`;
    text += `   Status: ${zone.status}\n\n`;
  });
  return text;
}

function formatDnsRecord(record) {
  const proxyStatus = record.proxied ? '🟠 Proxied (Orange Cloud)' : '⚪ DNS Only (Grey Cloud)';
  let text = `<b>📝 DNS Record</b>\n\n`;
  text += `<b>Name:</b> ${record.name}\n`;
  text += `<b>Type:</b> ${record.type}\n`;
  text += `<b>Content:</b> ${record.content}\n`;
  text += `<b>TTL:</b> ${record.ttl === 1 ? 'Auto' : record.ttl}\n`;
  if (record.priority) text += `<b>Priority:</b> ${record.priority}\n`;
  text += `<b>Proxy:</b> ${proxyStatus}\n`;
  text += `<b>ID:</b> <code>${record.id}</code>\n`;
  return text;
}

function formatDnsRecordList(records, zoneName) {
  if (!records || records.length === 0) return `<b>No DNS records found for ${zoneName}.</b>`;
  let text = `<b>📜 DNS Records — ${zoneName}</b>\n\n`;
  records.forEach((r, i) => {
    const proxyIcon = r.proxied ? '🟠' : '⚪';
    text += `${i + 1}. <b>${r.name}</b> ${proxyIcon}\n`;
    text += `   ${r.type} → ${r.content}\n`;
    text += `   TTL: ${r.ttl === 1 ? 'Auto' : r.ttl}`;
    if (r.priority) text += ` | Priority: ${r.priority}`;
    text += '\n\n';
  });
  return text;
}

function formatResult(title, body) {
  return `<b>${title}</b>\n\n${body}`;
}

export {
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
};