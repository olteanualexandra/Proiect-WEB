import axios from 'axios';

// Toate cererile merg catre acelasi origin (/api); cookie-ul HttpOnly de sesiune e trimis automat.
export const api = axios.create({ baseURL: '/api' });

export const errorMessage = (error, fallback) => error.response?.data?.error || fallback;
