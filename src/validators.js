const IPV4_RE = /^(\d{1,3}\.){3}\d{1,3}$/;
const IPV6_RE = /^([0-9a-fA-F]{0,4}:){1,7}[0-9a-fA-F]{0,4}$/;
const HOSTNAME_RE = /^([a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?\.)+[a-zA-Z]{2,}$/;
const TTL_AUTO = 1;

function isValidIpv4(str) {
  if (!IPV4_RE.test(str)) return false;
  return str.split('.').every(octet => {
    const num = parseInt(octet, 10);
    return num >= 0 && num <= 255;
  });
}

function isValidIpv6(str) {
  return IPV6_RE.test(str) && str.split(':').length >= 3;
}

function isValidHostname(str) {
  return HOSTNAME_RE.test(str) && str.length <= 255;
}

function isValidTtl(ttl) {
  if (ttl === TTL_AUTO) return true;
  const validTtls = [60, 120, 180, 300, 600, 900, 1800, 3600, 7200, 18000, 43200, 86400];
  return validTtls.includes(ttl);
}

function isValidPriority(priority) {
  return Number.isInteger(priority) && priority >= 0 && priority <= 65535;
}

const SRV_FIELD_RE = /^\d+\s+\d+\s+\d+\s+\S+$/;

function validateDnsRecord(type, name, content, ttl, priority = null) {
  const errors = [];

  if (!type || typeof type !== 'string') {
    errors.push('Record type is required.');
  }

  if (!name || typeof name !== 'string' || name.length === 0) {
    errors.push('Record name is required.');
  }

  const supportedTypes = ['A', 'AAAA', 'CNAME', 'TXT', 'MX', 'NS', 'SRV'];
  if (!supportedTypes.includes(type)) {
    errors.push(`Unsupported record type: ${type}. Supported: ${supportedTypes.join(', ')}`);
  }

  if (!content || typeof content !== 'string' || content.length === 0) {
    errors.push('Record content is required.');
  }

  if (type === 'A' && content) {
    if (!isValidIpv4(content)) errors.push('A record content must be a valid IPv4 address.');
  }

  if (type === 'AAAA' && content) {
    if (!isValidIpv6(content)) errors.push('AAAA record content must be a valid IPv6 address.');
  }

  if (type === 'CNAME' && content) {
    if (!isValidHostname(content)) errors.push('CNAME record content must be a valid hostname.');
    if (name === '@' || name === '') errors.push('CNAME cannot be set on the root (@) name.');
  }

  if (type === 'MX' && content) {
    if (!isValidHostname(content)) errors.push('MX record content must be a valid hostname.');
    if (priority === null || !isValidPriority(priority)) errors.push('MX record requires a priority (0-65535).');
  }

  if (type === 'NS' && content) {
    if (!isValidHostname(content)) errors.push('NS record content must be a valid hostname.');
  }

  if (type === 'SRV' && content) {
    if (!SRV_FIELD_RE.test(content.trim())) {
      errors.push('SRV record content must be: <priority> <weight> <port> <target> (space-separated).');
    }
  }

  if (ttl !== undefined && ttl !== null) {
    if (!isValidTtl(ttl) && ttl !== TTL_AUTO) {
      errors.push('Invalid TTL. Use Auto (1) or one of: 60, 120, 180, 300, 600, 900, 1800, 3600, 7200, 18000, 43200, 86400.');
    }
  }

  return errors;
}

export {
  validateDnsRecord,
  isValidIpv4,
  isValidIpv6,
  isValidHostname,
  isValidTtl,
  isValidPriority,
};