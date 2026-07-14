import axios from 'axios';

const API = axios.create({ baseURL: 'http://localhost:4000/api' });

export async function createProfile({ token, resumeFile, githubUrl, targetRole }) {
  const formData = new FormData();
  formData.append('resume', resumeFile);
  formData.append('githubUrl', githubUrl || '');
  formData.append('targetRole', targetRole);

  const { data } = await API.post('/profile/create', formData, {
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'multipart/form-data'
    }
  });
  return data;
}

export async function getProfile({ token, userId }) {
  const { data } = await API.get(`/profile/${userId}`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  return data;
}
