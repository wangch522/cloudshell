import { useState } from 'react';
import Login from './pages/Login';
import Terminal from './pages/Terminal';

function isTokenValid() {
  const token = localStorage.getItem('cloudshell_token');
  if (!token) return false;
  try {
    const payload = JSON.parse(atob(token.split('.')[1]));
    return payload.exp * 1000 > Date.now();
  } catch {
    return false;
  }
}

export default function App() {
  const [authed, setAuthed] = useState(isTokenValid);

  function handleLogin() {
    setAuthed(true);
  }

  if (!authed) return <Login onLogin={handleLogin} />;
  return <Terminal />;
}
