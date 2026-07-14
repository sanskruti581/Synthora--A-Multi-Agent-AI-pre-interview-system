import axios from 'axios';

const API = axios.create({ baseURL: 'http://localhost:4000/api' });

export async function registerUser({ name, email, password }) {
  const { data } = await API.post('/auth/register', { name, email, password });
  return data;
}

export async function loginUser({ email, password }) {
  const { data } = await API.post('/auth/login', { email, password });
  return data;
}

export async function getMe(token) {
  const { data } = await API.get('/auth/me', {
    headers: { Authorization: `Bearer ${token}` }
  });
  return data;
}
