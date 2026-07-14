import { Navigate, Route, Routes } from 'react-router-dom';
import App from '../App.jsx';
import Register from '../pages/Register.jsx';
import Login from '../pages/Login.jsx';
import Profile from '../pages/Profile.jsx';
import AppShell from '../components/AppShell.jsx';

export default function AppRouter() {
  return (
    <AppShell>
      <Routes>
        <Route path="/" element={<App />} />
        <Route path="/interview" element={<App />} />
        <Route path="/disqualified" element={<App />} />
        <Route path="/complete" element={<App />} />
        <Route path="/register" element={<Register />} />
        <Route path="/login" element={<Login />} />
        <Route path="/profile" element={<Profile />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AppShell>
  );
}

