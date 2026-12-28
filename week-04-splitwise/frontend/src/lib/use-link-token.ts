import { useLocation } from 'react-router';

// Emailed links carry their token after the "#".
export function useLinkToken() {
  return new URLSearchParams(useLocation().hash.slice(1)).get('token');
}
