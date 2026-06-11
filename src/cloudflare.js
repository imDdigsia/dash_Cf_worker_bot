const CF_API = 'https://api.cloudflare.com/client/v4';

function headers(apiToken) {
  return {
    Authorization: `Bearer ${apiToken}`,
    'Content-Type': 'application/json',
  };
}

async function cfFetch(apiToken, path, options = {}) {
  const url = `${CF_API}${path}`;
  const response = await fetch(url, {
    ...options,
    headers: { ...headers(apiToken), ...options.headers },
  });
  const result = await response.json();
  if (!result.success) {
    const errorList = result.errors || [];
    const errors = Array.isArray(errorList) ? errorList.map(e => e.message).join('; ') : String(errorList);
    console.error(`CF API error [${response.status}] ${path}:`, errors);
    throw new Error(`Cloudflare API error: ${errors || 'Unknown error'}`);
  }
  return result;
}

async function listZones(apiToken) {
  const result = await cfFetch(apiToken, '/zones?per_page=50');
  return result.result;
}

async function listDnsRecords(apiToken, zoneId, params = {}) {
  const searchParams = new URLSearchParams({ per_page: 100, ...params });
  const result = await cfFetch(apiToken, `/zones/${zoneId}/dns_records?${searchParams}`);
  return result.result;
}

async function createDnsRecord(apiToken, zoneId, record) {
  const result = await cfFetch(apiToken, `/zones/${zoneId}/dns_records`, {
    method: 'POST',
    body: JSON.stringify(record),
  });
  return result.result;
}

async function updateDnsRecord(apiToken, zoneId, recordId, record) {
  const result = await cfFetch(apiToken, `/zones/${zoneId}/dns_records/${recordId}`, {
    method: 'PUT',
    body: JSON.stringify(record),
  });
  return result.result;
}

async function deleteDnsRecord(apiToken, zoneId, recordId) {
  const result = await cfFetch(apiToken, `/zones/${zoneId}/dns_records/${recordId}`, {
    method: 'DELETE',
  });
  return result.result;
}

async function patchDnsRecordProxy(apiToken, zoneId, recordId, proxied) {
  const result = await cfFetch(apiToken, `/zones/${zoneId}/dns_records/${recordId}`, {
    method: 'PATCH',
    body: JSON.stringify({ proxied }),
  });
  return result.result;
}

export {
  listZones,
  listDnsRecords,
  createDnsRecord,
  updateDnsRecord,
  deleteDnsRecord,
  patchDnsRecordProxy,
};