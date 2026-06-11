const ALLOWED_KEY = 'allowed_users';

async function isAuthorized(AUTHORIZED_USERS, userId) {
  const data = await AUTHORIZED_USERS.get('allowed_users');
  if (!data) return false;
  try {
    const users = JSON.parse(data);
    return Array.isArray(users) && users.includes(userId);
  } catch {
    return false;
  }
}

async function getAuthorizedUsers(AUTHORIZED_USERS) {
  const data = await AUTHORIZED_USERS.get(ALLOWED_KEY);
  if (!data) return [];
  try {
    const users = JSON.parse(data);
    return Array.isArray(users) ? users : [];
  } catch {
    return [];
  }
}

async function addAuthorizedUser(AUTHORIZED_USERS, userId) {
  const users = await getAuthorizedUsers(AUTHORIZED_USERS);
  if (!users.includes(userId)) {
    users.push(userId);
    await AUTHORIZED_USERS.put(ALLOWED_KEY, JSON.stringify(users));
  }
  return users;
}

async function removeAuthorizedUser(AUTHORIZED_USERS, userId) {
  let users = await getAuthorizedUsers(AUTHORIZED_USERS);
  users = users.filter(id => id !== userId);
  await AUTHORIZED_USERS.put(ALLOWED_KEY, JSON.stringify(users));
  return users;
}

export {
  isAuthorized,
  getAuthorizedUsers,
  addAuthorizedUser,
  removeAuthorizedUser,
};