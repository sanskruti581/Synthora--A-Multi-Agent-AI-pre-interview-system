import { Navigate, Route, Routes } from 'react-router-dom';
import App from '../App.jsx';

export default function AppRouter() {
  // App internally renders splash/interview/disqualified/complete using routes.
  return (
    <Routes>
      <Route path="/" element={<App />} />
      <Route path="/interview" element={<App />} />
      <Route path="/disqualified" element={<App />} />
      <Route path="/complete" element={<App />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

