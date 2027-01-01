export const BACKEND_URL = (
  process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:5000'
).replace(/\/+$/, '');

export const SUBMIT_PAPER_URL = `${BACKEND_URL}/submit`;
